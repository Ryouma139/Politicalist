-- =============================================================================
-- 訂正・削除依頼（/corrections のフォームから受け付け、運営画面 /admin/reports で対応する）
-- 設計の説明: docs/moderation.md の「訂正・削除依頼」
--
-- - どの作品・どのクリエイターについての依頼かを work_id・creator_id で持つ。作品の依頼なら、その作品の
--   クリエイターも入れる。対象が後で完全に消えても何の依頼だったか分かるよう、依頼した時点の名前を target_label に残す。
-- - 依頼の文（body）は 10〜2000 文字。ログインしていない人は連絡先のメールアドレスが必須（アプリで確かめる）。
-- - 運営は「対応済み」「対応しない」にし、メモ（admin_note。依頼した人には出さない）を残せる。
-- - 依頼の記録は消さない（作品やクリエイターが消えても、結び付きだけ外れる）。
-- =============================================================================

create type report_status as enum ('open', 'resolved', 'dismissed');

create table reports (
  id               uuid primary key default gen_random_uuid(),
  category         text not null check (category in ('correction', 'rights', 'defamation', 'other')),
  work_id          uuid references works (id) on delete set null,
  creator_id       uuid references creators (id) on delete set null,
  target_label     text check (char_length(target_label) <= 200), -- 依頼した時点の作品タイトル・クリエイター名
  target_url       text check (char_length(target_url) <= 500),
  body             text not null check (char_length(body) between 10 and 2000),
  reporter_user_id uuid references users (id) on delete set null,
  contact_email    text check (char_length(contact_email) <= 254),
  status           report_status not null default 'open',
  admin_note       text check (char_length(admin_note) <= 1000),
  handled_by       uuid references users (id) on delete set null,
  handled_at       timestamptz,
  created_at       timestamptz not null default now()
);
comment on table reports is '訂正・削除依頼。どの作品・クリエイターについてか、依頼の文、連絡先、運営の対応を持つ';
create index reports_status_created_idx on reports (status, created_at);
create index reports_work_idx on reports (work_id);
create index reports_creator_idx on reports (creator_id);
alter table reports enable row level security;
