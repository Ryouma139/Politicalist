-- =============================================================================
-- ニュースの取り込みと運営の確認
-- 設計の説明: docs/news.md
--
-- - 取得元（報道機関の RSS）を news_feeds で管理する。運営画面で追加・停止できる。
-- - 外部の処理（毎朝の GitHub Actions など）が RSS を読み、ingest_news() で登録する。
--   ingest_news() は Supabase の API（/rest/v1/rpc/ingest_news）から、秘密キー（service_role）でだけ呼べる。
-- - 登録時に、見出しと概要に社会問題のタグが含まれるかで社会問題に結び付ける。どれにも当てはまらないニュースは登録しない。
--   概要は結び付けにだけ使い、保存しない（保存するのは見出し・リンク・発行元・日時だけ）。
-- - 登録したニュースは「確認待ち」。運営が表示を承認すると、その社会問題の作品ページなどに「関連ニュース」として出る。
-- =============================================================================

create type news_status as enum ('pending', 'approved', 'rejected');

create table news_feeds (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 1 and 50), -- 表示する発行元の名前（例：NHK 政治）
  publisher       text not null check (char_length(publisher) between 1 and 50), -- ニュースの発行元として保存する名前（例：NHK）
  url             text not null unique check (url ~ '^https?://'),
  active          boolean not null default true,
  last_fetched_at timestamptz,
  last_result     jsonb, -- 最後に取り込んだときの件数（登録・重複・該当なし・不正）
  created_at      timestamptz not null default now()
);
comment on table news_feeds is 'ニュースの取得元（RSS）。外部の取得処理は active のものだけを読む';

alter table news_items
  add column status           news_status not null default 'pending',
  add column feed_id          uuid references news_feeds (id) on delete set null,
  add column matched_keywords text[] not null default '{}', -- 社会問題に結び付けたときに一致したタグ
  add column fetched_at       timestamptz not null default now(),
  add column reviewed_by      uuid references users (id) on delete set null,
  add column reviewed_at      timestamptz;
comment on column news_items.status is 'pending: 確認待ち / approved: 表示する / rejected: 表示しない';

-- 今あるニュース（サンプル）は表示中にする
update news_items set status = 'approved';

-- 同じ記事を二重に登録しない
create unique index news_items_url_idx on news_items (url) where url is not null;
create index news_items_status_idx on news_items (status, published_at desc);
create index news_items_issue_status_idx on news_items (issue_id, status, published_at desc);

alter table news_feeds enable row level security;

-- 取得元の初期値（NHK のニュースの RSS）。社会問題に関係しそうなカテゴリだけ
insert into news_feeds (name, publisher, url) values
  ('NHK 政治',      'NHK', 'https://news.web.nhk/n-data/conf/na/rss/cat4.xml'),
  ('NHK 経済',      'NHK', 'https://news.web.nhk/n-data/conf/na/rss/cat5.xml'),
  ('NHK 社会',      'NHK', 'https://news.web.nhk/n-data/conf/na/rss/cat1.xml'),
  ('NHK 国際',      'NHK', 'https://news.web.nhk/n-data/conf/na/rss/cat6.xml'),
  ('NHK 科学・文化', 'NHK', 'https://news.web.nhk/n-data/conf/na/rss/cat3.xml')
on conflict (url) do nothing;

-- -----------------------------------------------------------------------------
-- ニュースの登録
--   items: [{ "title": "...", "url": "https://...", "published_at": "2026-12-13T05:02:27+09:00",
--             "description": "（結び付けにだけ使う。保存しない）", "publisher": "（省略時は取得元の publisher）" }, ...]
--   feed_url: 取得元の URL（news_feeds.url）。取得元の最終取得日時と件数を記録する
-- 戻り値: 登録した件数、すでにある件数（同じ URL）、社会問題に当てはまらなかった件数、不正な件数
-- -----------------------------------------------------------------------------
create function ingest_news(items jsonb, feed_url text default null)
returns table (inserted int, duplicates int, unmatched int, invalid int)
language plpgsql
security definer
set search_path = public as $$
declare
  it        jsonb;
  t         text;
  u         text;
  hay       text;
  pub       timestamptz;
  feed      news_feeds%rowtype;
  best      uuid;
  kws       text[];
  n_ins     int := 0;
  n_dup     int := 0;
  n_unm     int := 0;
  n_bad     int := 0;
  n_rows    int;
begin
  if jsonb_typeof(items) <> 'array' then
    raise exception 'items must be a JSON array' using errcode = 'invalid_parameter_value';
  end if;
  if feed_url is not null then
    select * into feed from news_feeds where url = feed_url;
  end if;

  for it in select value from jsonb_array_elements(items) loop
    t := nullif(trim(it ->> 'title'), '');
    u := nullif(trim(it ->> 'url'), '');
    if t is null or u is null or u !~ '^https?://' then
      n_bad := n_bad + 1;
      continue;
    end if;
    if exists (select 1 from news_items where url = u) then
      n_dup := n_dup + 1;
      continue;
    end if;

    -- 日時が読めないときは、取り込んだ日時にする
    begin
      pub := coalesce((it ->> 'published_at')::timestamptz, now());
    exception when others then
      pub := now();
    end;

    -- 見出しと概要に、社会問題のタグがいくつ含まれるか。いちばん多い社会問題に結び付ける
    hay := t || ' ' || coalesce(it ->> 'description', '');
    best := null;
    select i.id, array_agg(tg.name order by tg.name)
      into best, kws
    from issues i
    join issue_tags itg on itg.issue_id = i.id
    join tags tg on tg.id = itg.tag_id
    where i.status = 'published' and strpos(hay, tg.name) > 0
    group by i.id, i.updated_at
    order by count(*) desc, i.updated_at desc
    limit 1;

    if best is null then
      n_unm := n_unm + 1;
      continue;
    end if;

    insert into news_items (title, url, publisher, published_at, issue_id, status, feed_id, matched_keywords)
    values (left(t, 300), u, coalesce(nullif(it ->> 'publisher', ''), feed.publisher), pub, best, 'pending', feed.id, kws)
    on conflict do nothing;
    get diagnostics n_rows = row_count;
    if n_rows = 1 then n_ins := n_ins + 1; else n_dup := n_dup + 1; end if;
  end loop;

  if feed.id is not null then
    update news_feeds
    set last_fetched_at = now(),
        last_result = jsonb_build_object('inserted', n_ins, 'duplicates', n_dup, 'unmatched', n_unm, 'invalid', n_bad)
    where id = feed.id;
  end if;

  return query select n_ins, n_dup, n_unm, n_bad;
end;
$$;
comment on function ingest_news(jsonb, text) is 'ニュースを登録する。社会問題のタグで結び付け、当てはまらないものは登録しない。service_role だけが実行できる';

-- 公開キー（anon）やログインユーザーの API からは実行させない。秘密キー（service_role）だけ
-- 削除済みの完全削除の関数も同じ扱いにする（どちらも Supabase の API に公開される public スキーマにあるため）
do $$
begin
  revoke execute on function ingest_news(jsonb, text) from public;
  revoke execute on function purge_deleted_content(interval) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function ingest_news(jsonb, text) from anon, authenticated;
    revoke execute on function purge_deleted_content(interval) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function ingest_news(jsonb, text) to service_role;
  end if;
end;
$$;
