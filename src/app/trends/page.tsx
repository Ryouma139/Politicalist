import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { TrendChart } from "@/components/TrendChart";
import { categoryNames, trendLabels } from "@/lib/format";
import { getRepository } from "@/lib/repository";

export const metadata: Metadata = { title: "トレンド分析" };

export default async function TrendsPage() {
  const issues = await getRepository().listIssues({ sort: "attention" });

  // 前週比は lib/attention.ts の weekOverWeek で算出済み
  const withChange = issues.map((i) => ({ ...i, change: i.weekChange }));
  const rising = [...withChange].sort((a, b) => b.change - a.change).slice(0, 3);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "トレンド分析" }]}
        title="トレンド分析"
        lead={<>社会問題ごとの注目度（閲覧・作品投稿・議論コメント・ニュース言及の加重合計）を30日間で比較します。<Link href="/issues#metrics-guide" className="link-more">算出方法</Link></>}
      />
      <div className="container" style={{ marginTop: 24 }}>
        <section style={{ marginBottom: 28 }}>
          <div className="section-head">
            <h2>前週比で伸びている問題</h2>
          </div>
          <div className="policy-strip card">
            {rising.map((i) => (
              <div key={i.id}>
                <h3>
                  <Link href={`/issues/${i.slug}`}>{i.title}</Link>
                </h3>
                <p>
                  <strong style={{ fontSize: 22, color: i.change >= 0 ? "var(--primary)" : "var(--muted)" }}>
                    {i.change >= 0 ? "+" : ""}
                    {i.change}%
                  </strong>{" "}
                  前週比
                </p>
              </div>
            ))}
          </div>
        </section>

        <div className="section-head">
          <h2>すべての社会問題</h2>
        </div>
        <div className="trend-grid">
          {withChange.map((i) => (
            <Link key={i.id} href={`/issues/${i.slug}`} className="card trend-card">
              <div className="row">
                <div>
                  <h3>{i.title}</h3>
                  <span className="muted small">
                    {categoryNames[i.categoryId]} ・ 作品 {i.workCount}
                  </span>
                </div>
                <span className={i.trend === "surging" ? "trend-surging" : "muted small"}>
                  {trendLabels[i.trend]}（{i.change >= 0 ? "+" : ""}
                  {i.change}%）
                </span>
              </div>
              <TrendChart values={i.attentionSeries} trend={i.trend} height={90} showAxis={false} />
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
