import type { CategoryId, WorkPeriod, WorkQuery, WorkSort, WorkType } from "./types";
import { categoryNames, workTypeLabels } from "./format";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const workTypes = Object.keys(workTypeLabels) as WorkType[];
const categoryIds = Object.keys(categoryNames) as CategoryId[];
const periods: WorkPeriod[] = ["24h", "1w", "1m", "1y", "all"];
const sorts: WorkSort[] = ["popular", "newest", "comments"];

export const periodLabels: Record<WorkPeriod, string> = {
  "24h": "24時間以内",
  "1w": "1週間以内",
  "1m": "1か月以内",
  "1y": "1年以内",
  all: "すべて",
};

export const sortLabels: Record<WorkSort, string> = {
  popular: "人気順",
  newest: "新着順",
  comments: "コメント数順",
};

function list(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}
function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export interface WorksPageState extends WorkQuery {
  view: "grid" | "list";
}

/** URLのクエリ（?type=one-panel&type=column&cat=economy...）を検索条件に変換 */
export function parseWorksParams(sp: RawSearchParams): WorksPageState {
  const period = one(sp.period) as WorkPeriod | undefined;
  const sort = one(sp.sort) as WorkSort | undefined;
  const page = Number(one(sp.page));
  return {
    q: one(sp.q)?.trim() || undefined,
    types: list(sp.type).filter((t): t is WorkType => workTypes.includes(t as WorkType)),
    categories: list(sp.cat).filter((c): c is CategoryId => categoryIds.includes(c as CategoryId)),
    issueId: one(sp.issue) || undefined,
    creatorId: one(sp.creator) || undefined,
    period: period && periods.includes(period) ? period : "all",
    sourcedOnly: one(sp.sourced) === "1",
    excludeAi: one(sp.noai) === "1",
    editorsPickOnly: one(sp.pick) === "1",
    sort: sort && sorts.includes(sort) ? sort : "popular",
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
    view: one(sp.view) === "list" ? "list" : "grid",
  };
}

/** 検索条件をURLに戻す。既定値は省略してURLを短く保つ */
export function worksHref(s: WorksPageState, override: Partial<WorksPageState> = {}): string {
  const m = { ...s, ...override };
  const p = new URLSearchParams();
  if (m.q) p.set("q", m.q);
  m.types?.forEach((t) => p.append("type", t));
  m.categories?.forEach((c) => p.append("cat", c));
  if (m.issueId) p.set("issue", m.issueId);
  if (m.creatorId) p.set("creator", m.creatorId);
  if (m.period && m.period !== "all") p.set("period", m.period);
  if (m.sourcedOnly) p.set("sourced", "1");
  if (m.excludeAi) p.set("noai", "1");
  if (m.editorsPickOnly) p.set("pick", "1");
  if (m.sort && m.sort !== "popular") p.set("sort", m.sort);
  if (m.view === "list") p.set("view", "list");
  if (m.page && m.page > 1) p.set("page", String(m.page));
  const qs = p.toString();
  return qs ? `/works?${qs}` : "/works";
}
