# データベース設計（案）

今はメモリ上のモックデータで動いている「風刺の広場」を DB に移すための設計です。**DB は Supabase に決定**しました。このドキュメントでは、どの DB を使うか、必要なテーブルと項目、保存する値と計算で出す値の区別、移行の手順、決めていただきたいことをまとめます。

- 今のデータの形: [src/lib/types.ts](../src/lib/types.ts)
- アプリが使うデータ操作の一覧: [src/lib/repository/types.ts](../src/lib/repository/types.ts)（この `Repository` を DB 版で実装すれば、画面側は変えずに差し替えられる）
- 今のサンプルデータ: [src/lib/repository/mock-data.ts](../src/lib/repository/mock-data.ts)

## 0. SQL ファイルと適用方法

| ファイル | 内容 |
| --- | --- |
| [supabase/migrations/20261213000000_initial_schema.sql](../supabase/migrations/20261213000000_initial_schema.sql) | テーブル・制約・インデックス・トリガー・ビュー・RLS をすべて作る |
| [supabase/migrations/20261214000000_moderation.sql](../supabase/migrations/20261214000000_moderation.sql) | 投稿の審査（承認待ち・差し戻し）と運営の操作履歴（[moderation.md](moderation.md)） |
| [supabase/migrations/20261215000000_purge_deleted.sql](../supabase/migrations/20261215000000_purge_deleted.sql) | 削除済みの作品・コメントを30日後に完全に消す（`purge_deleted_content()`、pg_cron） |
| [supabase/migrations/20261216000000_news.sql](../supabase/migrations/20261216000000_news.sql) | ニュースの取り込み（`news_feeds`、`news_items` の列の追加、`ingest_news()`。[news.md](news.md)） |
| [supabase/migrations/20261217000000_page_views.sql](../supabase/migrations/20261217000000_page_views.sql) | 閲覧数（`work_daily_views`、`record_page_view()`。[3.9章](#39-注目度)） |
| [supabase/migrations/20261218000000_creator_applications.sql](../supabase/migrations/20261218000000_creator_applications.sql) | クリエイター登録の申請（`creator_applications`、作成権限の操作に `register` を追加。[3.5章](#35-作成権限)） |
| [supabase/migrations/20261219000000_system_events.sql](../supabase/migrations/20261219000000_system_events.sql) | 自動処理の記録（`system_events`、`record_system_event()`。完全削除とニュースの取り込みの関数が記録を書くように置き換える。[3.11章](#311-サイト全体)） |
| [supabase/migrations/20261220000000_poll_candidates.sql](../supabase/migrations/20261220000000_poll_candidates.sql) | 議論テーマの候補（`poll_candidates`）と、毎晩の自動準備（`schedule_next_poll()`、pg_cron の `schedule-next-poll`）。[debate.md](debate.md) 6章 |
| [supabase/migrations/20261221000000_poll_three_weeks.sql](../supabase/migrations/20261221000000_poll_three_weeks.sql) | 議論テーマの期間を3週間にする（`schedule_next_poll()` の置き換え、見出しの既定値を「議論テーマ」に） |
| [supabase/migrations/20261222000000_news_delete.sql](../supabase/migrations/20261222000000_news_delete.sql) | ニュースの削除（状態に「削除済み」、`deleted_at`）と、完全削除の関数にニュース（2週間）を加える |
| [supabase/migrations/20261223000000_reports.sql](../supabase/migrations/20261223000000_reports.sql) | 訂正・削除依頼（`reports`。どの作品・クリエイターについてか、依頼の文、連絡先、運営の対応） |
| [supabase/seed.sql](../supabase/seed.sql) | 基本データ（カテゴリ9件、いいねの累計の初期値） |
| [.env.example](../.env.example) | アプリから Supabase に接続するための環境変数の雛形 |

### 適用方法（どちらか）

**A. ダッシュボードで実行する（簡単）**

1. Supabase ダッシュボードの **SQL Editor** を開く。
2. `supabase/migrations/` の SQL を、ファイル名の古い順に1つずつ貼り付けて実行する（`initial_schema` から順に）。
3. 続けて `seed.sql` を貼り付けて実行する。 

**B. Supabase CLI を使う（変更履歴を管理できる）**

```bash
npx supabase login
npx supabase init                              # supabase/config.toml を作る（既存の migrations はそのまま）
npx supabase link --project-ref <プロジェクトID>
npx supabase db push                           # マイグレーションを適用
```

`seed.sql` は、ローカルの `npx supabase db reset` では自動で実行されます。リモートには SQL Editor で一度実行してください。

### アプリを DB につなぐ

1. `.env.example` を `.env.local` にコピーし、次の値を入れる。
   - `DATA_SOURCE=postgres`
   - `DATABASE_URL`：ダッシュボードの **Connect** →「Session pooler」の接続文字列（ポート 5432）。`[YOUR-PASSWORD]` は角かっこごと DB のパスワードに置き換える。Transaction pooler（ポート 6543）は Vercel などのサーバーレスに置くとき用。手元の開発でつないだところ、クエリの結果が返らなくなった（2026-12-13）
   - `NEXT_PUBLIC_SUPABASE_URL`・`SUPABASE_SERVICE_ROLE_KEY`：Project Settings → API。次のシードで使う
2. デモ用のサンプルデータを入れる（任意。空の DB にだけ入れられる。本番の DB には入れない）。

   ```bash
   npm run db:seed-demo
   ```

   デモ用のユーザー9人を Supabase Auth に作り（`demo-member@example.com` など。パスワードなし）、社会問題・作品・議論テーマなどをモックと同じ内容で入れる。

   **接続せずに入れる場合**：[supabase/demo-data.sql](../supabase/demo-data.sql) を SQL Editor に貼り付けて実行しても、同じ内容が入る。日付は SQL を書き出した日が基準なので、古くなったら `npm run db:demo-sql` で書き出し直す。
3. `npm run dev` で起動する。`DATA_SOURCE` を `mock` に戻すと、インメモリのサンプルデータで動く。

#### サンプルデータの注意

- 作品のコメント数は、実際に入れたコメントの件数と一致する（2026-12 に数字だけのサンプル値をやめた）。
- 出典は、実在する公的機関などのページ（2026-12-16 に開けることを確認）。統計や制度の案内のように更新され続けるページは、公表日（`published_at`）を空にしている（画面では日付を出さない）。作品の出典は、その社会問題の出典から先頭の何件かを使う。元データは [mock-data.ts](../src/lib/repository/mock-data.ts) と [issue-details.ts](../src/lib/repository/issue-details.ts)。
- 作品のいいね数とクリエイターのフォロワー数は、件数だけを入れている（いいね・フォローの行はない）。議論テーマの票は、ユーザーと結び付かない票として入れている。件数のずれを直すバッチ（[batch-jobs.md](batch-jobs.md) の B3）を動かすと、いいね数とフォロワー数は 0 に戻る。
- 注目度の日次データと議論テーマの日付は、シードを実行した日を基準に作る。日がたつと、トレンドのグラフが右端から 0 になり、投票中のテーマもなくなる。入れ直すには DB を作り直す。
- ログイン画面のデモアカウントの一覧には、シードで作ったデモ用のユーザーが出る（開発中だけ。[auth.md](auth.md)）。

#### DB 版とモック版の違い

- ID は UUID になる。作品ページの URL は `/works/<UUID>` になる。
- 「議論 ○件」は、関連作品のコメント数＋議論テーマでその社会問題に結び付いた選択肢への投票数（[src/lib/discussion.ts](../src/lib/discussion.ts)）。
- 注目度は「日本時間の昨日までの30日」で計算する。今日の分は日次集計がまだのため含めない。
- 作品画像は、保存先が決まるまで表示しない。
- 投稿の保存時に、クリエイター単位でロックしてから課金の件数を判定し直す。画面側の判定の後に同じクリエイターの別の投稿が先に保存されても、上限を超えない。

### DB 側で強制しているルール（動作確認済み）

PostgreSQL 上で 38 項目の確認を行い、すべて通っています。

| 対象 | DB 側で強制していること |
| --- | --- |
| サインアップ | Supabase Auth でサインアップすると `users` の行が自動で作られる（表示名はサインアップ時の `display_name`、なければメールの @ より前） |
| いいね | 1人1作品1回。取り消し・付け直しで作品のいいね数は増減するが、累計（`site_counters`）は「新しい組み合わせ」のときだけ増え、取り消しや退会では減らない |
| コメント・フォロー | 作品のコメント数（表示中のものだけ）、フォロワー数をトリガーで自動更新する |
| 議論テーマ | 受付期間外の投票を拒否する。1テーマ1人1票。投票の変更は不可。別テーマの選択肢では投票できない。「その他」は1テーマに1つまで |
| 追記のみの表 | 投稿の記録（課金判定）と作成権限の操作履歴は、更新・削除できない |
| 支払い | 支払い済みは（クリエイター, 月, ルール）ごとに1件まで |
| 入力チェック | 文字数の上限（タイトル60・コメント500・説明1000）、slug・URL・月の形式 |
| 消えてはいけない記録 | 投稿の記録（課金判定）は消せない。作品が完全削除されたときは、作品との結び付き（`work_id`）だけを外す。クリエイター本人のアカウント削除は拒否する（運営が個別に対応） |

### セキュリティの前提

- **RLS**：全テーブルで RLS を有効にし、ポリシーは作っていない。そのため、公開キー（anon）ではブラウザから DB のデータを読み書きできない。
- **サーバーからの接続**：アプリのサーバーは、接続文字列 `DATABASE_URL`（postgres ロール）で DB に直接接続する。RLS は適用されないので、「公開中のものだけを返す」などの絞り込みはアプリの SQL（[postgres-repository.ts](../src/lib/repository/postgres-repository.ts)）で行う。接続文字列と `SUPABASE_SERVICE_ROLE_KEY` は `NEXT_PUBLIC_` を付けず、ブラウザに出さない。
- **ビュー**：`security_invoker` にしてあるので、ビュー経由でも RLS を迂回できない。

---

## 1. 推奨する構成

| 用途 | 推奨 | 理由 |
| --- | --- | --- |
| DB | **PostgreSQL** | いいね・投票の「1人1回」、課金の件数判定などを制約とトランザクションで確実に守れる。日本時間での日付集計もしやすい |
| ホスティング | **Supabase**（PostgreSQL） | 未定の「認証」「画像の保存先」も同じサービスでまかなえる（Supabase Auth / Storage） |
| TypeScript からの操作 | **Drizzle ORM** | スキーマを TypeScript で書け、今の型定義と揃えやすい。マイグレーション管理もできる |
| 日本語の全文検索 | PostgreSQL の拡張 **pg_bigm**（Supabase で利用可） | 作品タイトル・説明の部分一致検索を高速化する。件数が少ないうちは不要 |

- **別の構成にする場合**：認証や画像を別サービスにする場合は、Neon などの PostgreSQL ＋ Auth.js ＋ Cloudflare R2 などでもよい。
- **スキーマの移植性**：下の設計は素の PostgreSQL の機能だけを使うので、どのサービスでも同じスキーマを使える。

## 2. テーブルの全体像

| グループ | テーブル | 内容 |
| --- | --- | --- |
| 社会問題 | `categories` `issues` `issue_relations` `tags` `issue_tags` | 社会問題とその詳細コンテンツ |
| 出典 | `sources` `issue_sources` `work_sources` | 社会問題・作品に付く出典 |
| 作品 | `works` | 風刺作品 |
| ユーザー | `users` `creators` | ログインユーザーとクリエイター |
| 作成権限 | `creator_permissions` `creator_permission_events` `creator_applications` | 作成権限の状態と操作履歴、クリエイター登録の申請 |
| 反応 | `likes` `comments` `follows` | いいね・コメント・フォロー |
| 議論 | `polls` `poll_options` `poll_option_issues` `poll_votes` `poll_candidates` | 議論テーマと投票、テーマの候補 |
| 課金 | `submissions` `billing_payments` | 月間投稿数の記録と支払い |
| 注目度 | `issue_daily_metrics` `work_daily_views` | 社会問題ごとの日次集計、作品ごとの日ごとの閲覧数 |
| 掲載 | `features` `news_items` `news_item_works` | 特集・ニュース |
| 依頼 | `reports` | 訂正・削除依頼（[moderation.md](moderation.md)） |
| サイト全体 | `site_counters` `system_events` | いいねの累計（稼働期間の判定）、自動処理の記録 |

```mermaid
erDiagram
  categories ||--o{ issues : ""
  issues ||--o{ works : ""
  issues ||--o{ issue_sources : ""
  works ||--o{ work_sources : ""
  sources ||--o{ issue_sources : ""
  sources ||--o{ work_sources : ""
  users ||--o| creators : ""
  creators ||--o{ works : ""
  creators ||--|| creator_permissions : ""
  creators ||--o{ creator_permission_events : ""
  creators ||--o{ submissions : ""
  creators ||--o{ billing_payments : ""
  users ||--o{ likes : ""
  works ||--o{ likes : ""
  users ||--o{ comments : ""
  works ||--o{ comments : ""
  users ||--o{ follows : ""
  creators ||--o{ follows : ""
  polls ||--o{ poll_options : ""
  poll_options ||--o{ poll_option_issues : ""
  issues ||--o{ poll_option_issues : ""
  polls ||--o{ poll_votes : ""
  users ||--o{ poll_votes : ""
  issues ||--o{ issue_daily_metrics : ""
  works ||--o{ work_daily_views : ""
```

## 3. テーブル定義

### 表記と共通ルール

- **表記**：型は PostgreSQL の型。「PK」は主キー、「FK」は外部キー、「UQ」は一意制約。
- **日時**：すべて `timestamptz`（UTC で保存し、表示や月・日の区切りは日本時間で計算する）。
- **ID**：`uuid`（`gen_random_uuid()`）。カテゴリだけは今と同じ文字列ID（`economy` など）にする。
- **列挙型**（enum）：

| 名前 | 値 |
| --- | --- |
| `work_type` | `one-panel` `four-panel` `illustration` `column` `video` |
| `work_status` | `pending`（承認待ち） `published` `hidden`（非公開） `rejected`（差し戻し） `deleted`（削除）。[moderation.md](moderation.md) |
| `user_role` | `member` `creator` `admin` |
| `stance` | `pro` `con` `neutral` |
| `comment_status` | `visible` `hidden`（運営が非表示） `deleted`（本人が削除） |
| `payment_status` | `pending` `paid` `failed` `refunded` |
| `permission_action` | `reconfirm`（本人の再確認） `request`（運営の確認要求） `clear` `suspend` `restore` |

---

### 3.1 社会問題

**`categories`** カテゴリ（9件、ほぼ固定）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | text PK | `politics` `economy` など |
| `name` | text | 表示名（政治・行政 など） |
| `sort_order` | int | 表示順 |

**`issues`** 社会問題

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `slug` | text UQ | URL 用（`inflation-and-real-wages`） |
| `title` | text | 問題名 |
| `summary` | text | 1行の要約 |
| `description` | text | 概要 |
| `category_id` | text FK → categories | |
| `content` | jsonb | 編集部が書く詳細コンテンツ（下表） |
| `status` | text | `draft` / `published` |
| `created_at` / `updated_at` | timestamptz | 登録日・最終更新（画面の「最終更新」） |

`content` の中身（今の `IssueDetail` と同じ形）：

| キー | 内容 |
| --- | --- |
| `background` | 背景（段落の配列） |
| `keyStats` | 主要データ `{ label, value, note, sourceId }` の配列 |
| `keyPoints` | 主な論点 `{ title, body }` の配列 |
| `timeline` | 経緯 `{ date, event }` の配列（date は `YYYY-MM` か `YYYY-MM-DD`） |
| `positions` | 主な立場 `{ stance, holder, summary }` の配列 |

> **なぜ jsonb にするか**：これらは必ず問題と一緒に読み書きし、単独で検索しないので、1列にまとめる方が扱いやすい。形はアプリ側で検証する（zod など）。今は配列の添字で出典を指している `keyStats.sourceIndex` は、`sourceId`（`sources.id`）に変える。

**`issue_relations`** 関連する社会問題

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `issue_id` | uuid FK → issues | |
| `related_issue_id` | uuid FK → issues | PK は（issue_id, related_issue_id） |
| `sort_order` | int | |

**`tags`** / **`issue_tags`** タグ

| テーブル | 項目 |
| --- | --- |
| `tags` | `id` uuid PK、`name` text UQ |
| `issue_tags` | `issue_id` FK、`tag_id` FK（PK は2つの組） |

### 3.2 出典

**`sources`** 出典（社会問題・作品で共有）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `title` | text | 資料名（投稿者がURLだけ入れた場合はURL） |
| `publisher` | text | 発行元（不明なら NULL） |
| `url` | text | |
| `published_at` | date | 資料の日付 |
| `created_at` | timestamptz | |

**`issue_sources`** / **`work_sources`** 紐付け

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `issue_id` または `work_id` | uuid FK | |
| `source_id` | uuid FK → sources | |
| `sort_order` | int | 表示順（画面の「出典[1]」の番号） |

### 3.3 作品

**`works`**

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `title` | text | 最大60文字 |
| `type` | work_type | 作品の種類 |
| `description` | text | 説明（最大1000文字） |
| `issue_id` | uuid FK → issues | 紐づく社会問題（必須） |
| `creator_id` | uuid FK → creators | |
| `image_path` | text | 画像の保存先のパス（未設定なら NULL） |
| `status` | work_status | 承認待ち・公開・非公開・差し戻し・削除（新しい投稿は承認待ち） |
| `moderation_note` | text | 差し戻し・非公開の理由（クリエイター本人に表示） |
| `deleted_at` | timestamptz | 削除済みにした日時（トリガーで入る）。ここから30日で完全削除 |
| `ai_generated` | boolean | 生成AIを使ったか（自己申告） |
| `editors_pick` | boolean | 編集部ピックアップ |
| `hall_of_fame_at` | timestamptz | 殿堂入りした日時（殿堂入りの基準が決まったら使う。[ranking.md](ranking.md) 5章） |
| `like_count` | int | いいね数（集計値のキャッシュ、[4章](#4-保存する値と計算で出す値)） |
| `comment_count` | int | コメント数（集計値のキャッシュ） |
| `published_at` | timestamptz | 掲載日時 |
| `created_at` / `updated_at` | timestamptz | |

- **削除の扱い**：作品はまず `status = deleted` にし（`deleted_at` に削除日時が入る）、30日後に毎日の自動処理で物理削除する（[moderation.md](moderation.md) 3.1章）。課金の投稿数（`submissions`）といいねの累計は減らない。
- **サンプルデータからの移行**：今あるいいね数・コメント数には、個々のいいね・コメントの記録がない。移行時は初期値として `like_count` / `comment_count` に入れる。

### 3.4 ユーザー・クリエイター

**`users`** ログインユーザー

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK, FK → auth.users | Supabase Auth のユーザーID。サインアップ時にトリガーで自動作成 |
| `display_name` | text | 表示名（コメントの投稿者名に使う） |
| `role` | user_role | 一般・クリエイター・運営 |
| `created_at` / `last_login_at` | timestamptz | |

メールアドレスやパスワードは認証サービス側（Supabase Auth など）が管理し、このテーブルには持たせません。

**`creators`** クリエイター（ユーザーと1対1）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → users, UQ | |
| `name` | text | クリエイター名 |
| `initial` | text | アイコンに出す1文字 |
| `bio` | text | 自己紹介 |
| `follower_count` | int | フォロワー数（キャッシュ） |
| `created_at` | timestamptz | |

### 3.5 作成権限

**`creator_permissions`** 現在の状態（クリエイターと1対1）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `creator_id` | uuid PK, FK → creators | |
| `verified_at` | timestamptz | 最後に本人が再確認した日時（期限は +90日で計算） |
| `review_requested` | boolean | 運営の確認要求フラグ |
| `suspended` | boolean | 運営による停止 |
| `note` | text | 理由（本人に表示する） |
| `updated_at` | timestamptz | |

**`creator_permission_events`** 操作履歴（追記のみ）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `creator_id` | uuid FK → creators | |
| `action` | permission_action | 登録（申請の承認）・再確認・確認要求・停止など |
| `actor_user_id` | uuid FK → users | 操作した人（本人または運営） |
| `note` | text | 理由 |
| `checklist` | jsonb | 再確認時に同意した項目と文面の版（後から確認できるように） |
| `created_at` | timestamptz | |

> 今は状態を上書きするだけで履歴が残りません。停止や確認要求は利用者に不利益のある操作なので、誰がいつ何をしたかを残すことを勧めます。

**`creator_applications`** クリエイター登録の申請（[access-and-billing.md](access-and-billing.md) 5章）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → users | 申請した人。審査中（`pending`）の申請は1人1件まで（部分一意インデックス） |
| `name`・`initial`・`bio` | text | 承認したら `creators` に写す（50文字・1文字・300文字まで） |
| `checklist` | jsonb | 申請時に同意した項目 |
| `status` | creator_application_status | 審査中・承認・却下 |
| `review_note` | text | 却下の理由（本人に表示する） |
| `reviewed_by`・`reviewed_at` | uuid FK → users・timestamptz | 審査した運営と日時 |
| `created_at` | timestamptz | |

- **承認の処理**：1つのトランザクションで、`users.role` を `creator` にし、`creators`・`creator_permissions`（確認日は承認した日）を作り、`creator_permission_events` に `register` を残し、申請を承認にする（[postgres-repository.ts](../src/lib/repository/postgres-repository.ts) の `reviewCreatorApplication`）。

### 3.6 いいね・コメント・フォロー

**`likes`** いいね

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `user_id` | uuid FK → users | |
| `work_id` | uuid FK → works | PK は（user_id, work_id）＝1人1作品1回 |
| `active` | boolean | 今いいね中か（取り消すと false。行は消さない） |
| `first_liked_at` | timestamptz | 初めていいねした日時 |
| `updated_at` | timestamptz | |

- **取り消しても行を消さない理由**：いいねの累計は「一度でもいいねした組み合わせ」で数える（取り消して付け直しても1回）。行が残っていれば、これを正しく数えられる。
- **期間中のいいね**：`first_liked_at` があるので、ランキングを「期間中に増えたいいね」で数えることもできる（[ranking.md](ranking.md) 6章の1）。

**`comments`** コメント

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `work_id` | uuid FK → works | |
| `user_id` | uuid FK → users | 投稿者名は users から取る |
| `body` | text | 最大500文字 |
| `status` | comment_status | 表示・非表示・削除 |
| `created_at` / `updated_at` | timestamptz | |

**`follows`** フォロー

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `user_id` | uuid FK → users | |
| `creator_id` | uuid FK → creators | PK は（user_id, creator_id） |
| `created_at` | timestamptz | |

### 3.7 議論テーマ・投票

**`polls`** 議論テーマ

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `title` | text | 「今日の議論テーマ」 |
| `question` | text | 問い（改行を含む） |
| `starts_at` / `ends_at` | timestamptz | 受付期間（日本時間 0:00〜23:59） |
| `created_by` | uuid FK → users | 作成した運営 |
| `created_at` | timestamptz | |

**`poll_options`** 選択肢

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `poll_id` | uuid FK → polls | |
| `label` | text | 選択肢 |
| `is_other` | boolean | 「その他」（市民の関心の判定対象外） |
| `sort_order` | int | |

**`poll_option_issues`** 選択肢と社会問題の結び付き

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `option_id` | uuid FK → poll_options | |
| `issue_id` | uuid FK → issues | PK は2つの組 |

**`poll_votes`** 投票

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `poll_id` | uuid FK → polls | |
| `user_id` | uuid FK → users | PK は（poll_id, user_id）＝1テーマ1人1票 |
| `option_id` | uuid FK → poll_options | |
| `created_at` | timestamptz | |

締め切りの判定（`now() < ends_at`）は、投票を保存するときに DB 側でも確認します。

### 3.8 課金

**`submissions`** 投稿の記録（追記のみ・削除しない）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `creator_id` | uuid FK → creators | |
| `work_id` | uuid FK → works | 作品が消えても記録は残す |
| `type` | work_type | 投稿時の種類 |
| `submitted_at` | timestamptz | 月の判定は日本時間で行う |

**`billing_payments`** 月ごとの支払い

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `creator_id` | uuid FK → creators | |
| `month` | char(7) | `2026-12`（日本時間の暦月） |
| `rule_id` | text | `manga` / `illustration`（ルール本体はコードの `BILLING_RULES`） |
| `amount_yen` | int | 支払い時点の金額を記録（後で料金を変えても過去分が変わらないように） |
| `status` | payment_status | |
| `provider` / `provider_payment_id` | text | 決済サービスとその取引ID |
| `paid_at` / `created_at` | timestamptz | |

UQ：（creator_id, month, rule_id）。`status = paid` の行がある月は、30件目以降も投稿できます。

**同時投稿への対策**：「29件目かどうか」の判定と投稿の保存は、同じトランザクションの中で、クリエイター単位でロックして行います。同時に2件送られて、両方が29件目として通るのを防ぐためです。

### 3.9 注目度

**`issue_daily_metrics`** 社会問題ごとの日次集計

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `issue_id` | uuid FK → issues | |
| `date` | date | 日本時間の日付。PK は（issue_id, date） |
| `views` | int | 閲覧数 |
| `posts` | int | 作品投稿数 |
| `comments` | int | 議論コメント数 |
| `mentions` | int | ニュース言及数 |

- **集計する列**：作品投稿数とコメント数は、`works` と `comments` から日次バッチで集計する。
- **閲覧数**：閲覧ごとに1行ずつ保存すると量が多いので、その日の行の数を直接加算する（`record_page_view()`。下記）。社会問題ページの閲覧に加えて、その社会問題の作品ページの閲覧も数える。
- **スコア**：注目度スコア・前週比・傾向ラベルは保存せず、この表からアプリで計算する（[trends.md](trends.md)）。

**`work_daily_views`** 作品ごとの日ごとの閲覧数

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `work_id` | uuid FK → works | 作品を完全削除すると行も消える |
| `date` | date | 日本時間の日付。PK は（work_id, date） |
| `views` | int | 閲覧数（0以上） |

**閲覧を数える仕組み**

```
作品・社会問題のページを表示したブラウザ（components/ViewTracker.tsx）
  → POST /api/views { kind: "work" | "issue", id }
      ├ ボット（User-Agent で判定）は数えない
      ├ 同じブラウザで同じページを30分以内に開き直したものは数えない（Cookie で覚える）
      └ record_page_view(kind, id)（DB の関数）
          ├ 公開中の作品・社会問題だけを数える（数えたら true）
          ├ 作品なら work_daily_views に +1
          └ どちらでも、その社会問題の issue_daily_metrics.views に +1
```

- **累計**：作品ページの「閲覧」と社会問題ページの「閲覧数」は、日ごとの行を足して出す。`works`・`issues` に累計の列を持たせないのは、更新のたびに `updated_at`（社会問題の新着順などに使う）が変わってしまうため。
- **注目度への反映**：注目度は「日本時間の昨日までの30日」で計算するので、今日の閲覧は翌日から注目度に入る。
- **水増しの防止**：`record_page_view()` は公開キー・ログインユーザー（`anon`・`authenticated`）からは呼べない。アプリのサーバーだけが呼ぶ。
- **数えないもの**：公開前の作品（投稿者本人や運営が確認で開いたもの）、リンクの先読み（ブラウザで表示されたときだけ送るため）。
- **モック版**：閲覧数はメモリに持つだけで、サーバーを止めると消える。

### 3.10 掲載・ニュース

**`features`** 特集

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `label` | text | 「今週の特集」 |
| `title_lines` | text[] | 見出し（行ごと） |
| `lead` | text | リード文 |
| `category_ids` | text[] | 表示するカテゴリ |
| `issue_id` / `work_id` | uuid FK | |
| `published_at` / `ends_at` | timestamptz | 掲載期間（期間中のものをホームに出す） |

今のサンプルデータでは出典数・コメント数を手入力していますが、DB では関連する問題・作品から計算します。

**`news_items`** / **`news_item_works`** ニュースと関連作品

| テーブル | 項目 |
| --- | --- |
| `news_items` | `id` uuid PK、`title`、`url`（一意）、`publisher`、`published_at`、`issue_id` FK、`status`（確認待ち・表示・非表示・削除済み）、`feed_id` FK、`matched_keywords`、`fetched_at`、`reviewed_by`・`reviewed_at`、`deleted_at`（削除から2週間で完全に消える）（[news.md](news.md)） |
| `news_feeds` | 取得元（RSS）。`name`、`publisher`、`url`（一意）、`active`、`last_fetched_at`、`last_result` |
| `news_item_works` | `news_id` FK、`work_id` FK（PK は2つの組） |

注目度の「ニュース言及」も、このテーブルから数えられます。

### 3.11 サイト全体

**`site_counters`**

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `key` | text PK | `cumulative_likes` |
| `value` | bigint | いいねの累計 |
| `updated_at` | timestamptz | |

**`system_events`** 自動処理の記録（追記のみ。運営画面の「最近の操作」に出す。[moderation.md](moderation.md) の概要）

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `id` | uuid PK | |
| `kind` | text | `purge`（削除済みの完全削除）・`news_ingest`（ニュースの取り込み）・`poll_schedule`（議論テーマの自動準備） |
| `status` | text | `success`・`failure` |
| `source` | text | 誰が動かしたか：`pg_cron`・`github_actions`・`admin`（運営画面）・`manual`（手で実行）・`api` |
| `summary` | jsonb | 件数など。`purge` は works・comments・sources、`news_ingest` は feed・inserted・duplicates・unmatched・invalid |
| `message` | text | 失敗の理由など（1000文字まで） |
| `created_at` | timestamptz | |

- **書く場所**：`purge_deleted_content()` と `ingest_news()` が、処理の最後に1行書く（引数 `source` で誰が動かしたかを受け取る。pg_cron の予約はそのまま）。
- **失敗**：関数がエラーで止まると、関数の中で書いた記録も取り消される。そのため、pg_cron の失敗は `cron.job_run_details` をアプリが読み、RSS が読めなかったなど関数の外の失敗は、取得する側が `record_system_event()` で書く。
- **権限**：3つの関数とも、公開キー・ログインユーザーからは実行できない（`record_system_event()` と `ingest_news()` は service_role だけ）。

- **加算のタイミング**：新しい（ユーザー, 作品）の組み合わせでいいねされたときに、`likes` の挿入と同じトランザクションで +1 する。
- **別に持つ理由**：ユーザーの退会などで `likes` の行が消えても、累計が減らないようにするため（稼働期間の判定に使う）。
- **初期値**：移行時の初期値は、サンプルデータの作品のいいね数の合計（現在 181,289）。

## 4. 保存する値と計算で出す値

| 値 | 扱い | 計算方法 |
| --- | --- | --- |
| 作品のいいね数・コメント数、フォロワー数 | **保存（キャッシュ）** | いいね・コメント・フォローの追加・取り消しと同じトランザクションで更新する。一覧の並び替えで毎回数えないため |
| いいねの累計 | **保存** | `site_counters`（上記） |
| 注目度スコア・30日合計・前週比・傾向ラベル | 計算 | `issue_daily_metrics` から |
| 作品・社会問題の閲覧数（累計） | 計算 | `work_daily_views`・`issue_daily_metrics.views` の合計 |
| 社会問題の関連作品数 | 計算 | `works`（公開中）を数える |
| 社会問題の「議論 ○件」 | 計算 | 関連する公開中の作品の表示中のコメント数 ＋ その社会問題に結び付いた選択肢への投票数（[src/lib/discussion.ts](../src/lib/discussion.ts)） |
| 選択肢の得票数・市民の関心 | 計算 | `poll_votes` を集計。締め切り後は変わらないので、必要ならキャッシュする |
| 作成権限の状態（有効・期限間近・要再確認・停止） | 計算 | `creator_permissions` と現在日時から |
| 課金の状態（無料残り・投稿停止） | 計算 | `submissions` と `billing_payments` から |
| クリエイターの作品数・累計いいね | 計算 | `works` から |

## 5. 主なインデックス

| テーブル | インデックス | 使う場面 |
| --- | --- | --- |
| `works` | (status, published_at desc) | 新着順、掲載時期の絞り込み、ランキング |
| `works` | (status, like_count desc) | 人気順 |
| `works` | (issue_id), (creator_id) | 社会問題・クリエイターごとの作品 |
| `works` | pg_bigm (title, description) | キーワード検索 |
| `issues` | (category_id) | カテゴリ絞り込み |
| `likes` | (work_id) where active | いいね数の再計算 |
| `comments` | (work_id, created_at desc) | コメント一覧 |
| `submissions` | (creator_id, submitted_at) | 月間投稿数 |
| `poll_votes` | (option_id) | 得票数 |
| `issue_daily_metrics` | (date) | トレンドの集計 |
| `work_daily_views` | (date) | 日付での集計 |

## 6. セキュリティ

- **権限の確認**：すべての書き込みは、今と同じくサーバー側（Server Actions）で権限を確認してから DB に書く。
- **DB の権限設定**：DB 接続はサーバー専用のキーで行い、ブラウザから DB へ直接アクセスさせない。Supabase を使う場合も、Row Level Security を「すべて拒否」にしてサーバー経由に限定するのが簡単で安全。
- **退会したユーザーのデータ**：
  - コメント：表示名を「退会したユーザー」にする。
  - いいね・投票：行は残し、ユーザーと結び付かない形にする。累計や過去の結果が変わらないようにするため。
  - 具体的な扱いは要決定。

## 7. 移行の手順

1. ~~DB と認証のサービスを決める~~ → Supabase に決定。
2. ~~スキーマとマイグレーションを作る~~ → SQL で作成済み（[0章](#0-sql-ファイルと適用方法)）。ORM は使わない。
3. ~~`mock-data.ts` から初期データを入れるシードスクリプトを作る~~ → [scripts/seed-demo.ts](../scripts/seed-demo.ts)（`npm run db:seed-demo`）。
4. ~~`Repository` インターフェースを DB 版で実装する~~ → [postgres-repository.ts](../src/lib/repository/postgres-repository.ts)。DB への接続は postgres.js。
5. ~~`getRepository()` を環境変数で切り替える~~ → `DATA_SOURCE=mock | postgres`。
6. ~~デモログインを本物の認証に置き換える~~ → Supabase Auth のメールアドレス＋パスワード（[auth.md](auth.md)）。デモログインは開発中だけ残す。
7. 日次集計のバッチ（`issue_daily_metrics`）と、議論テーマの作成画面を作る。バッチ全体の分け方は [batch-jobs.md](batch-jobs.md)。閲覧数は自前で数える形で実装済み（[3.9章](#39-注目度)）。

## 8. 決めていただきたいこと

| 項目 | 選択肢・論点 |
| --- | --- |
| ログイン方法 | Supabase Auth で使う方法（メール＋パスワード、マジックリンク、Google、X など） |
| 画像の保存先 | Supabase Storage でよいか（容量・料金プラン） |
| 本番の初期データ | サンプルデータを入れるか、空から始めるか |
| 殿堂入り | 基準（[ranking.md](ranking.md)）。決まるまで `hall_of_fame_at` は使わない |
| 退会したユーザーのデータ | コメント・いいね・投票をどう残すか |
