import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "出典一覧" };

export default async function SourcesPage() {
  const issues = await getRepository().listIssues({ sort: "newest" });
  const rows = issues
    .flatMap((i) => i.sources.map((s) => ({ ...s, issue: i })))
    // 公表日の新しい順。公表日のない資料（統計・制度の案内など）は後ろに
    .sort((a, b) => (b.publishedAt || "0").localeCompare(a.publishedAt || "0"));

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "出典一覧" }]}
        title="出典一覧"
        lead={`社会問題ページに登録された出典・資料 ${rows.length} 件`}
      />
      <div className="container" style={{ marginTop: 24 }}>
        <section className="card issue-table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>資料名</th>
                <th>発行元</th>
                <th className="hide-sm">関連する社会問題</th>
                <th>日付</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="issue-name">
                      {r.title}
                    </a>
                  </td>
                  <td>{r.publisher}</td>
                  <td className="hide-sm">
                    <Link href={`/issues/${r.issue.slug}`}>{r.issue.title}</Link>
                  </td>
                  <td>{r.publishedAt ? formatDate(r.publishedAt) : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
