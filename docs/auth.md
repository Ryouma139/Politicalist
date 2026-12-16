# ログイン（Supabase Auth）

ログインは Supabase Auth の **メールアドレス＋パスワード** です。ログイン状態は Supabase が Cookie で管理し、Supabase Auth のユーザー ID は `public.users` の ID と同じです（サインアップ時にトリガーで `public.users` の行ができる）。

## 1. 画面

| URL | 内容 |
| --- | --- |
| `/login` | ログイン。開発中は、その下にデモアカウントの一覧も出る |
| `/signup` | 新規登録（表示名・メールアドレス・パスワード） |
| `/forgot-password` | パスワードの再設定のメールを送る |
| `/account/password` | パスワードの変更（再設定のメールのリンクからもここに来る） |
| `/auth/callback` | 確認メール・再設定メールのリンクの戻り先（画面はない） |

- **新規登録**：登録すると確認メールが届き、リンクを開くと登録が完了してログインした状態になる。役割は一般ユーザー（`member`）。
- **パスワード**：8文字以上。
- **登録済みかどうかを外から調べられないように**、登録・再設定では、登録済みのメールアドレスでも同じ文を表示する。

## 2. デモログイン

アカウントを選ぶだけでログインできる仕組みは、**開発中（`npm run dev`）だけ** 使えます。

- 本番（`npm run build` → `npm start`）では、デモアカウントの一覧が出ず、デモの Cookie も無視される。
- 本番でも使う場合だけ、環境変数 `ENABLE_DEMO_LOGIN=1` を設定する。Cookie にユーザー ID を入れるだけで改ざんを防げないため、公開するサイトでは使わない。
- 両方でログインしている場合は、Supabase Auth のログインを優先する。

## 3. Supabase のダッシュボードでの設定

### URL（必須）

**Authentication → URL Configuration**

| 項目 | 値（開発） | 値（本番） |
| --- | --- | --- |
| Site URL | `http://localhost:3000` | 本番の URL（例：`https://example.jp`） |
| Redirect URLs | `http://localhost:3000/auth/callback` | `https://example.jp/auth/callback` |

本番では、環境変数 `NEXT_PUBLIC_SITE_URL` にも本番の URL を入れます。メールのリンクの戻り先は、この値（なければアクセスされたホスト名）から作ります。

### メールの送信（本番の前に必須）

Supabase の標準のメール送信は、**プロジェクトのメンバー（チームに招待したアドレス）にしか送れません**。送れる数も1時間に数通だけです。一般の人が新規登録できるようにするには、次のどちらかが必要です。

- **独自の SMTP を設定する**（推奨）：Authentication → Emails → SMTP Settings。Resend・SendGrid・Amazon SES などのメール送信サービスの情報を入れる。
- **メールの確認をなくす**：Authentication → Sign In / Providers → Email の「Confirm email」をオフ。登録するとすぐログインできるが、他人のメールアドレスでも登録できてしまう。パスワードの再設定のメールは送れないまま。

### メールの文面（任意）

標準の確認メールのリンクは、**メールを送ったのと同じブラウザで開いたときだけ** 使えます（PKCE という仕組みのため）。スマートフォンのメールアプリで開くと失敗することがあります。別のブラウザでも使えるようにするには、**Authentication → Emails → Templates** で、リンクを次の形に変えます（`/auth/callback` はどちらの形にも対応済み）。

| テンプレート | リンク |
| --- | --- |
| Confirm signup | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/account?welcome=1` |
| Reset Password | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/account/password` |

## 4. 運営・クリエイターにする

新規登録したユーザーは一般ユーザーです。クリエイターには、本人が `/creator-apply` から申請し、運営が `/admin/creators` で承認するとなれます（[access-and-billing.md](access-and-billing.md) 5章）。運営にするには、今は Supabase の **SQL Editor** で次を実行します（`you@example.com` を置き換える）。下の「クリエイターにする」SQL は、申請を通さずに直接クリエイターにするときだけ使います。

**運営にする**

```sql
update users set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

**クリエイターにする**（クリエイター名・頭文字・紹介文を入れる）

```sql
with u as (
  update users set role = 'creator'
  where id = (select id from auth.users where email = 'you@example.com')
  returning id
), c as (
  insert into creators (user_id, name, initial, bio)
  select id, 'クリエイター名', 'ク', '紹介文' from u
  returning id
)
insert into creator_permissions (creator_id) select id from c;
```

役割を変えると、次にページを開いたときから反映されます（ログインし直す必要はない）。

## 5. しくみ

| ファイル | 役割 |
| --- | --- |
| [src/lib/supabase/server.ts](../src/lib/supabase/server.ts) | サーバーで使う Supabase クライアント（公開キーで動く。DB のデータは読めない） |
| [src/middleware.ts](../src/middleware.ts) | ページを開くたびにログインのトークンを確かめ、期限が近ければ更新する。ログインの Cookie がないときは何もしない |
| [src/lib/auth.ts](../src/lib/auth.ts) | `getCurrentUser()`。トークンの署名を検証してユーザー ID を取り出し、リポジトリでユーザーを引く。1回の表示の中では結果を使い回す |
| [src/app/auth-actions.ts](../src/app/auth-actions.ts) | ログイン・新規登録・パスワード再設定・ログアウトの処理 |
| [src/app/auth/callback/route.ts](../src/app/auth/callback/route.ts) | メールのリンクを受け取り、ログインした状態にする |

- **メールでのログインに必要な設定**：`NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_ANON_KEY` と、`DATA_SOURCE=postgres` が必要。モックのデータ（`DATA_SOURCE=mock`）には Supabase のユーザーがいないため、メールでのログインは使えない（デモログインは使える）。
- **DB の読み書き**：今までどおり `DATABASE_URL` 経由のリポジトリで行う。Supabase のクライアントは認証だけに使う。

## 6. まだないもの

| 項目 | 内容 |
| --- | --- |
| Google・X などでのログイン | Supabase の Providers で有効にし、ボタンを足す |
| 表示名・メールアドレスの変更 | マイページから変える |
| 退会 | アカウントの削除と、コメント・いいねの扱い（[database.md](database.md) 8章） |
| 役割の変更画面 | 運営画面からユーザーを運営にする（クリエイターは申請と承認でなれる） |
