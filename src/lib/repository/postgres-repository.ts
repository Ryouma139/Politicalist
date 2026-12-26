// Supabase（PostgreSQL）版のリポジトリ。スキーマは supabase/migrations/、設計は docs/database.md。
// サーバーから接続プーラー経由で直接 SQL を実行する（service_role 相当の postgres ロール。RLS は適用されない）。
// そのため、ここでは「公開中のものだけを返す」などの絞り込みを SQL 側で必ず行う。

import type { JSONValue, PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { attentionSeries, classifyTrend, weekOverWeek } from "@/lib/attention";
import { blockingRule, monthKey } from "@/lib/billing";
import { citizenInterests } from "@/lib/citizen-interest";
import { discussionCount, votesByIssue } from "@/lib/discussion";
import { REVIEW_CHECKLIST } from "@/lib/creator-permission";
import {
  canChangeNewsStatus,
  COMMENT_STATUSES,
  COMMENT_TRANSITIONS,
  InvalidTransitionError,
  WORK_STATUSES,
  WORK_TRANSITIONS,
} from "@/lib/moderation";
import type {
  AdminComment,
  AdminCommentQuery,
  AdminNewsItem,
  IngestNewsItem,
  IngestResult,
  NewsFeed,
  NewsListItem,
  NewsQuery,
  NewsStatus,
  AdminWorkQuery,
  Category,
  CategoryId,
  Comment,
  CommentModeration,
  CommentStatus,
  CreatorApplication,
  CreatorApplicationInput,
  CreatorApplicationStatus,
  CreatorPermission,
  CreatorWithStats,
  DailyMetrics,
  Feature,
  IssueDetail,
  IssueEditInput,
  IssueWithStats,
  KeyStat,
  ModerationAction,
  NewPollCandidateInput,
  NewPollInput,
  PollCandidate,
  PollScheduleResult,
  NewWorkInput,
  NewsItem,
  Paginated,
  Poll,
  NewReportInput,
  Report,
  ReportCategory,
  ReportStatus,
  Source,
  SystemEvent,
  SystemEventKind,
  SystemEventSource,
  User,
  Work,
  WorkModeration,
  WorkQuery,
  WorkStatus,
  WorkType,
  WorkWithRelations,
} from "@/lib/types";
import { CreatorApplicationError, IssueEditError, PaymentRequiredError, PollError, type Repository } from "./types";

type Db = Sql | TransactionSql;

const WORK_TYPES: WorkType[] = ["one-panel", "four-panel", "illustration", "column", "video"];
/** 注目度の日次データの日数。日本時間の「昨日」までの30日（今日の分は日次集計がまだのため含めない） */
const METRIC_DAYS = 30;
const periodInterval = { "24h": "1 day", "1w": "7 days", "1m": "30 days", "1y": "365 days" } as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** URL やフォームから来た ID。UUID でなければ DB に問い合わせずに「見つからない」扱いにする */
const isUuid = (id: string) => UUID_RE.test(id);

const iso = (d: Date | string) => (d instanceof Date ? d : new Date(d)).toISOString();

/** ILIKE の % と _ をそのままの文字として扱う */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

// ---- DB の行 ----

interface IssueRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  category_id: CategoryId;
  content: {
    background?: string[];
    keyStats?: (Omit<KeyStat, "sourceIndex"> & { sourceId?: string })[];
    keyPoints?: IssueDetail["keyPoints"];
    timeline?: IssueDetail["timeline"];
    positions?: IssueDetail["positions"];
  };
  created_at: Date;
  updated_at: Date;
}

interface WorkRow {
  id: string;
  title: string;
  type: WorkType;
  description: string;
  issue_id: string;
  creator_id: string;
  image_path: string | null;
  published_at: Date;
  like_count: number;
  comment_count: number;
  ai_generated: boolean;
  editors_pick: boolean;
  status: WorkStatus;
  moderation_note: string | null;
  deleted_at: Date | null;
}

interface SourceRow {
  work_id: string;
  title: string;
  publisher: string | null;
  url: string;
  published_at: string | null;
}

const toWork = (r: WorkRow, sources: SourceRow[], views = 0): Work => ({
  id: r.id,
  title: r.title,
  type: r.type,
  description: r.description,
  issueId: r.issue_id,
  creatorId: r.creator_id,
  // 画像の保存先が決まるまでは表示しない（docs/database.md 8章）
  imageUrl: null,
  publishedAt: iso(r.published_at),
  likes: r.like_count,
  comments: r.comment_count,
  views,
  sources: sources
    .filter((s) => s.work_id === r.id)
    .map((s) => ({ title: s.title, publisher: s.publisher ?? "", url: s.url, publishedAt: s.published_at ?? "" })),
  aiGenerated: r.ai_generated,
  editorsPick: r.editors_pick,
  status: r.status,
  ...(r.moderation_note ? { moderationNote: r.moderation_note } : {}),
  ...(r.deleted_at ? { deletedAt: iso(r.deleted_at) } : {}),
});

interface AdminCommentRow {
  id: string;
  work_id: string;
  user_id: string | null;
  display_name: string | null;
  body: string;
  status: CommentStatus;
  created_at: Date;
  work_title: string;
  deleted_at: Date | null;
}

const toAdminComment = (r: AdminCommentRow): AdminComment => ({
  id: r.id,
  workId: r.work_id,
  userId: r.user_id ?? "",
  authorName: r.display_name ?? "退会したユーザー",
  body: r.body,
  createdAt: iso(r.created_at),
  status: r.status,
  workTitle: r.work_title,
  ...(r.deleted_at ? { deletedAt: iso(r.deleted_at) } : {}),
});

interface NewsRow {
  id: string;
  title: string;
  url: string | null;
  publisher: string | null;
  published_at: Date;
  issue_id: string | null;
  status: NewsStatus;
  matched_keywords: string[];
  fetched_at: Date;
  deleted_at: Date | null;
  issue_title: string | null;
  issue_slug: string | null;
  category_id: CategoryId | null;
  feed_name: string | null;
  work_ids: string[];
}

const toNewsItem = (r: NewsRow): NewsItem => ({
  id: r.id,
  title: r.title,
  publishedAt: iso(r.published_at),
  issueId: r.issue_id ?? "",
  relatedWorkIds: r.work_ids,
  ...(r.url ? { url: r.url } : {}),
  ...(r.publisher ? { publisher: r.publisher } : {}),
});

const toAdminNews = (r: NewsRow): AdminNewsItem => ({
  ...toNewsItem(r),
  status: r.status,
  issueTitle: r.issue_title ?? "",
  feedName: r.feed_name,
  matchedKeywords: r.matched_keywords,
  fetchedAt: iso(r.fetched_at),
  ...(r.deleted_at ? { deletedAt: iso(r.deleted_at) } : {}),
});

interface FeedRow {
  id: string;
  name: string;
  publisher: string;
  url: string;
  active: boolean;
  last_fetched_at: Date | null;
  last_result: IngestResult | null;
}

const toFeed = (r: FeedRow): NewsFeed => ({
  id: r.id,
  name: r.name,
  publisher: r.publisher,
  url: r.url,
  active: r.active,
  lastFetchedAt: r.last_fetched_at ? iso(r.last_fetched_at) : null,
  lastResult: r.last_result,
});

interface CreatorRow {
  id: string;
  name: string;
  initial: string;
  bio: string;
  follower_count: number;
  verified_at: Date;
  review_requested: boolean;
  suspended: boolean;
  note: string | null;
  work_count: number;
  total_likes: number;
}

interface PermissionRow {
  verified_at: Date;
  review_requested: boolean;
  suspended: boolean;
  note: string | null;
}

const toPermission = (r: PermissionRow): CreatorPermission => ({
  verifiedAt: iso(r.verified_at),
  reviewRequested: r.review_requested,
  suspended: r.suspended,
  ...(r.note ? { note: r.note } : {}),
});

const toCreator = (r: CreatorRow): CreatorWithStats => ({
  id: r.id,
  name: r.name,
  initial: r.initial,
  bio: r.bio,
  followers: r.follower_count,
  permission: toPermission(r),
  workCount: r.work_count,
  totalLikes: r.total_likes,
});

interface ApplicationRow {
  id: string;
  user_id: string;
  user_name: string;
  email: string | null;
  name: string;
  initial: string;
  bio: string;
  status: CreatorApplicationStatus;
  review_note: string | null;
  created_at: Date;
  reviewed_at: Date | null;
}

const toApplication = (r: ApplicationRow): CreatorApplication => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  ...(r.email ? { email: r.email } : {}),
  name: r.name,
  initial: r.initial,
  bio: r.bio,
  status: r.status,
  ...(r.review_note ? { reviewNote: r.review_note } : {}),
  createdAt: iso(r.created_at),
  ...(r.reviewed_at ? { reviewedAt: iso(r.reviewed_at) } : {}),
});

export class PostgresRepository implements Repository {
  constructor(private readonly sql: Sql) {}

  // ---- 内部：まとめて読み込む ----

  /** 公開中の社会問題を、出典・関連・タグ・注目度・作品数つきで読み込む（ids 省略時はすべて） */
  private async loadIssues(filter: { ids?: string[]; slug?: string } = {}): Promise<IssueWithStats[]> {
    const { sql } = this;
    const ids = filter.ids?.filter(isUuid);
    if (ids && ids.length === 0) return [];
    const rows = await sql<IssueRow[]>`
      select id, slug, title, summary, description, category_id, content, created_at, updated_at
      from issues
      where status = 'published'
        ${ids ? sql`and id in ${sql(ids)}` : sql``}
        ${filter.slug !== undefined ? sql`and slug = ${filter.slug}` : sql``}
    `;
    if (rows.length === 0) return [];
    const issueIds = rows.map((r) => r.id);

    const [sources, relations, tags, metrics, workStats, polls, viewTotals] = await Promise.all([
      sql<{ issue_id: string; source_id: string; title: string; publisher: string | null; url: string; published_at: string | null }[]>`
        select s2.issue_id, s.id as source_id, s.title, s.publisher, s.url, to_char(s.published_at, 'YYYY-MM-DD') as published_at
        from issue_sources s2 join sources s on s.id = s2.source_id
        where s2.issue_id in ${sql(issueIds)}
        order by s2.issue_id, s2.sort_order
      `,
      sql<{ issue_id: string; related_issue_id: string }[]>`
        select issue_id, related_issue_id from issue_relations
        where issue_id in ${sql(issueIds)}
        order by issue_id, sort_order
      `,
      sql<{ issue_id: string; name: string }[]>`
        select it.issue_id, t.name from issue_tags it join tags t on t.id = it.tag_id
        where it.issue_id in ${sql(issueIds)}
        order by it.issue_id, t.name
      `,
      sql<{ issue_id: string; d: number; views: number; posts: number; comments: number; mentions: number }[]>`
        with w as (select ((now() at time zone 'Asia/Tokyo')::date - ${METRIC_DAYS}::int) as start)
        select m.issue_id, (m.date - w.start)::int as d, m.views, m.posts, m.comments, m.mentions
        from issue_daily_metrics m, w
        where m.issue_id in ${sql(issueIds)}
          and m.date >= w.start and m.date < w.start + ${METRIC_DAYS}::int
      `,
      sql<{ issue_id: string; work_count: number; discussion_count: number }[]>`
        select issue_id, count(*)::int as work_count, coalesce(sum(comment_count), 0)::int as discussion_count
        from works
        where status = 'published' and issue_id in ${sql(issueIds)}
        group by issue_id
      `,
      this.listPolls(),
      sql<{ issue_id: string; views: number }[]>`
        select issue_id, coalesce(sum(views), 0)::int as views from issue_daily_metrics
        where issue_id in ${sql(issueIds)}
        group by issue_id
      `,
    ]);

    const interests = citizenInterests(polls);
    const votes = votesByIssue(polls);
    return rows.map((r) => {
      const own = sources.filter((s) => s.issue_id === r.id);
      const sourceList: Source[] = own.map((s) => ({
        title: s.title,
        publisher: s.publisher ?? "",
        url: s.url,
        publishedAt: s.published_at ?? "",
      }));
      const m: DailyMetrics = {
        views: Array(METRIC_DAYS).fill(0),
        posts: Array(METRIC_DAYS).fill(0),
        comments: Array(METRIC_DAYS).fill(0),
        mentions: Array(METRIC_DAYS).fill(0),
      };
      for (const row of metrics) {
        if (row.issue_id !== r.id) continue;
        m.views[row.d] = row.views;
        m.posts[row.d] = row.posts;
        m.comments[row.d] = row.comments;
        m.mentions[row.d] = row.mentions;
      }
      const series = attentionSeries(m);
      const wow = weekOverWeek(series).change;
      const stats = workStats.find((w) => w.issue_id === r.id);
      const c = r.content ?? {};
      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        summary: r.summary,
        description: r.description,
        categoryId: r.category_id,
        sources: sourceList,
        metrics: m,
        attentionSeries: series,
        trend: classifyTrend(wow),
        // 関連作品のコメント数＋結び付いた選択肢への投票数（lib/discussion.ts）
        discussionCount: discussionCount(stats?.discussion_count ?? 0, votes.get(r.id) ?? 0),
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at),
        background: c.background ?? [],
        keyStats: (c.keyStats ?? []).map(({ sourceId, ...st }) => {
          const index = own.findIndex((s) => s.source_id === sourceId);
          return index >= 0 ? { ...st, sourceIndex: index } : st;
        }),
        keyPoints: c.keyPoints ?? [],
        timeline: c.timeline ?? [],
        positions: c.positions ?? [],
        relatedIssueIds: relations.filter((x) => x.issue_id === r.id).map((x) => x.related_issue_id),
        tags: tags.filter((t) => t.issue_id === r.id).map((t) => t.name),
        workCount: stats?.work_count ?? 0,
        totalViews: viewTotals.find((v) => v.issue_id === r.id)?.views ?? 0,
        attention30d: Math.round(series.reduce((a, b) => a + b, 0)),
        weekChange: wow,
        citizenInterests: interests
          .filter((ci) => ci.issueId === r.id)
          .sort((a, b) => b.endsAt.localeCompare(a.endsAt)),
      };
    });
  }

  private async loadCreators(ids?: string[]): Promise<CreatorWithStats[]> {
    const { sql } = this;
    const valid = ids?.filter(isUuid);
    if (valid && valid.length === 0) return [];
    const rows = await sql<CreatorRow[]>`
      select c.id, c.name, c.initial, c.bio, c.follower_count,
             p.verified_at, p.review_requested, p.suspended, p.note,
             s.work_count::int as work_count, s.total_likes::int as total_likes
      from creators c
      join creator_permissions p on p.creator_id = c.id
      join creator_stats s on s.creator_id = c.id
      ${valid ? sql`where c.id in ${sql(valid)}` : sql``}
      order by c.follower_count desc, c.created_at
    `;
    return rows.map(toCreator);
  }

  /** 作品の行に、出典・社会問題・クリエイターを付ける */
  private async withRelations(rows: WorkRow[]): Promise<WorkWithRelations[]> {
    if (rows.length === 0) return [];
    const { sql } = this;
    const [views, sources, issues, creators] = await Promise.all([
      this.workViews(rows.map((r) => r.id)),
      sql<SourceRow[]>`
        select ws.work_id, s.title, s.publisher, s.url, to_char(s.published_at, 'YYYY-MM-DD') as published_at
        from work_sources ws join sources s on s.id = ws.source_id
        where ws.work_id in ${sql(rows.map((r) => r.id))}
        order by ws.work_id, ws.sort_order
      `,
      this.loadIssues({ ids: [...new Set(rows.map((r) => r.issue_id))] }),
      this.loadCreators([...new Set(rows.map((r) => r.creator_id))]),
    ]);
    return rows.flatMap((r) => {
      const issue = issues.find((i) => i.id === r.issue_id);
      const creator = creators.find((c) => c.id === r.creator_id);
      if (!issue || !creator) return []; // 社会問題が非公開になった作品などは出さない
      return [{ ...toWork(r, sources, views.get(r.id) ?? 0), issue, creator }];
    });
  }

  /** 種別・カテゴリ以外の検索条件（ファセットの計算でも使う） */
  private workConditions(q: WorkQuery) {
    const { sql } = this;
    const conds = [sql`w.status = 'published'`, sql`i.status = 'published'`];
    if (q.q) {
      const p = likePattern(q.q);
      conds.push(sql`(w.title ilike ${p} or w.description ilike ${p} or i.title ilike ${p} or i.summary ilike ${p})`);
    }
    if (q.issueId) conds.push(isUuid(q.issueId) ? sql`w.issue_id = ${q.issueId}` : sql`false`);
    if (q.creatorId) conds.push(isUuid(q.creatorId) ? sql`w.creator_id = ${q.creatorId}` : sql`false`);
    if (q.period && q.period !== "all") {
      conds.push(sql`w.published_at >= now() - ${periodInterval[q.period]}::interval`);
    }
    if (q.sourcedOnly) conds.push(sql`exists (select 1 from work_sources ws where ws.work_id = w.id)`);
    if (q.excludeAi) conds.push(sql`not w.ai_generated`);
    if (q.editorsPickOnly) conds.push(sql`w.editors_pick`);
    return conds;
  }

  private typeCondition(types?: WorkType[]) {
    return types?.length ? this.sql`w.type::text in ${this.sql(types)}` : this.sql`true`;
  }

  private categoryCondition(categories?: CategoryId[]) {
    return categories?.length ? this.sql`i.category_id in ${this.sql(categories)}` : this.sql`true`;
  }

  private and(conds: PendingQuery<Row[]>[]) {
    return conds.reduce((acc, c) => this.sql`${acc} and ${c}`);
  }

  // ---- 社会問題 ----

  async listCategories(): Promise<Category[]> {
    return this.sql<Category[]>`select id, name from categories order by sort_order, id`;
  }

  async listIssues(opts: Parameters<Repository["listIssues"]>[0] = {}) {
    // 注目度はアプリで計算するので、絞り込み・並び替えも読み込んだ後に行う（社会問題は数十〜数百件の想定）
    let list = await this.loadIssues();
    if (opts.categoryId) list = list.filter((i) => i.categoryId === opts.categoryId);
    if (opts.q) {
      const needle = opts.q.toLowerCase();
      list = list.filter((i) => `${i.title} ${i.summary}`.toLowerCase().includes(needle));
    }
    const sort = opts.sort ?? "attention";
    list.sort((a, b) => {
      if (sort === "newest") return b.updatedAt.localeCompare(a.updatedAt);
      if (sort === "works") return b.workCount - a.workCount;
      return b.attention30d - a.attention30d;
    });
    return opts.limit ? list.slice(0, opts.limit) : list;
  }

  async getIssueBySlug(slug: string) {
    const [issue] = await this.loadIssues({ slug });
    return issue ?? null;
  }

  async countIssues() {
    const [r] = await this.sql<{ n: number }[]>`select count(*)::int as n from issues where status = 'published'`;
    return r.n;
  }

  // ---- 作品 ----

  async updateIssue(issueId: string, input: IssueEditInput, expectedUpdatedAt: string): Promise<void> {
    if (!isUuid(issueId)) throw new IssueEditError("not_found");
    await this.sql.begin(async (tx) => {
      const [cur] = await tx<{ updated_at: Date }[]>`
        select updated_at from issues where id = ${issueId} and status = 'published' for update
      `;
      if (!cur) throw new IssueEditError("not_found");
      if (iso(cur.updated_at) !== expectedUpdatedAt) throw new IssueEditError("stale");

      // 出典の行は作品とも共有しているので書き換えない。同じ内容の行があれば使い、なければ作る。
      // どこからも使われなくなった行は purge_deleted_content() が消す
      const sourceIds: string[] = [];
      for (const s of input.sources) {
        const publisher = s.publisher || null;
        const publishedAt = s.publishedAt || null;
        const [found] = await tx<{ id: string }[]>`
          select id from sources
          where title = ${s.title} and url = ${s.url}
            and publisher is not distinct from ${publisher}::text
            and published_at is not distinct from ${publishedAt}::date
          order by created_at, id limit 1
        `;
        const [row] = found
          ? [found]
          : await tx<{ id: string }[]>`
              insert into sources (title, publisher, url, published_at)
              values (${s.title}, ${publisher}, ${s.url}, ${publishedAt}::date)
              returning id
            `;
        sourceIds.push(row.id);
      }
      await tx`delete from issue_sources where issue_id = ${issueId}`;
      for (const [i, id] of sourceIds.entries()) {
        await tx`insert into issue_sources (issue_id, source_id, sort_order) values (${issueId}, ${id}, ${i})`;
      }

      await tx`delete from issue_tags where issue_id = ${issueId}`;
      for (const tag of input.tags) {
        await tx`insert into tags (name) values (${tag}) on conflict (name) do nothing`;
        await tx`insert into issue_tags (issue_id, tag_id) select ${issueId}, id from tags where name = ${tag}`;
      }

      await tx`delete from issue_relations where issue_id = ${issueId}`;
      for (const [i, id] of input.relatedIssueIds.filter((x) => isUuid(x) && x !== issueId).entries()) {
        await tx`
          insert into issue_relations (issue_id, related_issue_id, sort_order)
          select ${issueId}, id, ${i}::int from issues where id = ${id}
        `;
      }

      const content = {
        background: input.background,
        keyStats: input.keyStats.map(({ sourceIndex, ...st }) =>
          sourceIndex !== undefined && sourceIds[sourceIndex] ? { ...st, sourceId: sourceIds[sourceIndex] } : st,
        ),
        keyPoints: input.keyPoints,
        timeline: input.timeline,
        positions: input.positions,
      };
      // updated_at はトリガーが更新する
      await tx`
        update issues
        set title = ${input.title}, summary = ${input.summary}, description = ${input.description},
            category_id = ${input.categoryId}, content = ${tx.json(content as unknown as JSONValue)}
        where id = ${issueId}
      `;
    });
  }

  async searchWorks(q: WorkQuery): Promise<Paginated<WorkWithRelations>> {
    const { sql } = this;
    const where = this.and([...this.workConditions(q), this.typeCondition(q.types), this.categoryCondition(q.categories)]);
    const [{ total }] = await sql<{ total: number }[]>`
      select count(*)::int as total from works w join issues i on i.id = w.issue_id where ${where}
    `;

    const perPage = q.perPage ?? 8;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const sort = q.sort ?? "popular";
    const order =
      sort === "newest"
        ? sql`w.published_at desc`
        : sort === "comments"
          ? sql`w.comment_count desc, w.published_at desc`
          : sql`w.like_count desc, w.published_at desc`;

    const rows = await sql<WorkRow[]>`
      select w.* from works w join issues i on i.id = w.issue_id
      where ${where}
      order by ${order}, w.id
      limit ${perPage} offset ${(page - 1) * perPage}
    `;
    return { items: await this.withRelations(rows), total, page, perPage, totalPages };
  }

  async getWork(id: string, opts: { includeUnpublished?: boolean } = {}) {
    if (!isUuid(id)) return null;
    const rows = await this.sql<WorkRow[]>`
      select * from works where id = ${id} ${opts.includeUnpublished ? this.sql`` : this.sql`and status = 'published'`}
    `;
    const [work] = await this.withRelations(rows);
    return work ?? null;
  }

  async countWorks() {
    const [r] = await this.sql<{ n: number }[]>`
      select count(*)::int as n from works w join issues i on i.id = w.issue_id
      where w.status = 'published' and i.status = 'published'
    `;
    return r.n;
  }

  async workFacets(q: WorkQuery) {
    const { sql } = this;
    const base = this.workConditions(q);
    const [typeRows, categoryRows, categories] = await Promise.all([
      sql<{ key: WorkType; n: number }[]>`
        select w.type as key, count(*)::int as n from works w join issues i on i.id = w.issue_id
        where ${this.and([...base, this.categoryCondition(q.categories)])}
        group by w.type
      `,
      sql<{ key: CategoryId; n: number }[]>`
        select i.category_id as key, count(*)::int as n from works w join issues i on i.id = w.issue_id
        where ${this.and([...base, this.typeCondition(q.types)])}
        group by i.category_id
      `,
      this.listCategories(),
    ]);
    const types = Object.fromEntries(
      WORK_TYPES.map((t) => [t, typeRows.find((r) => r.key === t)?.n ?? 0]),
    ) as Record<WorkType, number>;
    const cats = Object.fromEntries(
      categories.map((c) => [c.id, categoryRows.find((r) => r.key === c.id)?.n ?? 0]),
    ) as Record<CategoryId, number>;
    return { types, categories: cats };
  }

  // ---- クリエイター ----

  async listCreators(opts: { limit?: number } = {}) {
    const list = await this.loadCreators();
    return opts.limit ? list.slice(0, opts.limit) : list;
  }

  async getCreator(id: string) {
    const [c] = await this.loadCreators([id]);
    return c ?? null;
  }

  // ---- ニュース・議論テーマ・特集 ----

  /** ニュースの行。関連作品は、その社会問題の公開中の作品 */
  private newsSelect(where: PendingQuery<Row[]>, limit: number, offset = 0) {
    const { sql } = this;
    return sql<NewsRow[]>`
      select n.id, n.title, n.url, n.publisher, n.published_at, n.issue_id, n.status, n.matched_keywords, n.fetched_at, n.deleted_at,
             i.title as issue_title, i.slug as issue_slug, i.category_id, f.name as feed_name,
             coalesce((select array_agg(w.id order by w.published_at desc) from works w
                       where w.issue_id = n.issue_id and w.status = 'published'), '{}') as work_ids
      from news_items n
      left join issues i on i.id = n.issue_id
      left join news_feeds f on f.id = n.feed_id
      where ${where}
      order by n.published_at desc, n.id
      limit ${limit} offset ${offset}
    `;
  }

  async listNews(limit = 3): Promise<NewsItem[]> {
    return (await this.newsSelect(this.sql`n.status = 'approved'`, limit)).map(toNewsItem);
  }

  async listNewsForIssue(issueId: string, limit = 5): Promise<NewsItem[]> {
    if (!isUuid(issueId)) return [];
    return (await this.newsSelect(this.sql`n.status = 'approved' and n.issue_id = ${issueId}`, limit)).map(toNewsItem);
  }

  async listNewsPage(q: NewsQuery): Promise<Paginated<NewsListItem>> {
    const { sql } = this;
    // 社会問題が非公開になったニュースは出さない
    const conds = [sql`n.status = 'approved'`, sql`i.status = 'published'`];
    if (q.categoryId) conds.push(sql`i.category_id = ${q.categoryId}`);
    if (q.issueId) conds.push(isUuid(q.issueId) ? sql`n.issue_id = ${q.issueId}` : sql`false`);
    if (q.q) conds.push(sql`n.title ilike ${likePattern(q.q)}`);
    const where = this.and(conds);
    const [{ total }] = await sql<{ total: number }[]>`
      select count(*)::int as total from news_items n join issues i on i.id = n.issue_id where ${where}
    `;
    const perPage = q.perPage ?? 20;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const rows = await this.newsSelect(where, perPage, (page - 1) * perPage);
    return {
      items: rows.map((r) => ({
        ...toNewsItem(r),
        issueTitle: r.issue_title ?? "",
        issueSlug: r.issue_slug ?? "",
        categoryId: r.category_id ?? "politics",
      })),
      total,
      page,
      perPage,
      totalPages,
    };
  }

  private async loadPolls(filter: { id?: string; activeOnly?: boolean } = {}): Promise<Poll[]> {
    const { sql } = this;
    const polls = await sql<{ id: string; title: string; question: string; starts_at: Date; ends_at: Date }[]>`
      select id, title, question, starts_at, ends_at from polls
      where true
        ${filter.id ? sql`and id = ${filter.id}` : sql``}
        ${filter.activeOnly ? sql`and starts_at <= now() and now() < ends_at` : sql``}
      order by starts_at desc
    `;
    if (polls.length === 0) return [];
    const pollIds = polls.map((p) => p.id);
    const [options, links] = await Promise.all([
      sql<{ poll_id: string; option_id: string; label: string; is_other: boolean; votes: number }[]>`
        select poll_id, option_id, label, is_other, votes::int as votes
        from poll_option_results
        where poll_id in ${sql(pollIds)}
        order by poll_id, sort_order, option_id
      `,
      sql<{ option_id: string; issue_id: string }[]>`
        select l.option_id, l.issue_id from poll_option_issues l
        join poll_options o on o.id = l.option_id
        where o.poll_id in ${sql(pollIds)}
      `,
    ]);
    return polls.map((p) => ({
      id: p.id,
      title: p.title,
      question: p.question,
      startsAt: iso(p.starts_at),
      endsAt: iso(p.ends_at),
      options: options
        .filter((o) => o.poll_id === p.id)
        .map((o) => ({
          id: o.option_id,
          label: o.label,
          votes: o.votes,
          issueIds: links.filter((l) => l.option_id === o.option_id).map((l) => l.issue_id),
          ...(o.is_other ? { isOther: true } : {}),
        })),
    }));
  }

  async getActivePoll() {
    const [poll] = await this.loadPolls({ activeOnly: true });
    return poll ?? null;
  }

  async listPolls() {
    return this.loadPolls();
  }

  async vote(pollId: string, optionId: string, userId: string) {
    if (!isUuid(pollId) || !isUuid(optionId) || !isUuid(userId)) throw new NotFoundError("poll option");
    try {
      // 受付期間・1人1票・選択肢が同じテーマのものかは、DB の制約とトリガーで確かめる
      await this.sql`insert into poll_votes (poll_id, option_id, user_id) values (${pollId}, ${optionId}, ${userId})`;
    } catch (e) {
      const err = e as { code?: string; hint?: string };
      if (err.code === "23505") throw new Error("already voted");
      if (err.hint === "poll_closed") throw new Error("poll closed");
      if (err.code === "23503") throw new NotFoundError("poll option");
      throw e;
    }
    const [poll] = await this.loadPolls({ id: pollId });
    return poll;
  }

  async createPoll(input: NewPollInput, actorUserId: string): Promise<Poll> {
    const actor = isUuid(actorUserId) ? actorUserId : null;
    const id = await this.sql.begin(async (tx) => {
      // 期間が重なるテーマを同時に2つ作らないよう、確かめてから入れるまで、ほかの作成を待たせる
      await tx`lock table polls in share row exclusive mode`;
      const [overlap] = await tx`
        select 1 from polls where starts_at < ${input.endsAt}::timestamptz and ${input.startsAt}::timestamptz < ends_at
      `;
      if (overlap) throw new PollError("overlap");
      const [p] = await tx<{ id: string }[]>`
        insert into polls (title, question, starts_at, ends_at, created_by)
        values (${input.title}, ${input.question}, ${input.startsAt}, ${input.endsAt}, ${actor})
        returning id
      `;
      const options = [...input.options.map((o) => ({ ...o, isOther: false })), ...(input.includeOther ? [{ label: "その他", issueIds: [], isOther: true }] : [])];
      for (const [i, o] of options.entries()) {
        const [opt] = await tx<{ id: string }[]>`
          insert into poll_options (poll_id, label, is_other, sort_order) values (${p.id}, ${o.label}, ${o.isOther}, ${i}) returning id
        `;
        for (const issueId of o.issueIds.filter(isUuid)) {
          await tx`insert into poll_option_issues (option_id, issue_id) values (${opt.id}, ${issueId}) on conflict do nothing`;
        }
      }
      return p.id;
    });
    const [poll] = await this.loadPolls({ id });
    return poll;
  }

  async deletePoll(pollId: string): Promise<void> {
    if (!isUuid(pollId)) throw new PollError("not_found");
    await this.sql.begin(async (tx) => {
      const [p] = await tx<{ started: boolean }[]>`select starts_at <= now() as started from polls where id = ${pollId} for update`;
      if (!p) throw new PollError("not_found");
      // 始まったテーマは票や「市民の関心」の元になるので消さない
      if (p.started) throw new PollError("started");
      await tx`delete from polls where id = ${pollId}`;
    });
  }

  // ---- 議論テーマの候補と毎日の自動準備（docs/debate.md 6章） ----

  async listPollCandidates(opts: { used?: boolean; limit?: number } = {}): Promise<PollCandidate[]> {
    const { sql } = this;
    const rows = await sql<{
      id: string;
      title: string;
      question: string;
      options: { label: string; issueIds?: string[] }[];
      include_other: boolean;
      sort_order: number;
      used_at: Date | null;
      used_poll_id: string | null;
      created_at: Date;
    }[]>`
      select id, title, question, options, include_other, sort_order, used_at, used_poll_id, created_at
      from poll_candidates
      where ${opts.used ? sql`used_at is not null` : sql`used_at is null`}
      order by ${opts.used ? sql`used_at desc` : sql`sort_order, created_at`}
      limit ${opts.limit ?? 100}
    `;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      question: r.question,
      options: r.options.map((o) => ({ label: o.label, issueIds: o.issueIds ?? [] })),
      includeOther: r.include_other,
      sortOrder: r.sort_order,
      ...(r.used_at ? { usedAt: iso(r.used_at) } : {}),
      ...(r.used_poll_id ? { usedPollId: r.used_poll_id } : {}),
      createdAt: iso(r.created_at),
    }));
  }

  async addPollCandidate(input: NewPollCandidateInput, actorUserId: string): Promise<PollCandidate> {
    const actor = isUuid(actorUserId) ? actorUserId : null;
    const options = input.options.map((o) => ({ label: o.label, issueIds: o.issueIds.filter(isUuid) }));
    const [r] = await this.sql<{ id: string }[]>`
      insert into poll_candidates (title, question, options, include_other, sort_order, created_by)
      values (${input.title}, ${input.question}, ${this.sql.json(options)}, ${input.includeOther},
              (select coalesce(max(sort_order), 0) + 1 from poll_candidates where used_at is null), ${actor})
      returning id
    `;
    const list = await this.listPollCandidates();
    return list.find((c) => c.id === r.id)!;
  }

  async deletePollCandidate(candidateId: string): Promise<void> {
    if (!isUuid(candidateId)) throw new PollError("not_found");
    const rows = await this.sql`delete from poll_candidates where id = ${candidateId} and used_at is null returning id`;
    if (rows.length === 0) throw new PollError("not_found");
  }

  async movePollCandidate(candidateId: string, direction: "up" | "down"): Promise<void> {
    if (!isUuid(candidateId)) throw new PollError("not_found");
    await this.sql.begin(async (tx) => {
      // 並び順を 1, 2, 3… に振り直してから、隣と入れ替える
      const list = await tx<{ id: string }[]>`
        select id from poll_candidates where used_at is null order by sort_order, created_at for update
      `;
      const i = list.findIndex((c) => c.id === candidateId);
      if (i < 0) throw new PollError("not_found");
      const j = direction === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      for (const [k, c] of list.entries()) {
        await tx`update poll_candidates set sort_order = ${k + 1} where id = ${c.id}`;
      }
    });
  }

  async schedulePoll(source: SystemEventSource): Promise<PollScheduleResult> {
    const [r] = await this.sql<{ result: PollScheduleResult }[]>`select result from schedule_next_poll(${source})`;
    return r.result;
  }

  async getUserVote(pollId: string, userId: string) {
    if (!isUuid(pollId) || !isUuid(userId)) return null;
    const [r] = await this.sql<{ option_id: string }[]>`
      select option_id from poll_votes where poll_id = ${pollId} and user_id = ${userId}
    `;
    return r?.option_id ?? null;
  }

  async getCurrentFeature(): Promise<Feature | null> {
    const [r] = await this.sql<{
      id: string;
      label: string;
      title_lines: string[];
      lead: string;
      category_ids: CategoryId[];
      issue_slug: string | null;
      work_id: string | null;
      source_count: number;
      comment_count: number;
      published_at: Date;
    }[]>`
      select f.id, f.label, f.title_lines, f.lead, f.category_ids, i.slug as issue_slug, f.work_id,
             (select count(*)::int from work_sources ws where ws.work_id = f.work_id) as source_count,
             coalesce(w.comment_count, 0) as comment_count,
             f.published_at
      from features f
      left join issues i on i.id = f.issue_id and i.status = 'published'
      left join works w on w.id = f.work_id and w.status = 'published'
      where f.published_at <= now() and (f.ends_at is null or now() < f.ends_at)
      order by f.published_at desc
      limit 1
    `;
    if (!r) return null;
    return {
      id: r.id,
      label: r.label,
      title: r.title_lines,
      lead: r.lead,
      categoryIds: r.category_ids,
      issueSlug: r.issue_slug ?? "",
      workId: r.work_id ?? "",
      sourceCount: r.source_count,
      commentCount: r.comment_count,
      publishedAt: iso(r.published_at),
    };
  }

  // ---- ユーザー ----

  async getUser(id: string): Promise<User | null> {
    if (!isUuid(id)) return null;
    const [r] = await this.sql<{ id: string; display_name: string; role: User["role"]; creator_id: string | null }[]>`
      select u.id, u.display_name, u.role, c.id as creator_id
      from users u left join creators c on c.user_id = u.id
      where u.id = ${id}
    `;
    if (!r) return null;
    return { id: r.id, name: r.display_name, role: r.role, ...(r.creator_id ? { creatorId: r.creator_id } : {}) };
  }

  /**
   * デモログイン用のアカウント。シード（scripts/seed-demo.ts）が Supabase Auth の
   * user_metadata に demo_note を入れたユーザーだけを返す。本物の認証に移ったら使わない。
   */
  async listDemoUsers(): Promise<User[]> {
    const rows = await this.sql<{ id: string; display_name: string; role: User["role"]; creator_id: string | null; demo_note: string }[]>`
      select u.id, u.display_name, u.role, c.id as creator_id, a.raw_user_meta_data ->> 'demo_note' as demo_note
      from users u
      join auth.users a on a.id = u.id
      left join creators c on c.user_id = u.id
      where a.raw_user_meta_data ? 'demo_note'
      order by (a.raw_user_meta_data ->> 'demo_order')::int nulls last, u.created_at
    `;
    return rows.map((r) => ({
      id: r.id,
      name: r.display_name,
      role: r.role,
      demoNote: r.demo_note,
      ...(r.creator_id ? { creatorId: r.creator_id } : {}),
    }));
  }

  // ---- いいね・コメント・フォロー ----

  async toggleLike(userId: string, workId: string) {
    if (!isUuid(userId) || !isUuid(workId)) throw new NotFoundError("work");
    return this.sql.begin(async (tx) => {
      // いいね数・累計はトリガー（likes_after_change）が更新する
      const [r] = await tx<{ active: boolean }[]>`
        insert into likes (user_id, work_id)
        select ${userId}, id from works where id = ${workId} and status = 'published'
        on conflict (user_id, work_id) do update set active = not likes.active
        returning active
      `;
      if (!r) throw new NotFoundError("work");
      const [w] = await tx<{ like_count: number }[]>`select like_count from works where id = ${workId}`;
      return { liked: r.active, likes: w.like_count };
    });
  }

  async getCumulativeLikes() {
    const [r] = await this.sql<{ value: string }[]>`select value from site_counters where key = 'cumulative_likes'`;
    return Number(r?.value ?? 0);
  }

  async hasLiked(userId: string, workId: string) {
    if (!isUuid(userId) || !isUuid(workId)) return false;
    const [r] = await this.sql<{ active: boolean }[]>`
      select active from likes where user_id = ${userId} and work_id = ${workId}
    `;
    return r?.active ?? false;
  }

  async listComments(workId: string): Promise<Comment[]> {
    if (!isUuid(workId)) return [];
    const rows = await this.sql<{ id: string; work_id: string; user_id: string | null; display_name: string | null; body: string; created_at: Date }[]>`
      select c.id, c.work_id, c.user_id, u.display_name, c.body, c.created_at
      from comments c left join users u on u.id = c.user_id
      where c.work_id = ${workId} and c.status = 'visible'
      order by c.created_at desc
    `;
    return rows.map((r) => ({
      id: r.id,
      workId: r.work_id,
      userId: r.user_id ?? "",
      authorName: r.display_name ?? "退会したユーザー",
      body: r.body,
      createdAt: iso(r.created_at),
    }));
  }

  async addComment(userId: string, workId: string, body: string): Promise<Comment> {
    if (!isUuid(userId) || !isUuid(workId)) throw new NotFoundError("work");
    const [r] = await this.sql<{ id: string; created_at: Date; display_name: string }[]>`
      with ins as (
        insert into comments (work_id, user_id, body)
        select id, ${userId}, ${body} from works where id = ${workId} and status = 'published'
        returning id, user_id, created_at
      )
      select ins.id, ins.created_at, u.display_name from ins join users u on u.id = ins.user_id
    `;
    if (!r) throw new NotFoundError("work");
    return { id: r.id, workId, userId, authorName: r.display_name, body, createdAt: iso(r.created_at) };
  }

  async toggleFollow(userId: string, creatorId: string) {
    if (!isUuid(userId) || !isUuid(creatorId)) throw new NotFoundError("creator");
    return this.sql.begin(async (tx) => {
      // フォロワー数はトリガー（follows_after_change）が更新する
      const removed = await tx`delete from follows where user_id = ${userId} and creator_id = ${creatorId} returning 1`;
      if (removed.length === 0) {
        const added = await tx`
          insert into follows (user_id, creator_id)
          select ${userId}, id from creators where id = ${creatorId}
          on conflict do nothing
          returning 1
        `;
        if (added.length === 0) {
          const [exists] = await tx`select 1 from creators where id = ${creatorId}`;
          if (!exists) throw new NotFoundError("creator");
        }
      }
      const [c] = await tx<{ follower_count: number }[]>`select follower_count from creators where id = ${creatorId}`;
      return { following: removed.length === 0, followers: c.follower_count };
    });
  }

  async listFollowing(userId: string) {
    if (!isUuid(userId)) return [];
    const rows = await this.sql<{ creator_id: string }[]>`
      select creator_id from follows where user_id = ${userId} order by created_at
    `;
    return rows.map((r) => r.creator_id);
  }

  // ---- 投稿・課金・作成権限 ----

  private async countSubmissionsWith(db: Db, creatorId: string, month: string) {
    const counts = Object.fromEntries(WORK_TYPES.map((t) => [t, 0])) as Record<WorkType, number>;
    if (!isUuid(creatorId) || !/^\d{4}-\d{2}$/.test(month)) return counts;
    // 日本時間の暦月で区切る。月初0時（日本時間）〜翌月初0時
    const rows = await db<{ type: WorkType; n: number }[]>`
      select type, count(*)::int as n from submissions
      where creator_id = ${creatorId}
        and submitted_at >= (${month}::text || '-01')::timestamp at time zone 'Asia/Tokyo'
        and submitted_at < ((${month}::text || '-01')::timestamp + interval '1 month') at time zone 'Asia/Tokyo'
      group by type
    `;
    for (const r of rows) counts[r.type] = r.n;
    return counts;
  }

  private async paidRulesWith(db: Db, creatorId: string, month: string) {
    if (!isUuid(creatorId)) return [];
    const rows = await db<{ rule_id: string }[]>`
      select rule_id from billing_payments
      where creator_id = ${creatorId} and month = ${month} and status = 'paid'
    `;
    return rows.map((r) => r.rule_id);
  }

  async countSubmissions(creatorId: string, month: string) {
    return this.countSubmissionsWith(this.sql, creatorId, month);
  }

  async listPaidBillingRules(creatorId: string, month: string) {
    return this.paidRulesWith(this.sql, creatorId, month);
  }

  async createWork(creatorId: string, input: NewWorkInput): Promise<Work> {
    if (!isUuid(creatorId)) throw new NotFoundError("creator");
    if (!isUuid(input.issueId)) throw new NotFoundError("issue");
    return this.sql.begin(async (tx) => {
      // 同じクリエイターの投稿を1件ずつ処理する。件数の判定と保存の間に別の投稿が割り込むと、
      // 29件目として2件とも通ってしまうため（docs/database.md 3.8章）
      await tx`select pg_advisory_xact_lock(hashtextextended(${`submit:${creatorId}`}, 0))`;
      const month = monthKey(new Date());
      const [counts, paid] = await Promise.all([
        this.countSubmissionsWith(tx, creatorId, month),
        this.paidRulesWith(tx, creatorId, month),
      ]);
      const blocked = blockingRule(counts, input.type, paid);
      if (blocked) throw new PaymentRequiredError(blocked);

      const [w] = await tx<WorkRow[]>`
        insert into works (title, type, description, issue_id, creator_id, ai_generated, status)
        values (${input.title}, ${input.type}, ${input.description}, ${input.issueId}, ${creatorId}, ${input.aiGenerated}, 'pending')
        returning *
      `;
      const urls = [...new Set(input.sourceUrls)];
      const sources: SourceRow[] = [];
      for (const [i, url] of urls.entries()) {
        const [s] = await tx<{ id: string; published_at: string }[]>`
          insert into sources (title, publisher, url, published_at)
          values (${url}, '投稿者による出典', ${url}, (now() at time zone 'Asia/Tokyo')::date)
          returning id, to_char(published_at, 'YYYY-MM-DD') as published_at
        `;
        await tx`insert into work_sources (work_id, source_id, sort_order) values (${w.id}, ${s.id}, ${i})`;
        sources.push({ work_id: w.id, title: url, publisher: "投稿者による出典", url, published_at: s.published_at });
      }
      await tx`insert into submissions (creator_id, work_id, type) values (${creatorId}, ${w.id}, ${w.type})`;
      return toWork(w, sources);
    });
  }

  async listCreatorWorks(creatorId: string): Promise<Work[]> {
    if (!isUuid(creatorId)) return [];
    const rows = await this.sql<WorkRow[]>`
      select * from works where creator_id = ${creatorId} and status <> 'deleted'
      order by created_at desc
    `;
    return this.withSources(rows);
  }

  private async withSources(rows: WorkRow[]): Promise<Work[]> {
    if (rows.length === 0) return [];
    const sources = await this.sql<SourceRow[]>`
      select ws.work_id, s.title, s.publisher, s.url, to_char(s.published_at, 'YYYY-MM-DD') as published_at
      from work_sources ws join sources s on s.id = ws.source_id
      where ws.work_id in ${this.sql(rows.map((r) => r.id))}
      order by ws.work_id, ws.sort_order
    `;
    const views = await this.workViews(rows.map((r) => r.id));
    return rows.map((r) => toWork(r, sources, views.get(r.id) ?? 0));
  }

  // ---- クリエイター登録の申請 ----

  private applicationSelect(db: Db, where: PendingQuery<Row[]>, order: PendingQuery<Row[]>, limit = 1, offset = 0) {
    return db<ApplicationRow[]>`
      select a.id, a.user_id, u.display_name as user_name, au.email, a.name, a.initial, a.bio, a.status,
             a.review_note, a.created_at, a.reviewed_at
      from creator_applications a
      join users u on u.id = a.user_id
      left join auth.users au on au.id = a.user_id
      where ${where}
      order by ${order}
      limit ${limit} offset ${offset}
    `;
  }

  async getLatestCreatorApplication(userId: string): Promise<CreatorApplication | null> {
    if (!isUuid(userId)) return null;
    const [r] = await this.applicationSelect(this.sql, this.sql`a.user_id = ${userId}`, this.sql`a.created_at desc`);
    return r ? toApplication(r) : null;
  }

  async applyCreator(userId: string, input: CreatorApplicationInput): Promise<CreatorApplication> {
    if (!isUuid(userId)) throw new NotFoundError("user");
    return this.sql.begin(async (tx) => {
      // 同じ人の同時の申請を1件にするため、ユーザーの行をロックしてから確かめる
      const [u] = await tx<{ role: User["role"] }[]>`select role from users where id = ${userId} for update`;
      if (!u) throw new NotFoundError("user");
      if (u.role !== "member") throw new CreatorApplicationError("not_member");
      const [pending] = await tx`select 1 from creator_applications where user_id = ${userId} and status = 'pending'`;
      if (pending) throw new CreatorApplicationError("pending_exists");
      const checklist = { items: REVIEW_CHECKLIST.map((i) => i.id) };
      const [{ id }] = await tx<{ id: string }[]>`
        insert into creator_applications (user_id, name, initial, bio, checklist)
        values (${userId}, ${input.name}, ${input.initial}, ${input.bio}, ${tx.json(checklist)})
        returning id
      `;
      const [r] = await this.applicationSelect(tx, tx`a.id = ${id}`, tx`a.created_at`);
      return toApplication(r);
    });
  }

  async listCreatorApplications(q: { status?: CreatorApplicationStatus; page?: number; perPage?: number }) {
    const { sql } = this;
    const status = q.status ?? "pending";
    const [{ total }] = await sql<{ total: number }[]>`
      select count(*)::int as total from creator_applications where status = ${status}::creator_application_status
    `;
    const perPage = q.perPage ?? 30;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const rows = await this.applicationSelect(
      sql,
      sql`a.status = ${status}::creator_application_status`,
      status === "pending" ? sql`a.created_at` : sql`a.reviewed_at desc nulls last, a.created_at desc`,
      perPage,
      (page - 1) * perPage,
    );
    return { items: rows.map(toApplication), total, page, perPage, totalPages };
  }

  async countCreatorApplications() {
    const rows = await this.sql<{ status: CreatorApplicationStatus; n: number }[]>`
      select status, count(*)::int as n from creator_applications group by status
    `;
    const counts: Record<CreatorApplicationStatus, number> = { pending: 0, approved: 0, rejected: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  async reviewCreatorApplication(
    applicationId: string,
    decision: "approve" | "reject",
    actorUserId: string,
    note?: string,
  ): Promise<CreatorApplication> {
    if (!isUuid(applicationId)) throw new NotFoundError("application");
    const actor = isUuid(actorUserId) ? actorUserId : null;
    return this.sql.begin(async (tx) => {
      const [app] = await tx<{ user_id: string; name: string; initial: string; bio: string; status: CreatorApplicationStatus; checklist: unknown }[]>`
        select user_id, name, initial, bio, status, checklist from creator_applications
        where id = ${applicationId}
        for update
      `;
      if (!app) throw new NotFoundError("application");
      if (app.status !== "pending") throw new CreatorApplicationError("not_pending");

      if (decision === "approve") {
        const [u] = await tx<{ role: User["role"] }[]>`select role from users where id = ${app.user_id} for update`;
        // 申請の後に運営やクリエイターになっていた場合（SQL で直接変えたなど）は承認しない
        if (!u || u.role !== "member") throw new CreatorApplicationError("not_member");
        await tx`update users set role = 'creator' where id = ${app.user_id}`;
        const [{ id: creatorId }] = await tx<{ id: string }[]>`
          insert into creators (user_id, name, initial, bio)
          values (${app.user_id}, ${app.name}, ${app.initial}, ${app.bio})
          returning id
        `;
        await tx`insert into creator_permissions (creator_id) values (${creatorId})`;
        await tx`
          insert into creator_permission_events (creator_id, action, actor_user_id, checklist)
          values (${creatorId}, 'register', ${actor}, ${tx.json(app.checklist as never)})
        `;
      }

      await tx`
        update creator_applications
        set status = ${decision === "approve" ? "approved" : "rejected"}::creator_application_status,
            review_note = ${decision === "reject" ? (note ?? null) : null},
            reviewed_by = ${actor}, reviewed_at = now()
        where id = ${applicationId}
      `;
      const [r] = await this.applicationSelect(tx, tx`a.id = ${applicationId}`, tx`a.created_at`);
      return toApplication(r);
    });
  }

  /** 作品ごとの閲覧数の累計 */
  private async workViews(ids: string[], db: Db = this.sql): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await db<{ work_id: string; views: number }[]>`
      select work_id, sum(views)::int as views from work_daily_views where work_id in ${db(ids)} group by work_id
    `;
    return new Map(rows.map((r) => [r.work_id, r.views]));
  }

  async recordView(kind: "work" | "issue", id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    const [r] = await this.sql<{ counted: boolean }[]>`select record_page_view(${kind}, ${id}) as counted`;
    return r.counted;
  }

  async reconfirmPermission(creatorId: string): Promise<CreatorPermission> {
    if (!isUuid(creatorId)) throw new NotFoundError("creator");
    return this.sql.begin(async (tx) => {
      const [cur] = await tx<{ suspended: boolean; user_id: string }[]>`
        select p.suspended, c.user_id from creator_permissions p join creators c on c.id = p.creator_id
        where p.creator_id = ${creatorId}
        for update of p
      `;
      if (!cur) throw new NotFoundError("creator");
      if (cur.suspended) throw new Error("suspended");
      const [p] = await tx<PermissionRow[]>`
        update creator_permissions set verified_at = now(), review_requested = false, note = null
        where creator_id = ${creatorId}
        returning verified_at, review_requested, suspended, note
      `;
      const checklist = { items: REVIEW_CHECKLIST.map((i) => i.id) };
      await tx`
        insert into creator_permission_events (creator_id, action, actor_user_id, checklist)
        values (${creatorId}, 'reconfirm', ${cur.user_id}, ${tx.json(checklist)})
      `;
      return toPermission(p);
    });
  }

  async updatePermission(
    creatorId: string,
    patch: Partial<Pick<CreatorPermission, "reviewRequested" | "suspended" | "note">>,
    actorUserId?: string,
  ): Promise<CreatorPermission> {
    if (!isUuid(creatorId)) throw new NotFoundError("creator");
    return this.sql.begin(async (tx) => {
      const [cur] = await tx<PermissionRow[]>`
        select verified_at, review_requested, suspended, note from creator_permissions
        where creator_id = ${creatorId}
        for update
      `;
      if (!cur) throw new NotFoundError("creator");
      const next = {
        review_requested: patch.reviewRequested ?? cur.review_requested,
        suspended: patch.suspended ?? cur.suspended,
        // note: undefined を明示して渡したら消す（MockRepository と同じ扱い）
        note: "note" in patch ? (patch.note ?? null) : cur.note,
      };
      const [p] = await tx<PermissionRow[]>`
        update creator_permissions
        set review_requested = ${next.review_requested}, suspended = ${next.suspended}, note = ${next.note}
        where creator_id = ${creatorId}
        returning verified_at, review_requested, suspended, note
      `;
      const actor = actorUserId && isUuid(actorUserId) ? actorUserId : null;
      const actions: string[] = [];
      if (patch.reviewRequested !== undefined) actions.push(patch.reviewRequested ? "request" : "clear");
      if (patch.suspended !== undefined) actions.push(patch.suspended ? "suspend" : "restore");
      for (const action of actions) {
        await tx`
          insert into creator_permission_events (creator_id, action, actor_user_id, note)
          values (${creatorId}, ${action}::permission_action, ${actor}, ${patch.note ?? null})
        `;
      }
      return toPermission(p);
    });
  }
  // ---- 運営による作品・コメントの管理 ----

  async listWorksForAdmin(q: AdminWorkQuery): Promise<Paginated<WorkWithRelations>> {
    const { sql } = this;
    const status = q.status ?? "pending";
    const conds = [sql`w.status = ${status}::work_status`];
    if (q.q) {
      const p = likePattern(q.q);
      conds.push(sql`(w.title ilike ${p} or w.description ilike ${p})`);
    }
    const where = this.and(conds);
    const [{ total }] = await sql<{ total: number }[]>`select count(*)::int as total from works w where ${where}`;
    const perPage = q.perPage ?? 20;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    // 承認待ちは先に来たものから審査するので古い順。それ以外は新しい順
    const order = status === "pending" ? sql`w.created_at asc` : sql`w.updated_at desc`;
    const rows = await sql<WorkRow[]>`
      select w.* from works w where ${where}
      order by ${order}, w.id
      limit ${perPage} offset ${(page - 1) * perPage}
    `;
    return { items: await this.withRelations(rows), total, page, perPage, totalPages };
  }

  async countWorksByStatus() {
    const rows = await this.sql<{ status: WorkStatus; n: number }[]>`
      select status, count(*)::int as n from works group by status
    `;
    return Object.fromEntries(WORK_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<WorkStatus, number>;
  }

  async moderateWork(workId: string, action: WorkModeration, actorUserId: string, reason?: string): Promise<Work> {
    if (!isUuid(workId)) throw new NotFoundError("work");
    const t = WORK_TRANSITIONS[action];
    return this.sql.begin(async (tx) => {
      const [cur] = await tx<{ status: WorkStatus; title: string }[]>`
        select status, title from works where id = ${workId} for update
      `;
      if (!cur) throw new NotFoundError("work");
      if (!t.from.includes(cur.status)) throw new InvalidTransitionError(cur.status, action);
      const note = t.to === "published" ? null : reason?.trim() || null;
      // 承認待ちから初めて公開するときは、承認した日時を掲載日時にする（新着順に正しく並ぶように）
      const [w] = await tx<WorkRow[]>`
        update works
        set status = ${t.to}::work_status,
            moderation_note = ${t.to === "published" ? null : tx`coalesce(${note}, moderation_note)`},
            published_at = ${action === "approve" && cur.status === "pending" ? tx`now()` : tx`published_at`}
        where id = ${workId}
        returning *
      `;
      await tx`
        insert into moderation_actions (target_type, target_id, target_label, action, from_status, to_status, reason, actor_user_id)
        values ('work', ${workId}, ${cur.title}, ${action}, ${cur.status}, ${t.to}, ${reason?.trim() || null}, ${actorUserId})
      `;
      const [work] = await this.withSourcesIn(tx, [w]);
      return work;
    });
  }

  private async withSourcesIn(db: Db, rows: WorkRow[]): Promise<Work[]> {
    const sources = await db<SourceRow[]>`
      select ws.work_id, s.title, s.publisher, s.url, to_char(s.published_at, 'YYYY-MM-DD') as published_at
      from work_sources ws join sources s on s.id = ws.source_id
      where ws.work_id in ${db(rows.map((r) => r.id))}
      order by ws.work_id, ws.sort_order
    `;
    const views = await this.workViews(rows.map((r) => r.id), db);
    return rows.map((r) => toWork(r, sources, views.get(r.id) ?? 0));
  }

  async setEditorsPick(workId: string, pick: boolean, actorUserId: string): Promise<Work> {
    if (!isUuid(workId)) throw new NotFoundError("work");
    return this.sql.begin(async (tx) => {
      const [cur] = await tx<{ editors_pick: boolean; title: string }[]>`select editors_pick, title from works where id = ${workId} for update`;
      if (!cur) throw new NotFoundError("work");
      const [w] = await tx<WorkRow[]>`update works set editors_pick = ${pick} where id = ${workId} returning *`;
      if (cur.editors_pick !== pick) {
        await tx`
          insert into moderation_actions (target_type, target_id, target_label, action, actor_user_id)
          values ('work', ${workId}, ${cur.title}, ${pick ? "pick" : "unpick"}, ${actorUserId})
        `;
      }
      const [work] = await this.withSourcesIn(tx, [w]);
      return work;
    });
  }

  async listCommentsForAdmin(q: AdminCommentQuery): Promise<Paginated<AdminComment>> {
    const { sql } = this;
    const status = q.status ?? "visible";
    const conds = [sql`c.status = ${status}::comment_status`];
    if (q.q) {
      const p = likePattern(q.q);
      conds.push(sql`(c.body ilike ${p} or u.display_name ilike ${p})`);
    }
    const where = this.and(conds);
    const [{ total }] = await sql<{ total: number }[]>`
      select count(*)::int as total from comments c left join users u on u.id = c.user_id where ${where}
    `;
    const perPage = q.perPage ?? 20;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const rows = await sql<AdminCommentRow[]>`
      select c.id, c.work_id, c.user_id, u.display_name, c.body, c.status, c.created_at, c.deleted_at, w.title as work_title
      from comments c
      join works w on w.id = c.work_id
      left join users u on u.id = c.user_id
      where ${where}
      order by c.created_at desc, c.id
      limit ${perPage} offset ${(page - 1) * perPage}
    `;
    return { items: rows.map(toAdminComment), total, page, perPage, totalPages };
  }

  async countCommentsByStatus() {
    const rows = await this.sql<{ status: CommentStatus; n: number }[]>`
      select status, count(*)::int as n from comments group by status
    `;
    return Object.fromEntries(COMMENT_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<CommentStatus, number>;
  }

  async moderateComment(commentId: string, action: CommentModeration, actorUserId: string, reason?: string): Promise<AdminComment> {
    if (!isUuid(commentId)) throw new NotFoundError("comment");
    const t = COMMENT_TRANSITIONS[action];
    return this.sql.begin(async (tx) => {
      const [cur] = await tx<{ status: CommentStatus; body: string }[]>`select status, body from comments where id = ${commentId} for update`;
      if (!cur) throw new NotFoundError("comment");
      if (!t.from.includes(cur.status)) throw new InvalidTransitionError(cur.status, action);
      // 作品のコメント数はトリガー（comments_after_change）が更新する
      await tx`update comments set status = ${t.to}::comment_status where id = ${commentId}`;
      await tx`
        insert into moderation_actions (target_type, target_id, target_label, action, from_status, to_status, reason, actor_user_id)
        values ('comment', ${commentId}, ${cur.body.slice(0, 40)}, ${action}, ${cur.status}, ${t.to}, ${reason?.trim() || null}, ${actorUserId})
      `;
      const [r] = await tx<AdminCommentRow[]>`
        select c.id, c.work_id, c.user_id, u.display_name, c.body, c.status, c.created_at, c.deleted_at, w.title as work_title
        from comments c join works w on w.id = c.work_id left join users u on u.id = c.user_id
        where c.id = ${commentId}
      `;
      return toAdminComment(r);
    });
  }

  async listModerationActions(opts: { limit?: number; targetId?: string; since?: string } = {}): Promise<ModerationAction[]> {
    const { sql } = this;
    if (opts.targetId && !isUuid(opts.targetId)) return [];
    const rows = await sql<{
      id: string;
      target_type: "work" | "comment";
      target_id: string;
      target_label: string | null;
      action: ModerationAction["action"];
      from_status: string | null;
      to_status: string | null;
      reason: string | null;
      actor_name: string | null;
      created_at: Date;
    }[]>`
      select m.id, m.target_type, m.target_id,
             coalesce(m.target_label, w.title, left(c.body, 40)) as target_label,
             m.action, m.from_status, m.to_status, m.reason, u.display_name as actor_name, m.created_at
      from moderation_actions m
      left join works w on m.target_type = 'work' and w.id = m.target_id
      left join comments c on m.target_type = 'comment' and c.id = m.target_id
      left join users u on u.id = m.actor_user_id
      where true
        ${opts.targetId ? sql`and m.target_id = ${opts.targetId}` : sql``}
        ${opts.since ? sql`and m.created_at >= ${opts.since}::timestamptz` : sql``}
      order by m.created_at desc
      limit ${opts.limit ?? 50}
    `;
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      targetLabel: r.target_label ?? "",
      action: r.action,
      fromStatus: r.from_status,
      toStatus: r.to_status,
      reason: r.reason,
      actorName: r.actor_name,
      createdAt: iso(r.created_at),
    }));
  }

  // ---- ニュースの取り込みと運営の確認 ----

  async listNewsForAdmin(q: { status?: NewsStatus; page?: number; perPage?: number }): Promise<Paginated<AdminNewsItem>> {
    const { sql } = this;
    const status = q.status ?? "pending";
    const [{ total }] = await sql<{ total: number }[]>`select count(*)::int as total from news_items where status = ${status}::news_status`;
    const perPage = q.perPage ?? 30;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const rows = await this.newsSelect(sql`n.status = ${status}::news_status`, perPage, (page - 1) * perPage);
    return { items: rows.map(toAdminNews), total, page, perPage, totalPages };
  }

  async listTimelineNews(issueId: string, limit: number): Promise<AdminNewsItem[]> {
    if (!isUuid(issueId)) return [];
    const rows = await this.newsSelect(this.sql`n.issue_id = ${issueId} and n.status in ('approved', 'pending')`, limit);
    return rows.map(toAdminNews);
  }

  async countNewsByStatus() {
    const rows = await this.sql<{ status: NewsStatus; n: number }[]>`select status, count(*)::int as n from news_items group by status`;
    const counts: Record<NewsStatus, number> = { pending: 0, approved: 0, rejected: 0, deleted: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  async reviewNews(newsId: string, status: NewsStatus, actorUserId: string, issueId?: string): Promise<AdminNewsItem> {
    const { sql } = this;
    if (!isUuid(newsId)) throw new NotFoundError("news");
    if (issueId !== undefined && !isUuid(issueId)) throw new NotFoundError("issue");
    await sql.begin(async (tx) => {
      const [cur] = await tx<{ status: NewsStatus }[]>`select status from news_items where id = ${newsId} for update`;
      if (!cur) throw new NotFoundError("news");
      // 削除できるのは「表示しない」だけ、削除済みからは「表示しない」にだけ戻せる
      if (!canChangeNewsStatus(cur.status, status)) throw new InvalidTransitionError(cur.status, status);
      await tx`
        update news_items
        set status = ${status}::news_status,
            issue_id = ${issueId ? tx`${issueId}::uuid` : tx`issue_id`},
            reviewed_by = ${isUuid(actorUserId) ? actorUserId : null},
            reviewed_at = now()
        where id = ${newsId}
      `;
    });
    const [row] = await this.newsSelect(sql`n.id = ${newsId}`, 1);
    return toAdminNews(row);
  }

  async listNewsFeeds(): Promise<NewsFeed[]> {
    return (await this.sql<FeedRow[]>`select * from news_feeds order by created_at, name`).map(toFeed);
  }

  async addNewsFeed(feed: { name: string; publisher: string; url: string }): Promise<NewsFeed> {
    const [r] = await this.sql<FeedRow[]>`
      insert into news_feeds (name, publisher, url) values (${feed.name}, ${feed.publisher}, ${feed.url})
      returning *
    `;
    return toFeed(r);
  }

  async setNewsFeedActive(feedId: string, active: boolean): Promise<NewsFeed> {
    if (!isUuid(feedId)) throw new NotFoundError("feed");
    const [r] = await this.sql<FeedRow[]>`update news_feeds set active = ${active} where id = ${feedId} returning *`;
    if (!r) throw new NotFoundError("feed");
    return toFeed(r);
  }

  async ingestNews(items: IngestNewsItem[], feedUrl?: string, source: SystemEventSource = "api"): Promise<IngestResult> {
    // 外部の取得処理と同じ関数（ingest_news）を使う。結び付けのルールを1か所にするため
    const payload = items.map((it) => ({
      title: it.title,
      url: it.url,
      published_at: it.publishedAt ?? null,
      description: it.description ?? null,
      publisher: it.publisher ?? null,
    }));
    const [r] = await this.sql<IngestResult[]>`
      select inserted, duplicates, unmatched, invalid from ingest_news(${this.sql.json(payload)}, ${feedUrl ?? null}, ${source})
    `;
    return r;
  }

  // ---- 訂正・削除依頼 ----

  private reportSelect(db: Db, where: PendingQuery<Row[]>, order: PendingQuery<Row[]>, limit = 1, offset = 0) {
    return db<{
      id: string;
      category: ReportCategory;
      work_id: string | null;
      work_title: string | null;
      creator_id: string | null;
      creator_name: string | null;
      target_label: string | null;
      target_url: string | null;
      body: string;
      reporter_name: string | null;
      contact_email: string | null;
      status: ReportStatus;
      admin_note: string | null;
      handler_name: string | null;
      handled_at: Date | null;
      created_at: Date;
    }[]>`
      select r.id, r.category, r.work_id, w.title as work_title, r.creator_id, c.name as creator_name, r.target_label,
             r.target_url, r.body, ru.display_name as reporter_name, r.contact_email, r.status, r.admin_note,
             hu.display_name as handler_name, r.handled_at, r.created_at
      from reports r
      left join works w on w.id = r.work_id
      left join creators c on c.id = r.creator_id
      left join users ru on ru.id = r.reporter_user_id
      left join users hu on hu.id = r.handled_by
      where ${where}
      order by ${order}
      limit ${limit} offset ${offset}
    `.then((rows) =>
      rows.map(
        (r): Report => ({
          id: r.id,
          category: r.category,
          ...(r.work_id ? { workId: r.work_id } : {}),
          ...(r.work_title ? { workTitle: r.work_title } : {}),
          ...(r.creator_id ? { creatorId: r.creator_id } : {}),
          ...(r.creator_name ? { creatorName: r.creator_name } : {}),
          ...(r.target_label ? { targetLabel: r.target_label } : {}),
          ...(r.target_url ? { targetUrl: r.target_url } : {}),
          body: r.body,
          ...(r.reporter_name ? { reporterName: r.reporter_name } : {}),
          ...(r.contact_email ? { contactEmail: r.contact_email } : {}),
          status: r.status,
          ...(r.admin_note ? { adminNote: r.admin_note } : {}),
          ...(r.handler_name ? { handlerName: r.handler_name } : {}),
          ...(r.handled_at ? { handledAt: iso(r.handled_at) } : {}),
          createdAt: iso(r.created_at),
        }),
      ),
    );
  }

  async createReport(input: NewReportInput): Promise<Report> {
    const { sql } = this;
    const uuidOrNull = (v?: string) => (v && isUuid(v) ? v : null);
    const [{ id }] = await sql<{ id: string }[]>`
      insert into reports (category, work_id, creator_id, target_label, target_url, body, reporter_user_id, contact_email)
      values (${input.category}, ${uuidOrNull(input.workId)}, ${uuidOrNull(input.creatorId)}, ${input.targetLabel ?? null},
              ${input.targetUrl ?? null}, ${input.body}, ${uuidOrNull(input.reporterUserId)}, ${input.contactEmail ?? null})
      returning id
    `;
    const [r] = await this.reportSelect(sql, sql`r.id = ${id}`, sql`r.created_at`);
    return r;
  }

  async listReports(q: { status?: ReportStatus; page?: number; perPage?: number }): Promise<Paginated<Report>> {
    const { sql } = this;
    const status = q.status ?? "open";
    const [{ total }] = await sql<{ total: number }[]>`select count(*)::int as total from reports where status = ${status}::report_status`;
    const perPage = q.perPage ?? 30;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const items = await this.reportSelect(
      sql,
      sql`r.status = ${status}::report_status`,
      status === "open" ? sql`r.created_at` : sql`r.handled_at desc nulls last, r.created_at desc`,
      perPage,
      (page - 1) * perPage,
    );
    return { items, total, page, perPage, totalPages };
  }

  async countReportsByStatus() {
    const rows = await this.sql<{ status: ReportStatus; n: number }[]>`select status, count(*)::int as n from reports group by status`;
    const counts: Record<ReportStatus, number> = { open: 0, resolved: 0, dismissed: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  async updateReport(reportId: string, status: ReportStatus, actorUserId: string, adminNote?: string): Promise<Report> {
    const { sql } = this;
    if (!isUuid(reportId)) throw new NotFoundError("report");
    const rows = await sql`
      update reports
      set status = ${status}::report_status,
          admin_note = ${adminNote === undefined ? sql`admin_note` : sql`${adminNote || null}`},
          handled_by = ${status === "open" ? null : isUuid(actorUserId) ? actorUserId : null},
          handled_at = ${status === "open" ? null : sql`now()`}
      where id = ${reportId}
      returning id
    `;
    if (rows.length === 0) throw new NotFoundError("report");
    const [r] = await this.reportSelect(sql, sql`r.id = ${reportId}`, sql`r.created_at`);
    return r;
  }

  // ---- 自動処理の記録 ----

  async listSystemEvents(opts: { limit?: number; since?: string } = {}): Promise<SystemEvent[]> {
    const { sql } = this;
    const limit = opts.limit ?? 50;
    const rows = await sql<{
      id: string;
      kind: SystemEventKind;
      status: SystemEvent["status"];
      source: string | null;
      summary: Record<string, string | number>;
      message: string | null;
      created_at: Date;
    }[]>`
      select id, kind, status, source, summary, message, created_at from system_events
      ${opts.since ? sql`where created_at >= ${opts.since}::timestamptz` : sql``}
      order by created_at desc limit ${limit}
    `;
    const events: SystemEvent[] = rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      source: r.source,
      summary: r.summary ?? {},
      message: r.message,
      createdAt: iso(r.created_at),
    }));

    // pg_cron が関数を動かせなかった・関数がエラーで止まった実行。関数の中で書いた記録は取り消されるため、
    // pg_cron の実行履歴から読む。pg_cron のない DB（手元の検証用など）では読まない
    const [{ has_cron }] = await sql<{ has_cron: boolean }[]>`select to_regclass('cron.job_run_details') is not null as has_cron`;
    if (has_cron) {
      const failed = await sql<{ runid: string; jobname: string | null; return_message: string | null; start_time: Date }[]>`
        select d.runid::text as runid, j.jobname, d.return_message, d.start_time
        from cron.job_run_details d left join cron.job j on j.jobid = d.jobid
        where d.status = 'failed'
          ${opts.since ? sql`and d.start_time >= ${opts.since}::timestamptz` : sql``}
        order by d.start_time desc limit ${limit}
      `;
      const cronKinds: Record<string, SystemEventKind> = { "purge-deleted-content": "purge", "schedule-next-poll": "poll_schedule" };
      for (const f of failed) {
        const kind = f.jobname ? cronKinds[f.jobname] : undefined;
        if (!kind) continue;
        events.push({
          id: `cron-${f.runid}`,
          kind,
          status: "failure",
          source: "pg_cron",
          summary: {},
          message: f.return_message,
          createdAt: iso(f.start_time),
        });
      }
    }
    return events.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  async recordSystemEvent(e: {
    kind: SystemEventKind;
    status: "success" | "failure";
    source: SystemEventSource;
    summary?: Record<string, string | number>;
    message?: string;
  }): Promise<void> {
    await this.sql`
      select record_system_event(${e.kind}, ${e.status}, ${e.source}, ${this.sql.json(e.summary ?? {})}, ${e.message ?? null})
    `;
  }
}
