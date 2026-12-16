import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { SourceList } from "@/components/SourceList";
import { CommentForm } from "@/components/CommentForm";
import { LikeButton } from "@/components/LikeButton";
import { LoginLink } from "@/components/LoginPrompt";
import { ViewTracker } from "@/components/ViewTracker";
import { WorkCard } from "@/components/WorkCard";
import { getCurrentUser } from "@/lib/auth";
import { categoryNames, formatCount, formatDate, workTypeBadges, workTypeLabels } from "@/lib/format";
import { workStatusLabels } from "@/lib/moderation";
import { getRepository } from "@/lib/repository";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ posted?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const work = await getRepository().getWork((await params).id);
  return { title: work ? work.title : "作品" };
}

export default async function WorkDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { posted } = await searchParams;
  const repo = getRepository();
  const user = await getCurrentUser();
  // 公開前の作品（承認待ち・差し戻し・非公開）は、投稿したクリエイター本人と運営だけが見られる
  const work = await repo.getWork(id, { includeUnpublished: true });
  const isOwner = !!work && !!user?.creatorId && user.creatorId === work.creatorId;
  const isAdmin = user?.role === "admin";
  if (!work) notFound();
  if (work.status !== "published" && !(isAdmin || (isOwner && work.status !== "deleted"))) notFound();
  const isPublished = work.status === "published";
  const [liked, comments, news] = await Promise.all([
    user ? repo.hasLiked(user.id, work.id) : false,
    repo.listComments(work.id),
    repo.listNewsForIssue(work.issueId, 5),
  ]);
  const related = (await repo.searchWorks({ issueId: work.issueId, perPage: 5 })).items
    .filter((w) => w.id !== work.id)
    .slice(0, 4);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "作品DB", href: "/works" }, { label: work.title }]}
        title={work.title}
        lead={
          <>
            <Link href={`/creators/${work.creator.id}`}>{work.creator.name}</Link> ・ {formatDate(work.publishedAt)} ・{" "}
            {workTypeLabels[work.type]}
          </>
        }
      />
      <div className="container detail-grid">
        <div>
          {/* 公開中の作品だけ閲覧を数える（投稿者本人や運営が公開前に開いた分は数えない） */}
          {isPublished && <ViewTracker kind="work" id={work.id} />}
          {posted === "1" && (
            <p className="notice notice-success">作品を投稿しました。運営が確認して承認すると、作品DBに公開されます。</p>
          )}
          {!isPublished && (
            <p className="notice notice-warn" style={{ marginBottom: 16 }}>
              <strong>{workStatusLabels[work.status]}</strong>：
              {work.status === "pending" && "運営の承認待ちです。公開されるまで、ほかの人には表示されません。"}
              {work.status === "rejected" && "運営が差し戻しました。ほかの人には表示されません。"}
              {work.status === "hidden" && "運営が非公開にしました。ほかの人には表示されません。"}
              {work.status === "deleted" && "削除済みです（運営だけに表示しています）。"}
              {work.moderationNote && <> 理由：{work.moderationNote}</>}
              {isAdmin && (
                <>
                  {" "}
                  <Link href={`/admin/works?status=${work.status}`} className="link-more">
                    運営画面で操作する →
                  </Link>
                </>
              )}
            </p>
          )}
          <article className="card detail-card">
            <div className="detail-image">
              <span className="type-badge">{workTypeBadges[work.type]}</span>
              {work.aiGenerated && <span className="ai-badge">AI生成</span>}
              作品画像
            </div>
            <p className="prose">{work.description}</p>
            <dl className="stat-row">
              <div>
                <dt>閲覧</dt>
                <dd>{formatCount(work.views)}</dd>
              </div>
              <div>
                <dt>いいね</dt>
                <dd>{formatCount(work.likes)}</dd>
              </div>
              <div>
                <dt>コメント</dt>
                <dd>{formatCount(work.comments)}</dd>
              </div>
              <div>
                <dt>出典</dt>
                <dd>{work.sources.length}</dd>
              </div>
            </dl>
            {isPublished && <LikeButton workId={work.id} initialLiked={liked} initialLikes={work.likes} loggedIn={!!user} />}
            <p className="notice">
              ※本作品は風刺表現であり、特定個人を誹謗する意図はありません。
              {work.aiGenerated && " 本作品の制作には生成AIが使用されています。"}
            </p>
          </article>

          <section className="card detail-card">
            <h2>出典・参考資料</h2>
            <SourceList sources={work.sources} />
            <p className="small" style={{ marginTop: 12 }}>
              <Link href={`/corrections?work=${work.id}`} className="link-more">
                この作品の訂正・削除を依頼する →
              </Link>
            </p>
          </section>

          {news.length > 0 && (
            <section className="card detail-card" id="news">
              <h2>関連ニュース</h2>
              <p className="muted small" style={{ marginBottom: 10 }}>
                この作品の社会問題「{work.issue.title}」に関するニュースです（運営が確認したもの）。
              </p>
              <ul className="source-list">
                {news.map((n) => (
                  <li key={n.id}>
                    {n.url ? (
                      <a href={n.url} target="_blank" rel="noopener noreferrer">
                        {n.title}
                      </a>
                    ) : (
                      <span>{n.title}</span>
                    )}
                    <span className="muted small">
                      {" "}
                      {n.publisher ? `${n.publisher} ・ ` : ""}
                      {formatDate(n.publishedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card detail-card" id="comments">
            <h2>コメント（{work.comments.toLocaleString("ja-JP")}件）</h2>
            {!isPublished ? (
              <p className="muted small">公開されるとコメントできるようになります。</p>
            ) : user ? (
              <CommentForm workId={work.id} />
            ) : (
              <p className="login-required">
                コメントするには<LoginLink className="link-more">ログイン</LoginLink>が必要です。コメントの閲覧はログインなしでできます。
              </p>
            )}
            {comments.length > 0 ? (
              <ul className="comment-list">
                {comments.map((c) => (
                  <li key={c.id}>
                    <div className="comment-head">
                      <strong>{c.authorName}</strong>
                      <span className="muted small">{formatDate(c.createdAt)}</span>
                    </div>
                    <p>{c.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small" style={{ marginTop: 12 }}>
                まだ表示できるコメントはありません。
              </p>
            )}
            {work.comments > comments.length && (
              <p className="muted small">※ デモでは最新のコメントのみ表示しています。</p>
            )}
          </section>

          {related.length > 0 && (
            <section style={{ marginTop: 24 }}>
              <div className="section-head">
                <h2>同じ社会問題の作品</h2>
                <Link href={`/works?issue=${work.issueId}`} className="link-more">
                  すべて見る →
                </Link>
              </div>
              <div className="works-grid-4">
                {related.map((w) => (
                  <WorkCard key={w.id} work={w} />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside>
          <section className="card detail-card">
            <h2>関連する社会問題</h2>
            <Link href={`/issues/${work.issue.slug}`} className="issue-name" style={{ fontWeight: 700 }}>
              {work.issue.title}
            </Link>
            <p className="muted small" style={{ marginBottom: 12 }}>
              {work.issue.summary}
            </p>
            <dl className="kv">
              <dt>カテゴリ</dt>
              <dd>{categoryNames[work.issue.categoryId]}</dd>
              <dt>最終更新</dt>
              <dd>{formatDate(work.issue.updatedAt)}</dd>
            </dl>
          </section>
          <section className="card detail-card">
            <h2>クリエイター</h2>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <span className="avatar">{work.creator.initial}</span>
              <div>
                <Link href={`/creators/${work.creator.id}`} style={{ fontWeight: 700 }}>
                  {work.creator.name}
                </Link>
                <p className="muted small">{work.creator.bio}</p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
