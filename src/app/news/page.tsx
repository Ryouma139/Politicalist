import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { categoryNames, formatDate } from "@/lib/format";
import { getRepository } from "@/lib/repository";
import type { CategoryId } from "@/lib/types";

export const metadata: Metadata = { title: "ニュース" };

type Props = { searchParams: Promise<{ category?: string; issue?: string; q?: string; page?: string }> };

export default async function NewsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const repo = getRepository();
  const categories = await repo.listCategories();
  const category = categories.find((c) => c.id === sp.category)?.id as CategoryId | undefined;
  const q = sp.q?.trim() || undefined;
  const issueId = sp.issue || undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const [result, issue] = await Promise.all([
    repo.listNewsPage({ categoryId: category, issueId, q, page, perPage: 20 }),
    issueId ? repo.listIssues().then((list) => list.find((i) => i.id === issueId) ?? null) : null,
  ]);

  /** 今の条件を引き継いだ URL。null を渡した条件は外す */
  const href = (o: { category?: CategoryId | null; issue?: string | null; q?: string | null; page?: number }) => {
    const p = new URLSearchParams();
    const c = o.category === null ? undefined : (o.category ?? category);
    const i = o.issue === null ? undefined : (o.issue ?? issueId);
    const k = o.q === null ? undefined : (o.q ?? q);
    if (c) p.set("category", c);
    if (i) p.set("issue", i);
    if (k) p.set("q", k);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    return p.size ? `/news?${p}` : "/news";
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "ニュース" }]}
        title="ニュース"
        lead="社会問題に関するニュースと、関連する風刺作品。運営が確認したものを掲載しています。見出しを開くと、報道機関のサイトで記事を読めます。"
      >
        <form className="page-search" action="/news" role="search">
          {category && <input type="hidden" name="category" value={category} />}
          {issueId && <input type="hidden" name="issue" value={issueId} />}
          <input type="search" name="q" defaultValue={q} placeholder="見出しで検索" aria-label="ニュースを検索" />
          <button type="submit" className="btn btn-primary">
            検索
          </button>
        </form>
      </PageHeader>

      <div className="chip-bar">
        <div className="container">
          <span className="chip-bar-label">カテゴリ</span>
          <Link href={href({ category: null, issue: null })} className={`chip${!category && !issueId ? " active" : ""}`}>
            すべて
          </Link>
          {categories.map((c) => (
            <Link
              key={c.id}
              href={href({ category: c.id, issue: null })}
              className={`chip${category === c.id ? " active" : ""}`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      <div className="container" style={{ marginTop: 24 }}>
        {(issue || q) && (
          <div className="admin-toolbar">
            {issue && (
              <Link href={href({ issue: null })} className="chip chip-green" aria-label="社会問題の条件を外す">
                社会問題：{issue.title} <span className="chip-remove">×</span>
              </Link>
            )}
            {q && (
              <Link href={href({ q: null })} className="chip chip-green" aria-label="キーワードの条件を外す">
                「{q}」 <span className="chip-remove">×</span>
              </Link>
            )}
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 12 }}>
          {result.total.toLocaleString("ja-JP")}件
        </p>

        <section className="card">
          {result.items.length === 0 ? (
            <p className="muted" style={{ padding: 24 }}>
              条件に合うニュースはありません。
            </p>
          ) : (
            <ul className="news-page-list">
              {result.items.map((n) => (
                <li key={n.id}>
                  <div className="news-page-meta">
                    <span className="tag-category">{categoryNames[n.categoryId]}</span>
                    <time dateTime={n.publishedAt}>{formatDate(n.publishedAt)}</time>
                    {n.publisher && <span>{n.publisher}</span>}
                  </div>
                  {n.url ? (
                    <a href={n.url} target="_blank" rel="noopener noreferrer" className="news-page-title">
                      {n.title}
                      <span className="sr-only">（報道機関のサイトを新しいタブで開く）</span>
                      <span aria-hidden="true"> ↗</span>
                    </a>
                  ) : (
                    <span className="news-page-title">{n.title}</span>
                  )}
                  <div className="news-page-links small">
                    <Link href={`/issues/${n.issueSlug}`}>社会問題：{n.issueTitle}</Link>
                    <Link href={`/works?issue=${n.issueId}`} className="link-more">
                      関連作品 {n.relatedWorkIds.length}件 →
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(p) => href({ page: p })} />
      </div>
    </>
  );
}
