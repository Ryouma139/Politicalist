// 「ログインなしでできること」と「ログインが必要なこと」の対応表。
// 画面の出し分けとサーバー側の検証（app/actions.ts）の両方がこの表を使う。

import { permissionStatus } from "./creator-permission";
import type { Creator, User } from "./types";

export type Action =
  | "browse" // 閲覧・検索・絞り込み・投票結果の閲覧
  | "like"
  | "comment"
  | "vote"
  | "follow"
  | "submit" // 作品投稿
  | "admin";

export type Requirement = "none" | "login" | "creator" | "admin";

export const ACTIONS: Record<Action, { label: string; requires: Requirement }> = {
  browse: { label: "閲覧・検索・絞り込み", requires: "none" },
  like: { label: "いいね", requires: "login" },
  comment: { label: "コメント", requires: "login" },
  vote: { label: "議論テーマへの投票", requires: "login" },
  follow: { label: "クリエイターのフォロー", requires: "login" },
  submit: { label: "作品の投稿", requires: "creator" },
  admin: { label: "運営管理", requires: "admin" },
};

export type Denial =
  | { code: "login_required"; message: string }
  | { code: "creator_required"; message: string }
  | { code: "permission_review"; message: string }
  | { code: "suspended"; message: string }
  | { code: "admin_required"; message: string };

export type AuthResult = { ok: true } | ({ ok: false } & Denial);

/**
 * @param creator submit のときは、ユーザーに紐づくクリエイター（作成権限の判定に使う）
 */
export function authorize(user: User | null, action: Action, creator?: Creator | null): AuthResult {
  const req = ACTIONS[action].requires;
  if (req === "none") return { ok: true };
  if (!user) return { ok: false, code: "login_required", message: `${ACTIONS[action].label}にはログインが必要です。` };
  if (req === "login") return { ok: true };
  if (req === "admin") {
    return user.role === "admin" ? { ok: true } : { ok: false, code: "admin_required", message: "運営アカウントのみ利用できます。" };
  }
  // creator
  if (user.role !== "creator" || !creator) {
    return { ok: false, code: "creator_required", message: "作品の投稿にはクリエイター登録が必要です。" };
  }
  const status = permissionStatus(creator.permission);
  if (status.state === "suspended") return { ok: false, code: "suspended", message: status.reason! };
  if (!status.canPost) return { ok: false, code: "permission_review", message: status.reason! };
  return { ok: true };
}
