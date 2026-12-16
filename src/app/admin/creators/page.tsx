import type { Metadata } from "next";
import Link from "next/link";
import { adminReviewCreatorApplication, adminUpdatePermission } from "@/app/actions";
import { AdminNav, AdminNotice, requireAdmin, StatusTabs } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { evaluateBilling, monthKey, monthLabel } from "@/lib/billing";
import { permissionStateLabels, permissionStatus, REVIEW_INTERVAL_DAYS } from "@/lib/creator-permission";
import { formatDate } from "@/lib/format";
import { REASON_MAX } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import type { CreatorApplication, CreatorApplicationStatus } from "@/lib/types";

export const metadata: Metadata = { title: "クリエイター管理" };

function OpButton({ creatorId, op, label, danger }: { creatorId: string; op: string; label: string; danger?: boolean }) {
  return (
    <form action={adminUpdatePermission}>
      <input type="hidden" name="creatorId" value={creatorId} />
      <input type="hidden" name="op" value={op} />
      <button type="submit" className={`btn btn-sm ${danger ? "btn-danger" : "btn-outline"}`}>
        {label}
      </button>
    </form>
  );
}

const APP_STATUSES: CreatorApplicationStatus[] = ["pending", "approved", "rejected"];
const appStatusLabels: Record<CreatorApplicationStatus, string> = { pending: "審査中", approved: "承認", rejected: "却下" };

function ApplicationActions({ app, back }: { app: CreatorApplication; back: string }) {
  return (
    <div className="op-buttons">
      <form action={adminReviewCreatorApplication}>
        <input type="hidden" name="applicationId" value={app.id} />
        <input type="hidden" name="decision" value="approve" />
        <input type="hidden" name="back" value={back} />
        <button type="submit" className="btn btn-sm btn-primary">
          承認
        </button>
      </form>
      <form action={adminReviewCreatorApplication} className="mod-form">
        <input type="hidden" name="applicationId" value={app.id} />
        <input type="hidden" name="decision" value="reject" />
        <input type="hidden" name="back" value={back} />
        <input type="text" name="reason" required maxLength={REASON_MAX} placeholder="理由（申請した人に表示）" aria-label="却下の理由" />
        <button type="submit" className="btn btn-sm btn-danger">
          却下
        </button>
      </form>
    </div>
  );
}

type Props = { searchParams: Promise<{ app?: string; msg?: string }> };

export default async function AdminCreatorsPage({ searchParams }: Props) {
  await requireAdmin("/admin/creators");
  const sp = await searchParams;
  const appStatus: CreatorApplicationStatus = APP_STATUSES.includes(sp.app as CreatorApplicationStatus)
    ? (sp.app as CreatorApplicationStatus)
    : "pending";
  const appHref = (s: CreatorApplicationStatus) => (s === "pending" ? "/admin/creators" : `/admin/creators?app=${s}`);
  const back = appHref(appStatus);

  const repo = getRepository();
  const month = monthKey(new Date());
  const [creators, workCounts, appCounts, apps] = await Promise.all([
    repo.listCreators(),
    repo.countWorksByStatus(),
    repo.countCreatorApplications(),
    repo.listCreatorApplications({ status: appStatus, perPage: 50 }),
  ]);
  const rows = await Promise.all(
    creators.map(async (c) => ({
      creator: c,
      status: permissionStatus(c.permission),
      billing: evaluateBilling(await repo.countSubmissions(c.id, month), await repo.listPaidBillingRules(c.id, month)),
    })),
  );
  // 要対応（フラグ・停止・期限間近）を上に
  const order = { needs_review: 0, suspended: 1, due_soon: 2, active: 3 } as const;
  rows.sort((a, b) => order[a.status.state] - order[b.status.state]);
  const flagged = rows.filter((r) => r.status.needsReview).length;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "運営管理", href: "/admin" }, { label: "クリエイター" }]}
        title="クリエイター"
        lead={`審査中の申請 ${appCounts.pending} 件 ・ 要再確認のフラグ ${flagged} 件 ・ 確認間隔 ${REVIEW_INTERVAL_DAYS}日 ・ 課金状況は${monthLabel(month)}分`}
      />
      <AdminNav current="creators" badges={{ works: workCounts.pending, creators: appCounts.pending }} />
      <div className="container" style={{ marginTop: 24 }}>
        <AdminNotice msg={sp.msg} />
        <section className="card issue-table-card" id="applications" style={{ marginBottom: 24 }}>
          <div style={{ padding: "16px 16px 0" }}>
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>クリエイター登録の申請</h2>
            <StatusTabs statuses={APP_STATUSES} labels={appStatusLabels} counts={appCounts} current={appStatus} hrefFor={appHref} />
          </div>
          {apps.items.length === 0 ? (
            <p className="muted small" style={{ padding: 16 }}>
              {appStatusLabels[appStatus]}の申請はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>申請</th>
                  <th>申請したユーザー</th>
                  <th>{appStatus === "pending" ? "申請日" : "申請日 / 審査日"}</th>
                  <th>{appStatus === "pending" ? "操作" : "結果"}</th>
                </tr>
              </thead>
              <tbody>
                {apps.items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span className="issue-name">
                        {a.name}（{a.initial}）
                      </span>
                      <div className="muted small" style={{ whiteSpace: "pre-wrap" }}>
                        {a.bio || "（紹介文なし）"}
                      </div>
                    </td>
                    <td className="small">
                      {a.userName}
                      {a.email && <div className="muted">{a.email}</div>}
                    </td>
                    <td className="small">
                      {formatDate(a.createdAt)}
                      {a.reviewedAt && (
                        <>
                          <br />
                          <span className="muted">{formatDate(a.reviewedAt)}</span>
                        </>
                      )}
                    </td>
                    <td>
                      {a.status === "pending" ? (
                        <ApplicationActions app={a} back={back} />
                      ) : (
                        <span className="small">
                          {appStatusLabels[a.status]}
                          {a.reviewNote && <div className="mod-note">理由：{a.reviewNote}</div>}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted small" style={{ padding: "8px 16px 16px" }}>
            承認すると、申請した人はすぐにクリエイターになり、作成権限（前回の確認日は承認した日）が付きます。却下の理由は、申請した人の申請ページに表示されます。
          </p>
        </section>
        <section className="card issue-table-card">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>クリエイター</th>
                <th>作成権限</th>
                <th>前回の確認 / 期限</th>
                <th>今月のイラスト投稿</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ creator: c, status: st, billing }) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/creators/${c.id}`} className="issue-name">
                      {c.name}
                    </Link>
                  </td>
                  <td>
                    <span className={`perm-pill perm-${st.state}`}>
                      {st.needsReview && "⚑ "}
                      {permissionStateLabels[st.state]}
                    </span>
                    {st.reason && <div className="muted small">{st.reason}</div>}
                  </td>
                  <td className="small">
                    {formatDate(c.permission.verifiedAt)}
                    <br />
                    <span className="muted">
                      {formatDate(st.nextReviewAt.toISOString())}
                      {st.daysLeft > 0 ? `（あと${st.daysLeft}日）` : "（期限切れ）"}
                    </span>
                  </td>
                  <td className="small">
                    {billing.map((b) => (
                      <div key={b.rule.id} className={b.blocked ? "trend-surging" : undefined}>
                        {b.rule.label}: {b.count}/{b.rule.threshold}
                        {b.blocked && " 未払い・投稿停止"}
                        {b.paid && " 支払い済み"}
                      </div>
                    ))}
                  </td>
                  <td>
                    <div className="op-buttons">
                      {c.permission.reviewRequested ? (
                        <OpButton creatorId={c.id} op="clear" label="確認要求を取り消す" />
                      ) : (
                        <OpButton creatorId={c.id} op="request" label="確認を要求" />
                      )}
                      {c.permission.suspended ? (
                        <OpButton creatorId={c.id} op="restore" label="停止を解除" />
                      ) : (
                        <OpButton creatorId={c.id} op="suspend" label="停止" danger />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="muted small" style={{ marginTop: 12 }}>
          「確認を要求」すると、期限前でも要再確認のフラグが立ちます。クリエイターがマイページで再確認すると、フラグは解除されます。
          「停止」は再確認では解除できず、運営が「停止を解除」する必要があります。
        </p>
      </div>
    </>
  );
}
