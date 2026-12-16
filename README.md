# 風刺の広場

社会問題と、それに紐づく風刺作品（イラスト・動画）を出典付きで検索できるデータベースサイト。

- Next.js 15 (App Router) + React 19 + TypeScript
- スタイル: 素の CSS（`src/app/globals.css`）
- データ: リポジトリ層の裏にあるインメモリのモックデータ（DB はまだ決めていない）

## 起動

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
npm run typecheck
npm run deploy     # Cloudflare Workers にデプロイ（docs/cloudflare.md）
```

> モックデータ（`src/lib/repository/mock-data.ts` など）を編集したら、開発サーバーを再起動してください。データはプロセス全体で1つのインスタンスに保持しているため、ホットリロードだけでは反映されません。

## ページ

| パス | 内容 |
| --- | --- |
| `/` | ホーム（特集・社会問題 DB・人気作品・注目トピック・投票・ニュース・クリエイター） |
| `/issues`, `/issues/[slug]` | 社会問題 DB（カテゴリ・並び替え・検索）と詳細（注目度グラフ・出典・関連作品） |
| `/works`, `/works/[id]` | 作品 DB（種類・カテゴリ・掲載時期・表示条件での絞り込み、グリッド/リスト表示、ページ送り）と詳細 |
| `/ranking` | 今週・今月・殿堂入りのランキング |
| `/trends` | 注目度の推移と前週比 |
| `/creators`, `/creators/[id]` | クリエイター一覧と詳細 |
| `/debate` | 今日の議論テーマ（投票） |
| `/search` | 横断検索 |
| `/login` | ログイン（メールアドレス＋パスワード）。開発中はデモアカウントも選べる |
| `/signup` | 新規登録 |
| `/forgot-password`・`/account/password` | パスワードの再設定・変更 |
| `/submit` | 作品投稿（クリエイターで作成権限が有効な場合のみ。課金の警告あり） |
| `/account` | マイページ（作成権限の状態と再確認、今月の投稿数と課金状況） |
| `/creator-apply` | クリエイター登録の申請（一般ユーザー。運営が承認するとクリエイターになる） |
| `/admin` | 運営管理（概要・最近の操作） |
| `/admin/works` | 作品の承認・差し戻し・非公開・削除、編集部ピックアップ |
| `/admin/comments` | コメントの非表示・削除 |
| `/corrections` | 訂正・削除依頼のフォーム（作品・クリエイターのページから対象を入れて開ける） |
| `/admin/reports` | 訂正・削除依頼への対応（未対応・対応済み・対応しない、運営のメモ） |
| `/news` | ニュースの一覧（運営が表示を承認したもの。カテゴリ・キーワード・社会問題で絞り込み） |
| `/admin/polls` | 議論テーマ（1つ3週間）の候補（受付中のテーマが終わる夜に、次のテーマになる。候補がなければ受付中のテーマを1日ずつ延ばす）、日付を決めたテーマの作成、予定・受付中・締め切りの一覧 |
| `/admin/news` | 毎朝取り込んだニュースの確認（表示する・しない）、取得元の管理 |
| `/admin/creators` | クリエイター登録の申請の承認・却下、作成権限のフラグ・停止、課金状況 |
| `/about`・`/privacy` ほか | 運営方針・プライバシーポリシー・ガイドラインなどの静的ページ（本文は [src/app/(info)/[slug]/page.tsx](src/app/(info)/[slug]/page.tsx)） |

作品 DB の絞り込みはすべて URL のクエリに入る（例: `/works?q=増税&type=one-panel&cat=economy&period=1m&sourced=1`）。そのため URL を共有・ブックマークでき、JavaScript が無効でも動く。

## ディレクトリ構成

```
src/
  app/                    ページ（Server Components）と Server Action
  components/             UI 部品（"use client" はフォーム・投票・フォロー・ナビのみ）
  lib/
    types.ts              ドメイン型（Issue, Work, Creator, Source ...）
    format.ts             表示用の書式とラベル
    work-query.ts         作品 DB の URL ⇔ 検索条件の変換
    repository/
      types.ts            Repository インターフェース
      mock-repository.ts  インメモリ実装
      mock-data.ts        モックデータ（DB 導入時のシードにも使える）
      index.ts            getRepository()：使う実装を選ぶ場所
```

## DB の導入方法

ページは `getRepository()` を通してだけデータにアクセスする。読み書き先は環境変数 `DATA_SOURCE` で切り替える。

| `DATA_SOURCE` | 実装 | 内容 |
| --- | --- | --- |
| `mock`（既定） | [mock-repository.ts](src/lib/repository/mock-repository.ts) | インメモリのサンプルデータ。再起動で変更は消える |
| `postgres` | [postgres-repository.ts](src/lib/repository/postgres-repository.ts) | Supabase の DB（`DATABASE_URL` に接続） |

DB は Supabase を使う。スキーマは [supabase/migrations/](supabase/migrations/)、基本データは [supabase/seed.sql](supabase/seed.sql)、接続設定の雛形は [.env.example](.env.example)、デモ用データのシードは `npm run db:seed-demo`。手順は [docs/database.md](docs/database.md) の0章を参照。ログインは Supabase Auth（[docs/auth.md](docs/auth.md)）。

## ドキュメント

- [docs/release-overview.md](docs/release-overview.md)：公開前まとめ（DB・機能・画面キャプチャ・公開前の確認事項）
- [docs/cloudflare.md](docs/cloudflare.md)：Cloudflare Workers での公開（OpenNext・Hyperdrive・デプロイの手順）
- [docs/database.md](docs/database.md)：DB 設計案（推奨構成、テーブルと項目、移行手順）
- [docs/works-db.md](docs/works-db.md)：作品DBの各項目・絞り込み・いいね・コメント
- [docs/trends.md](docs/trends.md)：トレンド分析（注目度・前週比・傾向ラベルの計算方法と注意点）
- [docs/ranking.md](docs/ranking.md)：ランキング（各タブの対象と並び順、殿堂入りの現状と基準案）
- [docs/debate.md](docs/debate.md)：議論テーマと、過半数の結果を社会問題に表示する「市民の関心」
- [docs/access-and-billing.md](docs/access-and-billing.md)：ログインの有無で分ける機能、課金ルール、作成権限の定期確認
- [docs/auth.md](docs/auth.md)：ログイン（Supabase Auth）、デモログイン、Supabase 側の設定、運営・クリエイターにする方法
- [docs/news.md](docs/news.md)：ニュースの毎朝の取り込み（GitHub Actions）、社会問題への結び付け、運営の確認、関連ニュース
- [docs/privacy.md](docs/privacy.md)：プライバシーポリシーの、公開前に差し替える箇所と、本文と実装を合わせておく点
- [docs/moderation.md](docs/moderation.md)：投稿の審査（承認待ち）と運営管理画面でできること
- [docs/batch-jobs.md](docs/batch-jobs.md)：バッチ処理（定期バッチ・ジョブキューにする処理と、操作と同時に行う処理の区別）

## 未実装（TODO）

- **認証**：今はデモ用。Cookie にユーザーIDを入れているだけ。
- **永続化**：DB がないため、いいね・コメント・投票・フォロー・投稿・作成権限の変更はサーバーのメモリ上にあり、再起動で消える。
- **決済**：未実装で、料金も未定。課金対象かどうかの判定と表示まで実装済み。
- **稼働終了**：いいねの累計が上限（2,696,638）を超えたときの動作は未実装。残り件数の表示と累計の集計（`src/lib/operation.ts`）まで実装済み。
- **画像**：画像ストレージが未定のため、作品画像はプレースホルダー。
- **その他**：クリエイター登録、訂正・削除依頼フォーム、運営ページの本文。
