-- =============================================================================
-- 議論テーマの期間を3週間にする
-- 設計の説明: docs/debate.md 1章・6章
--
-- - 毎晩の schedule_next_poll() が候補から作るテーマを、明日 0:00 から3週間（21日目の 23:59 まで）にする。
--   受付中のテーマが明日も続くなら、これまでどおり何もしない（3週間の途中の夜は何もしない）。
-- - 候補がないときの延長は、これまでどおり1日ずつ（候補を足せば、翌日から新しいテーマに切り替わる）。
-- - 見出しの既定値を「今日の議論テーマ」から「議論テーマ」にする。
-- =============================================================================

alter table polls alter column title set default '議論テーマ';
alter table poll_candidates alter column title set default '議論テーマ';

create or replace function schedule_next_poll(source text default 'pg_cron')
returns table (result text, scheduled_poll_id uuid)
language plpgsql
security definer
set search_path = public as $$
declare
  tomorrow date := (now() at time zone 'Asia/Tokyo')::date + 1;
  t_start  timestamptz := tomorrow::timestamp at time zone 'Asia/Tokyo';
  t_end    timestamptz := (tomorrow + 1)::timestamp at time zone 'Asia/Tokyo';           -- 明日の終わり（延長はここまで）
  p_end    timestamptz := (tomorrow + 21)::timestamp at time zone 'Asia/Tokyo';          -- 候補から作るテーマの締め切り（3週間）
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

  -- 1. 明日も受け付けるテーマがすでにある（3週間のテーマの途中の日など）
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
    values (cand.title, cand.question, t_start, p_end, cand.created_by)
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
      'action', 'created', 'date', tomorrow::text, 'until', (tomorrow + 20)::text, 'question', cand.question,
      'remaining', (select count(*) from poll_candidates c where c.used_at is null)));
    return query select 'created'::text, new_id;
    return;
  end if;

  -- 3. 候補がない：受付中のテーマを明日の終わりまで延ばす（1日ずつ。候補を足せば翌日から新しいテーマになる）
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
comment on function schedule_next_poll(text) is '明日のテーマを用意する（受付中のテーマが明日も続けば何もしない。なければ候補から3週間のテーマを作り、候補もなければ受付中のテーマを1日延ばす）。毎晩 23:30 に pg_cron で実行';
