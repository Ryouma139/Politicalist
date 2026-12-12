-- =============================================================================
-- 削除済みの作品・コメントを、削除から30日たったら DB から完全に消す
-- 設計の説明: docs/moderation.md 3章、docs/batch-jobs.md の B8
--
-- - works・comments に deleted_at（削除した日時）を追加する。状態を「削除済み」にしたときにトリガーで入れ、
--   元に戻したら消す。アプリ側で入れ忘れることがないように DB で管理する。
-- - purge_deleted_content() が、deleted_at から30日たったものを物理削除する。pg_cron で毎日 3:15（日本時間）に動かす。
--   作品を消すと、その作品のいいね・コメント・出典の結び付き・ニュースの結び付きも一緒に消える（on delete cascade）。
-- - 投稿の記録（submissions）は課金判定の月間投稿数に使うので消さない。作品との結び付き（work_id）だけを外す。
--   そのため、追記のみのトリガーを「work_id を NULL にする更新だけは許す」ものに置き換える。
-- - 操作の記録（moderation_actions）は消さない。対象が消えても何の操作だったか分かるように、対象の名前を残す。
-- =============================================================================

-- 1. 削除した日時
alter table works    add column deleted_at timestamptz;
alter table comments add column deleted_at timestamptz;
comment on column works.deleted_at    is '削除済みにした日時。ここから30日たつと purge_deleted_content() で完全に消える';
comment on column comments.deleted_at is '削除済みにした日時。ここから30日たつと purge_deleted_content() で完全に消える';

-- 今ある削除済みのものは、操作の記録の削除日時を使う（記録がなければ今を削除日時とする）
update works w set deleted_at = coalesce(
  (select max(m.created_at) from moderation_actions m where m.target_type = 'work' and m.target_id = w.id and m.action = 'delete'),
  now())
where w.status = 'deleted';
update comments c set deleted_at = coalesce(
  (select max(m.created_at) from moderation_actions m where m.target_type = 'comment' and m.target_id = c.id and m.action = 'delete'),
  now())
where c.status = 'deleted';

create function set_deleted_at() returns trigger
language plpgsql
set search_path = public as $$
begin
  if new.status::text = 'deleted' then
    if tg_op = 'INSERT' or old.status::text <> 'deleted' then
      new.deleted_at := now();
    end if;
  else
    new.deleted_at := null;
  end if;
  return new;
end;
$$;
create trigger works_set_deleted_at before insert or update of status on works
  for each row execute function set_deleted_at();
create trigger comments_set_deleted_at before insert or update of status on comments
  for each row execute function set_deleted_at();

-- 削除から30日たったものを探すため
create index works_deleted_at_idx    on works (deleted_at)    where deleted_at is not null;
create index comments_deleted_at_idx on comments (deleted_at) where deleted_at is not null;

-- 2. 投稿の記録：作品が消えたら結び付きだけを外す
alter table submissions drop constraint submissions_work_id_fkey;
alter table submissions add constraint submissions_work_id_fkey
  foreign key (work_id) references works (id) on delete set null;

create function submissions_forbid_change() returns trigger
language plpgsql
set search_path = public as $$
begin
  -- 作品の完全削除で work_id が NULL になる更新だけを許す。件数・種類・日時は変えさせない
  if tg_op = 'UPDATE'
     and new.work_id is null and old.work_id is not null
     and new.id = old.id and new.creator_id = old.creator_id
     and new.type = old.type and new.submitted_at = old.submitted_at then
    return new;
  end if;
  raise exception 'submissions is append-only (% is not allowed)', tg_op using errcode = 'restrict_violation';
end;
$$;
drop trigger submissions_append_only on submissions;
create trigger submissions_append_only before update or delete on submissions
  for each row execute function submissions_forbid_change();

-- 3. 操作の記録に対象の名前を残す（作品のタイトル、またはコメントの本文の先頭）
alter table moderation_actions add column target_label text;
comment on column moderation_actions.target_label is '操作した時点の対象の名前。対象が完全に消えても記録として読めるようにする';
alter table moderation_actions disable trigger moderation_actions_append_only;
update moderation_actions m set target_label = coalesce(
  (select w.title from works w where m.target_type = 'work' and w.id = m.target_id),
  (select left(c.body, 40) from comments c where m.target_type = 'comment' and c.id = m.target_id));
alter table moderation_actions enable trigger moderation_actions_append_only;

-- 4. 完全削除
create function purge_deleted_content(retention interval default interval '30 days')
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
  return query select w, c, s;
end;
$$;
comment on function purge_deleted_content(interval) is '削除済みの作品・コメントのうち、削除から retention（既定30日）たったものを完全に消す。毎日 pg_cron で実行';

-- 5. 毎日 3:15（日本時間）= 18:15（UTC）に実行する。pg_cron がない環境（手元の検証用 DB など）では予約しない
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-deleted-content', '15 18 * * *', 'select public.purge_deleted_content()');
  else
    raise notice 'pg_cron がないため、自動削除の予約はしていません（purge_deleted_content() を手で実行してください）';
  end if;
end;
$$;
