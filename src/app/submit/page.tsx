import type { Metadata } from "next";
import Link from "next/link";
import { BillingPanel } from "@/components/BillingPanel";
import { PageHeader } from "@/components/Breadcrumb";
import { SubmitForm } from "@/components/SubmitForm";
import { getCurrentAccount } from "@/lib/auth";
import { evaluateBilling, monthKey } from "@/lib/billing";
import { authorize } from "@/lib/permissions";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "作品を投稿" };

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ issue?: string }> }) {
  const { issue } = await searchParams;
  const { user, creator } = await getCurrentAccount();
  const auth = authorize(user, "submit", creator);
  const repo = getRepository();

  const header = (
    <PageHeader
      crumbs={[{ label: "ホーム", href: "/" }, { label: "作品を投稿" }]}
      title="作品を投稿"
      lead={
        <>
          投稿前に
          <Link href="/guidelines" className="link-more">
            投稿ガイドライン
          </Link>
          をご確認ください。
        </>
      }
    />
  );

  if (!auth.ok) {
    const next = `/submit${issue ? `?issue=${encodeURIComponent(issue)}` : ""}`;
    return (
      <>
        {header}
        <div className="container" style={{ marginTop: 24 }}>
          <section className="card form-card">
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>投稿できません</h2>
            <p className="notice notice-warn" style={{ marginBottom: 16 }}>
              {auth.message}
            </p>
            {auth.code === "login_required" && (
              <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-primary">
                ログインする
              </Link>
            )}
            {auth.code === "permission_review" && (
              <Link href="/account#permission" className="btn btn-primary">
                マイページで作成権限を再確認する
              </Link>
            )}
            {auth.code === "creator_required" && (
              <Link href="/creator-apply" className="btn btn-primary">
                クリエイター登録を申請する
              </Link>
            )}
            {auth.code === "suspended" && (
              <Link href="/corrections" className="link-more">
                運営へのお問い合わせ →
              </Link>
            )}
          </section>
        </div>
      </>
    );
  }

  const month = monthKey(new Date());
  const [issues, counts, paid] = await Promise.all([
    repo.listIssues({ sort: "newest" }),
    repo.countSubmissions(creator!.id, month),
    repo.listPaidBillingRules(creator!.id, month),
  ]);

  return (
    <>
      {header}
      <div className="container detail-grid">
        <SubmitForm issues={issues.map((i) => ({ id: i.id, title: i.title }))} defaultIssue={issue} counts={counts} paidRuleIds={paid} />
        <aside>
          <BillingPanel month={month} statuses={evaluateBilling(counts, paid)} />
        </aside>
      </div>
    </>
  );
}
