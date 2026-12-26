import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, AdminNotice, requireAdmin } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { categoryNames, formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "社会問題の管理" };

type Props = { searchParams: Promise<{ msg?: string; q?: string }> };

/** 社会問題DBの一覧（運営）。編集は /admin/issues/[slug] */
export default async function AdminIssuesPage({ searchParams }: Props) {
  await requireAdmin("/admin/issues");
  const sp = await searchParams;
  const q = sp.q?.trim() || undefined;
  const issues = await getRepository().listIssues({ sort: "newest", q });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "社会問題" }]}
        title="社会問題の管理"
        lead="社会問題DBに載せている内容を直せます。保存すると、すぐに公開ページに反映されます。"
      />
      <AdminNav current="issues" />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <form className="admin-toolbar" action="/admin/issues">
          <input type="search" name="q" defaultValue={q} placeholder="タイトル・短い説明で検索" aria-label="社会問題を検索" />
          <button type="submit" className="btn btn-sm btn-outline">
            検索
          </button>
        </form>
        <section className="card issue-table-card">
          {issues.length === 0 ? (
            <p className="muted small" style={{ padding: 16 }}>
              当てはまる社会問題はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>社会問題</th>
                  <th>カテゴリ</th>
                  <th className="num">出典</th>
                  <th className="num">作品</th>
                  <th>最終更新</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link href={`/issues/${i.slug}`} className="issue-name">
                        {i.title}
                      </Link>
                      <div className="muted small">{i.summary}</div>
                    </td>
                    <td className="small">{categoryNames[i.categoryId]}</td>
                    <td className="num">{i.sources.length}</td>
                    <td className="num">{i.workCount}</td>
                    <td className="small">{formatDate(i.updatedAt)}</td>
                    <td>
                      <Link href={`/admin/issues/${i.slug}`} className="btn btn-sm btn-outline">
                        編集
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
