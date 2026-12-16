import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { PollWidget } from "@/components/PollWidget";
import { getCurrentUser } from "@/lib/auth";
import { isPollClosed, MAJORITY_THRESHOLD, percentOf, pollOutcome, totalVotes } from "@/lib/citizen-interest";
import { formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "議論" };

export default async function DebatePage() {
  const repo = getRepository();
  const [poll, polls, issues, user] = await Promise.all([
    repo.getActivePoll(),
    repo.listPolls(),
    repo.listIssues({ sort: "attention" }),
    getCurrentUser(),
  ]);
  const myVote = user && poll ? await repo.getUserVote(poll.id, user.id) : null;
  const closed = polls.filter((p) => isPollClosed(p));
  const issueById = new Map(issues.map((i) => [i.id, i]));
  const topics = [...issues].sort((a, b) => b.discussionCount - a.discussionCount).slice(0, 6);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "議論" }]}
        title="議論"
        lead="3週間ごとのテーマ投票と、その結果。過半数を集めた声は、関連する社会問題に「市民の関心」として残ります。"
      />
      <div className="container detail-grid">
        <div>
          {poll ? (
            <PollWidget initial={poll} myVote={myVote} loggedIn={!!user} large />
          ) : (
            <div className="card empty">現在受付中のテーマはありません。</div>
          )}

          <section id="results" style={{ marginTop: 24 }}>
            <div className="section-head">
              <h2>過去のテーマの結果</h2>
            </div>
            {closed.length === 0 ? (
              <div className="card empty">締め切ったテーマはまだありません。</div>
            ) : (
              <ul className="result-list">
                {closed.map((p) => {
                  const outcome = pollOutcome(p);
                  const total = totalVotes(p);
                  return (
                    <li key={p.id} className="card result-card">
                      <div className="result-head">
                        <span className="muted small">{formatDate(p.endsAt)} 締切 ・ 投票 {total.toLocaleString("ja-JP")}</span>
                        {outcome.kind === "majority" ? (
                          <span className="interest-badge">市民の関心に反映</span>
                        ) : (
                          <span className="result-none">過半数なし</span>
                        )}
                      </div>
                      <h3 className="result-q">{p.question.replace(/\n/g, "")}</h3>
                      <ul className="result-options">
                        {[...p.options]
                          .sort((a, b) => Number(!!a.isOther) - Number(!!b.isOther) || b.votes - a.votes)
                          .map((o) => {
                            const pct = percentOf(o.votes, total);
                            const win = outcome.kind === "majority" && outcome.option.id === o.id;
                            return (
                              <li key={o.id} className={win ? "win" : undefined}>
                                <div className="poll-row">
                                  <span>
                                    {o.label}
                                    {o.isOther && <span className="muted small">（判定の対象外）</span>}
                                  </span>
                                  <strong>{pct}%</strong>
                                </div>
                                <div className="bar">
                                  <div className={`bar-fill${o.isOther ? " muted-fill" : ""}`} style={{ width: `${pct}%` }} />
                                </div>
                              </li>
                            );
                          })}
                      </ul>
                      {outcome.kind === "majority" ? (
                        <p className="result-note">
                          「{outcome.option.label}」が {outcome.percent}% で過半数 →{" "}
                          {outcome.option.issueIds.length > 0
                            ? outcome.option.issueIds.map((id, i) => {
                                const issue = issueById.get(id);
                                return issue ? (
                                  <span key={id}>
                                    {i > 0 && "、"}
                                    <Link href={`/issues/${issue.slug}#citizen-interest`} className="link-more">
                                      {issue.title}
                                    </Link>
                                  </span>
                                ) : null;
                              })
                            : "結び付く社会問題なし"}
                        </p>
                      ) : (
                        <p className="result-note muted">
                          {outcome.kind === "no_majority" && outcome.top
                            ? `「その他」を除く最多は「${outcome.top.label}」の ${outcome.percent}% で、${MAJORITY_THRESHOLD}%を超えなかったため反映していません。`
                            : "投票がありませんでした。"}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <aside>
          <section className="card detail-card">
            <h2>議論が活発な社会問題</h2>
            <ol className="topic-list">
              {topics.map((t, i) => (
                <li key={t.id}>
                  <span className="topic-rank">{i + 1}</span>
                  <div>
                    <Link href={`/issues/${t.slug}`} className="topic-title">
                      {t.title}
                    </Link>
                    <span className="muted small">議論 {t.discussionCount.toLocaleString("ja-JP")}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
