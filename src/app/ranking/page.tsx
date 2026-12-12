import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { WorkThumb } from "@/components/WorkCard";
import { formatCount, formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";
import type { WorkQuery } from "@/lib/types";

export const metadata: Metadata = { title: "ランキング" };

const tabs = {
  week: { label: "今週", query: { period: "1w" } },
  month: { label: "今月", query: { period: "1m" } },
  hall: { label: "殿堂入り", query: { period: "all", editorsPickOnly: true } },
} satisfies Record<string, { label: string; query: WorkQuery }>;
type TabKey = keyof typeof tabs;

export default async function RankingPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { period } = await searchParams;
  const key: TabKey = period && period in tabs ? (period as TabKey) : "week";
  const result = await getRepository().searchWorks({ ...tabs[key].query, sort: "popular", perPage: 20 });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ランキング" }]}
        title="風刺作品ランキング"
        lead="いいね数をもとにした人気ランキング。殿堂入りは編集部ピックアップ作品の歴代ランキングです。"
      />
      <div className="container" style={{ marginTop: 24 }}>
        <nav className="seg" style={{ marginBottom: 16 }} aria-label="期間">
          {(Object.keys(tabs) as TabKey[]).map((k) => (
            <Link key={k} href={`/ranking?period=${k}`} className={k === key ? "active" : undefined}>
              {tabs[k].label}
            </Link>
          ))}
        </nav>
        {result.items.length === 0 ? (
          <div className="card empty">この期間の作品はまだありません。</div>
        ) : (
          <ol className="rank-list">
            {result.items.map((w, i) => (
              <li key={w.id}>
                <Link href={`/works/${w.id}`} className="card rank-item">
                  <span className="rank-no">{i + 1}</span>
                  <WorkThumb work={w} showBadge />
                  <div>
                    <div className="work-issue">関連：{w.issue.title}</div>
                    <h3 className="work-title">{w.title}</h3>
                    <div className="muted small">
                      {w.creator.name} ・ {formatDate(w.publishedAt)}
                    </div>
                  </div>
                  <div className="rank-score">
                    <strong>{formatCount(w.likes)}</strong>いいね ・ コメント {formatCount(w.comments)}
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
