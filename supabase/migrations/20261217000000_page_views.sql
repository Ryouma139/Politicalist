-- =============================================================================
-- 閲覧数（作品・社会問題）
-- 設計の説明: docs/trends.md 2章（閲覧数の定義）、docs/database.md
--
-- - 作品の閲覧数は work_daily_views（作品ごと・日ごと）に数える。
-- - 社会問題の閲覧数は、今ある issue_daily_metrics.views（社会問題ごと・日ごと）に数える。
--   社会問題ページの閲覧に加えて、その社会問題の作品ページの閲覧も数える（注目度の「閲覧数」の定義）。
-- - 累計は日ごとの行を足して出す。works・issues に累計の列を持たせないのは、更新のたびに updated_at
--   （社会問題の「新着順」などに使う）が変わってしまうため。
-- - 日付は日本時間で区切る。注目度は「昨日までの30日」で計算するので、今日の閲覧は明日から注目度に入る。
-- - 同じ人の短時間の読み込み直しやボットの除外は、アプリ側（/api/views）で行う。
-- =============================================================================

create table work_daily_views (
  work_id uuid not null references works (id) on delete cascade,
  date    date not null, -- 日本時間の日付
  views   int  not null default 0 check (views >= 0),
  primary key (work_id, date)
);
comment on table work_daily_views is '作品ページの閲覧数（作品ごと・日本時間の日ごと）。record_page_view() で数える';
create index work_daily_views_date_idx on work_daily_views (date);

alter table work_daily_views enable row level security;

-- 閲覧を1回数える。kind は 'work' か 'issue'。公開中のものだけを数え、数えたら true を返す
create function record_page_view(kind text, target uuid) returns boolean
language plpgsql
security definer
set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  issue uuid;
begin
  if kind = 'work' then
    select w.issue_id into issue from works w where w.id = target and w.status = 'published';
    if issue is null then
      return false;
    end if;
    insert into work_daily_views (work_id, date, views) values (target, today, 1)
    on conflict (work_id, date) do update set views = work_daily_views.views + 1;
  elsif kind = 'issue' then
    select i.id into issue from issues i where i.id = target and i.status = 'published';
    if issue is null then
      return false;
    end if;
  else
    raise exception 'kind must be work or issue' using errcode = 'invalid_parameter_value';
  end if;

  -- 社会問題の閲覧数（社会問題ページ＋その社会問題の作品ページ）
  insert into issue_daily_metrics (issue_id, date, views) values (issue, today, 1)
  on conflict (issue_id, date) do update set views = issue_daily_metrics.views + 1;
  return true;
end;
$$;
comment on function record_page_view(text, uuid) is '作品・社会問題のページの閲覧を1回数える（アプリのサーバーから呼ぶ）';

-- Supabase の API（公開キー・ログインユーザー）からは呼ばせない。閲覧数を水増しされないようにするため
do $$
begin
  revoke execute on function record_page_view(text, uuid) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function record_page_view(text, uuid) from anon, authenticated;
  end if;
end;
$$;
