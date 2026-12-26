import type {
  AdminComment,
  AdminCommentQuery,
  AdminNewsItem,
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
  Feature,
  IssueEditInput,
  IssueSort,
  IngestNewsItem,
  IngestResult,
  IssueWithStats,
  ModerationAction,
  NewPollCandidateInput,
  NewPollInput,
  PollCandidate,
  PollScheduleResult,
  NewWorkInput,
  NewsFeed,
  NewsItem,
  NewsListItem,
  NewsQuery,
  NewsStatus,
  Paginated,
  Poll,
  NewReportInput,
  Report,
  ReportStatus,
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

import type { RuleStatus } from "@/lib/billing";

/**
 * 投稿の保存時に、課金の上限判定で止まったときのエラー。
 * DB 版は「件数の判定と保存」をクリエイター単位のロックの中で行うため、
 * 画面側の事前チェックをすり抜けた同時投稿もここで止まる。
 */
export class PaymentRequiredError extends Error {
  constructor(readonly status: RuleStatus) {
    super("payment_required");
    this.name = "PaymentRequiredError";
  }
}

/** 社会問題の編集で、保存できないときのエラー。stale = 開いてから保存するまでに、ほかの運営が直していた */
export class IssueEditError extends Error {
  constructor(readonly code: "stale" | "not_found") {
    super(code);
    this.name = "IssueEditError";
  }
}

/** 議論テーマの作成・削除で、条件に合わないときのエラー */
export class PollError extends Error {
  constructor(readonly code: "overlap" | "started" | "not_found") {
    super(code);
    this.name = "PollError";
  }
}

/** クリエイター登録の申請で、状態が合わないときのエラー */
export class CreatorApplicationError extends Error {
  constructor(readonly code: "pending_exists" | "not_member" | "not_pending") {
    super(code);
    this.name = "CreatorApplicationError";
  }
}

/**
 * データアクセスの抽象インターフェース。
 * 実装はインメモリの MockRepository と、Supabase（PostgreSQL）の PostgresRepository。
 * どちらを使うかは ./index.ts の getRepository() が環境変数 DATA_SOURCE で切り替える。
 */
export interface Repository {
  listCategories(): Promise<Category[]>;

  listIssues(opts?: {
    sort?: IssueSort;
    categoryId?: CategoryId;
    q?: string;
    limit?: number;
  }): Promise<IssueWithStats[]>;
  getIssueBySlug(slug: string): Promise<IssueWithStats | null>;
  countIssues(): Promise<number>;
  /**
   * 運営が社会問題の内容を直す（権限判定・入力の確認は呼び出し側）。
   * expectedUpdatedAt（画面を開いたときの updatedAt）から変わっていたら IssueEditError("stale")
   */
  updateIssue(issueId: string, input: IssueEditInput, expectedUpdatedAt: string): Promise<void>;

  searchWorks(query: WorkQuery): Promise<Paginated<WorkWithRelations>>;
  /**
   * 既定では公開中の作品だけを返す。includeUnpublished を付けると、承認待ち・非公開・差し戻し・削除済みも返す
   * （投稿したクリエイター本人と運営の表示用。見せてよいかの判定は呼び出し側）
   */
  getWork(id: string, opts?: { includeUnpublished?: boolean }): Promise<WorkWithRelations | null>;
  countWorks(): Promise<number>;
  /** 検索条件を作品種別/カテゴリ以外で適用したときのファセット件数 */
  workFacets(query: WorkQuery): Promise<{
    types: Record<WorkType, number>;
    categories: Record<CategoryId, number>;
  }>;

  listCreators(opts?: { limit?: number }): Promise<CreatorWithStats[]>;
  getCreator(id: string): Promise<CreatorWithStats | null>;

  /** 表示を承認したニュース（新しい順）。関連作品は、その社会問題の公開中の作品 */
  listNews(limit?: number): Promise<NewsItem[]>;
  /** 社会問題に結び付いた、表示を承認したニュース（作品ページの「関連ニュース」。新しい順） */
  listNewsForIssue(issueId: string, limit?: number): Promise<NewsItem[]>;
  /** ニュースの一覧ページ。表示を承認したものを、カテゴリ・社会問題・見出しで絞り込む（新しい順） */
  listNewsPage(query: NewsQuery): Promise<Paginated<NewsListItem>>;
  /** 投票受付中のテーマ（なければ null） */
  getActivePoll(): Promise<Poll | null>;
  /** すべてのテーマ（新しい順）。締め切り済みの結果は「市民の関心」の判定に使う */
  listPolls(): Promise<Poll[]>;
  /** 1ユーザー1票。投票済み・受付期間外ならエラー */
  vote(pollId: string, optionId: string, userId: string): Promise<Poll>;
  getUserVote(pollId: string, userId: string): Promise<string | null>;
  /**
   * 運営が議論テーマを作る（権限判定は呼び出し側）。受付期間がほかのテーマと重なるときは PollError("overlap")
   */
  createPoll(input: NewPollInput, actorUserId: string): Promise<Poll>;
  /** まだ始まっていないテーマだけ消せる。始まっていたら PollError("started") */
  deletePoll(pollId: string): Promise<void>;
  /** 議論テーマの候補。未使用は使う順、使用済みは使った新しい順 */
  listPollCandidates(opts?: { used?: boolean; limit?: number }): Promise<PollCandidate[]>;
  /** 候補を最後に足す */
  addPollCandidate(input: NewPollCandidateInput, actorUserId: string): Promise<PollCandidate>;
  /** 未使用の候補だけ消せる */
  deletePollCandidate(candidateId: string): Promise<void>;
  /** 未使用の候補の順番を1つ上げる・下げる */
  movePollCandidate(candidateId: string, direction: "up" | "down"): Promise<void>;
  /**
   * 翌日のテーマを用意する（毎晩 23:30 の自動処理と同じ。DB 版は schedule_next_poll()）。
   * 翌日のテーマがなければ候補から作り、候補がなければ受付中のテーマを延ばす
   */
  schedulePoll(source: SystemEventSource): Promise<PollScheduleResult>;
  getCurrentFeature(): Promise<Feature | null>;

  // ---- ユーザー ----
  getUser(id: string): Promise<User | null>;
  listDemoUsers(): Promise<User[]>;

  // ---- いいね・コメント・フォロー（すべてログインユーザーのみ。権限判定は呼び出し側） ----
  toggleLike(userId: string, workId: string): Promise<{ liked: boolean; likes: number }>;
  /**
   * サイト全体のいいねの累計（稼働期間の判定に使う）。取り消し・作品削除では減らない。
   * 同じユーザーが同じ作品に付けたいいねは、付け直しても1回として数える。
   */
  getCumulativeLikes(): Promise<number>;
  hasLiked(userId: string, workId: string): Promise<boolean>;
  listComments(workId: string): Promise<Comment[]>;
  addComment(userId: string, workId: string, body: string): Promise<Comment>;
  toggleFollow(userId: string, creatorId: string): Promise<{ following: boolean; followers: number }>;
  listFollowing(userId: string): Promise<string[]>;

  // ---- 投稿・課金・作成権限 ----
  /** 指定した月（"YYYY-MM"、日本時間）の種別ごとの投稿数 */
  countSubmissions(creatorId: string, month: string): Promise<Record<WorkType, number>>;
  /** その月の料金を支払い済みの課金ルールID（lib/billing.ts の BillingRule.id） */
  listPaidBillingRules(creatorId: string, month: string): Promise<string[]>;
  /** 新しい作品は承認待ち（pending）で保存する。課金の件数判定もここで行う */
  createWork(creatorId: string, input: NewWorkInput): Promise<Work>;
  /** クリエイター本人の作品（削除済みを除くすべての状態。新しい順） */
  listCreatorWorks(creatorId: string): Promise<Work[]>;
  /** クリエイター本人による作成権限の再確認。確認日時を更新し、要求フラグを解除する */
  reconfirmPermission(creatorId: string): Promise<CreatorPermission>;
  /** 運営による操作 */
  updatePermission(
    creatorId: string,
    patch: Partial<Pick<CreatorPermission, "reviewRequested" | "suspended" | "note">>,
    actorUserId?: string,
  ): Promise<CreatorPermission>;

  // ---- クリエイター登録の申請（docs/access-and-billing.md 5章。権限判定は呼び出し側） ----
  /** 本人のいちばん新しい申請（なければ null） */
  getLatestCreatorApplication(userId: string): Promise<CreatorApplication | null>;
  /**
   * 申請する。一般ユーザー（member）だけ。審査中の申請がすでにあれば CreatorApplicationError("pending_exists")、
   * 一般ユーザーでなければ CreatorApplicationError("not_member")
   */
  applyCreator(userId: string, input: CreatorApplicationInput): Promise<CreatorApplication>;
  /** 状態ごとの申請。審査中は古い順（先に来たものから審査する）、それ以外は審査の新しい順 */
  listCreatorApplications(query: { status?: CreatorApplicationStatus; page?: number; perPage?: number }): Promise<Paginated<CreatorApplication>>;
  countCreatorApplications(): Promise<Record<CreatorApplicationStatus, number>>;
  /**
   * 承認すると、同じ処理の中でユーザーをクリエイターにし、作成権限（確認日は承認した日）を作る。
   * 却下には理由が必要。審査中でなければ CreatorApplicationError("not_pending")
   */
  reviewCreatorApplication(
    applicationId: string,
    decision: "approve" | "reject",
    actorUserId: string,
    note?: string,
  ): Promise<CreatorApplication>;

  // ---- 閲覧数（docs/trends.md 2章） ----
  /**
   * 作品・社会問題のページの閲覧を1回数える。公開中のものだけ数え、数えたら true。
   * 作品の閲覧は、その社会問題の閲覧数にも数える。読み込み直し・ボットの除外は呼び出し側（/api/views）
   */
  recordView(kind: "work" | "issue", id: string): Promise<boolean>;

  // ---- 運営による作品・コメントの管理（権限判定は呼び出し側。ルールは lib/moderation.ts） ----
  /** 状態ごとの作品一覧。承認待ちは古い順（先に来たものから審査する）、それ以外は新しい順 */
  listWorksForAdmin(query: AdminWorkQuery): Promise<Paginated<WorkWithRelations>>;
  countWorksByStatus(): Promise<Record<WorkStatus, number>>;
  /**
   * 作品の状態を変え、操作履歴を残す。状態に合わない操作は InvalidTransitionError。
   * 初めて承認したときに掲載日時（publishedAt）を承認した日時にする
   */
  moderateWork(workId: string, action: WorkModeration, actorUserId: string, reason?: string): Promise<Work>;
  setEditorsPick(workId: string, pick: boolean, actorUserId: string): Promise<Work>;
  listCommentsForAdmin(query: AdminCommentQuery): Promise<Paginated<AdminComment>>;
  countCommentsByStatus(): Promise<Record<CommentStatus, number>>;
  moderateComment(commentId: string, action: CommentModeration, actorUserId: string, reason?: string): Promise<AdminComment>;
  /** 運営の操作履歴（新しい順） */
  /** since（ISO 日時）を渡すと、それより後の記録だけ */
  listModerationActions(opts?: { limit?: number; targetId?: string; since?: string }): Promise<ModerationAction[]>;

  // ---- ニュースの取り込みと運営の確認（docs/news.md。権限判定は呼び出し側） ----
  /** 状態ごとのニュース（新しい順） */
  listNewsForAdmin(query: { status?: NewsStatus; page?: number; perPage?: number }): Promise<Paginated<AdminNewsItem>>;
  /** 社会問題に結び付いた、表示中と確認待ちのニュース（新しい順）。「経緯」の候補作りに使う */
  listTimelineNews(issueId: string, limit: number): Promise<AdminNewsItem[]>;
  countNewsByStatus(): Promise<Record<NewsStatus, number>>;
  /** 表示する・しない・確認待ちに戻す。issueId を渡すと、結び付ける社会問題も変える */
  reviewNews(newsId: string, status: NewsStatus, actorUserId: string, issueId?: string): Promise<AdminNewsItem>;
  listNewsFeeds(): Promise<NewsFeed[]>;
  addNewsFeed(feed: { name: string; publisher: string; url: string }): Promise<NewsFeed>;
  setNewsFeedActive(feedId: string, active: boolean): Promise<NewsFeed>;
  /**
   * ニュースを登録する（DB 版は ingest_news()）。社会問題のタグで結び付け、当てはまらないものと
   * すでにある URL は登録しない。登録したものは確認待ち
   */
  ingestNews(items: IngestNewsItem[], feedUrl?: string, source?: SystemEventSource): Promise<IngestResult>;

  // ---- 訂正・削除依頼（docs/moderation.md。権限判定は呼び出し側） ----
  createReport(input: NewReportInput): Promise<Report>;
  /** 状態ごとの依頼。未対応は古い順（先に来たものから対応する）、それ以外は対応の新しい順 */
  listReports(query: { status?: ReportStatus; page?: number; perPage?: number }): Promise<Paginated<Report>>;
  countReportsByStatus(): Promise<Record<ReportStatus, number>>;
  /** 対応済み・対応しない・未対応に戻す。メモ（運営だけが見る）を残せる */
  updateReport(reportId: string, status: ReportStatus, actorUserId: string, adminNote?: string): Promise<Report>;

  // ---- 自動処理の記録（運営画面の「最近の操作」） ----
  /**
   * 自動処理の記録（新しい順）。DB 版は system_events に加えて、pg_cron が失敗した実行（cron.job_run_details）も返す
   */
  listSystemEvents(opts?: { limit?: number; since?: string }): Promise<SystemEvent[]>;
  /** 関数の外で起きたこと（RSS が読めなかったなど）を記録する */
  recordSystemEvent(event: {
    kind: SystemEventKind;
    status: "success" | "failure";
    source: SystemEventSource;
    summary?: Record<string, string | number>;
    message?: string;
  }): Promise<void>;
}
