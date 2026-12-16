import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { CreatorApplyForm } from "@/components/CreatorApplyForm";
import { getCurrentUser } from "@/lib/auth";
import { BILLING_RULES, feeLabel } from "@/lib/billing";
import { REVIEW_INTERVAL_DAYS } from "@/lib/creator-permission";
import { formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "クリエイター登録" };

/** クリエイター登録の申請（docs/access-and-billing.md 5章） */
export default async function CreatorApplyPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/creator-apply");

  const latest = user.role === "member" ? await getRepository().getLatestCreatorApplication(user.id) : null;

  let main: React.ReactNode;
  if (user.role === "creator") {
    main = (
      <section className="card detail-card">
        <h2>クリエイター登録は済んでいます</h2>
        <p className="prose" style={{ marginBottom: 12 }}>このアカウントは、すでにクリエイターとして作品を投稿できます。</p>
        <Link href="/submit" className="btn btn-primary">
          作品を投稿する
        </Link>
      </section>
    );
  } else if (user.role === "admin") {
    main = (
      <section className="card detail-card">
        <h2>運営アカウントです</h2>
        <p className="prose">
          運営アカウントからは申請できません。届いた申請は
          <Link href="/admin/creators" className="link-more">
            運営管理のクリエイター
          </Link>
          で審査します。
        </p>
      </section>
    );
  } else if (latest?.status === "pending") {
    main = (
      <section className="card detail-card">
        {sp.sent === "1" && <p className="notice notice-success">申請を受け付けました。</p>}
        <h2>審査中です</h2>
        <p className="prose" style={{ marginBottom: 12 }}>
          運営が内容を確認しています。承認されると、このアカウントで作品を投稿できるようになります。
        </p>
        <dl className="kv">
          <dt>申請日</dt>
          <dd>{formatDate(latest.createdAt)}</dd>
          <dt>クリエイター名</dt>
          <dd>
            {latest.name}（アイコン：{latest.initial}）
          </dd>
          <dt>紹介文</dt>
          <dd>{latest.bio || "（なし）"}</dd>
        </dl>
      </section>
    );
  } else {
    main = (
      <div>
        {latest?.status === "rejected" && (
          <div className="error-box" role="alert" style={{ marginBottom: 16 }}>
            <strong>前回の申請（{formatDate(latest.createdAt)}）は承認されませんでした</strong>
            {latest.reviewNote && <p>理由：{latest.reviewNote}</p>}
            <p>内容を直して、もう一度申請できます。</p>
          </div>
        )}
        <CreatorApplyForm
          defaults={latest ? { name: latest.name, initial: latest.initial, bio: latest.bio } : undefined}
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "マイページ", href: "/account" }, { label: "クリエイター登録" }]}
        title="クリエイター登録"
        lead="風刺作品を投稿するには、クリエイター登録の申請が必要です。"
      />
      <div className="container detail-grid">
        {main}
        <aside>
          <section className="card detail-card">
            <h2>クリエイターになると</h2>
            <ul className="plain-list small">
              <li>作品（イラスト）を投稿できます（動画の投稿は準備中です）。投稿した作品は、運営が確認してから公開されます。</li>
              <li>
                {BILLING_RULES.map((r) => `${r.label}は月${r.threshold - 1}件まで無料で、${r.threshold}件目からは料金（${feeLabel(r)}）がかかります。`).join("")}
              </li>
              <li>作成権限は{REVIEW_INTERVAL_DAYS}日ごとに、マイページで確認事項への同意をし直す必要があります。</li>
              <li>クリエイター名と紹介文は、クリエイターのページで公開されます。</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
