import type { CategoryId, TrendDirection, WorkType } from "./types";

/**
 * 作品の種類（2026-12 決定：イラストと動画のみ）。作品DBの絞り込みはこれだけを出す。
 * 1コマ・4コマ・コラムは DB の値としては残す（過去の記録の表示のため）が、新しくは選べない。
 */
export const POSTABLE_WORK_TYPES: WorkType[] = ["illustration", "video"];

/**
 * 投稿フォームで今受け付ける種類。動画は YouTube の URL で投稿できるようにするまで止めている
 * （2026-12 決定。docs/release-overview.md 6.2）。再開するときは "video" を足す。
 */
export const SUBMITTABLE_WORK_TYPES: WorkType[] = ["illustration"];

export const workTypeLabels: Record<WorkType, string> = {
  "one-panel": "1コマ漫画",
  "four-panel": "4コマ・ストーリー漫画",
  illustration: "イラスト",
  column: "風刺コラム",
  video: "動画・アニメ",
};

export const workTypeBadges: Record<WorkType, string> = {
  "one-panel": "1コマ",
  "four-panel": "4コマ",
  illustration: "イラスト",
  column: "コラム",
  video: "動画",
};

export const categoryNames: Record<CategoryId, string> = {
  politics: "政治・行政",
  economy: "経済・税",
  labor: "労働・働き方",
  "social-security": "社会保障",
  education: "教育・子育て",
  environment: "環境・エネルギー",
  technology: "テクノロジー・AI",
  international: "国際情勢",
  media: "メディア",
};

export const trendLabels: Record<TrendDirection, string> = {
  surging: "急上昇",
  up: "上昇",
  flat: "横ばい",
  down: "下降",
};

/** 12000 → "1.2万" */
export function formatCount(n: number): string {
  if (n >= 10000) {
    const v = n / 10000;
    return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}万`;
  }
  return n.toLocaleString("ja-JP");
}

/** ISO日付 → "2026.11.27" */
export function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+09:00` : iso);
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}.${get("month")}.${get("day")}`;
}

/** 日時 "2026.12.16 03:15"（日本時間） */
export function formatDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}.${get("month")}.${get("day")} ${get("hour")}:${get("minute")}`;
}

/** トップバー用 "2026年12月12日（土）" */
export function formatLongDate(d: Date): string {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  })
    .format(d)
    .replace(/\((.)\)/, "（$1）");
}
