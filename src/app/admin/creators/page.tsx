import type { Metadata } from "next";
import Link from "next/link";
import { adminUpdatePermission } from "@/app/actions";
import { AdminNav, requireAdmin } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { evaluateBilling, monthKey, monthLabel } from "@/lib/billing";
import { permissionStateLabels, permissionStatus, REVIEW_INTERVAL_DAYS } from "@/lib/creator-permission";
import { formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";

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

export default async function AdminCreatorsPage() {
  await requireAdmin("/admin/creators");

  const repo = getRepository();
  const month = monthKey(new Date());
  const [creators, workCounts] = await Promise.all([repo.listCreators(), repo.countWorksByStatus()]);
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
        title="クリエイターの作成権限"
        lead={`要再確認のフラグ ${flagged} 件 ・ 確認間隔 ${REVIEW_INTERVAL_DAYS}日 ・ 課金状況は${monthLabel(month)}分`}
      />
      <AdminNav current="creators" badges={{ works: workCounts.pending }} />
      <div className="container" style={{ marginTop: 24 }}>
        <section className="card issue-table-card">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>クリエイター</th>
                <th>作成権限</th>
                <th>前回の確認 / 期限</th>
                <th>今月の投稿（漫画 / イラスト）</th>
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
