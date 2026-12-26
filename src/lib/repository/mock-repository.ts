import { monthKey } from "@/lib/billing";
import type {
  AdminComment,
  AdminCommentQuery,
  AdminNewsItem,
  IngestNewsItem,
  IngestResult,
  NewsFeed,
  NewsItem,
  NewsListItem,
  NewsQuery,
  NewsStatus,
  AdminWorkQuery,
  CategoryId,
  Comment,
  CommentModeration,
  CommentStatus,
  CreatorApplication,
  CreatorApplicationInput,
  CreatorApplicationStatus,
  CreatorPermission,
  CreatorWithStats,
  IssueEditInput,
  IssueWithStats,
  ModerationAction,
  NewPollCandidateInput,
  NewPollInput,
  PollCandidate,
  PollScheduleResult,
  NewWorkInput,
  Paginated,
  Poll,
  NewReportInput,
  Report,
  ReportStatus,
  SystemEvent,
  SystemEventKind,
  SystemEventSource,
  Work,
  WorkModeration,
  WorkQuery,
  WorkStatus,
  WorkType,
  WorkWithRelations,
} from "@/lib/types";
import {
  canChangeNewsStatus,
  NEWS_PURGE_AFTER_DAYS,
  COMMENT_STATUSES,
  COMMENT_TRANSITIONS,
  InvalidTransitionError,
  WORK_STATUSES,
  PURGE_AFTER_DAYS,
  WORK_TRANSITIONS,
} from "@/lib/moderation";
import { weekOverWeek } from "@/lib/attention";
import { citizenInterests, isPollOpen } from "@/lib/citizen-interest";
import { discussionCount, votesByIssue } from "@/lib/discussion";
import { matchIssue } from "@/lib/news-match";
import { addDays, jstDate, jstDayStart, POLL_DURATION_DAYS } from "@/lib/polls";
import * as data from "./mock-data";
import { CreatorApplicationError, IssueEditError, PollError, type Repository } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const periodMs = { "24h": DAY, "1w": 7 * DAY, "1m": 30 * DAY, "1y": 365 * DAY } as const;

type StoredComment = Comment & { status: CommentStatus; deletedAt?: string };

type StoredNews = Omit<AdminNewsItem, "relatedWorkIds" | "issueTitle" | "feedName"> & { feedId: string | null };

/** 取得元の初期値（DB 版はマイグレーション 20261216000000_news.sql で入れる） */
const DEFAULT_FEEDS: [string, string][] = [
  ["NHK 政治", "cat4"],
  ["NHK 経済", "cat5"],
  ["NHK 社会", "cat1"],
  ["NHK 国際", "cat6"],
  ["NHK 科学・文化", "cat3"],
];

function paginate<T>(list: T[], page = 1, perPage = 20) {
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const p = Math.min(Math.max(1, page), totalPages);
  return { items: list.slice((p - 1) * perPage, p * perPage), total: list.length, page: p, perPage, totalPages };
}

/** インメモリ実装。サーバー再起動で投票などの変更は失われる。 */
export class MockRepository implements Repository {
  private polls: Poll[] = structuredClone(data.polls);
  private pollVotes = new Map<string, string>(); // `${pollId}:${userId}` -> optionId
  private likes = new Set<string>(); // `${userId}:${workId}`（現在いいね中）
  /** 一度でもいいねした組み合わせ。累計はこれで数え、取り消しても消さない */
  private everLiked = new Set<string>();
  /** 累計の初期値：開設以来のいいね（サンプルでは作品の初期いいね数の合計とみなす） */
  private cumulativeLikes = data.works.reduce((sum, w) => sum + w.likes, 0);
  private follows = new Set<string>(); // `${userId}:${creatorId}`
  private comments: StoredComment[] = data.comments.map((c) => ({ ...c, status: "visible" as const }));
  private moderationLog: ModerationAction[] = [];
  private applications: CreatorApplication[] = [];
  private pollCandidates: PollCandidate[] = [];
  private reports: (Report & { reporterUserId?: string; handledBy?: string })[] = [];
  /** 自動処理の記録（DB 版の system_events） */
  private systemEvents: SystemEvent[] = [];
  /** 起動してから数えた社会問題の閲覧数（サンプルの日次データとは別に足す） */
  private issueViews = new Map<string, number>();
  private news: StoredNews[] = data.news.map((n) => ({
    id: n.id,
    title: n.title,
    publishedAt: n.publishedAt,
    issueId: n.issueId,
    status: "approved" as const,
    feedId: null,
    matchedKeywords: [],
    fetchedAt: n.publishedAt,
  }));
  private feeds: NewsFeed[] = DEFAULT_FEEDS.map(([name, cat], i) => ({
    id: `feed-${i + 1}`,
    name,
    publisher: "NHK",
    url: `https://news.web.nhk/n-data/conf/na/rss/${cat}.xml`,
    active: true,
    lastFetchedAt: null,
    lastResult: null,
  }));

  constructor() {
    // サンプルの削除済みの作品は、起動した時点で削除したものとして扱う
    const now = new Date().toISOString();
    for (const w of data.works) if (w.status === "deleted" && !w.deletedAt) w.deletedAt = now;
  }

  /** DB 版の purge_deleted_content() と同じく、削除から30日たったものを消す（運営画面を開いたときに行う） */
  private purgeExpired() {
    const limit = Date.now() - PURGE_AFTER_DAYS * DAY;
    const expired = (d?: string) => !!d && new Date(d).getTime() < limit;
    let works = 0;
    for (let i = data.works.length - 1; i >= 0; i--) {
      const w = data.works[i];
      if (w.status === "deleted" && expired(w.deletedAt)) {
        this.comments = this.comments.filter((c) => c.workId !== w.id);
        for (const s of this.submissions) if (s.workId === w.id) s.workId = null;
        data.works.splice(i, 1);
        works += 1;
      }
    }
    // 削除済みのニュース（削除から2週間）
    const newsBefore = this.news.length;
    const newsLimit = Date.now() - NEWS_PURGE_AFTER_DAYS * DAY;
    this.news = this.news.filter((n) => !(n.status === "deleted" && n.deletedAt && new Date(n.deletedAt).getTime() < newsLimit));
    const news = newsBefore - this.news.length;
    const before = this.comments.length;
    this.comments = this.comments.filter((c) => !(c.status === "deleted" && expired(c.deletedAt)));
    // モック版は一覧を開くたびに消すので、消したものがあったときだけ記録する（DB 版は毎日の実行ごとに記録）
    const comments = before - this.comments.length;
    if (works > 0 || comments > 0 || news > 0) {
      this.pushEvent({ kind: "purge", status: "success", source: "manual", summary: { works, comments, sources: 0, news } });
    }
  }
  private submissions = [...data.submissions];
  /** 支払い済み `${creatorId}:${month}:${ruleId}`。決済が未実装のため常に空 */
  private payments = new Set<string>();
  private seq = 0;

  private nextId(prefix: string) {
    this.seq += 1;
    return `${prefix}-${Date.now().toString(36)}-${this.seq}`;
  }

  private work(id: string): Work {
    const w = data.works.find((x) => x.id === id);
    if (!w) throw new Error("work not found");
    return w;
  }

  /** いいね・コメントは公開中の作品にだけできる */
  private publishedWork(id: string): Work {
    const w = this.work(id);
    if (w.status !== "published") throw new Error("work not found");
    return w;
  }

  private published() {
    return data.works.filter((w) => w.status === "published");
  }

  private log(entry: Omit<ModerationAction, "id" | "createdAt" | "actorName"> & { actorUserId: string }) {
    const { actorUserId, ...rest } = entry;
    this.moderationLog.unshift({
      ...rest,
      id: this.nextId("ma"),
      actorName: data.users.find((u) => u.id === actorUserId)?.name ?? null,
      createdAt: new Date().toISOString(),
    });
  }

  private creator(id: string) {
    const c = data.creators.find((x) => x.id === id);
    if (!c) throw new Error("creator not found");
    return c;
  }

  private withStats(issueId: string): IssueWithStats {
    const issue = data.issues.find((i) => i.id === issueId)!;
    return {
      ...issue,
      workCount: this.published().filter((w) => w.issueId === issue.id).length,
      totalViews: issue.metrics.views.reduce((a, b) => a + b, 0) + (this.issueViews.get(issue.id) ?? 0),
      // 関連作品のコメント数＋結び付いた選択肢への投票数（lib/discussion.ts）
      discussionCount: discussionCount(
        this.published()
          .filter((w) => w.issueId === issue.id)
          .reduce((sum, w) => sum + w.comments, 0),
        votesByIssue(this.polls).get(issue.id) ?? 0,
      ),
      attention30d: Math.round(issue.attentionSeries.reduce((a, b) => a + b, 0)),
      weekChange: weekOverWeek(issue.attentionSeries).change,
      citizenInterests: citizenInterests(this.polls)
        .filter((c) => c.issueId === issue.id)
        .sort((a, b) => b.endsAt.localeCompare(a.endsAt)),
    };
  }

  private withRelations(work: Work): WorkWithRelations {
    return {
      ...work,
      issue: data.issues.find((i) => i.id === work.issueId)!,
      creator: data.creators.find((c) => c.id === work.creatorId)!,
    };
  }

  /** 種別・カテゴリ以外の条件で絞り込む（ファセット計算でも再利用） */
  private filterBase(q: WorkQuery, now = Date.now()): Work[] {
    return this.published().filter((w) => {
      const issue = data.issues.find((i) => i.id === w.issueId)!;
      if (q.q) {
        const needle = q.q.toLowerCase();
        const hay = [w.title, w.description, issue.title, issue.summary].join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (q.issueId && w.issueId !== q.issueId) return false;
      if (q.creatorId && w.creatorId !== q.creatorId) return false;
      if (q.period && q.period !== "all") {
        if (now - new Date(w.publishedAt).getTime() > periodMs[q.period]) return false;
      }
      if (q.sourcedOnly && w.sources.length === 0) return false;
      if (q.excludeAi && w.aiGenerated) return false;
      if (q.editorsPickOnly && !w.editorsPick) return false;
      return true;
    });
  }

  private issueCategory(w: Work): CategoryId {
    return data.issues.find((i) => i.id === w.issueId)!.categoryId;
  }

  async listCategories() {
    return data.categories;
  }

  async listIssues(opts: Parameters<Repository["listIssues"]>[0] = {}) {
    let list = data.issues.map((i) => this.withStats(i.id));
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
    const issue = data.issues.find((i) => i.slug === slug);
    return issue ? this.withStats(issue.id) : null;
  }

  async countIssues() {
    return data.issues.length;
  }

  async updateIssue(issueId: string, input: IssueEditInput, expectedUpdatedAt: string) {
    const issue = data.issues.find((i) => i.id === issueId);
    if (!issue) throw new IssueEditError("not_found");
    if (issue.updatedAt !== expectedUpdatedAt) throw new IssueEditError("stale");
    Object.assign(issue, structuredClone(input), { updatedAt: new Date().toISOString() });
  }

  async searchWorks(q: WorkQuery): Promise<Paginated<WorkWithRelations>> {
    let list = this.filterBase(q);
    if (q.types?.length) list = list.filter((w) => q.types!.includes(w.type));
    if (q.categories?.length) list = list.filter((w) => q.categories!.includes(this.issueCategory(w)));

    const sort = q.sort ?? "popular";
    list = [...list].sort((a, b) => {
      // 同じ数のときは新しい順（DB 版と同じ並べ方）
      if (sort === "newest") return b.publishedAt.localeCompare(a.publishedAt);
      if (sort === "comments") return b.comments - a.comments || b.publishedAt.localeCompare(a.publishedAt);
      return b.likes - a.likes || b.publishedAt.localeCompare(a.publishedAt);
    });

    const perPage = q.perPage ?? 8;
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));
    const page = Math.min(Math.max(1, q.page ?? 1), totalPages);
    const items = list.slice((page - 1) * perPage, page * perPage).map((w) => this.withRelations(w));
    return { items, total: list.length, page, perPage, totalPages };
  }

  async getWork(id: string, opts: { includeUnpublished?: boolean } = {}) {
    const work = data.works.find((w) => w.id === id && (opts.includeUnpublished || w.status === "published"));
    return work ? this.withRelations(work) : null;
  }

  async countWorks() {
    return this.published().length;
  }

  async workFacets(q: WorkQuery) {
    const base = this.filterBase(q);
    const types = Object.fromEntries(
      (["one-panel", "four-panel", "illustration", "column", "video"] as WorkType[]).map((t) => [
        t,
        base.filter(
          (w) => w.type === t && (!q.categories?.length || q.categories.includes(this.issueCategory(w))),
        ).length,
      ]),
    ) as Record<WorkType, number>;
    const categories = Object.fromEntries(
      data.categories.map((c) => [
        c.id,
        base.filter(
          (w) => this.issueCategory(w) === c.id && (!q.types?.length || q.types.includes(w.type)),
        ).length,
      ]),
    ) as Record<CategoryId, number>;
    return { types, categories };
  }

  async listCreators(opts: { limit?: number } = {}): Promise<CreatorWithStats[]> {
    const list = data.creators
      .map((c) => this.creatorStats(c.id)!)
      .sort((a, b) => b.followers - a.followers);
    return opts.limit ? list.slice(0, opts.limit) : list;
  }

  private creatorStats(id: string): CreatorWithStats | null {
    const c = data.creators.find((x) => x.id === id);
    if (!c) return null;
    const ws = this.published().filter((w) => w.creatorId === id);
    return { ...c, workCount: ws.length, totalLikes: ws.reduce((a, w) => a + w.likes, 0) };
  }

  async getCreator(id: string) {
    return this.creatorStats(id);
  }

  /** ニュースの関連作品は、その社会問題の公開中の作品 */
  private toNewsItem(n: StoredNews): NewsItem {
    return {
      id: n.id,
      title: n.title,
      publishedAt: n.publishedAt,
      issueId: n.issueId,
      url: n.url,
      publisher: n.publisher,
      relatedWorkIds: this.published()
        .filter((w) => w.issueId === n.issueId)
        .map((w) => w.id),
    };
  }

  private approvedNews() {
    return this.news.filter((n) => n.status === "approved").sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  async listNews(limit = 3) {
    return this.approvedNews()
      .slice(0, limit)
      .map((n) => this.toNewsItem(n));
  }

  async listNewsPage(q: NewsQuery) {
    const needle = q.q?.toLowerCase();
    const list: NewsListItem[] = this.approvedNews().flatMap((n) => {
      const issue = data.issues.find((i) => i.id === n.issueId);
      if (!issue) return [];
      if (q.categoryId && issue.categoryId !== q.categoryId) return [];
      if (q.issueId && n.issueId !== q.issueId) return [];
      if (needle && !n.title.toLowerCase().includes(needle)) return [];
      return [{ ...this.toNewsItem(n), issueTitle: issue.title, issueSlug: issue.slug, categoryId: issue.categoryId }];
    });
    return paginate(list, q.page, q.perPage ?? 20);
  }

  async listNewsForIssue(issueId: string, limit = 5) {
    return this.approvedNews()
      .filter((n) => n.issueId === issueId)
      .slice(0, limit)
      .map((n) => this.toNewsItem(n));
  }

  async getActivePoll() {
    return this.polls.find((p) => isPollOpen(p)) ?? null;
  }

  async createPoll(input: NewPollInput) {
    const overlap = this.polls.some((p) => p.startsAt < input.endsAt && input.startsAt < p.endsAt);
    if (overlap) throw new PollError("overlap");
    const id = this.nextId("p");
    const poll: Poll = {
      id,
      title: input.title,
      question: input.question,
      startsAt: new Date(input.startsAt).toISOString(),
      endsAt: new Date(input.endsAt).toISOString(),
      options: [
        ...input.options.map((o, i) => ({ id: `${id}-o${i + 1}`, label: o.label, votes: 0, issueIds: o.issueIds })),
        ...(input.includeOther ? [{ id: `${id}-other`, label: "その他", votes: 0, issueIds: [], isOther: true }] : []),
      ],
    };
    this.polls.push(poll);
    return poll;
  }

  async deletePoll(pollId: string) {
    const i = this.polls.findIndex((p) => p.id === pollId);
    if (i < 0) throw new PollError("not_found");
    if (new Date(this.polls[i].startsAt).getTime() <= Date.now()) throw new PollError("started");
    this.polls.splice(i, 1);
  }

  // ---- 議論テーマの候補と毎日の自動準備 ----

  async listPollCandidates(opts: { used?: boolean; limit?: number } = {}) {
    const list = opts.used
      ? this.pollCandidates.filter((c) => c.usedAt).sort((a, b) => b.usedAt!.localeCompare(a.usedAt!))
      : this.pollCandidates.filter((c) => !c.usedAt).sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
    return list.slice(0, opts.limit ?? 100);
  }

  async addPollCandidate(input: NewPollCandidateInput) {
    const unused = this.pollCandidates.filter((c) => !c.usedAt);
    const c: PollCandidate = {
      ...input,
      id: this.nextId("pc"),
      sortOrder: unused.reduce((m, x) => Math.max(m, x.sortOrder), 0) + 1,
      createdAt: new Date().toISOString(),
    };
    this.pollCandidates.push(c);
    return c;
  }

  async deletePollCandidate(candidateId: string) {
    const i = this.pollCandidates.findIndex((c) => c.id === candidateId && !c.usedAt);
    if (i < 0) throw new PollError("not_found");
    this.pollCandidates.splice(i, 1);
  }

  async movePollCandidate(candidateId: string, direction: "up" | "down") {
    const list = await this.listPollCandidates({ limit: 10_000 });
    const i = list.findIndex((c) => c.id === candidateId);
    if (i < 0) throw new PollError("not_found");
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((c, k) => (c.sortOrder = k + 1));
  }

  async schedulePoll(source: SystemEventSource): Promise<PollScheduleResult> {
    const tomorrow = addDays(jstDate(), 1);
    const tStart = jstDayStart(tomorrow);
    const tEnd = jstDayStart(addDays(tomorrow, 1));
    const log = (summary: Record<string, string | number>, status: "success" | "failure" = "success", message?: string) =>
      this.pushEvent({ kind: "poll_schedule", status, source, summary: { date: tomorrow, ...summary }, message });

    const existing = this.polls.find((p) => p.startsAt < tEnd && tStart < p.endsAt);
    if (existing) {
      log({ action: "exists", question: existing.question });
      return "exists";
    }
    const [cand] = await this.listPollCandidates({ limit: 1 });
    if (cand) {
      // 候補から作るテーマは、明日から3週間
      const poll = await this.createPoll({ ...cand, startsAt: tStart, endsAt: jstDayStart(addDays(tomorrow, POLL_DURATION_DAYS)) });
      cand.usedAt = new Date().toISOString();
      cand.usedPollId = poll.id;
      log({ action: "created", until: addDays(tomorrow, POLL_DURATION_DAYS - 1), question: cand.question, remaining: (await this.listPollCandidates()).length });
      return "created";
    }
    const now = Date.now();
    const open = this.polls
      .filter((p) => new Date(p.startsAt).getTime() <= now && now < new Date(p.endsAt).getTime())
      .sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
    if (open) {
      open.endsAt = tEnd;
      log({ action: "extended", question: open.question });
      return "extended";
    }
    log({ action: "none" }, "failure", "候補がなく、延ばせる受付中のテーマもないため、翌日のテーマを用意できませんでした");
    return "none";
  }

  async listPolls() {
    return [...this.polls].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  }

  async vote(pollId: string, optionId: string, userId: string) {
    const poll = this.polls.find((p) => p.id === pollId);
    if (!poll) throw new Error("poll not found");
    if (!isPollOpen(poll)) throw new Error("poll closed");
    const option = poll.options.find((o) => o.id === optionId);
    if (!option) throw new Error("option not found");
    const key = `${pollId}:${userId}`;
    if (this.pollVotes.has(key)) throw new Error("already voted");
    this.pollVotes.set(key, optionId);
    option.votes += 1;
    return poll;
  }

  async getUserVote(pollId: string, userId: string) {
    return this.pollVotes.get(`${pollId}:${userId}`) ?? null;
  }

  async getCurrentFeature() {
    return data.feature;
  }

  // ---- ユーザー ----

  async getUser(id: string) {
    return data.users.find((u) => u.id === id) ?? null;
  }

  async listDemoUsers() {
    return data.users;
  }

  // ---- いいね・コメント・フォロー ----

  async toggleLike(userId: string, workId: string) {
    const w = this.publishedWork(workId);
    const key = `${userId}:${workId}`;
    const liked = !this.likes.has(key);
    if (liked) this.likes.add(key);
    else this.likes.delete(key);
    w.likes = Math.max(0, w.likes + (liked ? 1 : -1));
    if (liked && !this.everLiked.has(key)) {
      this.everLiked.add(key);
      this.cumulativeLikes += 1;
    }
    return { liked, likes: w.likes };
  }

  async getCumulativeLikes() {
    return this.cumulativeLikes;
  }

  async hasLiked(userId: string, workId: string) {
    return this.likes.has(`${userId}:${workId}`);
  }

  async listComments(workId: string) {
    return this.comments
      .filter((c) => c.workId === workId && c.status === "visible")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ status: _status, ...c }) => c);
  }

  async addComment(userId: string, workId: string, body: string) {
    const w = this.publishedWork(workId);
    const user = data.users.find((u) => u.id === userId);
    if (!user) throw new Error("user not found");
    const comment: StoredComment = {
      id: this.nextId("cm"),
      workId,
      userId,
      authorName: user.name,
      body,
      createdAt: new Date().toISOString(),
      status: "visible",
    };
    this.comments.push(comment);
    w.comments += 1;
    const { status: _status, ...rest } = comment;
    return rest;
  }

  async toggleFollow(userId: string, creatorId: string) {
    const c = this.creator(creatorId);
    const key = `${userId}:${creatorId}`;
    const following = !this.follows.has(key);
    if (following) this.follows.add(key);
    else this.follows.delete(key);
    c.followers = Math.max(0, c.followers + (following ? 1 : -1));
    return { following, followers: c.followers };
  }

  async listFollowing(userId: string) {
    return [...this.follows].filter((k) => k.startsWith(`${userId}:`)).map((k) => k.slice(userId.length + 1));
  }

  // ---- 投稿・課金・作成権限 ----

  async countSubmissions(creatorId: string, month: string) {
    const counts: Record<WorkType, number> = { "one-panel": 0, "four-panel": 0, illustration: 0, column: 0, video: 0 };
    for (const s of this.submissions) {
      if (s.creatorId === creatorId && monthKey(s.submittedAt) === month) counts[s.type] += 1;
    }
    return counts;
  }

  async listPaidBillingRules(creatorId: string, month: string) {
    const prefix = `${creatorId}:${month}:`;
    return [...this.payments].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }

  async createWork(creatorId: string, input: NewWorkInput) {
    this.creator(creatorId);
    const now = new Date().toISOString();
    const work: Work = {
      id: this.nextId("w"),
      title: input.title,
      type: input.type,
      description: input.description,
      issueId: input.issueId,
      creatorId,
      imageUrl: null,
      publishedAt: now,
      likes: 0,
      comments: 0,
      sources: input.sourceUrls.map((url) => ({ title: url, publisher: "投稿者による出典", url, publishedAt: now })),
      aiGenerated: input.aiGenerated,
      editorsPick: false,
      status: "pending",
      views: 0,
    };
    data.works.push(work);
    this.submissions.push({ id: this.nextId("s"), creatorId, workId: work.id, type: work.type, submittedAt: now });
    return work;
  }

  async recordView(kind: "work" | "issue", id: string) {
    if (kind === "work") {
      const w = data.works.find((x) => x.id === id && x.status === "published");
      if (!w) return false;
      w.views += 1;
      this.issueViews.set(w.issueId, (this.issueViews.get(w.issueId) ?? 0) + 1);
      return true;
    }
    if (!data.issues.some((i) => i.id === id)) return false;
    this.issueViews.set(id, (this.issueViews.get(id) ?? 0) + 1);
    return true;
  }

  async listCreatorWorks(creatorId: string) {
    return data.works
      .filter((w) => w.creatorId === creatorId && w.status !== "deleted")
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  // ---- クリエイター登録の申請 ----

  async getLatestCreatorApplication(userId: string) {
    return this.applications.filter((a) => a.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }

  async applyCreator(userId: string, input: CreatorApplicationInput) {
    const user = data.users.find((u) => u.id === userId);
    if (!user) throw new Error("user not found");
    if (user.role !== "member") throw new CreatorApplicationError("not_member");
    if (this.applications.some((a) => a.userId === userId && a.status === "pending")) {
      throw new CreatorApplicationError("pending_exists");
    }
    const app: CreatorApplication = {
      id: this.nextId("app"),
      userId,
      userName: user.name,
      ...input,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.applications.push(app);
    return app;
  }

  async listCreatorApplications(q: { status?: CreatorApplicationStatus; page?: number; perPage?: number }) {
    const status = q.status ?? "pending";
    const list = this.applications
      .filter((a) => a.status === status)
      .sort((a, b) =>
        status === "pending" ? a.createdAt.localeCompare(b.createdAt) : (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""),
      );
    return paginate(list, q.page, q.perPage ?? 30);
  }

  async countCreatorApplications() {
    const counts: Record<CreatorApplicationStatus, number> = { pending: 0, approved: 0, rejected: 0 };
    for (const a of this.applications) counts[a.status] += 1;
    return counts;
  }

  async reviewCreatorApplication(applicationId: string, decision: "approve" | "reject", _actorUserId: string, note?: string) {
    const app = this.applications.find((a) => a.id === applicationId);
    if (!app) throw new Error("application not found");
    if (app.status !== "pending") throw new CreatorApplicationError("not_pending");
    if (decision === "approve") {
      const user = data.users.find((u) => u.id === app.userId);
      if (!user || user.role !== "member") throw new CreatorApplicationError("not_member");
      const creatorId = this.nextId("c");
      data.creators.push({
        id: creatorId,
        name: app.name,
        initial: app.initial,
        bio: app.bio,
        followers: 0,
        permission: { verifiedAt: new Date().toISOString(), reviewRequested: false, suspended: false },
      });
      user.role = "creator";
      user.creatorId = creatorId;
    }
    app.status = decision === "approve" ? "approved" : "rejected";
    app.reviewNote = decision === "reject" ? note : undefined;
    app.reviewedAt = new Date().toISOString();
    return app;
  }

  async reconfirmPermission(creatorId: string): Promise<CreatorPermission> {
    const c = this.creator(creatorId);
    if (c.permission.suspended) throw new Error("suspended");
    c.permission = { ...c.permission, verifiedAt: new Date().toISOString(), reviewRequested: false, note: undefined };
    return c.permission;
  }

  async updatePermission(creatorId: string, patch: Partial<Pick<CreatorPermission, "reviewRequested" | "suspended" | "note">>) {
    const c = this.creator(creatorId);
    c.permission = { ...c.permission, ...patch };
    return c.permission;
  }
  // ---- 運営による作品・コメントの管理 ----

  async listWorksForAdmin(q: AdminWorkQuery) {
    this.purgeExpired();
    const status = q.status ?? "pending";
    const needle = q.q?.toLowerCase();
    const list = data.works
      .filter((w) => w.status === status)
      .filter((w) => !needle || `${w.title} ${w.description}`.toLowerCase().includes(needle))
      .sort((a, b) =>
        status === "pending" ? a.publishedAt.localeCompare(b.publishedAt) : b.publishedAt.localeCompare(a.publishedAt),
      );
    const page = paginate(list, q.page, q.perPage);
    return { ...page, items: page.items.map((w) => this.withRelations(w)) };
  }

  async countWorksByStatus() {
    this.purgeExpired();
    const counts = Object.fromEntries(WORK_STATUSES.map((s) => [s, 0])) as Record<WorkStatus, number>;
    for (const w of data.works) counts[w.status] += 1;
    return counts;
  }

  async moderateWork(workId: string, action: WorkModeration, actorUserId: string, reason?: string) {
    const w = this.work(workId);
    const t = WORK_TRANSITIONS[action];
    if (!t.from.includes(w.status)) throw new InvalidTransitionError(w.status, action);
    const from = w.status;
    w.status = t.to;
    if (action === "approve" && from === "pending") w.publishedAt = new Date().toISOString();
    w.moderationNote = t.to === "published" ? undefined : reason || w.moderationNote;
    w.deletedAt = t.to === "deleted" ? new Date().toISOString() : undefined;
    this.log({ targetType: "work", targetId: w.id, targetLabel: w.title, action, fromStatus: from, toStatus: t.to, reason: reason ?? null, actorUserId });
    return w;
  }

  async setEditorsPick(workId: string, pick: boolean, actorUserId: string) {
    const w = this.work(workId);
    if (w.editorsPick !== pick) {
      w.editorsPick = pick;
      this.log({ targetType: "work", targetId: w.id, targetLabel: w.title, action: pick ? "pick" : "unpick", fromStatus: null, toStatus: null, reason: null, actorUserId });
    }
    return w;
  }

  private toAdminComment(c: StoredComment): AdminComment {
    return { ...c, workTitle: data.works.find((w) => w.id === c.workId)?.title ?? "" };
  }

  async listCommentsForAdmin(q: AdminCommentQuery) {
    const status = q.status ?? "visible";
    const needle = q.q?.toLowerCase();
    const list = this.comments
      .filter((c) => c.status === status)
      .filter((c) => !needle || `${c.body} ${c.authorName}`.toLowerCase().includes(needle))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const page = paginate(list, q.page, q.perPage);
    return { ...page, items: page.items.map((c) => this.toAdminComment(c)) };
  }

  async countCommentsByStatus() {
    const counts = Object.fromEntries(COMMENT_STATUSES.map((s) => [s, 0])) as Record<CommentStatus, number>;
    for (const c of this.comments) counts[c.status] += 1;
    return counts;
  }

  async moderateComment(commentId: string, action: CommentModeration, actorUserId: string, reason?: string) {
    const c = this.comments.find((x) => x.id === commentId);
    if (!c) throw new Error("comment not found");
    const t = COMMENT_TRANSITIONS[action];
    if (!t.from.includes(c.status)) throw new InvalidTransitionError(c.status, action);
    const from = c.status;
    c.status = t.to;
    c.deletedAt = t.to === "deleted" ? new Date().toISOString() : undefined;
    // 作品のコメント数は表示中のものだけを数える（DB 版はトリガーで同じことをする）
    const w = data.works.find((x) => x.id === c.workId);
    if (w && from === "visible") w.comments = Math.max(0, w.comments - 1);
    if (w && t.to === "visible") w.comments += 1;
    this.log({ targetType: "comment", targetId: c.id, targetLabel: c.body.slice(0, 40), action, fromStatus: from, toStatus: t.to, reason: reason ?? null, actorUserId });
    return this.toAdminComment(c);
  }

  async listModerationActions(opts: { limit?: number; targetId?: string; since?: string } = {}) {
    return this.moderationLog
      .filter((a) => !opts.targetId || a.targetId === opts.targetId)
      .filter((a) => !opts.since || a.createdAt >= opts.since)
      .slice(0, opts.limit ?? 50);
  }

  // ---- ニュースの取り込みと運営の確認 ----

  private toAdminNews(n: StoredNews): AdminNewsItem {
    return {
      ...n,
      ...this.toNewsItem(n),
      issueTitle: data.issues.find((i) => i.id === n.issueId)?.title ?? "",
      feedName: this.feeds.find((f) => f.id === n.feedId)?.name ?? null,
    };
  }

  async listNewsForAdmin(q: { status?: NewsStatus; page?: number; perPage?: number }) {
    this.purgeExpired();
    const status = q.status ?? "pending";
    const list = this.news.filter((n) => n.status === status).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const page = paginate(list, q.page, q.perPage);
    return { ...page, items: page.items.map((n) => this.toAdminNews(n)) };
  }

  async listTimelineNews(issueId: string, limit: number) {
    return this.news
      .filter((n) => n.issueId === issueId && (n.status === "approved" || n.status === "pending"))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit)
      .map((n) => this.toAdminNews(n));
  }

  async countNewsByStatus() {
    this.purgeExpired();
    const counts: Record<NewsStatus, number> = { pending: 0, approved: 0, rejected: 0, deleted: 0 };
    for (const n of this.news) counts[n.status] += 1;
    return counts;
  }

  async reviewNews(newsId: string, status: NewsStatus, _actorUserId: string, issueId?: string) {
    const n = this.news.find((x) => x.id === newsId);
    if (!n) throw new Error("news not found");
    if (!canChangeNewsStatus(n.status, status)) throw new InvalidTransitionError(n.status, status);
    if (issueId) {
      if (!data.issues.some((i) => i.id === issueId)) throw new Error("issue not found");
      n.issueId = issueId;
    }
    if (status === "deleted" && n.status !== "deleted") n.deletedAt = new Date().toISOString();
    if (status !== "deleted") n.deletedAt = undefined;
    n.status = status;
    return this.toAdminNews(n);
  }

  async listNewsFeeds() {
    return [...this.feeds];
  }

  async addNewsFeed(feed: { name: string; publisher: string; url: string }) {
    if (this.feeds.some((f) => f.url === feed.url)) throw new Error("feed exists");
    const f: NewsFeed = { ...feed, id: this.nextId("feed"), active: true, lastFetchedAt: null, lastResult: null };
    this.feeds.push(f);
    return f;
  }

  async setNewsFeedActive(feedId: string, active: boolean) {
    const f = this.feeds.find((x) => x.id === feedId);
    if (!f) throw new Error("feed not found");
    f.active = active;
    return f;
  }

  async ingestNews(items: IngestNewsItem[], feedUrl?: string, source: SystemEventSource = "api"): Promise<IngestResult> {
    const feed = feedUrl ? this.feeds.find((f) => f.url === feedUrl) : undefined;
    const targets = data.issues.map((i) => ({ id: i.id, tags: i.tags, updatedAt: i.updatedAt }));
    const result: IngestResult = { inserted: 0, duplicates: 0, unmatched: 0, invalid: 0 };
    for (const it of items) {
      const title = it.title?.trim();
      const url = it.url?.trim();
      if (!title || !url || !/^https?:\/\//.test(url)) {
        result.invalid += 1;
        continue;
      }
      if (this.news.some((n) => n.url === url)) {
        result.duplicates += 1;
        continue;
      }
      const match = matchIssue(`${title} ${it.description ?? ""}`, targets);
      if (!match) {
        result.unmatched += 1;
        continue;
      }
      const now = new Date().toISOString();
      this.news.push({
        id: this.nextId("n"),
        title: title.slice(0, 300),
        url,
        publisher: it.publisher || feed?.publisher,
        publishedAt: it.publishedAt && !Number.isNaN(Date.parse(it.publishedAt)) ? new Date(it.publishedAt).toISOString() : now,
        issueId: match.issueId,
        status: "pending",
        feedId: feed?.id ?? null,
        matchedKeywords: match.keywords,
        fetchedAt: now,
      });
      result.inserted += 1;
    }
    if (feed) {
      feed.lastFetchedAt = new Date().toISOString();
      feed.lastResult = { ...result };
    }
    this.pushEvent({ kind: "news_ingest", status: "success", source, summary: { feed: feed?.name ?? feedUrl ?? "", ...result } });
    return result;
  }

  // ---- 訂正・削除依頼 ----

  private toReport(r: Report & { reporterUserId?: string; handledBy?: string }): Report {
    const { reporterUserId, handledBy, ...rest } = r;
    const work = rest.workId ? data.works.find((w) => w.id === rest.workId) : undefined;
    const creator = rest.creatorId ? data.creators.find((c) => c.id === rest.creatorId) : undefined;
    const reporter = reporterUserId ? data.users.find((u) => u.id === reporterUserId) : undefined;
    const handler = handledBy ? data.users.find((u) => u.id === handledBy) : undefined;
    return {
      ...rest,
      ...(work ? { workTitle: work.title } : {}),
      ...(creator ? { creatorName: creator.name } : {}),
      ...(reporter ? { reporterName: reporter.name } : {}),
      ...(handler ? { handlerName: handler.name } : {}),
    };
  }

  async createReport(input: NewReportInput) {
    const r = { ...input, id: this.nextId("rp"), status: "open" as const, createdAt: new Date().toISOString() };
    this.reports.push(r);
    return this.toReport(r);
  }

  async listReports(q: { status?: ReportStatus; page?: number; perPage?: number }) {
    const status = q.status ?? "open";
    const list = this.reports
      .filter((r) => r.status === status)
      .sort((a, b) =>
        status === "open" ? a.createdAt.localeCompare(b.createdAt) : (b.handledAt ?? "").localeCompare(a.handledAt ?? ""),
      );
    const page = paginate(list, q.page, q.perPage ?? 30);
    return { ...page, items: page.items.map((r) => this.toReport(r)) };
  }

  async countReportsByStatus() {
    const counts: Record<ReportStatus, number> = { open: 0, resolved: 0, dismissed: 0 };
    for (const r of this.reports) counts[r.status] += 1;
    return counts;
  }

  async updateReport(reportId: string, status: ReportStatus, actorUserId: string, adminNote?: string) {
    const r = this.reports.find((x) => x.id === reportId);
    if (!r) throw new Error("report not found");
    r.status = status;
    if (adminNote !== undefined) r.adminNote = adminNote || undefined;
    r.handledBy = status === "open" ? undefined : actorUserId;
    r.handledAt = status === "open" ? undefined : new Date().toISOString();
    return this.toReport(r);
  }

  // ---- 自動処理の記録 ----

  private pushEvent(e: { kind: SystemEventKind; status: "success" | "failure"; source: SystemEventSource; summary?: Record<string, string | number>; message?: string }) {
    this.systemEvents.push({
      id: this.nextId("ev"),
      kind: e.kind,
      status: e.status,
      source: e.source,
      summary: e.summary ?? {},
      message: e.message ?? null,
      createdAt: new Date().toISOString(),
    });
  }

  async listSystemEvents(opts: { limit?: number; since?: string } = {}) {
    return [...this.systemEvents].filter((e) => !opts.since || e.createdAt >= opts.since!).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, opts.limit ?? 50);
  }

  async recordSystemEvent(e: { kind: SystemEventKind; status: "success" | "failure"; source: SystemEventSource; summary?: Record<string, string | number>; message?: string }) {
    this.pushEvent(e);
  }
}
