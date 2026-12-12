// デモ用のサンプルデータを、Supabase の SQL Editor に貼り付けて実行できる SQL ファイルに書き出す。
//   npm run db:demo-sql   → supabase/demo-data.sql
// DB に接続せずにサンプルデータを入れたいとき（接続文字列が使えないときなど）に使う。
// 中身は npm run db:seed-demo と同じ（scripts/seed/demo-data.ts）。手元の PGlite（WASM 版 PostgreSQL）に
// 本物のマイグレーションを流してシードし、その結果を SQL にする。
// 日付（注目度の日次データ・議論テーマ・投稿の記録など）は、書き出した日を基準に作られる。

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { seedDemoData } from "./seed/demo-data";

const OUT = "supabase/demo-data.sql";
const PORT = 54331;

// Supabase Auth の auth.users のうち、このスクリプトが使う列だけを持つ仮の表（PGlite 用）
const AUTH_STUB = `
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);`;

// 入れる順番（外部キーの順）。users は auth.users から自動で作られるので別に扱う
const TABLES = [
  "sources",
  "issues",
  "issue_relations",
  "tags",
  "issue_tags",
  "issue_sources",
  "issue_daily_metrics",
  "creators",
  "creator_permissions",
  "works",
  "work_sources",
  "comments",
  "polls",
  "poll_options",
  "poll_option_issues",
  "features",
  "news_items",
  "news_item_works",
  "submissions",
];

/** JSON を SQL の文字列にする（ドル記号で囲む） */
function dollar(json: string): string {
  let tag = "json";
  while (json.includes(`$${tag}$`)) tag += "x";
  return `$${tag}$${json}$${tag}$`;
}

async function main() {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1" });
  await server.start();
  const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`, { prepare: false, max: 1, onnotice: () => {} });

  try {
    await sql.unsafe(AUTH_STUB);
    for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
      await sql.unsafe(readFileSync(`supabase/migrations/${f}`, "utf8"));
    }
    await sql.unsafe(readFileSync("supabase/seed.sql", "utf8"));
    await seedDemoData(
      sql,
      async (u) => {
        const [r] = await sql<{ id: string }[]>`
          insert into auth.users (email, raw_user_meta_data)
          values (${u.email}, ${sql.json({ display_name: u.displayName, demo_note: u.demoNote, demo_order: u.demoOrder })})
          returning id
        `;
        return r.id;
      },
      () => {},
    );

    const out: string[] = [];
    const today = new Date().toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });
    out.push(
      "-- =============================================================================",
      "-- デモ用のサンプルデータ（npm run db:demo-sql で生成。手で編集しない）",
      `-- 生成日: ${today}（注目度の日次データ・議論テーマの日付はこの日が基準）`,
      "-- 使い方: マイグレーションと seed.sql を適用した空の DB で、SQL Editor に貼り付けて実行する。",
      "-- 本番の DB には入れない。すでにデータがある場合は何もせずにエラーで止まる。",
      "-- デモ用ユーザー9人（demo-*@example.com、パスワードなし）を Supabase Auth に作る。",
      "-- =============================================================================",
      "",
      "begin;",
      "",
      "do $$",
      "begin",
      "  if exists (select 1 from issues) then",
      "    raise exception 'issues にすでにデータがあります。サンプルデータは空の DB にだけ入れられます。';",
      "  end if;",
      "  if exists (select 1 from auth.users where email like 'demo-%@example.com') then",
      "    raise exception 'デモ用ユーザー（demo-*@example.com）がすでにあります。Authentication の画面で削除してから実行してください。';",
      "  end if;",
      "end;",
      "$$;",
      "",
    );

    // 1. ユーザー。auth.users に入れると、トリガーで public.users が作られる。
    //    トークン類の列は NULL だと Supabase Auth が読めないため、空文字を入れる
    const users = await sql`
      select a.id, a.email, a.raw_user_meta_data, u.display_name, u.role
      from auth.users a join users u on u.id = a.id
      order by (a.raw_user_meta_data ->> 'demo_order')::int
    `;
    out.push(
      "-- ユーザー（Supabase Auth）",
      "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,",
      "                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,",
      "                        confirmation_token, recovery_token, email_change, email_change_token_new)",
      "select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),",
      `       '{"provider":"email","providers":["email"]}', u.raw_user_meta_data, now(), now(), '', '', '', ''`,
      `from jsonb_to_recordset(${dollar(JSON.stringify(users.map((u) => ({ id: u.id, email: u.email, raw_user_meta_data: u.raw_user_meta_data }))))}::jsonb)`,
      "  as u(id uuid, email text, raw_user_meta_data jsonb);",
      "",
      "-- 役割と表示名",
      "update users set role = j.role, display_name = j.display_name",
      `from jsonb_populate_recordset(null::users, ${dollar(JSON.stringify(users.map((u) => ({ id: u.id, display_name: u.display_name, role: u.role }))))}::jsonb) j`,
      "where users.id = j.id;",
      "",
      "-- カテゴリ（seed.sql と同じ）",
    );
    const cats = await sql`select * from categories order by sort_order`;
    out.push(
      "insert into categories",
      `select * from jsonb_populate_recordset(null::categories, ${dollar(JSON.stringify(cats))}::jsonb)`,
      "on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;",
      "",
      "-- 過去の議論テーマにも票を入れるため、受付期間のチェックを一時的に止める",
      "alter table poll_votes disable trigger poll_votes_check_open;",
      "",
    );

    for (const t of TABLES) {
      const rows = await sql`select coalesce(jsonb_agg(x), '[]'::jsonb) as j from ${sql(t)} x`;
      const json = JSON.stringify(rows[0].j);
      out.push(`-- ${t}（${(rows[0].j as unknown[]).length}件）`);
      out.push(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, ${dollar(json)}::jsonb);`, "");
    }

    // 票はユーザーと結び付かない票なので、件数だけをまとめて入れる
    const votes = await sql`
      select poll_id, option_id, created_at, count(*)::int as n
      from poll_votes group by poll_id, option_id, created_at order by poll_id, option_id
    `;
    out.push(
      `-- poll_votes（${votes.reduce((s, v) => s + v.n, 0)}件。ユーザーと結び付かない票）`,
      "insert into poll_votes (poll_id, option_id, user_id, created_at)",
      "select v.poll_id, v.option_id, null, v.created_at",
      `from jsonb_to_recordset(${dollar(JSON.stringify(votes))}::jsonb) as v(poll_id uuid, option_id uuid, created_at timestamptz, n int),`,
      "     generate_series(1, v.n);",
      "",
      "alter table poll_votes enable trigger poll_votes_check_open;",
      "",
    );

    // コメントを入れるとトリガーで作品のコメント数が増えるので、件数をサンプルの値に戻す
    const works = await sql`select id, like_count, comment_count from works`;
    const creators = await sql`select id, follower_count from creators`;
    const [likes] = await sql`select value::bigint as v from site_counters where key = 'cumulative_likes'`;
    out.push(
      "-- 件数（いいね数・コメント数・フォロワー数・いいねの累計）をサンプルの値にそろえる",
      "update works set like_count = j.like_count, comment_count = j.comment_count",
      `from jsonb_to_recordset(${dollar(JSON.stringify(works))}::jsonb) as j(id uuid, like_count int, comment_count int)`,
      "where works.id = j.id;",
      "update creators set follower_count = j.follower_count",
      `from jsonb_to_recordset(${dollar(JSON.stringify(creators))}::jsonb) as j(id uuid, follower_count int)`,
      "where creators.id = j.id;",
      `update site_counters set value = ${likes.v}, updated_at = now() where key = 'cumulative_likes';`,
      "",
      "commit;",
      "",
    );

    writeFileSync(OUT, out.join("\n"));
    console.log(`${OUT} を書き出しました（${Math.round(Buffer.byteLength(out.join("\n")) / 1024)} KB）`);
  } finally {
    await sql.end();
    await server.stop();
    await db.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
