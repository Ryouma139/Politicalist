-- =============================================================================
-- 風刺の広場 初期スキーマ
-- 設計の説明: docs/database.md
--
-- 対象: Supabase（PostgreSQL 15 以上）。Supabase CLI のマイグレーションとして、1つのトランザクションで実行される。
--   適用: supabase db push（リモート）／ supabase db reset（ローカル。seed.sql も入る）
--   または Supabase ダッシュボードの SQL Editor に貼り付けて実行。
-- ユーザーは Supabase Auth（auth.users）と 1対1 で結び付け、サインアップ時に public.users を自動作成する。
-- 日時はすべて timestamptz（UTC で保存）。月・日の区切り（課金・日次集計）は日本時間でアプリが計算する。
--
-- 業務ルールのうち「破られると数字が狂うもの」は DB 側でも強制する:
--   - いいねは 1人1作品1回。いいねの累計（稼働期間の判定）は減らない
--   - 作品のいいね数・コメント数、クリエイターのフォロワー数はトリガーで自動更新
--   - 議論テーマは受付期間外の投票を拒否。1テーマ1人1票。投票の変更は不可
--   - 投稿の記録（課金判定）と作成権限の操作履歴は追記のみ（更新・削除不可）
-- 課金の上限判定（30件目から有料）はルールがコード（src/lib/billing.ts）にあるため、
-- アプリ側でクリエイター単位のロック（pg_advisory_xact_lock）を取ってから判定・保存する。
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 列挙型
-- -----------------------------------------------------------------------------
create type work_type         as enum ('one-panel', 'four-panel', 'illustration', 'column', 'video');
create type work_status       as enum ('published', 'hidden', 'deleted');
create type issue_status      as enum ('draft', 'published');
create type user_role         as enum ('member', 'creator', 'admin');
create type comment_status    as enum ('visible', 'hidden', 'deleted');
create type payment_status    as enum ('pending', 'paid', 'failed', 'refunded');
create type permission_action as enum ('reconfirm', 'request', 'clear', 'suspend', 'restore');

-- -----------------------------------------------------------------------------
-- 共通の関数
-- -----------------------------------------------------------------------------

-- updated_at を自動更新する
create function set_updated_at() returns trigger
language plpgsql
set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 追記のみのテーブルで、更新・削除を拒否する
create function forbid_modification() returns trigger
language plpgsql
set search_path = public as $$
begin
  raise exception '% is append-only (% is not allowed)', tg_table_name, tg_op
    using errcode = 'restrict_violation';
end;
$$;

-- -----------------------------------------------------------------------------
-- サイト全体
-- -----------------------------------------------------------------------------
create table site_counters (
  key        text primary key,
  value      bigint not null default 0 check (value >= 0),
  updated_at timestamptz not null default now()
);
comment on table site_counters is 'サイト全体の累計値。cumulative_likes = いいねの累計（稼働期間の判定。減らない）';

insert into site_counters (key, value) values ('cumulative_likes', 0);

-- -----------------------------------------------------------------------------
-- 社会問題
-- -----------------------------------------------------------------------------
create table categories (
  id         text primary key check (id ~ '^[a-z]+(-[a-z]+)*$'),
  name       text not null,
  sort_order int  not null default 0
);

create table issues (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null check (char_length(title) between 1 and 100),
  summary     text not null default '',
  description text not null default '',
  category_id text not null references categories (id),
  -- 編集部が書く詳細コンテンツ。形は src/lib/types.ts の IssueDetail
  -- { background: string[], keyStats: [{label,value,note,sourceId}], keyPoints: [{title,body}],
  --   timeline: [{date,event}], positions: [{stance,holder,summary}] }
  content     jsonb not null default '{"background":[],"keyStats":[],"keyPoints":[],"timeline":[],"positions":[]}'
              check (jsonb_typeof(content) = 'object'),
  status      issue_status not null default 'draft',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index issues_category_idx on issues (category_id);
create trigger issues_set_updated_at before update on issues
  for each row execute function set_updated_at();

create table issue_relations (
  issue_id         uuid not null references issues (id) on delete cascade,
  related_issue_id uuid not null references issues (id) on delete cascade,
  sort_order       int  not null default 0,
  primary key (issue_id, related_issue_id),
  check (issue_id <> related_issue_id)
);

create table tags (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 50)
);

create table issue_tags (
  issue_id uuid not null references issues (id) on delete cascade,
  tag_id   uuid not null references tags (id) on delete cascade,
  primary key (issue_id, tag_id)
);

-- -----------------------------------------------------------------------------
-- 出典
-- -----------------------------------------------------------------------------
create table sources (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  publisher    text,
  url          text not null check (url ~ '^https?://'),
  published_at date,
  created_at   timestamptz not null default now()
);

create table issue_sources (
  issue_id   uuid not null references issues (id) on delete cascade,
  source_id  uuid not null references sources (id) on delete restrict,
  sort_order int  not null default 0,
  primary key (issue_id, source_id)
);

-- -----------------------------------------------------------------------------
-- ユーザー・クリエイター
-- -----------------------------------------------------------------------------
create table users (
  id            uuid primary key references auth.users (id) on delete cascade, -- Supabase Auth のユーザーID
  display_name  text not null check (char_length(display_name) between 1 and 50),
  role          user_role not null default 'member',
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);
comment on table users is 'Supabase Auth（auth.users）のプロフィール。メールアドレス・パスワードは auth 側で管理し、ここには持たない';

-- サインアップ時に public.users を作る（表示名はサインアップ時の display_name、なければメールの @ より前）
create function handle_new_auth_user() returns trigger
language plpgsql
security definer
set search_path = '' as $$
begin
  insert into public.users (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), nullif(split_part(new.email, '@', 1), ''), 'ユーザー'), 50)
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_auth_user();

create table creators (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references users (id) on delete restrict, -- 作品・課金記録があるため、クリエイターの退会は運営が個別に対応
  name           text not null check (char_length(name) between 1 and 50),
  initial        text not null check (char_length(initial) = 1),
  bio            text not null default '',
  follower_count int  not null default 0 check (follower_count >= 0),
  created_at     timestamptz not null default now()
);

-- 作成権限（現在の状態）。状態の判定（有効・期限間近・要再確認・停止）は src/lib/creator-permission.ts
create table creator_permissions (
  creator_id       uuid primary key references creators (id) on delete cascade,
  verified_at      timestamptz not null default now(),
  review_requested boolean not null default false,
  suspended        boolean not null default false,
  note             text,
  updated_at       timestamptz not null default now()
);
create trigger creator_permissions_set_updated_at before update on creator_permissions
  for each row execute function set_updated_at();

-- 作成権限の操作履歴（追記のみ）
create table creator_permission_events (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid not null references creators (id) on delete restrict,
  action        permission_action not null,
  actor_user_id uuid references users (id) on delete restrict, -- 履歴を残すため、操作者の退会は運営が個別に対応
  note          text,
  checklist     jsonb, -- 再確認時に同意した項目と文面の版
  created_at    timestamptz not null default now()
);
create index creator_permission_events_creator_idx on creator_permission_events (creator_id, created_at desc);
create trigger creator_permission_events_append_only before update or delete on creator_permission_events
  for each row execute function forbid_modification();

-- -----------------------------------------------------------------------------
-- 作品
-- -----------------------------------------------------------------------------
create table works (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (char_length(title) between 1 and 60),
  type            work_type not null,
  description     text not null default '' check (char_length(description) <= 1000),
  issue_id        uuid not null references issues (id) on delete restrict,
  creator_id      uuid not null references creators (id) on delete restrict,
  image_path      text,
  status          work_status not null default 'published', -- 物理削除せず deleted にする
  ai_generated    boolean not null default false,
  editors_pick    boolean not null default false,
  hall_of_fame_at timestamptz, -- 殿堂入りの基準が決まったら使う（docs/ranking.md）
  like_count      int not null default 0 check (like_count >= 0),    -- likes から自動更新
  comment_count   int not null default 0 check (comment_count >= 0), -- comments から自動更新
  published_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index works_published_idx on works (status, published_at desc);
create index works_popular_idx   on works (status, like_count desc);
create index works_comments_idx  on works (status, comment_count desc);
create index works_issue_idx     on works (issue_id);
create index works_creator_idx   on works (creator_id);
create trigger works_set_updated_at before update on works
  for each row execute function set_updated_at();

-- 日本語の部分一致検索を速くする場合（Supabase ダッシュボードの Database → Extensions で pg_bigm を有効化）
-- create extension if not exists pg_bigm;
-- create index works_search_idx on works using gin ((title || ' ' || description) gin_bigm_ops);

create table work_sources (
  work_id    uuid not null references works (id) on delete cascade,
  source_id  uuid not null references sources (id) on delete restrict,
  sort_order int  not null default 0,
  primary key (work_id, source_id)
);

-- -----------------------------------------------------------------------------
-- いいね
-- -----------------------------------------------------------------------------
-- 取り消しても行は消さず active = false にする（累計を「一度でもいいねした組み合わせ」で数えるため）。
-- アプリからの切り替え例:
--   insert into likes (user_id, work_id) values ($1, $2)
--   on conflict (user_id, work_id) do update set active = not likes.active
--   returning active;
create table likes (
  user_id        uuid not null references users (id) on delete cascade,
  work_id        uuid not null references works (id) on delete cascade,
  active         boolean not null default true,
  first_liked_at timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (user_id, work_id)
);
create index likes_work_active_idx on likes (work_id) where active;
create index likes_first_liked_idx on likes (first_liked_at); -- 期間中に増えたいいね（ランキング）用

create trigger likes_set_updated_at before update on likes
  for each row execute function set_updated_at();

create function likes_after_change() returns trigger
language plpgsql
set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- 新しい（ユーザー, 作品）の組み合わせ → 累計 +1。取り消し・退会でも減らさない
    if new.active then
      update site_counters set value = value + 1, updated_at = now() where key = 'cumulative_likes';
      update works set like_count = like_count + 1 where id = new.work_id;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.work_id <> old.work_id or new.user_id <> old.user_id then
      raise exception 'likes: user_id / work_id cannot be changed';
    end if;
    if new.active and not old.active then
      update works set like_count = like_count + 1 where id = new.work_id;
    elsif old.active and not new.active then
      update works set like_count = like_count - 1 where id = new.work_id;
    end if;
  elsif tg_op = 'DELETE' then
    if old.active then
      update works set like_count = like_count - 1 where id = old.work_id;
    end if;
  end if;
  return null;
end;
$$;
create trigger likes_after_change after insert or update or delete on likes
  for each row execute function likes_after_change();

-- -----------------------------------------------------------------------------
-- コメント
-- -----------------------------------------------------------------------------
create table comments (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references works (id) on delete cascade,
  user_id    uuid references users (id) on delete set null, -- 退会後は NULL（「退会したユーザー」と表示）
  body       text not null check (char_length(body) between 1 and 500),
  status     comment_status not null default 'visible',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index comments_work_idx on comments (work_id, created_at desc) where status = 'visible';
create trigger comments_set_updated_at before update on comments
  for each row execute function set_updated_at();

create function comments_after_change() returns trigger
language plpgsql
set search_path = public as $$
declare
  was_visible boolean := tg_op <> 'INSERT' and old.status = 'visible';
  is_visible  boolean := tg_op <> 'DELETE' and new.status = 'visible';
begin
  if tg_op = 'UPDATE' and new.work_id <> old.work_id then
    raise exception 'comments: work_id cannot be changed';
  end if;
  if is_visible and not was_visible then
    update works set comment_count = comment_count + 1 where id = new.work_id;
  elsif was_visible and not is_visible then
    update works set comment_count = comment_count - 1 where id = old.work_id;
  end if;
  return null;
end;
$$;
create trigger comments_after_change after insert or update or delete on comments
  for each row execute function comments_after_change();

-- -----------------------------------------------------------------------------
-- フォロー
-- -----------------------------------------------------------------------------
create table follows (
  user_id    uuid not null references users (id) on delete cascade,
  creator_id uuid not null references creators (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, creator_id)
);
create index follows_creator_idx on follows (creator_id);

create function follows_after_change() returns trigger
language plpgsql
set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update creators set follower_count = follower_count + 1 where id = new.creator_id;
  else
    update creators set follower_count = follower_count - 1 where id = old.creator_id;
  end if;
  return null;
end;
$$;
create trigger follows_after_change after insert or delete on follows
  for each row execute function follows_after_change();

-- -----------------------------------------------------------------------------
-- 議論テーマ・投票
-- -----------------------------------------------------------------------------
create table polls (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default '今日の議論テーマ',
  question   text not null check (char_length(question) between 1 and 200),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index polls_period_idx on polls (starts_at desc, ends_at);

create table poll_options (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null references polls (id) on delete cascade,
  label      text not null check (char_length(label) between 1 and 50),
  is_other   boolean not null default false, -- 「その他」。市民の関心の判定対象外
  sort_order int not null default 0,
  unique (poll_id, id) -- poll_votes の複合外部キー用
);
create unique index poll_options_one_other_idx on poll_options (poll_id) where is_other; -- その他は1テーマに1つ

-- 選択肢と社会問題の結び付き（過半数を得たとき「市民の関心」として表示）
create table poll_option_issues (
  option_id uuid not null references poll_options (id) on delete cascade,
  issue_id  uuid not null references issues (id) on delete cascade,
  primary key (option_id, issue_id)
);

create table poll_votes (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null references polls (id) on delete cascade,
  user_id    uuid references users (id) on delete set null, -- 退会後も票は残す
  option_id  uuid not null,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id), -- 1テーマ1人1票（退会後の NULL は重複可）
  foreign key (poll_id, option_id) references poll_options (poll_id, id) on delete cascade -- 選択肢は同じテーマのもの
);
create index poll_votes_option_idx on poll_votes (option_id);

-- 受付期間外の投票を拒否
create function poll_votes_check_open() returns trigger
language plpgsql
set search_path = public as $$
declare
  p polls%rowtype;
begin
  select * into p from polls where id = new.poll_id;
  if now() < p.starts_at or now() >= p.ends_at then
    raise exception 'poll % is not open for voting', new.poll_id
      using errcode = 'check_violation', hint = 'poll_closed';
  end if;
  return new;
end;
$$;
create trigger poll_votes_check_open before insert on poll_votes
  for each row execute function poll_votes_check_open();

-- 投票の変更は不可（退会による user_id の NULL 化だけ許可）
create function poll_votes_forbid_change() returns trigger
language plpgsql
set search_path = public as $$
begin
  if new.poll_id <> old.poll_id or new.option_id <> old.option_id
     or (new.user_id is not null and new.user_id is distinct from old.user_id) then
    raise exception 'poll_votes cannot be changed' using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;
create trigger poll_votes_forbid_change before update on poll_votes
  for each row execute function poll_votes_forbid_change();

-- 選択肢ごとの得票数と割合（分母は「その他」を含む全投票数）。
-- 「市民の関心」の判定ルール本体は src/lib/citizen-interest.ts
create view poll_option_results with (security_invoker = true) as
select
  o.poll_id,
  o.id         as option_id,
  o.label,
  o.is_other,
  o.sort_order,
  count(v.id)  as votes,
  sum(count(v.id)) over (partition by o.poll_id) as total_votes,
  round(100.0 * count(v.id) / nullif(sum(count(v.id)) over (partition by o.poll_id), 0), 1) as percent
from poll_options o
left join poll_votes v on v.option_id = o.id
group by o.poll_id, o.id, o.label, o.is_other, o.sort_order;

-- -----------------------------------------------------------------------------
-- 課金
-- -----------------------------------------------------------------------------
-- 投稿の記録（追記のみ）。作品を削除しても月間投稿数は減らない
create table submissions (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references creators (id) on delete restrict,
  work_id      uuid references works (id) on delete restrict, -- 作品は物理削除しない（status = deleted）
  type         work_type not null,
  submitted_at timestamptz not null default now()
);
create index submissions_creator_month_idx on submissions (creator_id, submitted_at);
create trigger submissions_append_only before update or delete on submissions
  for each row execute function forbid_modification();

-- 月ごとの支払い。rule_id は src/lib/billing.ts の BillingRule.id（manga / illustration）
create table billing_payments (
  id                  uuid primary key default gen_random_uuid(),
  creator_id          uuid not null references creators (id) on delete restrict,
  month               char(7) not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), -- 日本時間の暦月
  rule_id             text not null,
  amount_yen          int not null check (amount_yen >= 0), -- 支払い時点の金額
  status              payment_status not null default 'pending',
  provider            text,
  provider_payment_id text,
  paid_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (status <> 'paid' or paid_at is not null),
  unique (provider, provider_payment_id)
);
-- 支払い済みは（クリエイター, 月, ルール）ごとに1件だけ。失敗・返金の記録は複数あってよい
create unique index billing_payments_paid_once_idx on billing_payments (creator_id, month, rule_id) where status = 'paid';
create index billing_payments_creator_month_idx on billing_payments (creator_id, month);
create trigger billing_payments_set_updated_at before update on billing_payments
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- 注目度（日次集計）
-- -----------------------------------------------------------------------------
create table issue_daily_metrics (
  issue_id uuid not null references issues (id) on delete cascade,
  date     date not null, -- 日本時間の日付
  views    int  not null default 0 check (views >= 0),
  posts    int  not null default 0 check (posts >= 0),
  comments int  not null default 0 check (comments >= 0),
  mentions int  not null default 0 check (mentions >= 0),
  primary key (issue_id, date)
);
create index issue_daily_metrics_date_idx on issue_daily_metrics (date);

-- -----------------------------------------------------------------------------
-- 掲載・ニュース
-- -----------------------------------------------------------------------------
create table features (
  id           uuid primary key default gen_random_uuid(),
  label        text   not null default '今週の特集',
  title_lines  text[] not null check (cardinality(title_lines) >= 1),
  lead         text   not null default '',
  category_ids text[] not null default '{}', -- 表示用のカテゴリID（categories.id）
  issue_id     uuid references issues (id) on delete set null,
  work_id      uuid references works (id) on delete set null,
  published_at timestamptz not null,
  ends_at      timestamptz,
  created_at   timestamptz not null default now(),
  check (ends_at is null or ends_at > published_at)
);
create index features_period_idx on features (published_at desc);

create table news_items (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  url          text check (url ~ '^https?://'),
  publisher    text,
  published_at timestamptz not null,
  issue_id     uuid references issues (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index news_items_issue_idx on news_items (issue_id, published_at desc);

create table news_item_works (
  news_id uuid not null references news_items (id) on delete cascade,
  work_id uuid not null references works (id) on delete cascade,
  primary key (news_id, work_id)
);

-- -----------------------------------------------------------------------------
-- 集計ビュー（保存せず計算する値）
-- -----------------------------------------------------------------------------
create view issue_work_counts with (security_invoker = true) as
select i.id as issue_id, count(w.id) filter (where w.status = 'published') as work_count
from issues i
left join works w on w.issue_id = i.id
group by i.id;

create view creator_stats with (security_invoker = true) as
select
  c.id as creator_id,
  count(w.id) filter (where w.status = 'published')                         as work_count,
  coalesce(sum(w.like_count) filter (where w.status = 'published'), 0)      as total_likes
from creators c
left join works w on w.creator_id = c.id
group by c.id;

-- -----------------------------------------------------------------------------
-- 行レベルセキュリティ
-- ブラウザから DB に直接アクセスさせず、サーバー（Server Actions）経由に限定する。
-- ポリシーを作らないので、anon / authenticated（公開キー）からは読み書きできない。
-- サーバーは service_role キー（環境変数 SUPABASE_SERVICE_ROLE_KEY。ブラウザに出さない）で接続する。
-- ビューは security_invoker なので、ビュー経由でも RLS を迂回できない。
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'site_counters', 'categories', 'issues', 'issue_relations', 'tags', 'issue_tags',
    'sources', 'issue_sources', 'users', 'creators', 'creator_permissions', 'creator_permission_events',
    'works', 'work_sources', 'likes', 'comments', 'follows',
    'polls', 'poll_options', 'poll_option_issues', 'poll_votes',
    'submissions', 'billing_payments', 'issue_daily_metrics',
    'features', 'news_items', 'news_item_works'
  ] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end;
$$;

