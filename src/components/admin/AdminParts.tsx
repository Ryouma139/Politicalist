import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getCurrentUser } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { authorize } from "@/lib/permissions";
import type { User } from "@/lib/types";

/** 運営画面の入口で呼ぶ。未ログインならログイン画面へ、運営でないアカウントならホームへ */
export async function requireAdmin(next: string): Promise<User> {
  const user = await getCurrentUser();
  // ログイン済みの人をログイン画面へ送ると、next に戻されて無限に往復するため
  if (user && !authorize(user, "admin").ok) redirect("/");
  if (!authorize(user, "admin").ok) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user!;
}

export type AdminSection = "overview" | "issues" | "works" | "comments" | "reports" | "news" | "polls" | "creators";

const SECTIONS: { id: AdminSection; label: string; href: string }[] = [
  { id: "overview", label: "概要", href: "/admin" },
  { id: "issues", label: "社会問題", href: "/admin/issues" },
  { id: "works", label: "作品", href: "/admin/works" },
  { id: "comments", label: "コメント", href: "/admin/comments" },
  { id: "reports", label: "依頼", href: "/admin/reports" },
  { id: "news", label: "ニュース", href: "/admin/news" },
  { id: "polls", label: "議論", href: "/admin/polls" },
  { id: "creators", label: "クリエイター", href: "/admin/creators" },
];

/**
 * 承認待ち（運営の対応が必要なもの）の件数。タブとヘッダーの「運営管理」ボタンで使う。
 * 1回の表示の中では結果を使い回す
 */
export const pendingCounts = cache(async (): Promise<Partial<Record<AdminSection, number>>> => {
  const repo = getRepository();
  const [works, news, apps, reports] = await Promise.all([
    repo.countWorksByStatus(),
    repo.countNewsByStatus(),
    repo.countCreatorApplications(),
    repo.countReportsByStatus(),
  ]);
  return { works: works.pending, news: news.pending, creators: apps.pending, reports: reports.open };
});

/** 運営画面の上部のタブ。承認待ちがあるタブは、件数を出して赤っぽくする */
export async function AdminNav({ current }: { current: AdminSection; badges?: Partial<Record<AdminSection, number>> }) {
  const badges = await pendingCounts();
  return (
    <nav className="chip-bar" aria-label="運営メニュー">
      <div className="container">
        <span className="chip-bar-label">運営管理</span>
        {SECTIONS.map((s) => (
          <Link
            key={s.id}
            href={s.href}
            // 承認待ちなど対応が必要なものがあるタブは赤っぽくする（開いているタブでも）
            className={`chip${s.id === current ? " active" : ""}${badges[s.id] ? " attention" : ""}`}
            aria-current={s.id === current ? "page" : undefined}
          >
            {s.label}
            {badges[s.id] ? <span className="count-badge">{badges[s.id]}</span> : null}
          </Link>
        ))}
      </div>
    </nav>
  );
}

const MESSAGES: Record<string, { text: string; error?: boolean }> = {
  "ok-approve": { text: "承認して公開しました。" },
  "ok-reject": { text: "差し戻しました。理由はクリエイターのマイページに表示されます。" },
  "ok-hide": { text: "非公開にしました。" },
  "ok-restore": { text: "元に戻しました。" },
  "ok-delete": { text: "削除しました。30日後に完全に消えます。それまでは「削除済み」から元に戻せます。" },
  "ok-pick": { text: "編集部ピックアップに追加しました。" },
  "ok-unpick": { text: "編集部ピックアップから外しました。" },
  "err-reason": { text: "この操作には理由の入力が必要です。", error: true },
  "err-stale": { text: "状態が変わっていたため、操作できませんでした（別の運営スタッフが先に操作した可能性があります）。一覧を確認してください。", error: true },
  "err-invalid": { text: "操作の指定が正しくありません。", error: true },
  "err-failed": { text: "操作できませんでした。時間をおいてもう一度お試しください。", error: true },
  "ok-issue-update": { text: "社会問題を保存しました。公開ページに反映されています。" },
  "ok-poll-create": { text: "議論テーマを作りました。開始日の 0:00 から投票を受け付けます。" },
  "ok-poll-delete": { text: "議論テーマを削除しました。" },
  "err-poll-started": { text: "受付が始まったテーマは削除できません（票と「市民の関心」の元になるため）。", error: true },
  "ok-candidate-add": { text: "候補を足しました。受付中のテーマが終わる夜に、上から順に次の3週間のテーマになります。" },
  "ok-candidate-delete": { text: "候補を消しました。" },
  "ok-schedule-created": { text: "候補から、明日から3週間のテーマを作りました。" },
  "ok-schedule-extended": { text: "候補がないため、受付中のテーマを明日まで延ばしました。" },
  "ok-schedule-exists": { text: "明日も受付中のテーマがあります。何も変えていません。" },
  "ok-schedule-none": { text: "候補がなく、延ばせる受付中のテーマもないため、明日のテーマを用意できませんでした。候補を足すか、日付を決めてテーマを作ってください。", error: true },
  "ok-app-approve": { text: "承認しました。申請した人はクリエイターになり、作品を投稿できるようになりました。" },
  "ok-app-reject": { text: "却下しました。理由は申請した人の申請ページに表示されます。" },
  "err-app-not-member": { text: "申請した人が一般ユーザーではなくなっているため、承認できませんでした（すでにクリエイターか運営です）。却下してください。", error: true },
  "ok-news-approved": { text: "表示するようにしました。関連する社会問題の作品ページに出ます。" },
  "ok-news-rejected": { text: "表示しないようにしました。" },
  "ok-news-pending": { text: "確認待ちに戻しました。" },
  "ok-report-resolved": { text: "対応済みにしました。" },
  "ok-report-dismissed": { text: "対応しないにしました。" },
  "ok-report-open": { text: "未対応に戻しました。" },
  "ok-news-deleted": { text: "削除しました。2週間後に完全に消えます。それまでは「削除済み」から元に戻せます。" },
  "ok-feed-add": { text: "取得元を追加しました。次の取得から使われます。" },
  "ok-feed-update": { text: "取得元を更新しました。" },
  "err-feed": { text: "取得元を追加できませんでした。名前・発行元（50文字まで）と、RSS の URL（http:// か https:// で始まる）を確認してください。", error: true },
  "err-feed-empty": { text: "その URL からニュースを読み取れませんでした。RSS の URL か確認してください。", error: true },
};

/** 「今すぐ取得」の結果（msg=fetch:登録:重複:該当なし:失敗した取得元の数） */
function fetchMessage(msg: string) {
  const [, ins, dup, unm, failed] = msg.split(":").map(Number);
  return {
    text: `取得しました。新しく登録 ${ins}件（確認待ち）・登録済み ${dup}件・社会問題に当てはまらない ${unm}件${failed ? `。${failed}件の取得元は読めませんでした` : ""}。`,
    error: false,
  };
}

/** 操作した後のお知らせ（URL の ?msg=） */
export function AdminNotice({ msg }: { msg?: string }) {
  const m = msg ? (msg.startsWith("fetch:") ? fetchMessage(msg) : MESSAGES[msg]) : undefined;
  if (!m) return null;
  return (
    <p className={`notice ${m.error ? "notice-error" : "notice-success"}`} role="status">
      {m.text}
    </p>
  );
}

/** 状態で絞り込むタブ（件数つき） */
export function StatusTabs<S extends string>({
  statuses,
  labels,
  counts,
  current,
  hrefFor,
}: {
  statuses: S[];
  labels: Record<S, string>;
  counts: Record<S, number>;
  current: S;
  hrefFor: (s: S) => string;
}) {
  return (
    <div className="status-tabs" role="tablist">
      {statuses.map((s) => (
        <Link
          key={s}
          href={hrefFor(s)}
          role="tab"
          aria-selected={s === current}
          className={`status-tab${s === current ? " active" : ""}`}
        >
          {labels[s]}
          {/* 件数がない状態（状態を足した直後など）は 0 と出す。画面全体を止めないため */}
          <span className="muted small">（{(counts[s] ?? 0).toLocaleString("ja-JP")}）</span>
        </Link>
      ))}
    </div>
  );
}
