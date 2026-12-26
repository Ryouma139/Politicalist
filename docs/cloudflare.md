# Cloudflare での公開

Next.js を OpenNext（`@opennextjs/cloudflare`）で Cloudflare Workers に載せて公開します。DB は今までどおり Supabase で、Workers からは **Hyperdrive**（Cloudflare の DB 接続プール）を通してつなぎます。

| ファイル | 内容 |
| --- | --- |
| [wrangler.jsonc](../wrangler.jsonc) | Worker の設定（名前、Hyperdrive、`DATA_SOURCE` など） |
| [open-next.config.ts](../open-next.config.ts) | OpenNext の設定（既定のまま） |
| [scripts/cloudflare.mjs](../scripts/cloudflare.mjs) | ビルド・手元での確認・デプロイ。秘密の値を Worker に入れないようにする |
| [src/lib/repository/index.ts](../src/lib/repository/index.ts) | Workers ではリクエストごとに DB の接続を作る |

## 1. コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run cf:build` | Workers 向けにビルドする（`.open-next/` にできる） |
| `npm run preview` | ビルドして、手元で Workers として動かす（http://localhost:8787）。DB は `.env.local` の `DATABASE_URL` に直接つなぐ |
| `npm run deploy` | ビルドして Cloudflare にデプロイする |

`npm run dev` はこれまでどおり Node.js で動きます（Hyperdrive は使わず `DATABASE_URL` でつなぐ）。

## 2. 初回の準備

1. **Cloudflare にログイン**：`npx wrangler login`
2. **Hyperdrive を作る**：Supabase の接続文字列（ダッシュボードの Connect →「Session pooler」、ポート 5432。`.env.local` の `DATABASE_URL` と同じもの）を渡します。
   ```bash
   npx wrangler hyperdrive create politicalist-db --connection-string="postgresql://postgres.xxxx:パスワード@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"
   ```
   表示された `id` を [wrangler.jsonc](../wrangler.jsonc) の `hyperdrive[0].id` に入れます（作成済み：Hyperdrive「politicalist」）。
   - Transaction pooler（ポート 6543）は使わない。Hyperdrive が自分で接続をまとめるため、二重になる。
3. **ブラウザ用の値**：`NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_ANON_KEY`・`NEXT_PUBLIC_SITE_URL` は **ビルドのときに** 埋め込まれます。`npm run deploy` は `.env.local` からこの3つだけを読むので、本番の URL（`NEXT_PUBLIC_SITE_URL`）を `.env.local` に入れてからデプロイします。
4. **デプロイ**：`npm run deploy`。表示された `*.workers.dev` の URL で動くことを確かめます。
5. **独自ドメイン**：Cloudflare のダッシュボードの Workers & Pages → politicalist → Settings → Domains & Routes で追加します。
6. **Supabase の設定**：Authentication → URL Configuration の Site URL と Redirect URLs に、本番の URL（`https://…/auth/callback` を含む）を登録します（[auth.md](auth.md)）。

Worker の実行時に必ず要る秘密の値はありません。「経緯」の候補を AI で作る機能を使うときだけ、`npx wrangler secret put ANTHROPIC_API_KEY` で API キーを入れます（[news.md](news.md) 5.1章）（DB は Hyperdrive、`DATA_SOURCE=postgres` は wrangler.jsonc の `vars`）。`SUPABASE_SERVICE_ROLE_KEY` は Worker では使わず、ニュースの取得（GitHub Actions）とデモデータの投入だけで使います。

## 3. 秘密の値を Worker に入れない

OpenNext は、ビルドのときに `.env`・`.env.local` などの中身を **すべて** Worker に埋め込みます。`.env.local` には DB のパスワード（`DATABASE_URL`）と秘密キー（`SUPABASE_SERVICE_ROLE_KEY`）があるので、そのままビルドすると秘密の値が Cloudflare に上がります。

そのため、ビルドは必ず `npm run cf:build`・`npm run preview`・`npm run deploy` から行います（`npx opennextjs-cloudflare build` を直接使わない）。[scripts/cloudflare.mjs](../scripts/cloudflare.mjs) が次のことをします。

1. ビルドの間だけ `.env.local` を `.env.local.cloudflare-build` に退避し、`NEXT_PUBLIC_*` だけを環境変数で渡す（途中で止まっても、次に動かしたときに戻す）
2. ビルドの後、`.open-next/cloudflare/next-env.mjs` に `DATABASE_URL`・`SUPABASE_SERVICE_ROLE_KEY` が入っていないことを確かめる。入っていたらデプロイしない

`.env` や `.env.production` は退避しないので、秘密の値を書かないでください（書くと 2 で止まります）。

## 4. DB の接続（Workers と Node.js の違い）

| | Node.js（`npm run dev`・`npm start`） | Workers |
| --- | --- | --- |
| つなぎ方 | `DATABASE_URL` | Hyperdrive（binding 名 `HYPERDRIVE`） |
| 接続 | プロセス全体で1つのプールを使い回す | **リクエストごとに作る**（リクエストをまたいで使い回すとエラーになるため） |

- 判定は [src/lib/repository/index.ts](../src/lib/repository/index.ts) の `getRepository()`。Workers かどうかは `navigator.userAgent` で見て、同じリクエストの中では同じ接続を使う（OpenNext の `getCloudflareContext()` の `ctx` ごと）。
- プリペアドステートメントは使わない（`prepare: false`）。課金の判定で使うロックはトランザクション単位（`pg_advisory_xact_lock`）なので、Hyperdrive の接続の使い回しと両立する。
- Supabase の DB の関数・pg_cron（完全削除・議論テーマの準備）は DB の中で動くので、ホスティングに関係なくそのまま動く。

## 5. Windows で使うときの注意

- OpenNext は Windows を完全にはサポートしていません（ビルドの最初に警告が出る）。ビルドとデプロイは動くことを確かめていますが、うまくいかないときは WSL で実行してください。
- **`npm run preview` は、Windows の「スマート アプリ コントロール」が有効だと動きません**。手元で Workers を動かすプログラム（`workerd.exe`）がブロックされるためです（`spawn UNKNOWN` のエラー）。その場合は WSL で動かすか、デプロイして `*.workers.dev` で確かめます。
- 代わりに、Cloudflare の **Workers Builds**（GitHub のリポジトリをつなぐと、push のたびに Cloudflare 側でビルド・デプロイする）を使うこともできます（6章）。

## 6. GitHub 連携（Workers Builds）

GitHub のリポジトリを Cloudflare につなぐと、`main` に push するたびに Cloudflare 側でビルドとデプロイが行われます。Cloudflare 側には `.env.local` がないので、3章の問題は起きません。

Workers & Pages → politicalist → Settings → Build で設定します。

| 項目 | 値 |
| --- | --- |
| Build command | `npm run cf:build`（ビルドの後、秘密の値が入っていないかも確かめる） |
| Deploy command | `npx opennextjs-cloudflare deploy`（既定の `npx wrangler deploy` では動かない） |
| Build variables | `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`NEXT_PUBLIC_SITE_URL`（ビルドのときに埋め込むので、実行時の Variables ではなくビルド用に入れる） |

- `DATABASE_URL`・`SUPABASE_SERVICE_ROLE_KEY` は入れない（Worker では使わない）。
- Cloudflare の Worker の名前は、[wrangler.jsonc](../wrangler.jsonc) の `name`（と `services` の `service`）と同じにする。違うとビルドが失敗する。
- Hyperdrive の id（2章）を wrangler.jsonc に入れてから push する。

## 7. まだ確かめていないこと

- 実際の Cloudflare の上での動作（Hyperdrive 経由の DB の読み書き、ログイン、Server Actions）。手元の PC では 5章の理由で Workers として動かせなかったので、最初のデプロイの後に `*.workers.dev` で主なページと操作（ログイン、いいね、投稿、運営の承認）を確かめる。
