import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, requireAdmin } from "@/components/admin/AdminParts";
import { PageHeader } from "@/components/Breadcrumb";
import { permissionStatus } from "@/lib/creator-permission";
import { formatDateTime } from "@/lib/format";
import { actionLabels } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";
import { CANDIDATE_LOW } from "@/lib/polls";
import { systemEventLabels, toActivities } from "@/lib/system-events";
import type { ModerationAction } from "@/lib/types";

export const metadata: Metadata = { title: "運営管理" };

/** 「最近の操作」に出す期間（日）。記録そのものは DB に残す */
const RECENT_DAYS = 14;
/** 1画面に出す行の上限（2週間で操作がとても多かったとき用） */
const RECENT_MAX_ROWS = 300;

export default async function AdminOverviewPage() {
  await requireAdmin("/admin");
  const repo = getRepository();
  const since = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [works, comments, news, apps, creators, log, systemEvents, candidates, reports] = await Promise.all([
    repo.countWorksByStatus(),
    repo.countCommentsByStatus(),
    repo.countNewsByStatus(),
    repo.countCreatorApplications(),
    repo.listCreators(),
    repo.listModerationActions({ since, limit: RECENT_MAX_ROWS }),
    // ニュースの取り込みは取得元ごとに1行あるので、多めに読んでから1回の取得にまとめる
    repo.listSystemEvents({ since, limit: RECENT_MAX_ROWS * 5 }),
    repo.listPollCandidates(),
    repo.countReportsByStatus(),
  ]);
  // 運営の操作と自動処理を、日時の新しい順に混ぜて出す
  type Row = { at: string; op: ModerationAction; sys?: never } | { at: string; sys: ReturnType<typeof toActivities>[number]; op?: never };
  const allRows: Row[] = [
    ...log.map((op) => ({ at: op.createdAt, op })),
    ...toActivities(systemEvents).map((sys) => ({ at: sys.createdAt, sys })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const rows = allRows.slice(0, RECENT_MAX_ROWS);
  const flagged = creators.filter((c) => !permissionStatus(c.permission).canPost).length;

  const stats = [
    { label: "承認待ちの作品", value: works.pending, href: "/admin/works?status=pending", attention: works.pending > 0 },
    { label: "公開中の作品", value: works.published, href: "/admin/works?status=published" },
    { label: "非公開・差し戻し", value: works.hidden + works.rejected, href: "/admin/works?status=hidden" },
    { label: "非表示のコメント", value: comments.hidden, href: "/admin/comments?status=hidden" },
    { label: "未対応の訂正・削除依頼", value: reports.open, href: "/admin/reports", attention: reports.open > 0 },
    { label: "確認待ちのニュース", value: news.pending, href: "/admin/news?status=pending", attention: news.pending > 0 },
    { label: "議論テーマの候補（残り）", value: candidates.length, href: "/admin/polls#candidates", attention: candidates.length <= CANDIDATE_LOW },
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
      <AdminNav current="overview" />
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
            <span className="muted small">直近{RECENT_DAYS}日間・{rows.length}件（それより前の記録も DB には残っています）</span>
          </div>
          {rows.length === 0 ? (
            <p className="muted small" style={{ padding: "12px 20px 20px" }}>
              直近{RECENT_DAYS}日間の操作の記録はありません。
            </p>
          ) : (
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>日時</th>
                  <th>対象</th>
                  <th>操作</th>
                  <th>理由・結果</th>
                  <th>担当</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ op: a, sys: s }) =>
                  a ? (
                    <tr key={a.id}>
                      <td className="small">{formatDateTime(a.createdAt)}</td>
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
                  ) : (
                    <tr key={s!.id} className={s!.failed ? "row-failed" : undefined}>
                      <td className="small">{formatDateTime(s!.createdAt)}</td>
                      <td>
                        <span className="muted small">自動処理</span>
                        <br />
                        {s!.kind === "news_ingest" ? <Link href="/admin/news">{systemEventLabels[s!.kind]}</Link> : systemEventLabels[s!.kind]}
                      </td>
                      <td className="small">{s!.failed ? <span className="trend-surging">失敗</span> : "完了"}</td>
                      <td className="small">{s!.detail}</td>
                      <td className="small">{s!.by}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
