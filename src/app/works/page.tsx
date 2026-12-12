import type { Metadata } from "next";
import Link from "next/link";
import { AutoSubmitForm } from "@/components/AutoSubmitForm";
import { PageHeader } from "@/components/Breadcrumb";
import { Pagination } from "@/components/Pagination";
import { WorkCard, WorkRow } from "@/components/WorkCard";
import { categoryNames, workTypeLabels } from "@/lib/format";
import { getRepository } from "@/lib/repository";
import type { CategoryId, WorkPeriod, WorkType } from "@/lib/types";
import { parseWorksParams, periodLabels, sortLabels, worksHref, type RawSearchParams } from "@/lib/work-query";

export const metadata: Metadata = { title: "作品データベース" };

const FORM_ID = "works-form";
const VISIBLE_CATEGORIES = 6;

export default async function WorksPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const state = parseWorksParams(await searchParams);
  const repo = getRepository();
  const [result, facets, totalWorks, categories, issue, creator] = await Promise.all([
    repo.searchWorks({ ...state, perPage: 8 }),
    repo.workFacets(state),
    repo.countWorks(),
    repo.listCategories(),
    state.issueId ? repo.listIssues().then((l) => l.find((i) => i.id === state.issueId) ?? null) : null,
    state.creatorId ? repo.getCreator(state.creatorId) : null,
  ]);

  const types = state.types ?? [];
  const cats = state.categories ?? [];
  const hiddenCatSelected = categories.slice(VISIBLE_CATEGORIES).some((c) => cats.includes(c.id));

  // 適用中フィルタのチップ（クリックでその条件だけ外す）
  const chips: { label: string; href: string }[] = [
    ...types.map((t) => ({ label: workTypeLabels[t], href: worksHref(state, { types: types.filter((x) => x !== t), page: 1 }) })),
    ...cats.map((c) => ({ label: categoryNames[c], href: worksHref(state, { categories: cats.filter((x) => x !== c), page: 1 }) })),
    ...(issue ? [{ label: `問題：${issue.title}`, href: worksHref(state, { issueId: undefined, page: 1 }) }] : []),
    ...(creator ? [{ label: `作者：${creator.name}`, href: worksHref(state, { creatorId: undefined, page: 1 }) }] : []),
    ...(state.period !== "all" ? [{ label: periodLabels[state.period!], href: worksHref(state, { period: "all", page: 1 }) }] : []),
    ...(state.sourcedOnly ? [{ label: "出典あり", href: worksHref(state, { sourcedOnly: false, page: 1 }) }] : []),
    ...(state.excludeAi ? [{ label: "AI生成を除く", href: worksHref(state, { excludeAi: false, page: 1 }) }] : []),
    ...(state.editorsPickOnly ? [{ label: "編集部ピックアップ", href: worksHref(state, { editorsPickOnly: false, page: 1 }) }] : []),
  ];

  const typeCheckbox = (t: WorkType) => (
    <label key={t} className="check-row">
      <input type="checkbox" name="type" value={t} defaultChecked={types.includes(t)} />
      {workTypeLabels[t]}
      <span className="count">{facets.types[t]}</span>
    </label>
  );
  const catCheckbox = (id: CategoryId, name: string) => (
    <label key={id} className="check-row">
      <input type="checkbox" name="cat" value={id} defaultChecked={cats.includes(id)} />
      {name}
      <span className="count">{facets.categories[id]}</span>
    </label>
  );

  return (
    <>
      <PageHeader
        crumbs={[{ label: "ホーム", href: "/" }, { label: "作品DB" }]}
        title="作品データベース"
        lead={`漫画・イラスト・コラムなど、社会問題に紐づいた風刺作品を検索できます。掲載 ${totalWorks.toLocaleString("ja-JP")} 件`}
      >
        <div className="page-search" role="search">
          <input
            type="search"
            name="q"
            form={FORM_ID}
            defaultValue={state.q}
            placeholder="作品タイトル・社会問題で検索"
            aria-label="作品を検索"
          />
          <button type="submit" form={FORM_ID} className="btn btn-primary">
            検索
          </button>
        </div>
      </PageHeader>

      <div className="container db-grid">
        <aside className="card filter-panel">
          <AutoSubmitForm id={FORM_ID} action="/works" method="get">
            <div className="filter-head">
              <h2>絞り込み</h2>
              <Link href={state.q ? `/works?q=${encodeURIComponent(state.q)}` : "/works"}>すべて解除</Link>
            </div>
            {state.view === "list" && <input type="hidden" name="view" value="list" />}
            {state.issueId && <input type="hidden" name="issue" value={state.issueId} />}
            {state.creatorId && <input type="hidden" name="creator" value={state.creatorId} />}

            <fieldset className="filter-group">
              <legend className="filter-title">作品の種類</legend>
              {(Object.keys(workTypeLabels) as WorkType[]).map(typeCheckbox)}
            </fieldset>

            <fieldset className="filter-group">
              <legend className="filter-title">社会問題カテゴリ</legend>
              {categories.slice(0, VISIBLE_CATEGORIES).map((c) => catCheckbox(c.id, c.name))}
              <details open={hiddenCatSelected}>
                <summary className="filter-more">他{categories.length - VISIBLE_CATEGORIES}件を表示</summary>
                {categories.slice(VISIBLE_CATEGORIES).map((c) => catCheckbox(c.id, c.name))}
              </details>
            </fieldset>

            <fieldset className="filter-group">
              <legend className="filter-title">掲載時期</legend>
              {(["24h", "1m", "1y", "all"] as WorkPeriod[]).map((p) => (
                <label key={p} className="check-row">
                  <input type="radio" name="period" value={p} defaultChecked={state.period === p} />
                  {periodLabels[p]}
                </label>
              ))}
            </fieldset>

            <fieldset className="filter-group">
              <legend className="filter-title">表示条件</legend>
              <label className="check-row">
                <input type="checkbox" name="sourced" value="1" defaultChecked={state.sourcedOnly} />
                出典が明記された作品のみ
              </label>
              <label className="check-row">
                <input type="checkbox" name="noai" value="1" defaultChecked={state.excludeAi} />
                AI生成作品を除く
              </label>
              <label className="check-row">
                <input type="checkbox" name="pick" value="1" defaultChecked={state.editorsPickOnly} />
                編集部ピックアップ
              </label>
            </fieldset>

            <noscript>
              <button type="submit" className="btn btn-primary btn-block noscript-apply">
                適用
              </button>
            </noscript>
          </AutoSubmitForm>
        </aside>

        <section>
          <div className="results-head">
            <div>
              {state.q && <strong>「{state.q}」</strong>}
              {state.q ? "の作品 " : "作品 "}
              <strong>{result.total.toLocaleString("ja-JP")}</strong> 件
            </div>
            <div className="controls">
              <label htmlFor="sort">並び替え</label>
              <select id="sort" name="sort" form={FORM_ID} defaultValue={state.sort}>
                {Object.entries(sortLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <div className="view-toggle" role="group" aria-label="表示切り替え">
                <Link
                  href={worksHref(state, { view: "grid" })}
                  className={state.view === "grid" ? "active" : undefined}
                  aria-label="グリッド表示"
                  aria-current={state.view === "grid"}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="2" y="2" width="5" height="5" />
                    <rect x="9" y="2" width="5" height="5" />
                    <rect x="2" y="9" width="5" height="5" />
                    <rect x="9" y="9" width="5" height="5" />
                  </svg>
                </Link>
                <Link
                  href={worksHref(state, { view: "list" })}
                  className={state.view === "list" ? "active" : undefined}
                  aria-label="リスト表示"
                  aria-current={state.view === "list"}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M2 4h12M2 8h12M2 12h12" />
                  </svg>
                </Link>
              </div>
            </div>
          </div>

          {chips.length > 0 && (
            <div className="active-chips">
              {chips.map((c) => (
                <Link key={c.label} href={c.href} className="chip chip-green" aria-label={`${c.label}の条件を外す`}>
                  {c.label} <span className="chip-remove">×</span>
                </Link>
              ))}
            </div>
          )}

          {result.items.length === 0 ? (
            <div className="card empty">条件に一致する作品が見つかりませんでした。</div>
          ) : state.view === "list" ? (
            <div className="works-list">
              {result.items.map((w) => (
                <WorkRow key={w.id} work={w} />
              ))}
            </div>
          ) : (
            <div className="works-grid">
              {result.items.map((w) => (
                <WorkCard key={w.id} work={w} />
              ))}
            </div>
          )}

          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            hrefFor={(p) => worksHref(state, { page: p })}
          />
        </section>
      </div>
    </>
  );
}
