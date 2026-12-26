// Cloudflare Workers 向けのビルド・手元での確認・デプロイ（docs/cloudflare.md）
//
//   node scripts/cloudflare.mjs build     ビルドだけ
//   node scripts/cloudflare.mjs preview   ビルドして手元で Workers として動かす（http://localhost:8787）
//   node scripts/cloudflare.mjs deploy    ビルドして Cloudflare にデプロイする
//
// なぜこのスクリプトを通すか:
//   OpenNext はビルドのときに .env.local などの中身をそのまま Worker に埋め込む。.env.local には
//   DATABASE_URL（DB のパスワード）や SUPABASE_SERVICE_ROLE_KEY（秘密キー）があるので、そのままデプロイすると
//   秘密の値が Cloudflare に上がってしまう。そこで:
//     1. ビルドの間だけ .env.local を退避し、ブラウザ用の NEXT_PUBLIC_* だけを環境変数で渡す
//     2. ビルドの後、Worker に秘密の値が入っていないことを確かめる（入っていたらデプロイしない）
//   Workers は DB に Hyperdrive でつなぐので、DATABASE_URL は要らない。
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { parseEnv } from "node:util";

const ENV_FILE = ".env.local";
const BACKUP = ".env.local.cloudflare-build";
const NEXT_ENV = ".open-next/cloudflare/next-env.mjs";
const FORBIDDEN = ["DATABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"];

const command = process.argv[2];
if (!["build", "preview", "deploy"].includes(command)) {
  console.error("使い方: node scripts/cloudflare.mjs build | preview | deploy");
  process.exit(1);
}

// 前回のビルドが途中で止まって退避したままなら、先に戻す
if (existsSync(BACKUP) && !existsSync(ENV_FILE)) renameSync(BACKUP, ENV_FILE);

const local = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
const publicEnv = Object.fromEntries(Object.entries(local).filter(([k]) => k.startsWith("NEXT_PUBLIC_")));

function run(args, env = {}) {
  const r = spawnSync("npx", args, { stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 1. ビルド（.env.local を退避して、NEXT_PUBLIC_* だけを渡す）
if (existsSync(ENV_FILE)) renameSync(ENV_FILE, BACKUP);
try {
  run(["opennextjs-cloudflare", "build"], publicEnv);
} finally {
  if (existsSync(BACKUP)) renameSync(BACKUP, ENV_FILE);
}

// 2. 秘密の値が Worker に入っていないか
const bundled = existsSync(NEXT_ENV) ? readFileSync(NEXT_ENV, "utf8") : "";
const leaked = FORBIDDEN.filter((k) => bundled.includes(`"${k}"`) || (local[k] && bundled.includes(local[k])));
if (leaked.length) {
  console.error(`\nWorker に秘密の値（${leaked.join(", ")}）が入っています。.env・.env.production などに書いていないか確かめてください。`);
  process.exit(1);
}
console.log("\n秘密の値が Worker に入っていないことを確かめました。");

// 3. 手元で動かす・デプロイする
if (command === "preview") {
  // 手元では Hyperdrive の代わりに、.env.local の DATABASE_URL に直接つなぐ
  const hyperdriveLocal = local.DATABASE_URL ? { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: local.DATABASE_URL } : {};
  run(["opennextjs-cloudflare", "preview"], hyperdriveLocal);
} else if (command === "deploy") {
  run(["opennextjs-cloudflare", "deploy"]);
}
