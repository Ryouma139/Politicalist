import Link from "next/link";
import { FollowButton } from "@/components/FollowButton";
import { IssueTable } from "@/components/IssueTable";
import { PollWidget } from "@/components/PollWidget";
import { WorkCard } from "@/components/WorkCard";
import { categoryNames, formatCount, formatDate } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { IssueSort } from "@/lib/types";

const issueSorts: { key: IssueSort; label: string }[] = [
  { key: "attention", label: "注目度順" },
  { key: "newest", label: "新着順" },
  { key: "works", label: "作品数順" },
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ issueSort?: string }>;
}) {
  const { issueSort } = await searchParams;
  const sort: IssueSort = issueSorts.some((s) => s.key === issueSort) ? (issueSort as IssueSort) : "attention";

  const repo = getRepository();
  const [categories, feature, issues, issueTotal, topTopics, popular, news, poll, creators] = await Promise.all([
    repo.listCategories(),
    repo.getCurrentFeature(),
    repo.listIssues({ sort, limit: 5 }),
    repo.countIssues(),
    repo.listIssues({ sort: "attention", limit: 4 }),
    repo.searchWorks({ sort: "popular", period: "1w", perPage: 4 }),
    repo.listNews(3),
    repo.getActivePoll(),
    repo.listCreators({ limit: 3 }),
  ]);
  const user = await getCurrentUser();
  const [myVote, following] = await Promise.all([
    user && poll ? repo.getUserVote(poll.id, user.id) : null,
    user ? repo.listFollowing(user.id) : ([] as string[]),
  ]);
  const [featureWork, featureIssue] = feature
    ? await Promise.all([repo.getWork(feature.workId), repo.getIssueBySlug(feature.issueSlug)])
    : [null, null];

  return (
    <>
      <div className="chip-bar">
        <div className="container">
          <span className="chip-bar-label">カテゴリ</span>
          {categories.map((c) => (
            <Link key={c.id} href={`/issues?category=${c.id}`} className="chip">
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      <div className="container home-grid">
        <div className="home-main">
          {feature && (
            <section className="card feature">
              <div className="feature-image">特集作品イラスト</div>
              <div className="feature-body">
                <div className="feature-label">
                  <span className="tag-dark">{feature.label}</span>
                  {feature.categoryIds.map((id) => categoryNames[id]).join(" ／ ")}
                </div>
                <h1 className="feature-title">
                  {feature.title.map((line) => (
                    <span key={line} style={{ display: "block" }}>
                      {line}
                    </span>
                  ))}
                </h1>
                <p className="feature-lead">{feature.lead}</p>
                <dl className="feature-stats">
                  <div>
                    <dt>関連作品</dt>
                    <dd>
                      {featureIssue?.workCount ?? "-"} <small>件</small>
                    </dd>
                  </div>
                  <div>
                    <dt>出典・資料</dt>
                    <dd>
                      {feature.sourceCount} <small>件</small>
                    </dd>
                  </div>
                  <div>
                    <dt>議論コメント</dt>
                    <dd>{feature.commentCount.toLocaleString("ja-JP")}</dd>
                  </div>
                </dl>
                <div className="feature-actions">
                  {featureWork && (
                    <Link href={`/works/${featureWork.id}`} className="btn btn-primary">
                      特集を読む
                    </Link>
                  )}
                  <Link href={`/issues/${feature.issueSlug}`} className="btn btn-outline">
                    問題ページへ
                  </Link>
                </div>
                {featureWork && (
                  <p className="feature-note">
                    作品：{featureWork.creator.name} ／ {formatDate(feature.publishedAt)} 掲載 ・
                    ※本作品は風刺表現であり、特定個人を誹謗する意図はありません。
                  </p>
                )}
              </div>
            </section>
          )}

          <section className="card issue-table-card">
            <div className="issue-table-head">
              <div>
                <h2>社会問題データベース</h2>
                <p className="muted small">登録 {issueTotal} 件 ・ 出典付きで毎日更新</p>
              </div>
              <nav className="seg" aria-label="並び替え">
                {issueSorts.map((s) => (
                  <Link
                    key={s.key}
                    href={s.key === "attention" ? "/" : `/?issueSort=${s.key}`}
                    className={sort === s.key ? "active" : undefined}
                    scroll={false}
                  >
                    {s.label}
                  </Link>
                ))}
              </nav>
            </div>
            <IssueTable issues={issues} />
            <div className="table-foot">
              <Link href="/issues" className="link-more">
                社会問題DBをすべて見る →
              </Link>
            </div>
          </section>

          <section>
            <div className="section-head">
              <h2>人気の風刺作品</h2>
              <nav className="period-tabs">
                <Link href="/ranking?period=week" className="active">
                  今週
                </Link>
                <Link href="/ranking?period=month">今月</Link>
                <Link href="/ranking?period=hall">殿堂入り</Link>
                <Link href="/works" className="link-more">
                  もっと見る →
                </Link>
              </nav>
            </div>
            <div className="works-grid-4">
              {popular.items.map((w) => (
                <WorkCard key={w.id} work={w} variant="home" />
              ))}
            </div>
          </section>

          <section className="card policy-strip">
            <div>
              <h3>風刺と誹謗の線引き</h3>
              <p>公人の公的な言動・政策は風刺の対象。私人・属性への攻撃は掲載しません。</p>
            </div>
            <div>
              <h3>出典を必ず添える</h3>
              <p>作品は社会問題ページと紐づけ、元になった報道・統計を明記します。</p>
            </div>
            <div>
              <h3>AI生成の表示</h3>
              <p>生成AIを使った作品にはラベルを表示。実在人物の写実的な合成は禁止です。</p>
            </div>
          </section>
        </div>

        <aside className="home-side">
          <section className="card side-card">
            <div className="side-card-head">
              <h2>今週の注目トピック</h2>
            </div>
            <ol className="topic-list">
              {topTopics.map((t, i) => (
                <li key={t.id}>
                  <span className="topic-rank">{i + 1}</span>
                  <div>
                    <Link href={`/issues/${t.slug}`} className="topic-title">
                      {t.title}
                    </Link>
                    <span className="muted small">
                      作品 {t.workCount} ・ 議論 {t.discussionCount.toLocaleString("ja-JP")}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {poll && <PollWidget initial={poll} myVote={myVote} loggedIn={!!user} />}

          <section className="card side-card">
            <div className="side-card-head">
              <h2>ニュースと関連作品</h2>
              <Link href="/news" className="link-more">
                一覧
              </Link>
            </div>
            <ul className="news-list">
              {news.map((n) => (
                <li key={n.id}>
                  {n.url ? (
                    <a href={n.url} target="_blank" rel="noopener noreferrer" className="news-title">
                      {n.title}
                    </a>
                  ) : (
                    <Link href={`/works?issue=${n.issueId}`} className="news-title">
                      {n.title}
                    </Link>
                  )}
                  <span className="muted small">
                    {n.publisher ? `${n.publisher} ・ ` : ""}
                    {formatDate(n.publishedAt)} ・{" "}
                    <Link href={`/works?issue=${n.issueId}`}>関連作品 {n.relatedWorkIds.length}</Link>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card side-card">
            <div className="side-card-head">
              <h2>注目のクリエイター</h2>
            </div>
            <ul className="creator-list">
              {creators.map((c) => (
                <li key={c.id}>
                  <span className="avatar">{c.initial}</span>
                  <div className="info">
                    <Link href={`/creators/${c.id}`} className="name">
                      {c.name}
                    </Link>
                    <span className="muted small">
                      作品 {c.workCount} ・ フォロワー {formatCount(c.followers)}
                    </span>
                  </div>
                  <FollowButton creatorId={c.id} initialFollowing={following.includes(c.id)} loggedIn={!!user} />
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
