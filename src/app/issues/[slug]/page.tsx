import type { Metadata } from "next";
import Link from "next/link";
import { ViewTracker } from "@/components/ViewTracker";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { CitizenInterestSection } from "@/components/CitizenInterestSection";
import { TrendChart } from "@/components/TrendChart";
import { WorkCard } from "@/components/WorkCard";
import { breakdown, TREND_RULES, weekOverWeek } from "@/lib/attention";
import { getCurrentUser } from "@/lib/auth";
import { categoryNames, formatDate, trendLabels } from "@/lib/format";
import { getRepository } from "@/lib/repository";
import { stanceLabels } from "@/lib/issue-edit";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const issue = await getRepository().getIssueBySlug((await params).slug);
  return { title: issue ? issue.title : "社会問題が見つかりません", description: issue?.summary };
}

const toc = [
  { id: "overview", label: "概要" },
  { id: "stats", label: "主要データ" },
  { id: "background", label: "背景" },
  { id: "points", label: "主な論点" },
  { id: "timeline", label: "経緯" },
  { id: "positions", label: "主な立場" },
  { id: "citizen-interest", label: "市民の関心" },
  { id: "attention", label: "注目度の分析" },
  { id: "works", label: "関連作品" },
  { id: "sources", label: "出典・資料" },
];

function formatMonth(d: string) {
  const [y, m, day] = d.split("-");
  return day ? `${y}.${m}.${day}` : `${y}.${m}`;
}

export default async function IssueDetailPage({ params }: Props) {
  const { slug } = await params;
  const repo = getRepository();
  const issue = await repo.getIssueBySlug(slug);
  if (!issue) notFound();

  const [works, allIssues, user] = await Promise.all([
    repo.searchWorks({ issueId: issue.id, perPage: 8 }),
    repo.listIssues({ sort: "attention" }),
    getCurrentUser(),
  ]);
  const related = issue.relatedIssueIds
    .map((id) => allIssues.find((i) => i.id === id))
    .filter((i) => i !== undefined);
  const rank = allIssues.findIndex((i) => i.id === issue.id) + 1;

  const wow = weekOverWeek(issue.attentionSeries);
  const rule = TREND_RULES.find((r) => r.trend === issue.trend)!;
  const parts = breakdown(issue.metrics);
  const peakDay = issue.attentionSeries.indexOf(Math.max(...issue.attentionSeries));
  // 運営が中身を空にした項目は、見出しも目次も出さない
  const emptySections = new Set(
    Object.entries({
      stats: issue.keyStats,
      background: issue.background,
      points: issue.keyPoints,
      timeline: issue.timeline,
      positions: issue.positions,
      "citizen-interest": issue.citizenInterests,
      sources: issue.sources,
    }).flatMap(([id, list]) => (list.length === 0 ? [id] : [])),
  );
  const sign = (n: number) => (n >= 0 ? "+" : "");

  return (
    <>
      <ViewTracker kind="issue" id={issue.id} />
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "社会問題DB", href: "/issues" }, { label: issue.title }]}
        title={issue.title}
        lead={issue.summary}
      >
        {user?.role === "creator" && (
          <Link href={`/submit?issue=${issue.id}`} className="btn btn-primary">
            この問題の作品を投稿
          </Link>
        )}
        {user?.role === "admin" && (
          <Link href={`/admin/issues/${issue.slug}`} className="btn btn-outline">
            この社会問題を編集
          </Link>
        )}
      </PageHeader>

      <div className="container detail-grid">
        <div>
          <section id="overview" className="card detail-card">
            <h2>概要</h2>
            <p className="prose">{issue.description}</p>
            <div className="tag-list">
              {issue.tags.map((t) => (
                <Link key={t} href={`/search?q=${encodeURIComponent(t)}`} className="chip">
                  #{t}
                </Link>
              ))}
            </div>
          </section>

          {!emptySections.has("stats") && (
            <section id="stats" className="card detail-card">
              <h2>主要データ</h2>
              <div className="stat-cards">
                {issue.keyStats.map((st, i) => (
                  <div key={i} className="stat-card">
                    <div className="stat-label">{st.label}</div>
                    <div className="stat-value">{st.value}</div>
                    <div className="muted small">
                      {st.note}
                      {st.sourceIndex !== undefined && issue.sources[st.sourceIndex] && (
                        <>
                          {" "}
                          ・{" "}
                          <a href={`#source-${st.sourceIndex}`} className="source-ref">
                            出典[{st.sourceIndex + 1}]
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!emptySections.has("background") && (
            <section id="background" className="card detail-card">
              <h2>背景</h2>
              {issue.background.map((p, i) => (
                <p key={i} className="prose" style={{ marginBottom: 10 }}>
                  {p}
                </p>
              ))}
            </section>
          )}

          {!emptySections.has("points") && (
            <section id="points" className="card detail-card">
              <h2>主な論点</h2>
              <ol className="point-list">
                {issue.keyPoints.map((kp, i) => (
                  <li key={i}>
                    <span className="point-no">{i + 1}</span>
                    <div>
                      <h3>{kp.title}</h3>
                      <p className="prose">{kp.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {!emptySections.has("timeline") && (
            <section id="timeline" className="card detail-card">
              <h2>経緯</h2>
              <ol className="timeline">
                {issue.timeline.map((t, i) => (
                  <li key={i}>
                    <time>{formatMonth(t.date)}</time>
                    <span>{t.event}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {!emptySections.has("positions") && (
            <section id="positions" className="card detail-card">
              <h2>主な立場・意見</h2>
              <div className="position-grid">
                {issue.positions.map((p, i) => (
                  <div key={i} className={`position position-${p.stance}`}>
                    <div className="position-head">
                      <span className="position-stance">{stanceLabels[p.stance]}</span>
                      <strong>{p.holder}</strong>
                    </div>
                    <p>{p.summary}</p>
                  </div>
                ))}
              </div>
              <p className="muted small" style={{ marginTop: 10 }}>
                主な主張を編集部が要約したもので、特定の立場を支持するものではありません。
              </p>
            </section>
          )}

          <CitizenInterestSection items={issue.citizenInterests} />

          <section id="attention" className="card detail-card">
            <div className="section-head">
              <h2 style={{ margin: 0 }}>注目度の分析</h2>
              <Link href="/issues#metrics-guide" className="link-more">
                注目度の算出方法 →
              </Link>
            </div>

            <dl className="attention-summary">
              <div>
                <dt>30日間の合計</dt>
                <dd>
                  {issue.attention30d.toLocaleString("ja-JP")}
                  <small>pt</small>
                </dd>
              </div>
              <div>
                <dt>直近7日 / 前の7日</dt>
                <dd>
                  {wow.recent.toLocaleString("ja-JP")}
                  <small> / {wow.previous.toLocaleString("ja-JP")}pt</small>
                </dd>
              </div>
              <div>
                <dt>前週比</dt>
                <dd className={issue.trend === "surging" ? "trend-surging" : undefined}>
                  {sign(wow.change)}
                  {wow.change}%
                </dd>
              </div>
              <div>
                <dt>全{allIssues.length}件中の順位</dt>
                <dd>
                  {rank}
                  <small>位</small>
                </dd>
              </div>
            </dl>

            <p className="trend-reason">
              <span className={`trend-pill trend-${issue.trend}`}>{trendLabels[issue.trend]}</span>
              前週比が {sign(wow.change)}
              {wow.change}% で、判定基準「{rule.rule}」に該当します。
            </p>

            <div className="chart-card" style={{ padding: "8px 0" }}>
              <TrendChart values={issue.attentionSeries} trend={issue.trend} />
            </div>
            <p className="muted small">
              線は日次スコアの3日移動平均。最も高かったのは {peakDay === 29 ? "今日" : `${29 - peakDay}日前`}（
              {issue.attentionSeries[peakDay]}pt）。
            </p>

            <h3 className="sub-head">内訳（30日間）</h3>
            <table className="data-table breakdown-table">
              <thead>
                <tr>
                  <th>要素</th>
                  <th className="num">件数</th>
                  <th className="num">換算</th>
                  <th className="num">ポイント</th>
                  <th>構成比</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.key}>
                    <td title={p.description}>{p.label}</td>
                    <td className="num">
                      {p.raw.toLocaleString("ja-JP")}
                      {p.unit}
                    </td>
                    <td className="num muted small">{p.weightLabel}</td>
                    <td className="num">{Math.round(p.points).toLocaleString("ja-JP")}</td>
                    <td>
                      <div className="share">
                        <div className="bar">
                          <div className="bar-fill" style={{ width: `${p.share}%` }} />
                        </div>
                        <span>{p.share}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section id="works" style={{ marginTop: 24 }}>
            <div className="section-head">
              <h2>関連する風刺作品（{works.total}件）</h2>
              <Link href={`/works?issue=${issue.id}`} className="link-more">
                作品DBで絞り込む →
              </Link>
            </div>
            {works.items.length ? (
              <div className="works-grid-4">
                {works.items.map((w) => (
                  <WorkCard key={w.id} work={w} />
                ))}
              </div>
            ) : (
              <div className="card empty">まだ作品がありません。</div>
            )}
          </section>
        </div>

        <aside className="detail-side">
          <nav className="card detail-card toc" aria-label="目次">
            <h2>目次</h2>
            <ol>
              {toc
                .filter((t) => !emptySections.has(t.id))
                .map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`}>{t.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          <section className="card detail-card">
            <h2>基本情報</h2>
            <dl className="kv">
              <dt>カテゴリ</dt>
              <dd>
                <Link href={`/issues?category=${issue.categoryId}`}>{categoryNames[issue.categoryId]}</Link>
              </dd>
              <dt>注目度</dt>
              <dd>
                {trendLabels[issue.trend]}（{sign(wow.change)}
                {wow.change}%）
              </dd>
              <dt>閲覧数</dt>
              <dd title="この社会問題のページと、関連作品のページの閲覧数の合計（累計）">
                {issue.totalViews.toLocaleString("ja-JP")} 回
              </dd>
              <dt>関連作品</dt>
              <dd>{issue.workCount} 件</dd>
              <dt>出典</dt>
              <dd>{issue.sources.length} 件</dd>
              <dt>議論</dt>
              <dd title="関連作品へのコメント数と、議論テーマでこの問題に結び付いた選択肢への投票数の合計">
                {issue.discussionCount.toLocaleString("ja-JP")} 件
                <span className="muted small">（コメント＋投票）</span>
              </dd>
              <dt>ニュース</dt>
              <dd>
                <Link href={`/news?issue=${issue.id}`} className="link-more">
                  関連ニュースを見る →
                </Link>
              </dd>
              <dt>登録日</dt>
              <dd>{formatDate(issue.createdAt)}</dd>
              <dt>最終更新</dt>
              <dd>{formatDate(issue.updatedAt)}</dd>
            </dl>
          </section>

          {!emptySections.has("sources") && (
            <section id="sources" className="card detail-card">
              <h2>出典・資料</h2>
              <ol className="source-list">
                {issue.sources.map((s, i) => (
                  <li key={`${s.title}-${i}`} id={`source-${i}`}>
                    <span className="muted small">[{i + 1}] </span>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.title}
                    </a>
                    <div className="muted small">
                      {s.publisher}
                      {s.publishedAt && ` ・ ${formatDate(s.publishedAt)}`}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {related.length > 0 && (
            <section className="card detail-card">
              <h2>関連する社会問題</h2>
              <ul className="related-list">
                {related.map((r) => (
                  <li key={r.id}>
                    <Link href={`/issues/${r.slug}`} className="topic-title">
                      {r.title}
                    </Link>
                    <span className="muted small">
                      {categoryNames[r.categoryId]} ・ 作品 {r.workCount} ・ {trendLabels[r.trend]}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
