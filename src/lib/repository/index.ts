import "server-only";
import postgres from "postgres";
import { MockRepository } from "./mock-repository";
import { PostgresRepository } from "./postgres-repository";
import type { Repository } from "./types";

export type { Repository } from "./types";
export { PaymentRequiredError } from "./types";

/*
 * プロセス全体で1つのインスタンスを共有する。
 * 開発モードの Next.js はルートごとにモジュールを別々に読み込むため、モジュールスコープの変数では
 * ページ間で状態（いいね・投稿・投稿数など）が共有されない。そのため globalThis に置いている。
 * DB 版でも、接続プールを作り直さないために同じ仕組みを使う。
 * 注意: モックデータ（mock-data.ts など）を編集したら、開発サーバーを再起動すると反映される。
 */
const globalForRepo = globalThis as unknown as { __satireRepo?: Repository };

/**
 * アプリが使うリポジトリを返す。環境変数 DATA_SOURCE で切り替える。
 *   - mock（既定）: インメモリのサンプルデータ。サーバーを再起動すると変更は消える
 *   - postgres: Supabase の DB（DATABASE_URL に接続する）
 */
export function getRepository(): Repository {
  globalForRepo.__satireRepo ??= createRepository();
  return globalForRepo.__satireRepo;
}

function createRepository(): Repository {
  const source = process.env.DATA_SOURCE ?? "mock";
  if (source === "mock") return new MockRepository();
  if (source !== "postgres") throw new Error(`DATA_SOURCE は mock か postgres を指定してください（現在: ${source}）`);

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATA_SOURCE=postgres には DATABASE_URL（Supabase の接続文字列）が必要です");
  const sql = postgres(url, {
    // 接続プーラーのトランザクションモード（ポート 6543、サーバーレス向け）はプリペアドステートメントに対応しないため、
    // どちらのモードでも動くように使わない
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return new PostgresRepository(sql);
}
