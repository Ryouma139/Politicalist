import type { Metadata } from "next";
import Link from "next/link";
import { adminModerateWork, adminSetEditorsPick } from "@/app/actions";
import { AdminNav, AdminNotice, requireAdmin, StatusTabs } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { formatCount, formatDate, workTypeLabels } from "@/lib/format";
import {
  daysUntilPurge,
  PURGE_AFTER_DAYS,
  REASON_MAX,
  WORK_STATUSES,
  WORK_TRANSITIONS,
  workActionsFor,
  workStatusLabels,
} from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import type { WorkModeration, WorkStatus, WorkWithRelations } from "@/lib/types";

export const metadata: Metadata = { title: "作品の管理" };

type Props = { searchParams: Promise<{ status?: string; q?: string; page?: string; msg?: string }> };

function hrefFor(p: { status: WorkStatus; q?: string; page?: number }) {
  const sp = new URLSearchParams({ status: p.status });
  if (p.q) sp.set("q", p.q);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  return `/admin/works?${sp}`;
}

function ActionForm({ work, action, back }: { work: WorkWithRelations; action: WorkModeration; back: string }) {
  const t = WORK_TRANSITIONS[action];
  return (
    <form action={adminModerateWork} className="mod-form">
      <input type="hidden" name="workId" value={work.id} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="back" value={back} />
      {t.reasonRequired && (
        <input
          type="text"
          name="reason"
          required
          maxLength={REASON_MAX}
          placeholder="理由（クリエイターに表示）"
          aria-label={`${t.label}の理由`}
        />
      )}
      <button type="submit" className={`btn btn-sm ${t.danger ? "btn-danger" : action === "approve" ? "btn-primary" : "btn-outline"}`}>
        {t.label}
      </button>
    </form>
  );
}

export default async function AdminWorksPage({ searchParams }: Props) {
  await requireAdmin("/admin/works");
  const sp = await searchParams;
  const status: WorkStatus = WORK_STATUSES.includes(sp.status as WorkStatus) ? (sp.status as WorkStatus) : "pending";
  const q = sp.q?.trim() || undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const repo = getRepository();
  const [counts, appCounts, result] = await Promise.all([
    repo.countWorksByStatus(),
    repo.countCreatorApplications(),
    repo.listWorksForAdmin({ status, q, page, perPage: 20 }),
  ]);
  const back = hrefFor({ status, q, page: result.page });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "作品" }]}
        title="作品の管理"
        lead="投稿はすべて承認待ちから始まります。承認すると作品DBに公開され、掲載日は承認した日になります。"
      />
      <AdminNav current="works" badges={{ works: counts.pending, creators: appCounts.pending }} />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <StatusTabs
          statuses={WORK_STATUSES}
          labels={workStatusLabels}
          counts={counts}
          current={status}
          hrefFor={(s) => hrefFor({ status: s, q })}
        />
        <form className="admin-toolbar" action="/admin/works">
          <input type="hidden" name="status" value={status} />
          <input type="search" name="q" defaultValue={q} placeholder="タイトル・説明で検索" aria-label="作品を検索" />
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
              {workStatusLabels[status]}の作品はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>作品</th>
                  <th>クリエイター / 社会問題</th>
                  <th>{status === "pending" ? "投稿日" : "掲載日"}</th>
                  <th>状態</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((w) => (
                  <tr key={w.id}>
                    <td>
                      <Link href={`/works/${w.id}`} className="issue-name">
                        {w.title}
                      </Link>
                      <span className="issue-sum">
                        {workTypeLabels[w.type]}
                        {w.aiGenerated && " ・ AI生成"}
                        {w.editorsPick && " ・ 編集部ピックアップ"} ・ 出典 {w.sources.length}件
                        {w.status === "published" && ` ・ 閲覧 ${formatCount(w.views)} ・ いいね ${formatCount(w.likes)}`}
                      </span>
                      <div className="muted small" style={{ marginTop: 4, maxWidth: 420 }}>
                        {w.description}
                      </div>
                    </td>
                    <td className="small">
                      <Link href={`/creators/${w.creator.id}`}>{w.creator.name}</Link>
                      <br />
                      <Link href={`/issues/${w.issue.slug}`} className="muted">
                        {w.issue.title}
                      </Link>
                    </td>
                    <td className="small">{formatDate(w.publishedAt)}</td>
                    <td>
                      <span className={`st-pill st-${w.status}`}>{workStatusLabels[w.status]}</span>
                      {w.moderationNote && <div className="mod-note">理由：{w.moderationNote}</div>}
                      {w.deletedAt && (
                        <div className="mod-note">
                          {formatDate(w.deletedAt)} に削除。あと {daysUntilPurge(w.deletedAt)} 日で完全に削除
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="mod-actions">
                        {workActionsFor(w.status).map((a) => (
                          <ActionForm key={a} work={w} action={a} back={back} />
                        ))}
                        {w.status === "published" && (
                          <form action={adminSetEditorsPick} className="mod-form">
                            <input type="hidden" name="workId" value={w.id} />
                            <input type="hidden" name="pick" value={w.editorsPick ? "0" : "1"} />
                            <input type="hidden" name="back" value={back} />
                            <button type="submit" className="btn btn-sm btn-ghost">
                              {w.editorsPick ? "ピックアップから外す" : "ピックアップに追加"}
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => hrefFor({ status, q, page: p })} />
        <p className="muted small" style={{ marginTop: 12 }}>
          削除した作品は、{PURGE_AFTER_DAYS}日後に DB から完全に消えます（いいね・コメントも一緒に消えます）。それまでは「削除済み」から元に戻せます。
          削除・非公開にしても、課金判定の投稿数は減りません。
        </p>
      </div>
    </>
  );
}
