// ニュースを取得して Supabase に登録する（毎朝の取得。docs/news.md）。
//   npm run news:fetch
// GitHub Actions（.github/workflows/fetch-news.yml）から毎朝6時に動かす想定。手元でも動かせる。
//
// Supabase の API だけを使う（DB のパスワードは不要）:
//   1. 有効な取得元（news_feeds）の一覧を読む
//   2. それぞれの RSS を読む（lib/news-rss.ts）
//   3. ingest_news()（/rest/v1/rpc/ingest_news）で登録する。社会問題への結び付けと重複の除外は DB 側で行う
//
// 必要な環境変数（GitHub Actions では Secrets に入れる。手元では .env.local から読む）:
//   NEXT_PUBLIC_SUPABASE_URL   Supabase のプロジェクトの URL
//   SUPABASE_SERVICE_ROLE_KEY  秘密キー（sb_secret_… または service_role の eyJ…）

import { existsSync } from "node:fs";
import { fetchRss } from "../src/lib/news-rss";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("環境変数 NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY が必要です。");
  process.exit(1);
}

const headers: Record<string, string> = {
  apikey: key,
  "Content-Type": "application/json",
  // 旧形式のキー（JWT）は Authorization にも入れる。新形式（sb_secret_…）は apikey だけ
  ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
};

interface Feed {
  name: string;
  publisher: string;
  url: string;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${url}/rest/v1${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`Supabase の API がエラーを返しました（${res.status}）: ${await res.text()}`);
  // 値を返さない関数（record_system_event など）は、本文のない応答になる
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// 誰が動かしたか（運営画面の「最近の操作」に出す）
const SOURCE = process.env.GITHUB_ACTIONS ? "github_actions" : "manual";

/** 取得元を読めなかったことを記録する（ingest_news() まで届かなかった失敗は DB 側で記録されないため） */
async function recordFailure(feed: Feed, e: unknown) {
  await api("/rpc/record_system_event", {
    method: "POST",
    body: JSON.stringify({
      kind: "news_ingest",
      status: "failure",
      source: SOURCE,
      summary: { feed: feed.name },
      message: (e instanceof Error ? e.message : String(e)).slice(0, 1000),
    }),
  }).catch((err) => console.error(`  記録できませんでした: ${err instanceof Error ? err.message : err}`));
}

async function main() {
  const feeds = await api<Feed[]>("/news_feeds?select=name,publisher,url&active=eq.true&order=created_at");
  console.log(`取得元 ${feeds.length}件`);
  let failed = 0;
  const total = { inserted: 0, duplicates: 0, unmatched: 0, invalid: 0 };

  for (const feed of feeds) {
    try {
      const items = await fetchRss(feed.url);
      const [r] = await api<{ inserted: number; duplicates: number; unmatched: number; invalid: number }[]>("/rpc/ingest_news", {
        method: "POST",
        body: JSON.stringify({
          feed_url: feed.url,
          source: SOURCE,
          items: items.map((it) => ({
            title: it.title,
            url: it.url,
            published_at: it.publishedAt ?? null,
            description: it.description ?? null,
            publisher: feed.publisher,
          })),
        }),
      });
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];
      console.log(`  ${feed.name}: 記事 ${items.length}件 → 登録 ${r.inserted}・登録済み ${r.duplicates}・該当なし ${r.unmatched}`);
    } catch (e) {
      failed += 1;
      console.error(`  ${feed.name}: 失敗 ${e instanceof Error ? e.message : e}`);
      await recordFailure(feed, e);
    }
  }

  console.log(`合計: 登録 ${total.inserted}件（確認待ち）・登録済み ${total.duplicates}件・社会問題に当てはまらない ${total.unmatched}件`);
  // すべての取得元が失敗したときだけエラーにする（一部の取得元が一時的に読めないのはよくあるため）
  if (feeds.length > 0 && failed === feeds.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
