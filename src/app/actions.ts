"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth-actions";
import { demoLoginEnabled, getCurrentAccount, getCurrentUser, safeNext, SESSION_COOKIE } from "@/lib/auth";
import { blockingRule, monthKey, paymentRequiredMessage } from "@/lib/billing";
import { REVIEW_CHECKLIST } from "@/lib/creator-permission";
import { POSTABLE_WORK_TYPES } from "@/lib/format";
import { COMMENT_TRANSITIONS, InvalidTransitionError, REASON_MAX, WORK_TRANSITIONS } from "@/lib/moderation";
import { authorize, type Denial } from "@/lib/permissions";
import { getRepository, PaymentRequiredError } from "@/lib/repository";
import type { CommentModeration, Poll, WorkModeration, WorkType } from "@/lib/types";

// クライアントの表示に関係なく、すべての操作をここ（サーバー側）で authorize() し直す。

type Fail = { ok: false } & (Denial | { code: "invalid" | "error" | "payment_required"; message: string });
export type ActionResult<T = object> = ({ ok: true } & T) | Fail;
/** useActionState 用（初期状態 null） */
export type FormState = Fail | null;

const fail = (code: "invalid" | "error", message: string): Fail => ({ ok: false, code, message });

// ---- ログイン（デモ） ----

export async function loginAs(formData: FormData) {
  // デモログインは開発中だけ（lib/auth.ts の demoLoginEnabled）
  if (!demoLoginEnabled()) redirect("/login");
  const userId = String(formData.get("userId") ?? "");
  const user = await getRepository().getUser(userId);
  if (!user) redirect("/login?error=1");
  (await cookies()).set(SESSION_COOKIE, user.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  redirect(safeNext(formData.get("next")));
}

/** ログアウト。Supabase Auth のログインとデモログインの両方を終える */
export async function logout() {
  await signOut();
}

// ---- いいね・コメント・投票・フォロー（ログインが必要） ----

export async function toggleLike(workId: string): Promise<ActionResult<{ liked: boolean; likes: number }>> {
  const user = await getCurrentUser();
  const auth = authorize(user, "like");
  if (!auth.ok) return auth;
  try {
    const result = await getRepository().toggleLike(user!.id, workId);
    revalidatePath(`/works/${workId}`);
    return { ok: true, ...result };
  } catch {
    return fail("error", "いいねできませんでした。");
  }
}

export async function addComment(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const auth = authorize(user, "comment");
  if (!auth.ok) return auth;
  const workId = String(formData.get("workId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return fail("invalid", "コメントを入力してください。");
  if (body.length > 500) return fail("invalid", "コメントは500文字以内で入力してください。");
  try {
    await getRepository().addComment(user!.id, workId, body);
  } catch {
    return fail("error", "コメントを投稿できませんでした。");
  }
  revalidatePath(`/works/${workId}`);
  return null;
}

export async function votePoll(pollId: string, optionId: string): Promise<ActionResult<{ poll: Poll; myVote: string }>> {
  const user = await getCurrentUser();
  const auth = authorize(user, "vote");
  if (!auth.ok) return auth;
  const repo = getRepository();
  if (await repo.getUserVote(pollId, user!.id)) return fail("invalid", "このテーマにはすでに投票しています。");
  const active = await repo.getActivePoll();
  if (!active || active.id !== pollId) return fail("invalid", "このテーマの投票は締め切られました。");
  try {
    const poll = await repo.vote(pollId, optionId, user!.id);
    return { ok: true, poll: structuredClone(poll), myVote: optionId };
  } catch {
    return fail("error", "投票できませんでした。");
  }
}

export async function toggleFollow(creatorId: string): Promise<ActionResult<{ following: boolean }>> {
  const user = await getCurrentUser();
  const auth = authorize(user, "follow");
  if (!auth.ok) return auth;
  try {
    const { following } = await getRepository().toggleFollow(user!.id, creatorId);
    revalidatePath("/", "layout");
    return { ok: true, following };
  } catch {
    return fail("error", "フォローできませんでした。");
  }
}

// ---- 作品投稿（クリエイター＋有効な作成権限が必要） ----

export async function submitWork(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, creator } = await getCurrentAccount();
  const auth = authorize(user, "submit", creator);
  if (!auth.ok) return auth;

  const repo = getRepository();
  const title = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "") as WorkType;
  const issueId = String(formData.get("issue") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const sourceUrls = String(formData.get("sources") ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!title || title.length > 60) return fail("invalid", "タイトルは1〜60文字で入力してください。");
  if (!POSTABLE_WORK_TYPES.includes(type)) return fail("invalid", "作品の種類（イラスト・動画）を選んでください。");
  if (!(await repo.listIssues()).some((i) => i.id === issueId)) return fail("invalid", "関連する社会問題を選んでください。");
  if (description.length > 1000) return fail("invalid", "説明は1000文字以内で入力してください。");
  if (sourceUrls.some((u) => !/^https?:\/\/\S+$/.test(u))) return fail("invalid", "出典URLは http:// または https:// で始めてください。");
  if (formData.get("agree") !== "1") return fail("invalid", "投稿ガイドラインへの同意が必要です。");

  // 課金対象の月は、支払うまで対象の種類を投稿できない
  const month = monthKey(new Date());
  const [counts, paid] = await Promise.all([
    repo.countSubmissions(creator!.id, month),
    repo.listPaidBillingRules(creator!.id, month),
  ]);
  const blocked = blockingRule(counts, type, paid);
  if (blocked) return { ok: false, code: "payment_required", message: paymentRequiredMessage(blocked) };

  let work;
  try {
    work = await repo.createWork(creator!.id, {
      title,
      type,
      issueId,
      description: description || "（説明なし）",
      sourceUrls,
      aiGenerated: formData.get("ai") === "1",
    });
  } catch (e) {
    // 上の事前チェックの後に、同じクリエイターの別の投稿が先に保存された場合
    if (e instanceof PaymentRequiredError) {
      return { ok: false, code: "payment_required", message: paymentRequiredMessage(e.status) };
    }
    return fail("error", "投稿を保存できませんでした。時間をおいてもう一度お試しください。");
  }
  revalidatePath("/", "layout");
  redirect(`/works/${work.id}?posted=1`);
}

// ---- 作成権限の再確認（クリエイター本人） ----

export async function reconfirmPermission(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, creator } = await getCurrentAccount();
  if (!user) return { ok: false, code: "login_required", message: "ログインが必要です。" };
  if (!creator) return { ok: false, code: "creator_required", message: "クリエイターアカウントではありません。" };
  if (creator.permission.suspended) {
    return { ok: false, code: "suspended", message: "作成権限が停止中のため、再確認では解除できません。運営にお問い合わせください。" };
  }
  if (REVIEW_CHECKLIST.some((item) => formData.get(item.id) !== "1")) {
    return fail("invalid", "すべての項目を確認してチェックしてください。");
  }
  await getRepository().reconfirmPermission(creator.id);
  revalidatePath("/", "layout");
  return null;
}

// ---- 運営による作成権限の操作 ----

export async function adminUpdatePermission(formData: FormData) {
  const user = await getCurrentUser();
  if (!authorize(user, "admin").ok) redirect("/login?next=/admin/creators");
  const actor = user!.id;
  const creatorId = String(formData.get("creatorId") ?? "");
  const op = String(formData.get("op") ?? "");
  const note = String(formData.get("note") ?? "").trim() || undefined;
  const repo = getRepository();
  switch (op) {
    case "request":
      await repo.updatePermission(creatorId, { reviewRequested: true, note: note ?? "運営から作成権限の確認が求められています。" }, actor);
      break;
    case "clear":
      await repo.updatePermission(creatorId, { reviewRequested: false, note: undefined }, actor);
      break;
    case "suspend":
      await repo.updatePermission(creatorId, { suspended: true, note: note ?? "運営により作成権限が停止されています。" }, actor);
      break;
    case "restore":
      await repo.updatePermission(creatorId, { suspended: false, note: undefined }, actor);
      break;
  }
  revalidatePath("/", "layout");
}

// ---- 運営による作品・コメントの管理（docs/moderation.md） ----

/** 操作の後に戻る運営画面の URL。結果を msg で伝える（運営画面以外には戻さない） */
function adminBack(formData: FormData, fallback: string, msg: string): string {
  const raw = String(formData.get("back") ?? "");
  const url = new URL(raw.startsWith("/admin") && !raw.startsWith("//") ? raw : fallback, "http://localhost");
  url.searchParams.set("msg", msg);
  return `${url.pathname}${url.search}`;
}

async function requireAdminAction(next: string) {
  const user = await getCurrentUser();
  if (!authorize(user, "admin").ok) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user!;
}

function readReason(formData: FormData) {
  return String(formData.get("reason") ?? "").trim().slice(0, REASON_MAX);
}

export async function adminModerateWork(formData: FormData) {
  const user = await requireAdminAction("/admin/works");
  const workId = String(formData.get("workId") ?? "");
  const action = String(formData.get("action") ?? "") as WorkModeration;
  if (!(action in WORK_TRANSITIONS)) redirect(adminBack(formData, "/admin/works", "err-invalid"));
  const reason = readReason(formData);
  if (WORK_TRANSITIONS[action].reasonRequired && !reason) redirect(adminBack(formData, "/admin/works", "err-reason"));

  let msg = `ok-${action}`;
  try {
    await getRepository().moderateWork(workId, action, user.id, reason || undefined);
  } catch (e) {
    // 別の運営が先に操作して、状態が変わっていた場合など
    msg = e instanceof InvalidTransitionError ? "err-stale" : "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(adminBack(formData, "/admin/works", msg));
}

export async function adminSetEditorsPick(formData: FormData) {
  const user = await requireAdminAction("/admin/works");
  const workId = String(formData.get("workId") ?? "");
  const pick = formData.get("pick") === "1";
  let msg = pick ? "ok-pick" : "ok-unpick";
  try {
    await getRepository().setEditorsPick(workId, pick, user.id);
  } catch {
    msg = "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(adminBack(formData, "/admin/works", msg));
}

export async function adminModerateComment(formData: FormData) {
  const user = await requireAdminAction("/admin/comments");
  const commentId = String(formData.get("commentId") ?? "");
  const action = String(formData.get("action") ?? "") as CommentModeration;
  if (!(action in COMMENT_TRANSITIONS)) redirect(adminBack(formData, "/admin/comments", "err-invalid"));
  let msg = `ok-${action}`;
  try {
    await getRepository().moderateComment(commentId, action, user.id, readReason(formData) || undefined);
  } catch (e) {
    msg = e instanceof InvalidTransitionError ? "err-stale" : "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(adminBack(formData, "/admin/comments", msg));
}
