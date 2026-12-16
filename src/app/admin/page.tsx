import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, requireAdmin } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { permissionStatus } from "@/lib/creator-permission";
import { formatDate } from "@/lib/format";
import { actionLabels } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "運営管理" };

export default async function AdminOverviewPage() {
  await requireAdmin("/admin");
  const repo = getRepository();
  const [works, comments, news, apps, creators, log] = await Promise.all([
    repo.countWorksByStatus(),
    repo.countCommentsByStatus(),
    repo.countNewsByStatus(),
    repo.countCreatorApplications(),
    repo.listCreators(),
    repo.listModerationActions({ limit: 20 }),
  ]);
  const flagged = creators.filter((c) => !permissionStatus(c.permission).canPost).length;

  const stats = [
    { label: "承認待ちの作品", value: works.pending, href: "/admin/works?status=pending", attention: works.pending > 0 },
    { label: "公開中の作品", value: works.published, href: "/admin/works?status=published" },
    { label: "非公開・差し戻し", value: works.hidden + works.rejected, href: "/admin/works?status=hidden" },
    { label: "非表示のコメント", value: comments.hidden, href: "/admin/comments?status=hidden" },
    { label: "確認待ちのニュース", value: news.pending, href: "/admin/news?status=pending", attention: news.pending > 0 },
    { label: "審査中のクリエイター登録", value: apps.pending, href: "/admin/creators#applications", attention: apps.pending > 0 },
    { label: "投稿できないクリエイター", value: flagged, href: "/admin/creators", attention: flagged > 0 },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理" }]}
        title="運営管理"
        lead="投稿された作品はすべて承認待ちになり、運営が承認すると作品DBに公開されます。"
      />
      <AdminNav current="overview" badges={{ works: works.pending, news: news.pending, creators: apps.pending }} />
      <div className="container" style={{ marginTop: 24 }}>
        <div className="admin-stats">
          {stats.map((s) => (
            <Link key={s.label} href={s.href} className={`card admin-stat${s.attention ? " attention" : ""}`}>
              <span className="muted small">{s.label}</span>
              <strong>{s.value.toLocaleString("ja-JP")}</strong>
            </Link>
          ))}
        </div>

        <section className="card issue-table-card">
          <div className="section-head" style={{ padding: "16px 20px 0" }}>
            <h2>最近の操作</h2>
          </div>
          {log.length === 0 ? (
            <p className="muted small" style={{ padding: "12px 20px 20px" }}>
              まだ操作の記録はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>日時</th>
                  <th>対象</th>
                  <th>操作</th>
                  <th>理由</th>
                  <th>担当</th>
                </tr>
              </thead>
              <tbody>
                {log.map((a) => (
                  <tr key={a.id}>
                    <td className="small">{formatDate(a.createdAt)}</td>
                    <td>
                      <span className="muted small">{a.targetType === "work" ? "作品" : "コメント"}</span>
                      <br />
                      {a.targetType === "work" ? (
                        <Link href={`/works/${a.targetId}`}>{a.targetLabel}</Link>
                      ) : (
                        a.targetLabel
                      )}
                    </td>
                    <td className="small">{actionLabels[a.action]}</td>
                    <td className="small">{a.reason ?? "—"}</td>
                    <td className="small">{a.actorName ?? "—"}</td>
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
