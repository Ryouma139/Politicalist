import type { Metadata } from "next";
import Link from "next/link";
import { adminUpdateReport } from "@/app/actions";
import { AdminNav, AdminNotice, requireAdmin, StatusTabs } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { formatDateTime } from "@/lib/format";
import { getRepository } from "@/lib/repository";
import { REPORT_NOTE_MAX, REPORT_STATUSES, reportCategoryLabels, reportStatusLabels } from "@/lib/reports";
import type { Report, ReportStatus } from "@/lib/types";

export const metadata: Metadata = { title: "訂正・削除依頼" };

type Props = { searchParams: Promise<{ status?: string; page?: string; msg?: string }> };

function hrefFor(p: { status: ReportStatus; page?: number }) {
  const sp = new URLSearchParams({ status: p.status });
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  return `/admin/reports?${sp}`;
}

/** 訂正・削除依頼への対応（運営。docs/moderation.md） */
export default async function AdminReportsPage({ searchParams }: Props) {
  await requireAdmin("/admin/reports");
  const sp = await searchParams;
  const status: ReportStatus = REPORT_STATUSES.includes(sp.status as ReportStatus) ? (sp.status as ReportStatus) : "open";
  const page = Math.max(1, Number(sp.page) || 1);
  const repo = getRepository();
  const [counts, result] = await Promise.all([repo.countReportsByStatus(), repo.listReports({ status, page })]);
  const back = hrefFor({ status, page: result.page });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "依頼" }]}
        title="訂正・削除依頼"
        lead="/corrections のフォームから届いた依頼です。対象の作品を確かめ、必要なら「作品」タブで差し戻し・非公開・削除をしてから、対応済みにします。"
      />
      <AdminNav current="reports" />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <StatusTabs
          statuses={REPORT_STATUSES}
          labels={reportStatusLabels}
          counts={counts}
          current={status}
          hrefFor={(s) => hrefFor({ status: s })}
        />
        <section className="card issue-table-card">
          {result.items.length === 0 ? (
            <p className="muted" style={{ padding: 24 }}>
              {reportStatusLabels[status]}の依頼はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>依頼</th>
                  <th>対象（作品・クリエイター）</th>
                  <th>依頼した人</th>
                  <th>対応</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((r) => (
                  <ReportRow key={r.id} report={r} back={back} />
                ))}
              </tbody>
            </table>
          )}
        </section>
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => hrefFor({ status, page: p })} />
      </div>
    </>
  );
}

function ReportRow({ report: r, back }: { report: Report; back: string }) {
  return (
    <tr>
      <td>
        <span className="st-pill">{reportCategoryLabels[r.category]}</span>
        <div className="muted small">{formatDateTime(r.createdAt)}</div>
        <p className="small" style={{ whiteSpace: "pre-wrap", marginTop: 6, maxWidth: 520 }}>
          {r.body}
        </p>
      </td>
      <td className="small">
        {r.workId ? (
          <div>
            作品：<Link href={`/works/${r.workId}`}>{r.workTitle ?? r.targetLabel}</Link>
          </div>
        ) : (
          r.targetLabel && <div>{r.targetLabel}</div>
        )}
        {r.creatorId && (
          <div>
            クリエイター：<Link href={`/creators/${r.creatorId}`}>{r.creatorName ?? "—"}</Link>
          </div>
        )}
        {r.workId && (
          <div style={{ marginTop: 4 }}>
            <Link href={`/admin/works?status=published&q=${encodeURIComponent(r.workTitle ?? "")}`} className="link-more">
              作品の管理で探す →
            </Link>
          </div>
        )}
      </td>
      <td className="small">
        {r.reporterName ?? "ログインなし"}
        {r.contactEmail && <div className="muted">{r.contactEmail}</div>}
      </td>
      <td>
        <form action={adminUpdateReport} className="mod-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <input type="hidden" name="reportId" value={r.id} />
          <input type="hidden" name="back" value={back} />
          <textarea
            name="note"
            defaultValue={r.adminNote ?? ""}
            maxLength={REPORT_NOTE_MAX}
            placeholder="運営のメモ（依頼した人には出ない）"
            aria-label="運営のメモ"
            style={{ minHeight: 56, fontSize: 12 }}
          />
          <div className="op-buttons">
            {r.status !== "resolved" && (
              <button type="submit" name="status" value="resolved" className="btn btn-sm btn-primary">
                対応済み
              </button>
            )}
            {r.status !== "dismissed" && (
              <button type="submit" name="status" value="dismissed" className="btn btn-sm btn-outline">
                対応しない
              </button>
            )}
            {r.status !== "open" && (
              <button type="submit" name="status" value="open" className="btn btn-sm btn-ghost">
                未対応に戻す
              </button>
            )}
          </div>
          {r.handledAt && (
            <span className="muted small">
              {reportStatusLabels[r.status]}：{formatDateTime(r.handledAt)}
              {r.handlerName && `（${r.handlerName}）`}
            </span>
          )}
        </form>
      </td>
    </tr>
  );
}
