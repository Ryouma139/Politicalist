import Link from "next/link";
import { logout } from "@/app/actions";
import { getCurrentAccount } from "@/lib/auth";
import { evaluateBilling, monthKey } from "@/lib/billing";
import { permissionStatus } from "@/lib/creator-permission";
import { getRepository } from "@/lib/repository";
import { formatLongDate } from "@/lib/format";
import { operationStatus } from "@/lib/operation";
import { pendingCounts } from "./admin/AdminParts";
import { HeaderSearch } from "./HeaderSearch";
import { MainNav } from "./MainNav";

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="風刺の広場 ホーム">
      <span className="logo-mark" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M3 10v4h3l7 5V5L6 10H3z" />
          <path d="M16.5 8.5a5 5 0 0 1 0 7" strokeLinecap="round" />
        </svg>
      </span>
      <span>
        <span className="logo-title">風刺の広場</span>
        <span className="logo-sub">社会問題と風刺作品のデータベース</span>
      </span>
    </Link>
  );
}

export async function Header() {
  const { user, creator } = await getCurrentAccount();
  const needsReview = creator ? !permissionStatus(creator.permission).canPost : false;
  const op = operationStatus(await getRepository().getCumulativeLikes());
  // 運営には、承認待ち（作品・ニュース・クリエイター登録の申請）の合計を出す
  const pendingTotal =
    user?.role === "admin" ? Object.values(await pendingCounts()).reduce((sum, n) => sum + (n ?? 0), 0) : 0;
  let paymentRequired = false;
  if (creator) {
    const repo = getRepository();
    const month = monthKey(new Date());
    const [counts, paid] = await Promise.all([
      repo.countSubmissions(creator.id, month),
      repo.listPaidBillingRules(creator.id, month),
    ]);
    paymentRequired = evaluateBilling(counts, paid).some((s) => s.blocked);
  }
  const now = new Date();
  const time = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);

  return (
    <header className="site-header">
      <div className="topbar">
        <div className="container topbar-inner">
          <span className="topbar-left">
            <span>
              {formatLongDate(now)} 最終更新 {time}
            </span>
            <Link href="/about#operation" className="op-counter" title="いいねの累計が2,696,638を超えると運営を終了します">
              {op.ended ? (
                "稼働終了"
              ) : (
                <>
                  稼働終了まで あと <strong>{op.remaining.toLocaleString("ja-JP")}</strong> いいね
                </>
              )}
            </Link>
          </span>
          <nav className="topbar-links" aria-label="運営情報">
            <Link href="/about">運営方針</Link>
            <Link href="/guidelines">投稿ガイドライン</Link>
            <Link href="/corrections">訂正・削除依頼</Link>
            <Link href="/help">ヘルプ</Link>
          </nav>
        </div>
      </div>
      <div className="container header-main">
        <Logo />
        <HeaderSearch />
        <div className="header-actions">
          {user ? (
            <>
              <Link href="/account" className="btn btn-outline account-btn">
                {user.name}
                {needsReview && <span className="flag-badge">要確認</span>}
                {paymentRequired && <span className="flag-badge">要支払い</span>}
              </Link>
              {user.role === "admin" && (
                <Link href="/admin" className={`btn btn-outline${pendingTotal > 0 ? " btn-attention" : ""}`}>
                  運営管理
                  {pendingTotal > 0 && <span className="flag-badge">承認待ち {pendingTotal}</span>}
                </Link>
              )}
              {/* 投稿はクリエイターだけに出す（一般ユーザー・運営・ログインなしには出さない） */}
              {user.role === "creator" && (
                <Link href="/submit" className="btn btn-primary">
                  作品を投稿
                </Link>
              )}
              <form action={logout}>
                <button type="submit" className="btn btn-ghost">
                  ログアウト
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-outline">
                ログイン
              </Link>
              <Link href="/signup" className="btn btn-ghost">
                新規登録
              </Link>
            </>
          )}
        </div>
      </div>
      <div className="container">
        <MainNav showCreators={user?.role === "creator" || user?.role === "admin"} />
      </div>
    </header>
  );
}
