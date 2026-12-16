-- =============================================================================
-- 自動処理の記録（運営画面の「最近の操作」に出す）
-- 設計の説明: docs/moderation.md の「最近の操作」
--
-- - DB の関数やバッチが動いた結果を system_events に残す（追記のみ）。運営の操作の記録（moderation_actions）と
--   日時順に並べて、運営画面の概要に出す。
-- - 記録するのは、運営が知っておくべき処理だけ:
--     purge     削除済みの作品・コメントの完全削除（purge_deleted_content。毎日 3:15 に pg_cron で実行）
--     news_ingest ニュースの取り込み（ingest_news。毎朝 6:00 の GitHub Actions と、運営画面の「今すぐ取得」）
--   いいね数・コメント数の更新や閲覧数の加算のように、操作のたびに動く処理は記録しない（数が多すぎるため）。
-- - 関数がエラーで止まったときは、その中で書いた記録も取り消される。そのため失敗は別の方法で残す:
--     pg_cron の失敗          … pg_cron の実行履歴（cron.job_run_details）をアプリが読む
--     RSS が読めなかったなど … 取得する側（scripts/fetch-news.ts など）が record_system_event() で書く
-- - source は誰が動かしたか: pg_cron / github_actions / admin（運営画面）/ manual（手で実行）/ api
-- =============================================================================

create table system_events (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('purge', 'news_ingest')),
  status     text not null default 'success' check (status in ('success', 'failure')),
  source     text check (char_length(source) <= 30),
  summary    jsonb not null default '{}', -- 件数など
  message    text check (char_length(message) <= 1000), -- 失敗の理由など
  created_at timestamptz not null default now()
);
comment on table system_events is '自動処理（完全削除・ニュースの取り込み）の記録（追記のみ）。運営画面の「最近の操作」に出す';
create index system_events_created_idx on system_events (created_at desc);
create trigger system_events_append_only before update or delete on system_events
  for each row execute function forbid_modification();
alter table system_events enable row level security;

-- 失敗など、関数の外で起きたことを記録する（取得する側から呼ぶ）
create function record_system_event(kind text, status text, source text, summary jsonb default '{}', message text default null)
returns void
language sql
security definer
set search_path = public as $$
  insert into system_events (kind, status, source, summary, message)
  values (kind, status, left(source, 30), coalesce(summary, '{}'), left(message, 1000));
$$;
comment on function record_system_event(text, text, text, jsonb, text) is '自動処理の記録を1行書く。service_role だけが実行できる';

-- -----------------------------------------------------------------------------
-- 完全削除：最後に記録を書く。誰が動かしたかを source で受け取る（pg_cron の予約はそのまま使える）
-- -----------------------------------------------------------------------------
drop function purge_deleted_content(interval);
create function purge_deleted_content(retention interval default interval '30 days', source text default 'pg_cron')
returns table (works_purged int, comments_purged int, sources_purged int)
language plpgsql
set search_path = public as $$
declare
  w int;
  c int;
  s int;
begin
  -- コメントだけが削除済みのもの（作品は残る）
  delete from comments where status = 'deleted' and deleted_at < now() - retention;
  get diagnostics c = row_count;
  -- 作品（いいね・コメント・出典の結び付きなどは一緒に消える。投稿の記録は結び付きだけ外れる）
  delete from works where status = 'deleted' and deleted_at < now() - retention;
  get diagnostics w = row_count;
  -- どこからも使われなくなった出典
  delete from sources src
  where not exists (select 1 from work_sources ws where ws.source_id = src.id)
    and not exists (select 1 from issue_sources iss where iss.source_id = src.id);
  get diagnostics s = row_count;

  -- 自動処理の記録（消したものが0件の日も残す。毎日動いていることが分かるように）
  insert into system_events (kind, status, source, summary)
  values ('purge', 'success', source, jsonb_build_object('works', w, 'comments', c, 'sources', s));

  return query select w, c, s;
end;
$$;
comment on function purge_deleted_content(interval, text) is '削除済みの作品・コメントのうち、削除から retention（既定30日）たったものを完全に消し、system_events に記録する。毎日 pg_cron で実行';

-- -----------------------------------------------------------------------------
-- ニュースの登録：最後に記録を書く（取得元1件ごとに1行）。中身は 20261216000000_news.sql と同じ
-- -----------------------------------------------------------------------------
drop function ingest_news(jsonb, text);
create function ingest_news(items jsonb, feed_url text default null, source text default 'api')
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

  -- 自動処理の記録（運営画面の「最近の操作」に出す）
  insert into system_events (kind, status, source, summary)
  values ('news_ingest', 'success', source,
          jsonb_build_object('feed', coalesce(feed.name, feed_url), 'inserted', n_ins, 'duplicates', n_dup, 'unmatched', n_unm, 'invalid', n_bad));

  return query select n_ins, n_dup, n_unm, n_bad;
end;
$$;
comment on function ingest_news(jsonb, text, text) is 'ニュースを登録する。社会問題のタグで結び付け、当てはまらないものは登録しない。system_events に記録する。service_role だけが実行できる';

-- 公開キー（anon）やログインユーザーの API からは実行させない。秘密キー（service_role）だけ
do $$
begin
  revoke execute on function record_system_event(text, text, text, jsonb, text) from public;
  revoke execute on function purge_deleted_content(interval, text) from public;
  revoke execute on function ingest_news(jsonb, text, text) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function record_system_event(text, text, text, jsonb, text) from anon, authenticated;
    revoke execute on function purge_deleted_content(interval, text) from anon, authenticated;
    revoke execute on function ingest_news(jsonb, text, text) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function record_system_event(text, text, text, jsonb, text) to service_role;
    grant execute on function ingest_news(jsonb, text, text) to service_role;
  end if;
end;
$$;
