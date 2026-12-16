-- =============================================================================
-- クリエイター登録の申請と運営の承認
-- 設計の説明: docs/access-and-billing.md 5章、docs/database.md 3.5
--
-- - 一般ユーザーが、クリエイター名・頭文字・紹介文と、同意事項（作成権限の再確認と同じ項目）を送って申請する。
-- - 運営が承認すると、同じトランザクションで users.role を creator にし、creators・creator_permissions を作り、
--   creator_permission_events に「登録（register）」を残す（アプリの postgres-repository.ts で行う）。
-- - 却下するときは理由を残す（申請した本人に表示する）。却下された人は、内容を直してもう一度申請できる。
-- - 審査中の申請は1人1件まで。
-- =============================================================================

create type creator_application_status as enum ('pending', 'approved', 'rejected');

-- 作成権限の操作履歴に「登録（申請の承認で作成権限が付いた）」を加える。
-- 追加した値は、このマイグレーションと同じトランザクションの中では使えないため、使うのはアプリの承認時だけ
alter type permission_action add value if not exists 'register' before 'reconfirm';

create table creator_applications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 50),
  initial     text not null check (char_length(initial) = 1),
  bio         text not null default '' check (char_length(bio) <= 300),
  checklist   jsonb not null, -- 申請時に同意した項目（REVIEW_CHECKLIST の id）
  status      creator_application_status not null default 'pending',
  review_note text check (char_length(review_note) <= 500), -- 却下の理由。申請した本人に表示する
  reviewed_by uuid references users (id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);
comment on table creator_applications is 'クリエイター登録の申請。運営が承認すると creators が作られる';

-- 審査中の申請は1人1件まで
create unique index creator_applications_one_pending_idx on creator_applications (user_id) where status = 'pending';
-- 運営画面の一覧（状態ごと・申請順）と、本人の最新の申請
create index creator_applications_status_idx on creator_applications (status, created_at);
create index creator_applications_user_idx on creator_applications (user_id, created_at desc);

alter table creator_applications enable row level security;
