# 風刺の広場 公開前まとめ（DB・機能・画面）

公開前の確認用に、DB の構成、機能、実際の画面をまとめたものです（2026-12-17 時点、コミット `1b27029`）。
細かい仕様は各ドキュメント（[docs/](.)）にあり、ここではその要点と参照先だけを載せます。

> **画面キャプチャについて**
> - `DATA_SOURCE=mock`（インメモリのデモデータ）で `npm run dev` を起動し、幅 1280px で撮影しました。本番 DB に閲覧数などを書き込まないためです。画面の作りは `postgres` のときと同じです。
> - ログインが必要な画面は、デモログイン（`demo_session` Cookie）で各アカウントとして開いています。
> - 作品画像は、画像の保存先が未定のためプレースホルダーです。
> - 縦に長いページは上から 4,200px までです。
> - 画像は [docs/screenshots/](screenshots/) にあります。

---

## 目次

1. [全体の構成](#1-全体の構成)
2. [アカウントの種類とできること](#2-アカウントの種類とできること)
3. [画面と機能](#3-画面と機能)
4. [DB](#4-db)
5. [自動処理（バッチ）](#5-自動処理バッチ)
6. [公開前に確認すること](#6-公開前に確認すること)

---

## 1. 全体の構成

社会問題と、それに紐づく風刺作品（イラスト・動画）を、出典付きで検索できるデータベースサイトです。

| 項目 | 内容 |
| --- | --- |
| フロント・サーバー | Next.js 15（App Router）＋ React 19 ＋ TypeScript。スタイルは素の CSS（[src/app/globals.css](../src/app/globals.css)） |
| DB | Supabase（PostgreSQL）。マイグレーションは [supabase/migrations/](../supabase/migrations/)（11 ファイル） |
| 認証 | Supabase Auth（メールアドレス＋パスワード）。開発中だけデモログインが使える（[auth.md](auth.md)） |
| データの読み書き | ページは `getRepository()` だけを通す。`DATA_SOURCE=mock`（インメモリ）／`postgres`（Supabase）で切り替え（[src/lib/repository/](../src/lib/repository/)） |
| DB への接続 | サーバーから `DATABASE_URL`（Session pooler）で直接接続。ブラウザからは RLS により DB を読み書きできない |
| 定期処理 | pg_cron（DB 内）と GitHub Actions（ニュースの取得） |
| ホスティング | **Cloudflare（Workers。OpenNext でデプロイ）に決定**。移行の作業は [6.2](#62-cloudflare-で公開するための作業) |
| 動画 | **YouTube の URL に決定（当面）**。サイトには動画を保存せず、埋め込みで再生。**作業は公開後**（[6.2](#62-cloudflare-で公開するための作業)） |
| 画像の保存先 | **R2 を推奨（未決定）**。**作業は公開後**（[6.2](#62-cloudflare-で公開するための作業)） |
| 未定・未実装 | 決済、通知（メール） |

---

## 2. アカウントの種類とできること

設定の本体は [src/lib/permissions.ts](../src/lib/permissions.ts)。すべての操作はサーバー側の `authorize()` でも確かめます。

| 機能 | ログインなし | 一般ユーザー | クリエイター | 運営 |
| --- | :-: | :-: | :-: | :-: |
| 閲覧・検索・絞り込み | ○ | ○ | ○ | ○ |
| いいね・コメント・フォロー | − | ○ | ○ | ○ |
| 議論テーマへの投票（1テーマ1人1票） | − | ○ | ○ | ○ |
| クリエイター登録の申請 | − | ○ | − | − |
| 作品の投稿 | − | − | ○（作成権限が有効なとき） | − |
| 運営管理（`/admin`） | − | − | − | ○ |

ログインしていない人がいいねなどを押そうとすると、ボタンの代わりにログインへのリンクが出て、ログイン後は元のページに戻ります。

---

## 3. 画面と機能

### 3.1 誰でも見られる画面

#### ホーム（`/`）

![ホーム](screenshots/01-home.png)

- 今週の特集（`features`）、社会問題DB の上位5件（注目度・新着・作品数で並び替え。注目度の推移の小さなグラフと傾向ラベル付き）、人気の風刺作品、今週の注目トピック、受付中の議論テーマ、ニュースと関連作品、注目のクリエイター。
- 最上部のバーに「稼働終了まであと ○ いいね」（いいねの累計の上限 2,696,638 までの残り。[src/lib/operation.ts](../src/lib/operation.ts)）。

#### 社会問題DB（`/issues`）と詳細（`/issues/[slug]`）

![社会問題DB](screenshots/02-issues.png)

![社会問題の詳細](screenshots/03-issue-detail.png)

- 一覧：カテゴリ・並び替え・検索。過半数を得た議論の結果があれば「市民の関心 ○%」のバッジ。
- 詳細：概要、主要データ（出典番号付き）、背景、主な論点、経緯、主な立場・意見、注目度の分析（30日の推移と内訳）、市民の関心、関連する風刺作品、出典・資料、関連する社会問題。詳細コンテンツは `issues.content`（jsonb）に編集部が書く。
- 注目度 ＝ 閲覧数×0.01 ＋ 作品投稿×5 ＋ 議論コメント×0.5 ＋ ニュース言及×3（日ごと。[trends.md](trends.md)）。

#### 作品DB（`/works`）と詳細（`/works/[id]`）

![作品DB](screenshots/04-works.png)

![作品の詳細](screenshots/05-work-detail.png)

- 絞り込み：作品の種類（イラスト／動画・アニメ）、社会問題カテゴリ、掲載時期、出典ありのみ・AI生成を除く・編集部ピックアップ。並び替え、グリッド／リスト表示、ページ送り。
- 条件はすべて URL のクエリに入る（例：`/works?q=増税&type=illustration&cat=economy&period=1m&sourced=1`）ので、共有・ブックマークでき、JavaScript がなくても動く。
- 詳細：いいね、コメント、出典、関連ニュース、AI生成の表示、「この作品の訂正・削除を依頼する」。
- 詳細は [works-db.md](works-db.md)。

#### ランキング（`/ranking`）

![ランキング](screenshots/06-ranking.png)

- 今週（7日以内に掲載）・今月（30日以内）・殿堂入り（編集部ピックアップ）を、いいねの総数で並べる。最大20位。殿堂入りの基準は未定（[ranking.md](ranking.md) 5章）。

#### トレンド分析（`/trends`）

![トレンド分析](screenshots/07-trends.png)

- 前週比で伸びている問題の上位3件と、全社会問題の30日の推移。傾向ラベル（急上昇・上昇・横ばい・下降）。

#### クリエイター（`/creators`、`/creators/[id]`）

![クリエイター一覧](screenshots/08-creators.png)

![クリエイターの詳細](screenshots/09-creator-detail.png)

- 作品数・フォロワー数・総いいね数、作品一覧、フォロー、「訂正・削除を依頼」。

#### 議論（`/debate`）

![議論](screenshots/10-debate.png)

- 受付中の議論テーマ（1テーマ3週間、1人1票、投票の変更不可）と、過去のテーマの結果。
- 締め切り後に「その他」以外の選択肢が全投票数の50%を超えると、結び付けた社会問題のページに「市民の関心」として出る（[debate.md](debate.md)）。

#### ニュース（`/news`）

![ニュース](screenshots/11-news.png)

- 運営が「表示する」にしたニュースだけ。カテゴリ・キーワード・社会問題で絞り込み。見出しは報道機関の記事へのリンク（本文は保存しない）。

#### 検索（`/search`）

![検索](screenshots/12-search.png)

- 社会問題・作品・クリエイターの横断検索（画面は「増税」で検索した例）。

#### ログイン・新規登録（`/login`、`/signup`）

![ログイン](screenshots/13-login.png)

![新規登録](screenshots/14-signup.png)

- メールアドレス＋パスワード。パスワードの再設定（`/forgot-password`）・変更（`/account/password`）。
- ログイン画面の下のデモアカウントの一覧は `npm run dev` のときだけ出る（本番では `ENABLE_DEMO_LOGIN=1` にしない限り出ない）。

#### 訂正・削除依頼（`/corrections`）

![訂正・削除依頼](screenshots/15-corrections.png)

- 依頼の種類（内容の誤り／権利侵害／誹謗中傷・差別／その他）、対象のURL、内容（10〜2000文字）、連絡先（未ログインなら必須）。ボット対策の見えない入力欄あり。

#### 固定ページ（`/about`、`/guidelines`、`/privacy`、`/help`）

![運営方針](screenshots/16-about.png)

- 本文は [src/app/(info)/[slug]/page.tsx](../src/app/(info)/[slug]/page.tsx)。

### 3.2 一般ユーザーの画面

#### クリエイター登録の申請（`/creator-apply`）

![クリエイター登録の申請](screenshots/17-creator-apply.png)

- クリエイター名・頭文字・紹介文と、4つの同意事項。運営が承認するとクリエイターになる。審査中の申請は1人1件まで。却下された場合は理由が出て、直して申請し直せる。

#### マイページ（`/account`・一般ユーザー）

![マイページ（一般）](screenshots/18-account-member.png)

### 3.3 クリエイターの画面

#### 作品を投稿（`/submit`）

![作品を投稿](screenshots/19-submit.png)

- タイトル、種類（イラスト／動画）、関連する社会問題（必須）、画像（保存先が未定のため準備中）、説明、出典URL、生成AIの申告、ガイドラインへの同意。
- 投稿はすべて「承認待ち」になり、運営が承認すると公開される。
- 右側に今月の投稿数と料金。

#### マイページ（`/account`・クリエイター）

![マイページ（クリエイター）](screenshots/20-account-creator.png)

- 作成権限の状態（前回の確認日・次の期限）と再確認、今月の投稿数と料金、自分の投稿（承認待ち・差し戻しなどの状態と理由）。

下は、今月のイラストが上限を超えて未払いのクリエイター（デモの「エコ風刺家」）の画面です。ヘッダーに「要支払い」のバッジが出て、イラストは投稿できなくなります。

![マイページ（未払い）](screenshots/21-account-unpaid.png)

**課金ルール**（[src/lib/billing.ts](../src/lib/billing.ts)、[access-and-billing.md](access-and-billing.md) 3章）

| 対象 | 無料 | 有料 | 料金 |
| --- | --- | --- | --- |
| イラスト | 月29件まで | 30件目から（支払うまで投稿エラー） | 未定 |
| 動画 | 数えない | − | − |

- 日本時間の暦月で数える。削除・非公開・差し戻しになっても件数は減らない。
- 決済は未実装なので、今は30件目以降は誰も投稿できない。

**作成権限**（[src/lib/creator-permission.ts](../src/lib/creator-permission.ts)、同 4章）

| 状態 | 投稿 | 条件 |
| --- | :-: | --- |
| 有効 | ○ | 前回の確認から90日以内 |
| まもなく確認期限 | ○ | 期限まで14日以内 |
| 要再確認（フラグ） | − | 90日を過ぎた、または運営が確認を要求した。マイページで再確認すると戻る |
| 停止中 | − | 運営が停止した。運営が解除するまで戻らない |

### 3.4 運営の画面（`/admin`）

承認待ち・未対応があると、ヘッダーの「運営管理」ボタンと該当のタブが赤っぽくなり、件数が出ます。

#### 概要（`/admin`）

![運営管理の概要](screenshots/22-admin.png)

- 承認待ち・公開中・非公開と差し戻しの作品数、非表示のコメント、未対応の依頼、確認待ちのニュース、議論テーマの候補の残り、審査中のクリエイター登録、投稿できないクリエイター。
- 最近の操作：運営の操作（`moderation_actions`）と自動処理（`system_events`）を、直近2週間分まとめて新しい順に表示。失敗は赤い行。

#### 作品（`/admin/works`）

![作品の管理](screenshots/23-admin-works.png)

| 操作 | できる状態 | 操作後 | 理由 |
| --- | --- | --- | --- |
| 承認して公開 | 承認待ち・差し戻し | 公開中 | 不要 |
| 差し戻す | 承認待ち | 差し戻し | 必須（クリエイターに表示） |
| 非公開にする | 公開中 | 非公開 | 必須（クリエイターに表示） |
| 公開に戻す | 非公開・削除済み | 公開中 | 不要 |
| 削除 | 削除済み以外 | 削除済み（30日後に完全に削除） | 不要 |
| 編集部ピックアップ | 公開中 | 変わらない | 不要 |

2人の運営が同じ作品を同時に操作した場合、後の操作は「状態が変わっていた」と表示して止まります（[moderation.md](moderation.md)）。

#### コメント（`/admin/comments`）

![コメントの管理](screenshots/24-admin-comments.png)

- 非表示にする・表示に戻す・削除。非表示・削除したものは作品のコメント数から除かれる。

#### 訂正・削除依頼（`/admin/reports`）

![訂正・削除依頼の管理](screenshots/25-admin-reports.png)

- 未対応・対応済み・対応しないのタブ。対象へのリンク、運営のメモ（依頼した人には出さない）、誰がいつ対応したか。

#### クリエイター（`/admin/creators`）

![クリエイターの管理](screenshots/26-admin-creators.png)

- クリエイター登録の申請の承認・却下（理由は申請者に表示）。
- 作成権限の「確認を要求」「確認要求を取り消す」「停止」「停止を解除」。今月の投稿数と未払いの状態。

#### 議論テーマ（`/admin/polls`）

![議論テーマの管理](screenshots/27-admin-polls.png)

- 受付中・予定・候補・締め切りの一覧。
- 「候補を足す」：受付中のテーマが終わる夜（23:30）に、上の候補から次の3週間のテーマが自動で作られる。候補がなければ受付中のテーマを1日ずつ延ばす。
- 「日付を決めてテーマを作る」：開始日を選ぶと3週間。ほかのテーマと期間が重なるものは作れない。始まる前のテーマだけ削除できる（編集はできない）。
- 「明日のテーマを今すぐ準備」：23:30 の処理をその場で行う。

#### ニュース（`/admin/news`）

![ニュースの管理](screenshots/28-admin-news.png)

- 確認待ち・表示中・表示しない・削除済みのタブ。「表示する」「表示しない」「確認待ちに戻す」、結び付ける社会問題の変更。
- 「表示しない」のものだけ削除でき、2週間後に完全に消える。
- 「今すぐ取得」、取得元（RSS）の追加・停止・再開（[news.md](news.md)）。

---

## 4. DB

設計の詳細は [database.md](database.md)。ここではテーブルの一覧と、DB 側で守っているルールをまとめます。

### 4.1 共通の方針

- 日時はすべて `timestamptz`（UTC で保存）。月・日の区切り（課金・日次集計）は日本時間。
- ID は `uuid`（`gen_random_uuid()`）。カテゴリだけ英字の ID。
- すべてのテーブルで RLS を有効にし、ポリシーは作らない。公開キー（anon）・ログインユーザーの API からは読み書きできず、サーバーだけが読み書きする。ビューは `security_invoker` で RLS を迂回できない。
- DB の関数（ニュースの登録・閲覧数の加算・完全削除など）は、公開キー・ログインユーザーからは実行できないようにしている。
- 物理削除しないもの：作品・コメントは状態を `deleted` にして、30日後にバッチで完全に削除する。

### 4.2 列挙型

| 型 | 値 |
| --- | --- |
| `work_type` | `one-panel` `four-panel` `illustration` `column` `video`（投稿できるのは `illustration` と `video` だけ） |
| `work_status` | `pending`（承認待ち）`published` `hidden` `rejected`（差し戻し）`deleted` |
| `issue_status` | `draft` `published` |
| `user_role` | `member` `creator` `admin` |
| `comment_status` | `visible` `hidden` `deleted` |
| `payment_status` | `pending` `paid` `failed` `refunded` |
| `permission_action` | `register` `reconfirm` `request` `clear` `suspend` `restore` |
| `moderation_target` | `work` `comment` |
| `news_status` | `pending` `approved` `rejected` `deleted` |
| `creator_application_status` | `pending` `approved` `rejected` |
| `report_status` | `open` `resolved` `dismissed` |

### 4.3 テーブル

**社会問題・出典**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `categories` | カテゴリ（政治・行政など） | `id`（英字）, `name`, `sort_order` |
| `issues` | 社会問題 | `slug`（一意）, `title`, `summary`, `description`, `category_id`, `content`（jsonb：背景・主要データ・論点・経緯・立場）, `status` |
| `issue_relations` | 関連する社会問題 | `issue_id`, `related_issue_id` |
| `tags` / `issue_tags` | 社会問題のタグ（ニュースの結び付けにも使う） | `name`（一意） |
| `sources` | 出典 | `title`, `publisher`, `url`, `published_at` |
| `issue_sources` / `work_sources` | 社会問題・作品と出典の結び付き | `sort_order` |

**ユーザー・クリエイター**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `users` | プロフィール（`auth.users` と 1対1。サインアップ時にトリガーで作る） | `display_name`, `role`, `last_login_at` |
| `creators` | クリエイター | `user_id`（一意）, `name`, `initial`, `bio`, `follower_count`（トリガーで更新） |
| `creator_permissions` | 作成権限の今の状態 | `verified_at`, `review_requested`, `suspended`, `note` |
| `creator_permission_events` | 作成権限の操作履歴（**追記のみ**） | `action`, `actor_user_id`, `checklist`（同意した項目） |
| `creator_applications` | クリエイター登録の申請 | `name`, `initial`, `bio`, `checklist`, `status`, `review_note`。審査中は1人1件（部分一意インデックス） |

**作品・反応**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `works` | 作品 | `title`（60字まで）, `type`, `description`（1000字まで）, `issue_id`, `creator_id`, `image_path`, `status`, `moderation_note`, `ai_generated`, `editors_pick`, `hall_of_fame_at`（未使用）, `like_count`・`comment_count`（トリガーで更新）, `published_at`, `deleted_at` |
| `likes` | いいね（1人1作品1行。取り消しは `active = false`） | `user_id`, `work_id`, `active`, `first_liked_at` |
| `comments` | コメント | `body`（1〜500字）, `status`, `deleted_at`。退会後は `user_id` が NULL |
| `follows` | フォロー | `user_id`, `creator_id` |
| `work_daily_views` | 作品の日ごとの閲覧数 | `work_id`, `date`（日本時間）, `views` |

**議論テーマ**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `polls` | 議論テーマ | `title`, `question`, `starts_at`, `ends_at` |
| `poll_options` | 選択肢 | `label`, `is_other`（その他は1テーマ1つ）, `sort_order` |
| `poll_option_issues` | 選択肢と社会問題の結び付き（市民の関心） | `option_id`, `issue_id` |
| `poll_votes` | 投票（1テーマ1人1票） | `poll_id`, `user_id`, `option_id` |
| `poll_candidates` | 議論テーマの候補 | `question`, `options`（jsonb、2〜6個）, `include_other`, `sort_order`, `used_at`, `used_poll_id` |

**課金**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `submissions` | 投稿の記録（課金の件数。**追記のみ**。作品が完全に消えたときに `work_id` を NULL にする更新だけ許す） | `creator_id`, `work_id`, `type`, `submitted_at` |
| `billing_payments` | 月ごとの支払い（決済の導入後に使う） | `month`（YYYY-MM）, `rule_id`, `amount_yen`, `status`, `provider`, `provider_payment_id`。支払い済みは（クリエイター・月・ルール）ごとに1件 |

**注目度・掲載・ニュース**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `issue_daily_metrics` | 社会問題の日ごとの数（注目度の元） | `views`, `posts`, `comments`, `mentions` |
| `features` | 今週の特集 | `title_lines`, `lead`, `issue_id`, `work_id`, `published_at`, `ends_at` |
| `news_feeds` | ニュースの取得元（RSS） | `name`, `publisher`, `url`, `active`, `last_fetched_at`, `last_result` |
| `news_items` | ニュース | `title`, `url`（一意）, `publisher`, `published_at`, `issue_id`, `status`, `matched_keywords`, `reviewed_by`, `deleted_at` |
| `news_item_works` | ニュースと作品（今は使っていない。関連作品は社会問題から決まる） | |

**運営・記録**

| テーブル | 内容 | 主な列 |
| --- | --- | --- |
| `moderation_actions` | 作品・コメントへの運営の操作（**追記のみ**） | `target_type`, `target_id`, `target_label`（操作時点の名前）, `action`, `from_status`, `to_status`, `reason`, `actor_user_id` |
| `reports` | 訂正・削除依頼 | `category`, `work_id`, `creator_id`, `target_label`, `target_url`, `body`（10〜2000字）, `contact_email`, `status`, `admin_note`, `handled_by` |
| `system_events` | 自動処理の記録（**追記のみ**） | `kind`（`purge` `news_ingest` `poll_schedule`）, `status`, `source`, `summary`, `message` |
| `site_counters` | サイト全体の累計 | `cumulative_likes`（いいねの累計。減らない） |

**ビュー**

| ビュー | 内容 |
| --- | --- |
| `poll_option_results` | 選択肢ごとの得票数・割合（分母は「その他」を含む全投票数） |
| `issue_work_counts` | 社会問題ごとの公開中の作品数 |
| `creator_stats` | クリエイターごとの公開中の作品数・総いいね数 |

### 4.4 DB 側で守っているルール（トリガー・制約）

| ルール | 方法 |
| --- | --- |
| いいねは1人1作品1回。いいねの累計は取り消し・退会でも減らない | `likes` の主キー、`likes_after_change` |
| いいね数・コメント数・フォロワー数を自動で更新 | `likes_after_change`、`comments_after_change`、`follows_after_change` |
| 投票は受付期間内だけ。1テーマ1人1票。投票は変更できない | `poll_votes_check_open`、一意制約、`poll_votes_forbid_change` |
| 選択肢は同じテーマのものだけ | `poll_votes` の複合外部キー |
| 投稿の記録・作成権限の履歴・運営の操作・自動処理の記録は書き換えられない | `forbid_modification` / `submissions_forbid_change` |
| 削除した日時を自動で入れる（戻したら消す） | `set_deleted_at`（作品・コメント・ニュース） |
| サインアップ時にプロフィールを作る | `on_auth_user_created`（`handle_new_auth_user`） |
| 課金の上限判定 | ルールはアプリ（[src/lib/billing.ts](../src/lib/billing.ts)）。保存時にクリエイター単位のロック（`pg_advisory_xact_lock`）を取ってから判定 |

### 4.5 DB の関数

| 関数 | 内容 | 呼ぶ人 |
| --- | --- | --- |
| `record_page_view(kind, target)` | 作品・社会問題の閲覧を1回数える（作品の閲覧は社会問題の閲覧にも数える） | アプリのサーバー（`/api/views`） |
| `ingest_news(items, feed_url, source)` | ニュースを登録。社会問題のタグで結び付け、当てはまらないものは登録しない。確認待ちで保存 | GitHub Actions／運営画面（service_role のみ） |
| `purge_deleted_content(retention, source)` | 削除から30日の作品・コメント、2週間のニュース、使われなくなった出典を完全に削除 | pg_cron（毎日 3:15） |
| `schedule_next_poll(source)` | 明日の議論テーマを用意（候補から3週間のテーマを作る／なければ受付中のテーマを1日延ばす） | pg_cron（毎晩 23:30）／運営画面 |
| `record_system_event(...)` | 自動処理の失敗などを記録 | 取得処理（service_role のみ） |

### 4.6 マイグレーション

| ファイル | 内容 |
| --- | --- |
| `20261213000000_initial_schema.sql` | 初期スキーマ（社会問題・作品・ユーザー・いいね・議論・課金・注目度・ニュース・RLS） |
| `20261214000000_moderation.sql` | 承認待ち・差し戻し、運営の操作の記録 |
| `20261215000000_purge_deleted.sql` | `deleted_at` と30日後の完全削除（pg_cron） |
| `20261216000000_news.sql` | ニュースの取得元・確認待ち・`ingest_news()` |
| `20261217000000_page_views.sql` | 閲覧数（`work_daily_views`、`record_page_view()`） |
| `20261218000000_creator_applications.sql` | クリエイター登録の申請 |
| `20261219000000_system_events.sql` | 自動処理の記録 |
| `20261220000000_poll_candidates.sql` | 議論テーマの候補と毎晩の自動準備 |
| `20261221000000_poll_three_weeks.sql` | 議論テーマを3週間に |
| `20261222000000_news_delete.sql` | ニュースの削除と2週間後の完全削除 |
| `20261223000000_reports.sql` | 訂正・削除依頼 |

基本データは [supabase/seed.sql](../supabase/seed.sql)、デモデータは [supabase/demo-data.sql](../supabase/demo-data.sql)（`npm run db:seed-demo`）。

---

## 5. 自動処理（バッチ）

| 処理 | 時刻（日本時間） | 手段 | 記録 |
| --- | --- | --- | --- |
| ニュースの取り込み | 毎朝 6:00 | GitHub Actions（[.github/workflows/fetch-news.yml](../.github/workflows/fetch-news.yml)） → `ingest_news()` | `system_events`（`news_ingest`） |
| 削除済みの完全削除 | 毎日 3:15 | pg_cron `purge-deleted-content` | `system_events`（`purge`）。失敗は `cron.job_run_details` |
| 議論テーマの自動準備 | 毎晩 23:30 | pg_cron `schedule-next-poll` | `system_events`（`poll_schedule`） |

計画だけのもの（社会問題の日次集計、件数のずれの修正、期限の通知、画像の片付けなど）は [batch-jobs.md](batch-jobs.md) にあります。
期限切れ・月ごとの件数のリセット・投票の締め切りは、バッチで状態を書き換えず、日時と比べて判定します。

---

## 6. 公開前に確認すること

各ドキュメントに書かれている「未実装」「決めていただきたいこと」と、今回キャプチャを撮って気づいた点を集めました。

### 6.1 必ず対応すること

- [x] **プライバシーポリシーの【 】を埋める**：運営者名（R）・連絡先・制定日（2026年12月17日）・保存先（シンガポール）・ホスティング（Cloudflare, Inc.・米国）は記入済み。代表者と決済代行の行は削除。住所の行は削除。専門家の確認（[privacy.md](privacy.md)）
- [ ] **ニュースの取得元の利用規約を確認する**：NHK などの RSS は個人・非営利に限ることが多い。有料機能があるため、許諾を取るか取得元を変える（[news.md](news.md) 4章）
- [ ] **本番の環境変数**：`DATA_SOURCE=postgres`、`DATABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（ブラウザに出さない）、`NEXT_PUBLIC_SITE_URL`。`ENABLE_DEMO_LOGIN` は設定しない
- [ ] **Supabase の設定**：Authentication → URL Configuration の Redirect URLs に本番の URL を登録（[auth.md](auth.md)）
- [ ] **pg_cron の予約を確認**：`select * from cron.job;` に `purge-deleted-content` と `schedule-next-poll` があること
- [ ] **GitHub Actions の Secrets**：`SUPABASE_URL`、`SUPABASE_SECRET_KEY`
- [ ] **議論テーマの候補を入れておく**：候補が0件だと受付中のテーマが1日ずつ延び続ける。受付中のテーマもないと議論ページが空になる
- [ ] **運営アカウントを作る**：`users.role = 'admin'` にする（[auth.md](auth.md)）
- [ ] **デモデータを入れたままにしない**：本番 DB にデモデータ（サンプルの票数・閲覧数など）が入っていれば消す

### 6.2 Cloudflare で公開するための作業

ホスティングは Cloudflare に決まりました。Next.js は OpenNext（`@opennextjs/cloudflare`）で Workers に載せます。手順は [cloudflare.md](cloudflare.md)。

**必ず直すこと（公開前）**

- [x] **DB の接続をリクエストごとにする**：Workers では Hyperdrive 経由で、リクエストごとに接続を作るようにした（[src/lib/repository/index.ts](../src/lib/repository/index.ts)）。Node.js（`npm run dev`）では今までどおり
- [x] **ビルドとデプロイの設定**：`@opennextjs/cloudflare`・`wrangler`、[wrangler.jsonc](../wrangler.jsonc)、[open-next.config.ts](../open-next.config.ts)、`npm run cf:build` / `preview` / `deploy`
- [x] **秘密の値を Worker に入れない**：OpenNext は `.env.local` を Worker に埋め込むため、ビルドの間だけ退避し、入っていないことを確かめてからデプロイする（[scripts/cloudflare.mjs](../scripts/cloudflare.mjs)、[cloudflare.md](cloudflare.md) 3章）
- [x] **Hyperdrive を作り、id を wrangler.jsonc に入れる**（[cloudflare.md](cloudflare.md) 2章）
- [ ] **最初のデプロイの後に、`*.workers.dev` で動作を確かめる**：手元の PC は Windows のスマート アプリ コントロールで Workers を動かせず、Workers の上での動作はまだ確かめていない（[cloudflare.md](cloudflare.md) 5・7章）
- [ ] **`NEXT_PUBLIC_SITE_URL` に本番の URL を入れてからビルドする**、Supabase の Redirect URLs に本番の URL を登録する
- [x] **プライバシーポリシー**：ホスティング事業者に Cloudflare, Inc.（米国）、保存先にシンガポール（Supabase の ap-southeast-1）を記入
- [x] **動画の投稿を止める**：投稿画面の種類はイラストだけにし、サーバー側でも動画を受け付けない（「動画の投稿は準備中です」）。再開するときは [src/lib/format.ts](../src/lib/format.ts) の `SUBMITTABLE_WORK_TYPES` に `"video"` を足す

**画像・動画の保存先（公開後に対応）**

画像（R2）と動画（YouTube の URL）の作業は公開後に回し、まず公開する（2026-12-17 決定）。公開の時点では、作品画像はプレースホルダーのまま。動画は投稿を止めておく（すでにある動画の作品は、作品DBに出るが動画は見られない）。

| 対象 | 方式 | 状態 | 理由 |
| --- | --- | --- | --- |
| 動画 | **YouTube の URL**（サイトには動画を保存しない） | **決定（当面）** | 保存・配信の費用がかからない。再生は YouTube の埋め込みプレーヤー |
| 画像・イラスト | **R2** | 推奨（未決定） | 外への転送料が無料。Workers から binding で直接使える。S3 と同じ API。ブラウザから直接アップロードできる（presigned URL） |

- 動画を自前で持つ必要が出たら、短いクリップは R2（mp4 を `<video>` で再生）、長いものは Cloudflare Stream（変換・画質の自動切り替えあり。保存・再生した分数で課金）を検討する。

**動画を YouTube の URL にするための作業（公開後）**

- [ ] **DB**：作品に動画の列を足す（例：`works.youtube_video_id text`。URL ではなく動画 ID を保存し、表示のときに URL を組み立てる）。種類が `video` の作品では必須、それ以外では NULL という制約を付ける
- [ ] **投稿画面**（[src/components/SubmitForm.tsx](../src/components/SubmitForm.tsx)）：種類が動画のときは、画像の代わりに「YouTube の URL」の入力欄を出す。`youtube.com/watch?v=`・`youtu.be/`・`youtube.com/shorts/` の形を受け付け、動画 ID を取り出す。サーバー側（[src/app/actions.ts](../src/app/actions.ts)）でも同じ確認をする
- [ ] **存在の確認**：投稿のときに YouTube の oEmbed（`https://www.youtube.com/oembed?url=…`）で、動画があること、埋め込みが許可されていることを確かめる。タイトルとチャンネル名も取れる
- [ ] **表示**：作品ページは `https://www.youtube-nocookie.com/embed/{id}` の iframe で再生する。一覧のサムネイルは `https://i.ytimg.com/vi/{id}/hqdefault.jpg` を使う（R2 に保存しなくてよい）
- [ ] **持ち主の確認**（J4、[batch-jobs.md](batch-jobs.md)）：他人の動画を自分の作品として投稿されるのを防ぐ。oEmbed のチャンネル（`author_url`）と、クリエイターが登録したチャンネルを比べる案。クリエイターの登録項目に「YouTube チャンネル」を足す必要がある
- [ ] **消された動画**：YouTube 側で削除・非公開にされると再生できなくなる。定期的に oEmbed で確かめ、見られない作品を運営に知らせるかどうかを決める
- [ ] **プライバシーポリシー**：再生すると YouTube（Google）に閲覧の情報が送られ、Cookie が使われることを「4. Cookie」と「6. 取り扱いの委託（外部サービス）」に書き足す（[privacy.md](privacy.md)）
- [ ] **投稿ガイドライン**：動画は YouTube に公開（または限定公開）し、埋め込みを許可しておくことを書く

**R2 を使う場合の関連する作業（画像。公開後）**

- `works.image_path` に R2 のキーを入れる
- 画像は R2 のカスタムドメインから配信し、縮小は Cloudflare Images の変換を使う
- 投稿をやめた画像はライフサイクルルールで消す
- 完全に削除した作品のファイルは Workers の Cron Triggers で消す（pg_cron からは R2 を操作できないため。[batch-jobs.md](batch-jobs.md) の B5）
- [batch-jobs.md](batch-jobs.md) と [database.md](database.md) 8章には「Supabase Storage」を前提にした記述が残っているので、画像の保存先が決まったら直す。

**そのままでよいもの**

- pg_cron の処理（完全削除・議論テーマの準備）は Supabase の中で動くので変えなくてよい。
- ニュースの取得は GitHub Actions のままでよい。Workers の Cron Triggers に移すこともできる。

### 6.3 未実装・未定（公開の範囲を決めること）

| 項目 | 今の状態 | 影響 |
| --- | --- | --- |
| 決済・料金 | 未実装・金額未定 | イラストの30件目以降は誰も投稿できない |
| 画像の保存先 | R2 を推奨（[6.2](#62-cloudflare-で公開するための作業)）。未実装。**公開後に対応** | 作品画像はプレースホルダー。投稿画面の画像アップロードは準備中 |
| 動画（YouTube の URL） | 決定。未実装。**公開後に対応**（DB の列・投稿画面の入力欄・埋め込みの表示がない） | 公開の時点では動画の投稿を止めている |
| 退会 | 機能なし | 窓口で受け付ける（プライバシーポリシーに記載） |
| 通知（メール） | なし | 作成権限の期限・自動処理の失敗は画面を開かないと分からない |
| 注目度の元データ | 閲覧数だけ実データ。作品投稿・コメント・ニュース言及の日次集計（B1）は未実装 | 注目度・トレンドが実態と合わない |
| 殿堂入りの基準 | 未定（今は編集部ピックアップ） | [ranking.md](ranking.md) 5章 |
| 稼働終了（いいねの累計が上限に達したとき） | 残り件数の表示だけ | 上限を超えたときの動作がない |
| 訂正・削除依頼のスパム対策 | 見えない入力欄だけ | 送信回数の制限がない |
| 社会問題・タグ・特集の編集画面 | なし | SQL Editor で編集する |

### 6.4 画面を見て気づいた点

- **ホームの議論テーマの見出しと残り時間**：ホームでは「今日の議論テーマ」「残り23時間」と出ている。デモデータの議論テーマが1日ずつのため（DB の既定の見出しは「議論テーマ」、期間は3週間に変更済み）。本番のテーマで表示を確認する。
- **ヘッダーのメニュー**：ログインしていないときは「クリエイター」のメニューがなく、ログインすると出る。意図どおりか確認する。
- **運営画面のキャプチャ**：モックでは承認待ち・依頼・確認待ちのニュースが0件のため、一覧が空の状態で写っている。件数があるときの表示（赤っぽいタブ・ボタン）は実データで確認する。
