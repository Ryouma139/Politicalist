import Link from "next/link";
import { formatCount, formatDate, workTypeBadges, workTypeLabels } from "@/lib/format";
import type { WorkWithRelations } from "@/lib/types";

interface Props {
  work: WorkWithRelations;
  /** home: 種別を本文に表示 / db: 種別バッジと出典数を表示 */
  variant?: "home" | "db";
}

export function WorkThumb({ work, showBadge }: { work: WorkWithRelations; showBadge: boolean }) {
  return (
    <div className="work-thumb">
      {showBadge && <span className="type-badge">{workTypeBadges[work.type]}</span>}
      {work.aiGenerated && <span className="ai-badge">AI生成</span>}
      {/* 画像ストレージ未定のためプレースホルダー */}
      {work.imageUrl ? <img src={work.imageUrl} alt={work.title} /> : <span>作品画像</span>}
    </div>
  );
}

export function WorkCard({ work, variant = "db" }: Props) {
  return (
    <article className="work-card card">
      <Link href={`/works/${work.id}`} className="work-card-link">
        <WorkThumb work={work} showBadge={variant === "db"} />
        <div className="work-body">
          <div className="work-issue">関連：{work.issue.title}</div>
          <h3 className="work-title">{work.title}</h3>
          <div className="work-meta">
            {work.creator.name} ・ {formatDate(work.publishedAt)}
            {variant === "home" && <> ・ {workTypeLabels[work.type].replace("・ストーリー", "")}</>}
          </div>
          <div className="work-stats">
            <span>いいね {formatCount(work.likes)}</span>
            <span>コメント {formatCount(work.comments)}</span>
            {variant === "db" && <span>出典 {work.sources.length}</span>}
          </div>
        </div>
      </Link>
    </article>
  );
}

export function WorkRow({ work }: { work: WorkWithRelations }) {
  return (
    <Link href={`/works/${work.id}`} className="work-row card">
      <WorkThumb work={work} showBadge />
      <div className="work-body">
        <div className="work-issue">関連：{work.issue.title}</div>
        <h3 className="work-title">{work.title}</h3>
        <p className="work-desc">{work.description}</p>
        <div className="work-meta">
          {work.creator.name} ・ {formatDate(work.publishedAt)} ・ いいね {formatCount(work.likes)} ・ コメント{" "}
          {formatCount(work.comments)} ・ 出典 {work.sources.length}
        </div>
      </div>
    </Link>
  );
}
