// 投稿の審査と運営の操作のルール。モック版と DB 版のリポジトリ、運営画面のすべてがこれを使う（docs/moderation.md）。

import type { CommentModeration, CommentStatus, WorkModeration, WorkStatus } from "./types";

export const WORK_STATUSES: WorkStatus[] = ["pending", "published", "hidden", "rejected", "deleted"];
export const COMMENT_STATUSES: CommentStatus[] = ["visible", "hidden", "deleted"];

export const workStatusLabels: Record<WorkStatus, string> = {
  pending: "承認待ち",
  published: "公開中",
  hidden: "非公開",
  rejected: "差し戻し",
  deleted: "削除済み",
};

export const commentStatusLabels: Record<CommentStatus, string> = {
  visible: "表示中",
  hidden: "非表示",
  deleted: "削除済み",
};

interface Transition<S extends string> {
  label: string;
  from: S[];
  to: S;
  /** 理由の入力が必須か（クリエイターに伝える必要があるもの） */
  reasonRequired: boolean;
  danger?: boolean;
}

/** 作品への操作と、操作できる状態・操作後の状態 */
export const WORK_TRANSITIONS: Record<WorkModeration, Transition<WorkStatus>> = {
  approve: { label: "承認して公開", from: ["pending", "rejected"], to: "published", reasonRequired: false },
  reject: { label: "差し戻す", from: ["pending"], to: "rejected", reasonRequired: true },
  hide: { label: "非公開にする", from: ["published"], to: "hidden", reasonRequired: true },
  restore: { label: "公開に戻す", from: ["hidden", "deleted"], to: "published", reasonRequired: false },
  delete: { label: "削除", from: ["pending", "published", "hidden", "rejected"], to: "deleted", reasonRequired: false, danger: true },
};

export const COMMENT_TRANSITIONS: Record<CommentModeration, Transition<CommentStatus>> = {
  hide: { label: "非表示にする", from: ["visible"], to: "hidden", reasonRequired: false },
  restore: { label: "表示に戻す", from: ["hidden", "deleted"], to: "visible", reasonRequired: false },
  delete: { label: "削除", from: ["visible", "hidden"], to: "deleted", reasonRequired: false, danger: true },
};

export const REASON_MAX = 500;

/**
 * 削除済みの作品・コメントを完全に消すまでの日数。DB 側の purge_deleted_content() の既定値（30日）と同じにする。
 * それまでは「削除済み」から元に戻せる
 */
export const PURGE_AFTER_DAYS = 30;
/** 削除済みのニュースは、削除からこの日数で完全に消える（作品・コメントより短い。docs/news.md） */
export const NEWS_PURGE_AFTER_DAYS = 14;

/** ニュースの状態の変え方。削除できるのは「表示しない」だけ、削除済みからは「表示しない」にだけ戻せる */
export function canChangeNewsStatus(from: string, to: string): boolean {
  if (to === "deleted") return from === "rejected";
  if (from === "deleted") return to === "rejected";
  return true;
}

/** 完全に削除されるまでの残り日数（0 なら次の自動削除で消える） */
export function daysUntilPurge(deletedAt: string, now = new Date(), afterDays = PURGE_AFTER_DAYS): number {
  const purgeAt = new Date(deletedAt).getTime() + afterDays * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((purgeAt - now.getTime()) / (24 * 60 * 60 * 1000)));
}

/** その状態の作品にできる操作（画面のボタンの出し分けに使う） */
export function workActionsFor(status: WorkStatus): WorkModeration[] {
  return (Object.keys(WORK_TRANSITIONS) as WorkModeration[]).filter((a) => WORK_TRANSITIONS[a].from.includes(status));
}

export function commentActionsFor(status: CommentStatus): CommentModeration[] {
  return (Object.keys(COMMENT_TRANSITIONS) as CommentModeration[]).filter((a) => COMMENT_TRANSITIONS[a].from.includes(status));
}

/** 状態に合わない操作（すでに別の運営が操作した場合など） */
export class InvalidTransitionError extends Error {
  constructor(readonly from: string, readonly action: string) {
    super(`cannot ${action} from ${from}`);
    this.name = "InvalidTransitionError";
  }
}

export const actionLabels: Record<WorkModeration | CommentModeration | "pick" | "unpick", string> = {
  approve: "承認",
  reject: "差し戻し",
  hide: "非公開・非表示",
  restore: "元に戻す",
  delete: "削除",
  pick: "ピックアップに追加",
  unpick: "ピックアップから外す",
};
