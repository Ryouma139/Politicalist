import type { Metadata } from "next";
import Link from "next/link";
import { adminModerateComment } from "@/app/actions";
import { AdminNav, AdminNotice, requireAdmin, StatusTabs } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { formatDate } from "@/lib/format";
import {
  COMMENT_STATUSES,
  COMMENT_TRANSITIONS,
  commentActionsFor,
  commentStatusLabels,
  daysUntilPurge,
  PURGE_AFTER_DAYS,
} from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import type { CommentStatus } from "@/lib/types";

export const metadata: Metadata = { title: "コメントの管理" };

type Props = { searchParams: Promise<{ status?: string; q?: string; page?: string; msg?: string }> };

function hrefFor(p: { status: CommentStatus; q?: string; page?: number }) {
  const sp = new URLSearchParams({ status: p.status });
  if (p.q) sp.set("q", p.q);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  return `/admin/comments?${sp}`;
}

export default async function AdminCommentsPage({ searchParams }: Props) {
  await requireAdmin("/admin/comments");
  const sp = await searchParams;
  const status: CommentStatus = COMMENT_STATUSES.includes(sp.status as CommentStatus) ? (sp.status as CommentStatus) : "visible";
  const q = sp.q?.trim() || undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const repo = getRepository();
  const [counts, workCounts, appCounts, result] = await Promise.all([
    repo.countCommentsByStatus(),
    repo.countWorksByStatus(),
    repo.countCreatorApplications(),
    repo.listCommentsForAdmin({ status, q, page, perPage: 30 }),
  ]);
  const back = hrefFor({ status, q, page: result.page });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "コメント" }]}
        title="コメントの管理"
        lead={`非表示・削除したコメントは作品ページに出なくなり、作品のコメント数からも除かれます。削除したコメントは${PURGE_AFTER_DAYS}日後に完全に消えます。`}
      />
      <AdminNav current="comments" badges={{ works: workCounts.pending, creators: appCounts.pending }} />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <StatusTabs
          statuses={COMMENT_STATUSES}
          labels={commentStatusLabels}
          counts={counts}
          current={status}
          hrefFor={(s) => hrefFor({ status: s, q })}
        />
        <form className="admin-toolbar" action="/admin/comments">
          <input type="hidden" name="status" value={status} />
          <input type="search" name="q" defaultValue={q} placeholder="本文・投稿者で検索" aria-label="コメントを検索" />
          <button type="submit" className="btn btn-sm btn-outline">
            検索
          </button>
          {q && (
            <Link href={hrefFor({ status })} className="link-more">
              条件を外す
            </Link>
          )}
        </form>

        <section className="card issue-table-card">
          {result.items.length === 0 ? (
            <p className="muted" style={{ padding: 24 }}>
              {commentStatusLabels[status]}のコメントはありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>コメント</th>
                  <th>投稿者</th>
                  <th>作品</th>
                  <th>日時</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="comment-body">{c.body}</div>
                    </td>
                    <td className="small">{c.authorName}</td>
                    <td className="small">
                      <Link href={`/works/${c.workId}#comments`}>{c.workTitle}</Link>
                    </td>
                    <td className="small">
                      {formatDate(c.createdAt)}
                      {c.deletedAt && (
                        <div className="mod-note">
                          {formatDate(c.deletedAt)} に削除。あと {daysUntilPurge(c.deletedAt)} 日で完全に削除
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="op-buttons">
                        {commentActionsFor(c.status).map((a) => (
                          <form key={a} action={adminModerateComment}>
                            <input type="hidden" name="commentId" value={c.id} />
                            <input type="hidden" name="action" value={a} />
                            <input type="hidden" name="back" value={back} />
                            <button type="submit" className={`btn btn-sm ${COMMENT_TRANSITIONS[a].danger ? "btn-danger" : "btn-outline"}`}>
                              {COMMENT_TRANSITIONS[a].label}
                            </button>
                          </form>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => hrefFor({ status, q, page: p })} />
      </div>
    </>
  );
}
