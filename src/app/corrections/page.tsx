import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { ReportForm } from "@/components/ReportForm";
import { getCurrentUser } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "訂正・削除依頼" };

type Props = { searchParams: Promise<{ work?: string; creator?: string; sent?: string }> };

/** 訂正・削除依頼（誰でも送れる。運営は /admin/reports で対応する。docs/moderation.md） */
export default async function CorrectionsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const repo = getRepository();
  const [user, work, creator] = await Promise.all([
    getCurrentUser(),
    sp.work ? repo.getWork(sp.work) : null,
    sp.creator ? repo.getCreator(sp.creator) : null,
  ]);
  const defaultTarget = work ? `/works/${work.id}` : creator ? `/creators/${creator.id}` : "";

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "訂正・削除依頼" }]}
        title="訂正・削除依頼"
        lead="掲載内容の誤りや、権利侵害・誹謗中傷・差別に当たると考えられる作品について、運営にお知らせください。"
      />
      <div className="container detail-grid">
        <div>
          {sp.sent === "1" ? (
            <section className="card detail-card">
              <p className="notice notice-success">依頼を受け付けました。</p>
              <p className="prose">
                運営が内容を確認します。必要な場合は、入力いただいた連絡先にご連絡します。権利侵害の申し立てで確認が取れたものは、確認の間、作品を非公開にすることがあります。
              </p>
              <p style={{ marginTop: 12 }}>
                <Link href="/" className="link-more">
                  ホームへ →
                </Link>
              </p>
            </section>
          ) : (
            <ReportForm defaultTarget={defaultTarget} loggedIn={!!user} />
          )}
        </div>
        <aside>
          {(work || creator) && sp.sent !== "1" && (
            <section className="card detail-card">
              <h2>依頼の対象</h2>
              {work ? (
                <dl className="kv">
                  <dt>作品</dt>
                  <dd>
                    <Link href={`/works/${work.id}`}>{work.title}</Link>
                  </dd>
                  <dt>クリエイター</dt>
                  <dd>
                    <Link href={`/creators/${work.creator.id}`}>{work.creator.name}</Link>
                  </dd>
                </dl>
              ) : (
                <dl className="kv">
                  <dt>クリエイター</dt>
                  <dd>
                    <Link href={`/creators/${creator!.id}`}>{creator!.name}</Link>
                  </dd>
                </dl>
              )}
            </section>
          )}
          <section className="card detail-card">
            <h2>依頼の扱い</h2>
            <ul className="plain-list small">
              <li>運営が内容を確認し、必要に応じて作品の訂正・非公開・削除を行います。</li>
              <li>依頼した人の名前や連絡先は、作品のクリエイターを含め、公開しません。</li>
              <li>
                掲載の基準は
                <Link href="/guidelines" className="link-more">
                  投稿ガイドライン
                </Link>
                をご覧ください。
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
