// クリエイターの作成権限の定期確認。間隔などの設定はここに集約する。

import type { CreatorPermission } from "./types";

/** 前回の確認からこの日数が経つと再確認が必要になる */
export const REVIEW_INTERVAL_DAYS = 90;
/** 期限のこの日数前から「まもなく期限」と表示する */
export const REVIEW_WARNING_DAYS = 14;

const DAY = 24 * 60 * 60 * 1000;

export type PermissionState =
  | "active" // 投稿可
  | "due_soon" // 投稿可。まもなく確認期限
  | "needs_review" // 投稿不可。クリエイター本人の再確認が必要
  | "suspended"; // 投稿不可。運営による停止

export const permissionStateLabels: Record<PermissionState, string> = {
  active: "有効",
  due_soon: "まもなく確認期限",
  needs_review: "要再確認",
  suspended: "停止中",
};

export interface PermissionStatus {
  state: PermissionState;
  canPost: boolean;
  /** 再確認が必要か（＝フラグ） */
  needsReview: boolean;
  reason: string | null;
  nextReviewAt: Date;
  daysLeft: number;
}

export function permissionStatus(p: CreatorPermission, now = new Date()): PermissionStatus {
  const nextReviewAt = new Date(new Date(p.verifiedAt).getTime() + REVIEW_INTERVAL_DAYS * DAY);
  const daysLeft = Math.ceil((nextReviewAt.getTime() - now.getTime()) / DAY);
  const base = { nextReviewAt, daysLeft };

  if (p.suspended) {
    return { ...base, state: "suspended", canPost: false, needsReview: false, reason: p.note ?? "運営により作成権限が停止されています。" };
  }
  if (p.reviewRequested) {
    return { ...base, state: "needs_review", canPost: false, needsReview: true, reason: p.note ?? "運営から作成権限の確認が求められています。" };
  }
  if (daysLeft <= 0) {
    return { ...base, state: "needs_review", canPost: false, needsReview: true, reason: `前回の確認から${REVIEW_INTERVAL_DAYS}日が経過しました。` };
  }
  if (daysLeft <= REVIEW_WARNING_DAYS) {
    return { ...base, state: "due_soon", canPost: true, needsReview: false, reason: `あと${daysLeft}日で確認期限です。` };
  }
  return { ...base, state: "active", canPost: true, needsReview: false, reason: null };
}

/** 再確認で同意してもらう項目。すべてにチェックが必要 */
export const REVIEW_CHECKLIST = [
  { id: "guidelines", label: "最新の投稿ガイドラインを読み、内容に同意します" },
  { id: "rights", label: "投稿する作品は自分で制作したもの、または公開する権利を持つものです" },
  { id: "ai", label: "生成AIを使った作品は、投稿時に必ず申告します" },
  { id: "target", label: "私人や属性（国籍・性別・障害など）を攻撃する作品は投稿しません" },
] as const;
