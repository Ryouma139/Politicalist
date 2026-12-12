import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { authorize } from "@/lib/permissions";
import type { User } from "@/lib/types";

/** 運営画面の入口で呼ぶ。運営アカウントでなければログイン画面へ */
export async function requireAdmin(next: string): Promise<User> {
  const user = await getCurrentUser();
  if (!authorize(user, "admin").ok) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user!;
}

export type AdminSection = "overview" | "works" | "comments" | "creators";

const SECTIONS: { id: AdminSection; label: string; href: string }[] = [
  { id: "overview", label: "概要", href: "/admin" },
  { id: "works", label: "作品", href: "/admin/works" },
  { id: "comments", label: "コメント", href: "/admin/comments" },
  { id: "creators", label: "クリエイター", href: "/admin/creators" },
];

/** 運営画面の上部のタブ。badges には件数を表示したいもの（承認待ちなど）を渡す */
export function AdminNav({ current, badges = {} }: { current: AdminSection; badges?: Partial<Record<AdminSection, number>> }) {
  return (
    <nav className="chip-bar" aria-label="運営メニュー">
      <div className="container">
        <span className="chip-bar-label">運営管理</span>
        {SECTIONS.map((s) => (
          <Link
            key={s.id}
            href={s.href}
            className={`chip${s.id === current ? " active" : ""}`}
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
};

/** 操作した後のお知らせ（URL の ?msg=） */
export function AdminNotice({ msg }: { msg?: string }) {
  const m = msg ? MESSAGES[msg] : undefined;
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
          <span className="muted small">（{counts[s].toLocaleString("ja-JP")}）</span>
        </Link>
      ))}
    </div>
  );
}
