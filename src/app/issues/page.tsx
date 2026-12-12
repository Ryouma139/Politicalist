import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { IssueTable } from "@/components/IssueTable";
import { MetricsGuide } from "@/components/MetricsGuide";
import { getRepository } from "@/lib/repository";
import type { CategoryId, IssueSort } from "@/lib/types";

export const metadata: Metadata = { title: "社会問題データベース" };

const sorts: { key: IssueSort; label: string }[] = [
  { key: "attention", label: "注目度順" },
  { key: "newest", label: "新着順" },
  { key: "works", label: "作品数順" },
];

export default async function IssuesPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; category?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const repo = getRepository();
  const categories = await repo.listCategories();
  const sort: IssueSort = sorts.some((s) => s.key === sp.sort) ? (sp.sort as IssueSort) : "attention";
  const category = categories.find((c) => c.id === sp.category)?.id as CategoryId | undefined;
  const q = sp.q?.trim() || undefined;
  const issues = await repo.listIssues({ sort, categoryId: category, q });

  const href = (o: { sort?: IssueSort; category?: CategoryId | null }) => {
    const p = new URLSearchParams();
    const s = o.sort ?? sort;
    const c = o.category === null ? undefined : (o.category ?? category);
    if (s !== "attention") p.set("sort", s);
    if (c) p.set("category", c);
    if (q) p.set("q", q);
    return p.size ? `/issues?${p}` : "/issues";
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "社会問題DB" }]}
        title="社会問題データベース"
        lead="政策・社会課題を出典付きで整理。各問題に関連する風刺作品と注目度の推移を確認できます。"
      >
        <form className="page-search" action="/issues" role="search">
          {category && <input type="hidden" name="category" value={category} />}
          <input type="search" name="q" defaultValue={q} placeholder="社会問題・政策名で検索" aria-label="社会問題を検索" />
          <button type="submit" className="btn btn-primary">
            検索
          </button>
        </form>
      </PageHeader>

      <div className="chip-bar">
        <div className="container">
          <span className="chip-bar-label">カテゴリ</span>
          <Link href={href({ category: null })} className={`chip${!category ? " active" : ""}`}>
            すべて
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={href({ category: c.id })} className={`chip${category === c.id ? " active" : ""}`}>
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      <div className="container" style={{ marginTop: 24 }}>
        <section className="card issue-table-card">
          <div className="issue-table-head">
            <p>
              {q && <strong>「{q}」</strong>} <strong>{issues.length}</strong> 件
            </p>
            <nav className="seg" aria-label="並び替え">
              {sorts.map((s) => (
                <Link key={s.key} href={href({ sort: s.key })} className={sort === s.key ? "active" : undefined}>
                  {s.label}
                </Link>
              ))}
            </nav>
          </div>
          {issues.length ? <IssueTable issues={issues} helpHref="#metrics-guide" /> : <div className="empty">該当する社会問題はありません。</div>}
        </section>
        <div style={{ marginTop: 24 }}>
          <MetricsGuide />
        </div>
      </div>
    </>
  );
}
