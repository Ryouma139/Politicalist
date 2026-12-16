// 訂正・削除依頼のルール（/corrections と運営画面 /admin/reports。docs/moderation.md）

import type { ReportCategory, ReportStatus } from "./types";

export const REPORT_CATEGORIES: { id: ReportCategory; label: string; hint: string }[] = [
  { id: "correction", label: "内容の誤り（訂正）", hint: "出典と違う、事実と違う など" },
  { id: "rights", label: "権利侵害（削除）", hint: "自分の作品の無断使用、肖像・プライバシー など" },
  { id: "defamation", label: "誹謗中傷・差別（削除）", hint: "私人や属性（国籍・性別・障害など）への攻撃 など" },
  { id: "other", label: "その他", hint: "" },
];
export const reportCategoryLabels = Object.fromEntries(REPORT_CATEGORIES.map((c) => [c.id, c.label])) as Record<ReportCategory, string>;

export const REPORT_STATUSES: ReportStatus[] = ["open", "resolved", "dismissed"];
export const reportStatusLabels: Record<ReportStatus, string> = { open: "未対応", resolved: "対応済み", dismissed: "対応しない" };

export const REPORT_BODY_MIN = 10;
export const REPORT_BODY_MAX = 2000;
export const REPORT_NOTE_MAX = 1000;

/** 依頼の対象。このサイトの作品・クリエイター・社会問題のページ */
export type ReportTarget = { kind: "work"; id: string } | { kind: "creator"; id: string } | { kind: "issue"; slug: string };

/**
 * 貼り付けられた URL（またはパス）から、このサイトのどのページかを読み取る。
 * 例: https://…/works/<id>、/creators/<id>、/issues/<slug>
 */
export function parseReportTarget(raw: string): ReportTarget | null {
  const s = raw.trim();
  if (!s) return null;
  let path: string;
  try {
    path = new URL(s, "http://localhost").pathname;
  } catch {
    return null;
  }
  const m = path.match(/^\/(works|creators|issues)\/([^/?#]+)\/?$/);
  if (!m) return null;
  const id = decodeURIComponent(m[2]);
  if (m[1] === "issues") return { kind: "issue", slug: id };
  return m[1] === "works" ? { kind: "work", id } : { kind: "creator", id };
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
