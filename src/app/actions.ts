"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth-actions";
import { demoLoginEnabled, getCurrentAccount, getCurrentUser, safeNext, SESSION_COOKIE } from "@/lib/auth";
import { blockingRule, monthKey, paymentRequiredMessage } from "@/lib/billing";
import { REVIEW_CHECKLIST } from "@/lib/creator-permission";
import { SUBMITTABLE_WORK_TYPES } from "@/lib/format";
import { fetchRss } from "@/lib/news-rss";
import { suggestTimeline, TimelineAiError } from "@/lib/timeline-ai";
import { COMMENT_TRANSITIONS, InvalidTransitionError, REASON_MAX, WORK_TRANSITIONS } from "@/lib/moderation";
import { authorize, type Denial } from "@/lib/permissions";
import { CreatorApplicationError, getRepository, IssueEditError, PaymentRequiredError, PollError } from "@/lib/repository";
import { parseIssueForm, type IssueFormValues } from "@/lib/issue-edit";
import { parsePollBody, parsePollForm, type PollFormValues } from "@/lib/polls";
import { isEmail, parseReportTarget, REPORT_BODY_MAX, REPORT_BODY_MIN, REPORT_CATEGORIES, REPORT_NOTE_MAX, REPORT_STATUSES } from "@/lib/reports";
import type { CommentModeration, Poll, TimelineEntry, TimelineSuggestion, WorkModeration, WorkType } from "@/lib/types";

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
  if (type === "video" && !SUBMITTABLE_WORK_TYPES.includes(type)) return fail("invalid", "動画の投稿は準備中です。");
  if (!SUBMITTABLE_WORK_TYPES.includes(type)) return fail("invalid", "作品の種類を選んでください。");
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

// ---- クリエイター登録の申請（一般ユーザー。docs/access-and-billing.md 5章） ----

/** 文字数は見た目の1文字で数える（絵文字などを2文字と数えないため。DB の char_length と同じ） */
const charCount = (s: string) => [...s].length;

export async function applyCreator(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: "login_required", message: "ログインが必要です。" };
  if (user.role !== "member") return fail("invalid", "一般ユーザーのアカウントだけが申請できます。");
  const name = String(formData.get("name") ?? "").trim();
  const bio = String(formData.get("bio") ?? "").trim();
  // 頭文字を空にしたら、クリエイター名の最初の1文字にする
  const initial = String(formData.get("initial") ?? "").trim() || [...name][0] || "";
  if (!name || charCount(name) > 50) return fail("invalid", "クリエイター名を50文字以内で入力してください。");
  if (charCount(initial) !== 1) return fail("invalid", "アイコンの文字は1文字で入力してください。");
  if (charCount(bio) > 300) return fail("invalid", "紹介文は300文字以内で入力してください。");
  if (REVIEW_CHECKLIST.some((item) => formData.get(item.id) !== "1")) {
    return fail("invalid", "すべての項目を確認してチェックしてください。");
  }
  try {
    await getRepository().applyCreator(user.id, { name, initial, bio });
  } catch (e) {
    if (e instanceof CreatorApplicationError && e.code === "pending_exists") {
      return fail("invalid", "審査中の申請がすでにあります。結果が出るまでお待ちください。");
    }
    if (e instanceof CreatorApplicationError && e.code === "not_member") {
      return fail("invalid", "一般ユーザーのアカウントだけが申請できます。");
    }
    return fail("error", "申請できませんでした。時間をおいてもう一度お試しください。");
  }
  revalidatePath("/", "layout");
  redirect("/creator-apply?sent=1");
}

// ---- 訂正・削除依頼（誰でも。docs/moderation.md） ----

export interface ReportFormValues {
  category: string;
  /** 作品・クリエイター・社会問題のページの URL。作品ページなどから来たときは最初から入っている */
  target: string;
  body: string;
  email: string;
  /** ボット対策（人には見えない欄。入っていたら受け付けたふりをして保存しない） */
  website?: string;
}
export type ReportFormState = { ok: false; message: string } | null;

export async function submitReport(_prev: ReportFormState, v: ReportFormValues): Promise<ReportFormState> {
  if (v.website) redirect("/corrections?sent=1");
  const user = await getCurrentUser();
  const category = REPORT_CATEGORIES.find((c) => c.id === v.category)?.id;
  if (!category) return { ok: false, message: "依頼の種類を選んでください。" };
  const body = v.body.trim();
  if ([...body].length < REPORT_BODY_MIN) return { ok: false, message: `依頼の内容を${REPORT_BODY_MIN}文字以上で書いてください。` };
  if ([...body].length > REPORT_BODY_MAX) return { ok: false, message: `依頼の内容は${REPORT_BODY_MAX}文字以内で書いてください。` };
  const email = v.email.trim();
  if (!user && !email) return { ok: false, message: "ログインしていない場合は、連絡先のメールアドレスを入れてください。" };
  if (email && !isEmail(email)) return { ok: false, message: "メールアドレスの形が正しくありません。" };

  // どの作品・クリエイター（・社会問題）についての依頼かを特定する
  const target = parseReportTarget(v.target);
  if (!target) {
    return { ok: false, message: "対象のページの URL を入れてください（作品・クリエイター・社会問題のページ。例：/works/… ）。" };
  }
  const repo = getRepository();
  let resolved: { workId?: string; creatorId?: string; targetLabel: string };
  if (target.kind === "work") {
    const work = await repo.getWork(target.id, { includeUnpublished: true });
    if (!work || work.status === "deleted") return { ok: false, message: "その URL の作品が見つかりません。URL を確かめてください。" };
    resolved = { workId: work.id, creatorId: work.creatorId, targetLabel: `${work.title}（${work.creator.name}）` };
  } else if (target.kind === "creator") {
    const creator = await repo.getCreator(target.id);
    if (!creator) return { ok: false, message: "その URL のクリエイターが見つかりません。URL を確かめてください。" };
    resolved = { creatorId: creator.id, targetLabel: creator.name };
  } else {
    const issue = await repo.getIssueBySlug(target.slug);
    if (!issue) return { ok: false, message: "その URL の社会問題が見つかりません。URL を確かめてください。" };
    resolved = { targetLabel: `社会問題「${issue.title}」` };
  }

  try {
    await repo.createReport({
      category,
      ...resolved,
      targetUrl: v.target.trim().slice(0, 500),
      body,
      reporterUserId: user?.id,
      contactEmail: email || undefined,
    });
  } catch {
    return { ok: false, message: "送れませんでした。時間をおいてもう一度お試しください。" };
  }
  revalidatePath("/admin", "layout");
  redirect("/corrections?sent=1");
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

// ---- クリエイター登録の申請の審査（docs/access-and-billing.md 5章） ----

export async function adminReviewCreatorApplication(formData: FormData) {
  const user = await requireAdminAction("/admin/creators");
  const applicationId = String(formData.get("applicationId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "approve" && decision !== "reject") redirect(adminBack(formData, "/admin/creators", "err-invalid"));
  const reason = readReason(formData);
  if (decision === "reject" && !reason) redirect(adminBack(formData, "/admin/creators", "err-reason"));
  let msg = `ok-app-${decision}`;
  try {
    await getRepository().reviewCreatorApplication(applicationId, decision, user.id, reason || undefined);
  } catch (e) {
    msg =
      e instanceof CreatorApplicationError
        ? e.code === "not_member"
          ? "err-app-not-member"
          : "err-stale"
        : "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(adminBack(formData, "/admin/creators", msg));
}

// ---- 社会問題の編集（運営） ----

export type IssueFormState = { ok: false; message: string } | null;

export async function adminUpdateIssue(
  issueId: string,
  expectedUpdatedAt: string,
  _prev: IssueFormState,
  values: IssueFormValues,
): Promise<IssueFormState> {
  await requireAdminAction("/admin/issues");
  const parsed = parseIssueForm(values);
  if (!parsed.ok) return parsed;
  try {
    await getRepository().updateIssue(issueId, parsed.input, expectedUpdatedAt);
  } catch (e) {
    if (e instanceof IssueEditError) {
      return {
        ok: false,
        message:
          e.code === "stale"
            ? "開いている間に、別の運営スタッフがこの社会問題を直しました。入力した内容を控えてから、ページを読み込み直してください。"
            : "この社会問題が見つかりませんでした。",
      };
    }
    console.error("[admin] 社会問題を保存できませんでした", e);
    return { ok: false, message: "保存できませんでした。時間をおいてもう一度お試しください。" };
  }
  revalidatePath("/", "layout");
  redirect("/admin/issues?msg=ok-issue-update");
}

/** 候補作りに使うニュースの上限（新しい順） */
const TIMELINE_NEWS_MAX = 200;
/** 概要を取りに行く RSS を待つ時間。間に合わなければ見出しだけで作る */
const TIMELINE_RSS_WAIT_MS = 5000;

const timelineAiErrors: Record<TimelineAiError["code"], string> = {
  no_key: "AI の API キー（ANTHROPIC_API_KEY）が設定されていません。設定の手順は docs/news.md にあります。",
  auth: "AI の API キーが正しくないか、使う権限がありません。キーを確かめてください。",
  busy: "AI が混み合っているか、つながりませんでした。少し待ってからもう一度お試しください。",
  unusable: "AI から使える候補が返りませんでした。もう一度お試しください。続く場合は、API の残高と設定を確かめてください。",
};

/** 関連ニュースから「経緯」の候補を AI で作る。保存はしない（運営が確かめて足し、社会問題を保存したときに載る） */
export async function adminSuggestTimeline(
  issueId: string,
  timeline: TimelineEntry[],
): Promise<{ ok: true; suggestions: TimelineSuggestion[] } | { ok: false; message: string }> {
  await requireAdminAction("/admin/issues");
  const repo = getRepository();
  const issue = (await repo.listIssues()).find((i) => i.id === issueId);
  if (!issue) return { ok: false, message: "この社会問題が見つかりませんでした。" };
  const [news, feeds] = await Promise.all([repo.listTimelineNews(issueId, TIMELINE_NEWS_MAX), repo.listNewsFeeds()]);
  if (news.length === 0) return { ok: false, message: "この社会問題に結び付いたニュース（表示中・確認待ち）がまだありません。" };

  // 概要は DB に保存していないので、いま RSS に載っている分だけをその場で読む
  const descriptions = new Map<string, string>();
  if (process.env.ANTHROPIC_API_KEY) {
    const reads = feeds
      .filter((f) => f.active)
      .map(async (f) => {
        for (const it of await fetchRss(f.url)) if (it.description) descriptions.set(it.url, it.description);
      });
    await Promise.race([Promise.allSettled(reads), new Promise((r) => setTimeout(r, TIMELINE_RSS_WAIT_MS))]);
  }

  try {
    return { ok: true, suggestions: await suggestTimeline(issue, timeline, news, descriptions) };
  } catch (e) {
    if (e instanceof TimelineAiError) return { ok: false, message: timelineAiErrors[e.code] };
    throw e;
  }
}

// ---- 議論テーマの作成・削除（運営。docs/debate.md 5章） ----

export type PollFormState = { ok: false; message: string } | null;

export async function adminCreatePoll(_prev: PollFormState, values: PollFormValues): Promise<PollFormState> {
  const user = await requireAdminAction("/admin/polls");
  const parsed = parsePollForm(values);
  if (!parsed.ok) return parsed;
  try {
    await getRepository().createPoll(parsed.input, user.id);
  } catch (e) {
    if (e instanceof PollError && e.code === "overlap") {
      return { ok: false, message: "受付期間がほかのテーマと重なっています。日付を変えてください。" };
    }
    return { ok: false, message: "作成できませんでした。時間をおいてもう一度お試しください。" };
  }
  revalidatePath("/", "layout");
  redirect("/admin/polls?msg=ok-poll-create");
}

/** 候補を足す（日付は使わない） */
export async function adminAddPollCandidate(_prev: PollFormState, values: PollFormValues): Promise<PollFormState> {
  const user = await requireAdminAction("/admin/polls");
  const parsed = parsePollBody(values);
  if (!parsed.ok) return parsed;
  try {
    await getRepository().addPollCandidate(parsed.input, user.id);
  } catch {
    return { ok: false, message: "候補を保存できませんでした。時間をおいてもう一度お試しください。" };
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/polls?msg=ok-candidate-add#candidates");
}

export async function adminUpdatePollCandidate(formData: FormData) {
  await requireAdminAction("/admin/polls");
  const id = String(formData.get("candidateId") ?? "");
  const op = String(formData.get("op") ?? "");
  let msg = op === "delete" ? "ok-candidate-delete" : "";
  try {
    if (op === "delete") await getRepository().deletePollCandidate(id);
    else if (op === "up" || op === "down") await getRepository().movePollCandidate(id, op);
  } catch {
    msg = "err-failed";
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/polls${msg ? `?msg=${msg}` : ""}#candidates`);
}

/** 毎晩 23:30 の自動準備を、今すぐ行う */
export async function adminSchedulePollNow() {
  await requireAdminAction("/admin/polls");
  let msg: string;
  try {
    msg = `ok-schedule-${await getRepository().schedulePoll("admin")}`;
  } catch {
    msg = "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(`/admin/polls?msg=${msg}`);
}

export async function adminDeletePoll(formData: FormData) {
  await requireAdminAction("/admin/polls");
  const pollId = String(formData.get("pollId") ?? "");
  let msg = "ok-poll-delete";
  try {
    await getRepository().deletePoll(pollId);
  } catch (e) {
    msg = e instanceof PollError && e.code === "started" ? "err-poll-started" : "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(`/admin/polls?msg=${msg}`);
}

// ---- 訂正・削除依頼への対応（運営） ----

export async function adminUpdateReport(formData: FormData) {
  const user = await requireAdminAction("/admin/reports");
  const reportId = String(formData.get("reportId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!REPORT_STATUSES.includes(status as never)) redirect(adminBack(formData, "/admin/reports", "err-invalid"));
  const note = formData.has("note") ? String(formData.get("note") ?? "").trim().slice(0, REPORT_NOTE_MAX) : undefined;
  let msg = `ok-report-${status}`;
  try {
    await getRepository().updateReport(reportId, status as never, user.id, note);
  } catch {
    msg = "err-failed";
  }
  revalidatePath("/admin", "layout");
  redirect(adminBack(formData, "/admin/reports", msg));
}

// ---- ニュースの運営（docs/news.md） ----

const NEWS_STATUSES = ["pending", "approved", "rejected", "deleted"] as const;

export async function adminReviewNews(formData: FormData) {
  const user = await requireAdminAction("/admin/news");
  const newsId = String(formData.get("newsId") ?? "");
  const status = String(formData.get("status") ?? "") as (typeof NEWS_STATUSES)[number];
  const issueId = String(formData.get("issueId") ?? "") || undefined;
  if (!NEWS_STATUSES.includes(status)) redirect(adminBack(formData, "/admin/news", "err-invalid"));
  let msg = `ok-news-${status}`;
  try {
    await getRepository().reviewNews(newsId, status, user.id, issueId);
  } catch (e) {
    // 削除は「表示しない」からだけ。別の運営が先に操作して状態が変わっていた場合も
    msg = e instanceof InvalidTransitionError ? "err-stale" : "err-failed";
  }
  revalidatePath("/", "layout");
  redirect(adminBack(formData, "/admin/news", msg));
}

export async function adminAddNewsFeed(formData: FormData) {
  await requireAdminAction("/admin/news");
  const name = String(formData.get("name") ?? "").trim();
  const publisher = String(formData.get("publisher") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  if (!name || name.length > 50 || !publisher || publisher.length > 50 || !/^https?:\/\/\S+$/.test(url)) {
    redirect(adminBack(formData, "/admin/news", "err-feed"));
  }
  let msg = "ok-feed-add";
  try {
    // 追加する前に読めるかを確かめる（RSS でない URL を登録しないため）
    const items = await fetchRss(url);
    if (items.length === 0) msg = "err-feed-empty";
    else await getRepository().addNewsFeed({ name, publisher, url });
  } catch {
    msg = "err-feed";
  }
  revalidatePath("/admin/news");
  redirect(adminBack(formData, "/admin/news", msg));
}

export async function adminSetNewsFeedActive(formData: FormData) {
  await requireAdminAction("/admin/news");
  const feedId = String(formData.get("feedId") ?? "");
  let msg = "ok-feed-update";
  try {
    await getRepository().setNewsFeedActive(feedId, formData.get("active") === "1");
  } catch {
    msg = "err-failed";
  }
  revalidatePath("/admin/news");
  redirect(adminBack(formData, "/admin/news", msg));
}

/**
 * 運営画面の「今すぐ取得」。毎朝の取得（scripts/fetch-news.ts）と同じく、有効な取得元の RSS を読んで登録する。
 * 結果の件数を msg に入れて返す（fetch:登録:重複:該当なし:失敗した取得元の数）
 */
export async function adminFetchNewsNow(formData: FormData) {
  await requireAdminAction("/admin/news");
  const repo = getRepository();
  const feeds = (await repo.listNewsFeeds()).filter((f) => f.active);
  const total = { inserted: 0, duplicates: 0, unmatched: 0, failed: 0 };
  await Promise.all(
    feeds.map(async (f) => {
      try {
        const items = await fetchRss(f.url);
        const r = await repo.ingestNews(
          items.map((it) => ({ ...it, publisher: f.publisher })),
          f.url,
          "admin",
        );
        total.inserted += r.inserted;
        total.duplicates += r.duplicates;
        total.unmatched += r.unmatched;
      } catch (e) {
        console.warn(`[news] ${f.name} を取得できませんでした`, e);
        total.failed += 1;
        // 運営画面の「最近の操作」に失敗を残す（記録できなくても取得の結果は返す）
        await repo
          .recordSystemEvent({
            kind: "news_ingest",
            status: "failure",
            source: "admin",
            summary: { feed: f.name },
            message: e instanceof Error ? e.message : String(e),
          })
          .catch(() => {});
      }
    }),
  );
  revalidatePath("/admin", "layout");
  redirect(adminBack(formData, "/admin/news", `fetch:${total.inserted}:${total.duplicates}:${total.unmatched}:${total.failed}`));
}
