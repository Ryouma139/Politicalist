-- =============================================================================
-- ニュースの削除（「表示しない」にしたものだけ）と、2週間後の完全削除
-- 設計の説明: docs/news.md 3章
--
-- - ニュースの状態に「削除済み（deleted）」を加える。削除できるのは「表示しない（rejected）」のものだけで、
--   削除済みからは「表示しない」に戻せる（この決まりはアプリの repository で守る）。
-- - 削除した日時を deleted_at に入れる（作品・コメントと同じトリガー set_deleted_at）。
-- - 毎日 3:15 の purge_deleted_content() が、削除から2週間たったニュースを完全に消す。消した件数も記録する。
-- - 削除済みのあいだは URL が残るので、毎朝の取り込みで同じニュースが「確認待ち」に戻ってくることはない。
--   完全に消した後に、取得元の RSS にまだ同じ記事があれば、もう一度「確認待ち」に入る。
-- =============================================================================

alter type news_status add value if not exists 'deleted';

alter table news_items add column deleted_at timestamptz;
comment on column news_items.deleted_at is '削除済みにした日時。ここから2週間たつと purge_deleted_content() で完全に消える';
create trigger news_items_set_deleted_at before insert or update of status on news_items
  for each row execute function set_deleted_at();

-- 完全削除にニュースを加える（中身は 20261219000000_system_events.sql と同じ。最後にニュースを消す）
create or replace function purge_deleted_content(retention interval default interval '30 days', source text default 'pg_cron')
returns table (works_purged int, comments_purged int, sources_purged int)
language plpgsql
set search_path = public as $$
declare
  w int;
  c int;
  s int;
  n int;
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
  -- 削除済みのニュース（削除から2週間。作品・コメントより短い）
  delete from news_items where status = 'deleted' and deleted_at < now() - interval '14 days';
  get diagnostics n = row_count;

  -- 自動処理の記録（消したものが0件の日も残す。毎日動いていることが分かるように）
  insert into system_events (kind, status, source, summary)
  values ('purge', 'success', source, jsonb_build_object('works', w, 'comments', c, 'sources', s, 'news', n));

  return query select w, c, s;
end;
$$;
comment on function purge_deleted_content(interval, text) is '削除済みの作品・コメント（削除から retention、既定30日）とニュース（2週間）を完全に消し、system_events に記録する。毎日 pg_cron で実行';
