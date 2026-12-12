-- =============================================================================
-- 投稿の審査（承認待ち）と運営の操作履歴
-- 設計の説明: docs/moderation.md
--
-- - 作品の状態に「承認待ち（pending）」と「差し戻し（rejected）」を追加する。
--   新しい投稿はすべて承認待ちで保存し、運営が承認すると公開（published）になる。
--   列の既定値は published のまま（アプリが投稿時に pending を明示して保存する）。
--   追加した値は、このマイグレーションと同じトランザクションの中では使えないため。
-- - 差し戻し・非公開の理由を works.moderation_note に保存する（クリエイター本人に表示する）。
-- - 作品・コメントへの運営の操作を moderation_actions に記録する（追記のみ）。
-- =============================================================================

alter type work_status add value if not exists 'pending' before 'published';
alter type work_status add value if not exists 'rejected' after 'hidden';

alter table works add column moderation_note text check (char_length(moderation_note) <= 500);
comment on column works.moderation_note is '差し戻し・非公開の理由。クリエイター本人に表示する。公開に戻すと消す';

-- 管理画面の一覧（状態ごと・投稿順）
create index works_status_created_idx on works (status, created_at);
create index comments_status_created_idx on comments (status, created_at desc);

create type moderation_target as enum ('work', 'comment');

create table moderation_actions (
  id            uuid primary key default gen_random_uuid(),
  target_type   moderation_target not null,
  target_id     uuid not null, -- works.id または comments.id（対象を消しても履歴は残すため外部キーにしない）
  action        text not null check (action in ('approve', 'reject', 'hide', 'restore', 'delete', 'pick', 'unpick')),
  from_status   text,
  to_status     text,
  reason        text check (char_length(reason) <= 500),
  actor_user_id uuid references users (id) on delete restrict, -- 履歴を残すため、操作者の退会は運営が個別に対応
  created_at    timestamptz not null default now()
);
comment on table moderation_actions is '作品・コメントへの運営の操作履歴（追記のみ）';
create index moderation_actions_target_idx on moderation_actions (target_type, target_id, created_at desc);
create index moderation_actions_created_idx on moderation_actions (created_at desc);
create trigger moderation_actions_append_only before update or delete on moderation_actions
  for each row execute function forbid_modification();

alter table moderation_actions enable row level security;
