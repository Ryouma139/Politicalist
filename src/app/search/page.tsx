import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { IssueTable } from "@/components/IssueTable";
import { WorkCard } from "@/components/WorkCard";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "検索" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; scope?: string }>;
}) {
  const { q: raw, scope } = await searchParams;
  const q = raw?.trim() ?? "";
  if (scope === "works") redirect(q ? `/works?q=${encodeURIComponent(q)}` : "/works");
  if (scope === "issues") redirect(q ? `/issues?q=${encodeURIComponent(q)}` : "/issues");

  const repo = getRepository();
  const [issues, works] = await Promise.all([
    q ? repo.listIssues({ q }) : Promise.resolve([]),
    q ? repo.searchWorks({ q, perPage: 8 }) : null,
  ]);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "検索" }]}
        title={q ? `「${q}」の検索結果` : "検索"}
        lead={q ? `社会問題 ${issues.length} 件 ・ 作品 ${works?.total ?? 0} 件` : "キーワードを入力してください。"}
      />
      {q && (
        <div className="container" style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 24 }}>
          <section className="card issue-table-card">
            <div className="issue-table-head">
              <h2>社会問題</h2>
            </div>
            {issues.length ? <IssueTable issues={issues} /> : <div className="empty">該当なし</div>}
          </section>
          <section>
            <div className="section-head">
              <h2>作品</h2>
              <Link href={`/works?q=${encodeURIComponent(q)}`} className="link-more">
                作品DBで絞り込む →
              </Link>
            </div>
            {works?.items.length ? (
              <div className="works-grid">
                {works.items.map((w) => (
                  <WorkCard key={w.id} work={w} />
                ))}
              </div>
            ) : (
              <div className="card empty">該当なし</div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
