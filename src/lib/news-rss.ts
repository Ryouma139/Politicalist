// RSS（RSS 2.0）を読んでニュースの候補にする。毎朝の取得スクリプト（scripts/fetch-news.ts）と、
// 運営画面の「今すぐ取得」の両方で使う。ブラウザでは使わない（取得元のサイトに直接アクセスするため）。

import type { IngestNewsItem } from "./types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/<[^>]+>/g, "")
    .trim();
}

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1].trim()) : undefined;
}

/** RSS の XML から、見出し・リンク・日時・概要を取り出す（記事の本文は取らない） */
export function parseRss(xml: string): IngestNewsItem[] {
  const items: IngestNewsItem[] = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const title = tag(block, "title");
    const url = tag(block, "link") ?? tag(block, "guid");
    if (!title || !url) continue;
    const pub = tag(block, "pubDate") ?? tag(block, "dc:date");
    const date = pub ? new Date(pub) : null;
    items.push({
      title,
      url,
      publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined,
      description: tag(block, "description")?.slice(0, 500),
    });
  }
  return items;
}

/** RSS を取得して読む。取得元が応答しないときは 20 秒で諦める */
export async function fetchRss(url: string): Promise<IngestNewsItem[]> {
  const res = await fetch(url, {
    headers: { "User-Agent": "satire-plaza-news-fetcher/1.0", Accept: "application/rss+xml, application/xml, text/xml" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`RSS を取得できませんでした（${res.status}）: ${url}`);
  return parseRss(await res.text());
}
