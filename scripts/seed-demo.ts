// デモ用のサンプルデータを Supabase に入れる。
//   npm run db:seed-demo
// 必要な環境変数（.env.local に書く）:
//   DATABASE_URL               DB の接続文字列
//   NEXT_PUBLIC_SUPABASE_URL   デモユーザーを Supabase Auth に作るため
//   SUPABASE_SERVICE_ROLE_KEY  同上（サーバー専用キー）
// 空の DB にだけ入れられる。入れ直すときは DB を作り直す。本番の DB には入れない。

import { existsSync } from "node:fs";
import postgres from "postgres";
import { seedDemoData, type CreateAuthUser } from "./seed/demo-data";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function env(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`環境変数 ${name} がありません。.env.example を .env.local にコピーして値を入れてください。`);
    process.exit(1);
  }
  return v;
}

const databaseUrl = env("DATABASE_URL");
const supabaseUrl = env("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");

const sql = postgres(databaseUrl, { prepare: false, max: 1, onnotice: () => {} });

/** Supabase Auth の管理 API でユーザーを作る。同じメールのユーザーがいればその ID を使う */
const createAuthUser: CreateAuthUser = async (u) => {
  const res = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      // 旧形式のキー（eyJ… で始まる JWT）は Authorization にも入れる。
      // 新形式の secret キー（sb_secret_…）は JWT ではないので apikey だけで送る
      ...(serviceRoleKey.startsWith("eyJ") ? { Authorization: `Bearer ${serviceRoleKey}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: u.email,
      email_confirm: true, // 確認メールを送らない。パスワードは設定しないので、このアカウントでは本物のログインはできない
      user_metadata: { display_name: u.displayName, demo_note: u.demoNote, demo_order: u.demoOrder },
    }),
  });
  if (res.ok) return ((await res.json()) as { id: string }).id;

  const body = await res.text();
  if (res.status === 422 && /already|exists/i.test(body)) {
    const [r] = await sql<{ id: string }[]>`select id from auth.users where email = ${u.email}`;
    if (r) return r.id;
  }
  throw new Error(`Supabase Auth にユーザー ${u.email} を作れませんでした（${res.status}）: ${body}`);
};

seedDemoData(sql, createAuthUser)
  .then(() => console.log("サンプルデータを入れました。"))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
