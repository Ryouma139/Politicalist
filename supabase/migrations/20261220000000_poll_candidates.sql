-- =============================================================================
-- 議論テーマの候補と、毎日の自動準備
-- 設計の説明: docs/debate.md 6章
--
-- - 運営が「テーマの候補」（問い・選択肢・結び付ける社会問題）を poll_candidates に貯めておく。
-- - 毎晩 23:30（日本時間）に schedule_next_poll() が動き、翌日のテーマを用意する:
--     1. 翌日のテーマがすでにある（運営が日付を決めて作った、など） → 何もしない
--     2. 使っていない候補がある → いちばん上の候補から、翌日 0:00〜23:59 のテーマを作る。候補は使用済みにする
--     3. 候補がない → 受付中のテーマの締め切りを1日延ばす（同じテーマを翌日も受け付ける）
--     4. 候補も受付中のテーマもない → 何もできない。失敗として記録する
--   結果は system_events（kind = poll_schedule）に残し、運営画面の「最近の操作」に出す。
-- - 運営画面の「今すぐ準備する」からも同じ関数を呼べる（source = 'admin'）。
-- =============================================================================

create table poll_candidates (
  id            uuid primary key default gen_random_uuid(),
  title         text not null default '今日の議論テーマ' check (char_length(title) between 1 and 50),
  question      text not null check (char_length(question) between 1 and 200),
  -- その他以外の選択肢: [{ "label": "社会保険料", "issueIds": ["<issues.id>"] }, ...]（2〜6個）
  options       jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  include_other boolean not null default true,
  sort_order    int not null default 0, -- 小さいものから使う
  used_at       timestamptz, -- テーマにした日時（NULL は未使用）
  used_poll_id  uuid references polls (id) on delete set null,
  created_by    uuid references users (id) on delete set null,
  created_at    timestamptz not null default now()
);
comment on table poll_candidates is '議論テーマの候補。毎晩 schedule_next_poll() が、翌日のテーマがなければ上から1件ずつテーマにする';
create index poll_candidates_unused_idx on poll_candidates (sort_order, created_at) where used_at is null;
alter table poll_candidates enable row level security;

-- 自動処理の記録に「議論テーマの準備」を加える
alter table system_events drop constraint system_events_kind_check;
alter table system_events add constraint system_events_kind_check check (kind in ('purge', 'news_ingest', 'poll_schedule'));

create function schedule_next_poll(source text default 'pg_cron')
returns table (result text, scheduled_poll_id uuid)
language plpgsql
security definer
set search_path = public as $$
declare
  tomorrow date := (now() at time zone 'Asia/Tokyo')::date + 1;
  t_start  timestamptz := tomorrow::timestamp at time zone 'Asia/Tokyo';
  t_end    timestamptz := (tomorrow + 1)::timestamp at time zone 'Asia/Tokyo';
  cand     poll_candidates%rowtype;
  cur      polls%rowtype;
  new_id   uuid;
  opt      jsonb;
  opt_id   uuid;
  n        int := 0;
  iss      text;
begin
  -- 運営が同時に手でテーマを作っても、期間が重ならないようにする（createPoll と同じロック）
  lock table polls in share row exclusive mode;

  -- 1. 翌日のテーマがすでにある
  select * into cur from polls p where p.starts_at < t_end and t_start < p.ends_at order by p.starts_at limit 1;
  if found then
    insert into system_events (kind, status, source, summary)
    values ('poll_schedule', 'success', source, jsonb_build_object('action', 'exists', 'date', tomorrow::text, 'question', cur.question));
    return query select 'exists'::text, cur.id;
    return;
  end if;

  -- 2. 使っていない候補から作る
  select * into cand from poll_candidates c where c.used_at is null order by c.sort_order, c.created_at limit 1 for update;
  if found then
    insert into polls (title, question, starts_at, ends_at, created_by)
    values (cand.title, cand.question, t_start, t_end, cand.created_by)
    returning id into new_id;
    for opt in select value from jsonb_array_elements(cand.options) loop
      insert into poll_options (poll_id, label, is_other, sort_order)
      values (new_id, left(opt ->> 'label', 50), false, n)
      returning id into opt_id;
      for iss in select jsonb_array_elements_text(coalesce(opt -> 'issueIds', '[]'::jsonb)) loop
        -- 候補を作った後に消された社会問題は飛ばす
        insert into poll_option_issues (option_id, issue_id)
        select opt_id, i.id from issues i where i.id::text = iss
        on conflict do nothing;
      end loop;
      n := n + 1;
    end loop;
    if cand.include_other then
      insert into poll_options (poll_id, label, is_other, sort_order) values (new_id, 'その他', true, n);
    end if;
    update poll_candidates set used_at = now(), used_poll_id = new_id where id = cand.id;

    insert into system_events (kind, status, source, summary)
    values ('poll_schedule', 'success', source, jsonb_build_object(
      'action', 'created', 'date', tomorrow::text, 'question', cand.question,
      'remaining', (select count(*) from poll_candidates c where c.used_at is null)));
    return query select 'created'::text, new_id;
    return;
  end if;

  -- 3. 候補がない：受付中のテーマを翌日の終わりまで延ばす
  select * into cur from polls p where p.starts_at <= now() and now() < p.ends_at order by p.ends_at desc limit 1;
  if found then
    update polls set ends_at = t_end where id = cur.id;
    insert into system_events (kind, status, source, summary)
    values ('poll_schedule', 'success', source, jsonb_build_object('action', 'extended', 'date', tomorrow::text, 'question', cur.question));
    return query select 'extended'::text, cur.id;
    return;
  end if;

  -- 4. 候補も受付中のテーマもない
  insert into system_events (kind, status, source, summary, message)
  values ('poll_schedule', 'failure', source, jsonb_build_object('action', 'none', 'date', tomorrow::text),
          '候補がなく、延ばせる受付中のテーマもないため、翌日のテーマを用意できませんでした');
  return query select 'none'::text, null::uuid;
end;
$$;
comment on function schedule_next_poll(text) is '翌日の議論テーマを用意する（候補から作る、なければ受付中のテーマを延ばす）。毎晩 23:30 に pg_cron で実行';

do $$
begin
  revoke execute on function schedule_next_poll(text) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function schedule_next_poll(text) from anon, authenticated;
  end if;
end;
$$;

-- 毎晩 23:30（日本時間）= 14:30（UTC）。pg_cron がない環境（手元の検証用 DB など）では予約しない
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('schedule-next-poll', '30 14 * * *', 'select public.schedule_next_poll()');
  else
    raise notice 'pg_cron がないため、議論テーマの自動準備の予約はしていません（schedule_next_poll() を手で実行してください）';
  end if;
end;
$$;
