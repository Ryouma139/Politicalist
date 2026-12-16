import type { Metadata } from "next";
import {
  adminDeletePoll,
  adminSchedulePollNow,
  adminUpdatePollCandidate,
} from "@/app/actions";
import {
  AdminNav,
  AdminNotice,
  requireAdmin,
} from "@/components/admin/AdminParts";
import { PollForm } from "@/components/admin/PollForm";
import { PageHeader } from "@/components/Breadcrumb";
import { percentOf, pollOutcome, totalVotes } from "@/lib/citizen-interest";
import { formatDateTime } from "@/lib/format";
import {
  CANDIDATE_LOW,
  nextFreeDate,
  pollStatus,
  pollStatusLabels,
  type PollStatus,
} from "@/lib/polls";
import { getRepository } from "@/lib/repository";
import type { Poll, PollCandidate } from "@/lib/types";

export const metadata: Metadata = { title: "議論テーマの管理" };

type Props = { searchParams: Promise<{ msg?: string }> };

const ORDER: PollStatus[] = ["open", "upcoming", "closed"];

/** 議論テーマの作成と一覧、テーマの候補（運営。docs/debate.md 5章・6章） */
export default async function AdminPollsPage({ searchParams }: Props) {
  await requireAdmin("/admin/polls");
  const sp = await searchParams;
  const repo = getRepository();
  const [
    polls,
    candidates,
    usedCandidates,
    issues,
    workCounts,
    newsCounts,
    appCounts,
  ] = await Promise.all([
    repo.listPolls(),
    repo.listPollCandidates(),
    repo.listPollCandidates({ used: true, limit: 5 }),
    repo.listIssues({ sort: "attention" }),
    repo.countWorksByStatus(),
    repo.countNewsByStatus(),
    repo.countCreatorApplications(),
  ]);
  const issueTitle = new Map(issues.map((i) => [i.id, i.title]));
  const groups = ORDER.map((s) => ({
    status: s,
    // 予定は近い順、それ以外は新しい順
    polls: polls
      .filter((p) => pollStatus(p) === s)
      .sort((a, b) =>
        s === "upcoming"
          ? a.startsAt.localeCompare(b.startsAt)
          : b.startsAt.localeCompare(a.startsAt),
      ),
  }));

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "ホーム", href: "/" },
          { label: "運営管理", href: "/admin" },
          { label: "議論" },
        ]}
        title="議論テーマ"
        lead="議論テーマは1つ3週間。受付中のテーマが終わる夜（23:30）に、候補から次の3週間のテーマを作ります。候補がなければ、受付中のテーマを1日ずつ延ばします。"
      >
        <form action={adminSchedulePollNow}>
          <button type="submit" className="btn btn-outline">
            明日のテーマを今すぐ準備
          </button>
        </form>
      </PageHeader>
      <AdminNav
        current="polls"
        badges={{
          works: workCounts.pending,
          news: newsCounts.pending,
          creators: appCounts.pending,
        }}
      />
      <div className="container detail-grid" style={{ marginTop: 24 }}>
        <div>
          <AdminNotice msg={sp.msg} />
          {groups.map(({ status, polls: list }) => (
            <PollGroup
              key={status}
              status={status}
              list={list}
              issueTitle={issueTitle}
            >
              {status === "upcoming" && (
                <CandidateSection
                  candidates={candidates}
                  used={usedCandidates}
                  issueTitle={issueTitle}
                />
              )}
            </PollGroup>
          ))}
        </div>
        <aside>
          <PollForm
            mode="candidate"
            issues={issues.map((i) => ({ id: i.id, title: i.title }))}
            defaultDate={nextFreeDate(polls)}
          />
          <div style={{ height: 24 }} />
          <PollForm
            issues={issues.map((i) => ({ id: i.id, title: i.title }))}
            defaultDate={nextFreeDate(polls)}
          />
        </aside>
      </div>
    </>
  );
}

function PollGroup({
  status,
  list,
  issueTitle,
  children,
}: {
  status: PollStatus;
  list: Poll[];
  issueTitle: Map<string, string>;
  children?: React.ReactNode;
}) {
  return (
    <>
      <section className="card issue-table-card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 17, padding: "16px 16px 0" }}>
          {pollStatusLabels[status]}（{list.length}）
        </h2>
        {list.length === 0 ? (
          <p className="muted small" style={{ padding: 16 }}>
            {status === "upcoming"
              ? "予定のテーマはありません。受付中のテーマが終わる夜に、下の候補から次のテーマが作られます。"
              : "ありません。"}
          </p>
        ) : (
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>テーマ</th>
                <th>受付期間</th>
                <th>選択肢（結び付ける社会問題）</th>
                {status === "upcoming" && <th>操作</th>}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <PollRow
                  key={p.id}
                  poll={p}
                  status={status}
                  issueTitle={issueTitle}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
      {children}
    </>
  );
}

/** テーマの候補（受付中のテーマが終わる夜に、上から順に次の3週間のテーマになる） */
function CandidateSection({
  candidates,
  used,
  issueTitle,
}: {
  candidates: PollCandidate[];
  used: PollCandidate[];
  issueTitle: Map<string, string>;
}) {
  const low = candidates.length <= CANDIDATE_LOW;
  return (
    <section
      id="candidates"
      className="card issue-table-card"
      style={{ marginBottom: 24 }}
    >
      <h2 style={{ fontSize: 17, padding: "16px 16px 0" }}>
        テーマの候補（残り {candidates.length}件）
      </h2>
      {low && (
        <p className="notice notice-warn" style={{ margin: "12px 16px 0" }}>
          {candidates.length === 0
            ? "候補がありません。受付中のテーマが終わる夜に候補がないと、そのテーマが1日ずつ延びます。"
            : `候補が残り${candidates.length}件です。足りなくなると、受付中のテーマが延びます。`}
          右のフォームから候補を足してください。
        </p>
      )}
      {candidates.length > 0 && (
        <table className="data-table admin-table">
          <thead>
            <tr>
              <th>順番</th>
              <th>問い</th>
              <th>選択肢（結び付ける社会問題）</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c, i) => (
              <tr key={c.id}>
                <td className="small">{i === 0 ? "次" : i + 1}</td>
                <td>
                  <span className="muted small">{c.title}</span>
                  <div className="issue-name">{c.question}</div>
                </td>
                <td className="small">
                  <OptionList
                    options={[
                      ...c.options,
                      ...(c.includeOther
                        ? [{ label: "その他", issueIds: [] }]
                        : []),
                    ]}
                    issueTitle={issueTitle}
                  />
                </td>
                <td>
                  <div className="op-buttons">
                    {i > 0 && (
                      <CandidateButton
                        id={c.id}
                        op="up"
                        label="↑"
                        title="順番を上げる"
                      />
                    )}
                    {i < candidates.length - 1 && (
                      <CandidateButton
                        id={c.id}
                        op="down"
                        label="↓"
                        title="順番を下げる"
                      />
                    )}
                    <CandidateButton
                      id={c.id}
                      op="delete"
                      label="削除"
                      danger
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {used.length > 0 && (
        <p className="muted small" style={{ padding: "8px 16px 16px" }}>
          最近テーマになった候補：
          {used.map((c) => `「${c.question}」`).join("、")}
        </p>
      )}
    </section>
  );
}

function CandidateButton({
  id,
  op,
  label,
  title,
  danger,
}: {
  id: string;
  op: string;
  label: string;
  title?: string;
  danger?: boolean;
}) {
  return (
    <form action={adminUpdatePollCandidate}>
      <input type="hidden" name="candidateId" value={id} />
      <input type="hidden" name="op" value={op} />
      <button
        type="submit"
        className={`btn btn-sm ${danger ? "btn-danger" : "btn-outline"}`}
        title={title}
        aria-label={title ?? label}
      >
        {label}
      </button>
    </form>
  );
}

function OptionList({
  options,
  issueTitle,
  total,
}: {
  options: { label: string; issueIds: string[]; votes?: number }[];
  issueTitle: Map<string, string>;
  total?: number;
}) {
  return (
    <ul className="plain-list">
      {options.map((o, i) => (
        <li key={i}>
          {o.label}
          {total !== undefined && o.votes !== undefined && (
            <span className="muted">（{percentOf(o.votes, total)}%）</span>
          )}
          {o.issueIds.length > 0 && (
            <span className="muted">
              {" → "}
              {o.issueIds
                .map((id) => issueTitle.get(id) ?? "（不明な社会問題）")
                .join("、")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function PollRow({
  poll: p,
  status,
  issueTitle,
}: {
  poll: Poll;
  status: PollStatus;
  issueTitle: Map<string, string>;
}) {
  const total = totalVotes(p);
  const outcome = pollOutcome(p);
  return (
    <tr>
      <td>
        <span className="muted small">{p.title}</span>
        <div className="issue-name">{p.question}</div>
        {status !== "upcoming" && (
          <div className="muted small">
            投票 {total.toLocaleString("ja-JP")}票
            {outcome.kind === "majority" &&
              ` ・ 市民の関心に反映（${outcome.option.label} ${outcome.percent}%）`}
            {outcome.kind === "no_majority" && " ・ 過半数なし"}
          </div>
        )}
      </td>
      <td className="small">
        {formatDateTime(p.startsAt)} 開始
        <br />
        {formatDateTime(p.endsAt)} 締め切り
      </td>
      <td className="small">
        <ul className="plain-list">
          {p.options.map((o) => (
            <li key={o.id}>
              {o.label}
              {status !== "upcoming" && (
                <span className="muted">（{percentOf(o.votes, total)}%）</span>
              )}
              {o.issueIds.length > 0 && (
                <span className="muted">
                  {" → "}
                  {o.issueIds.map((id, i) => (
                    <span key={id}>
                      {i > 0 && "、"}
                      {issueTitle.get(id) ?? "（不明な社会問題）"}
                    </span>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      </td>
      {status === "upcoming" && (
        <td>
          <form action={adminDeletePoll}>
            <input type="hidden" name="pollId" value={p.id} />
            <button type="submit" className="btn btn-sm btn-danger">
              削除
            </button>
          </form>
        </td>
      )}
    </tr>
  );
}
