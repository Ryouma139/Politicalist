// ドメインモデル定義。DB実装が決まってもこの型をアプリ全体の共通語彙とする。

export type CategoryId =
  | "politics"
  | "economy"
  | "labor"
  | "social-security"
  | "education"
  | "environment"
  | "technology"
  | "international"
  | "media";

export interface Category {
  id: CategoryId;
  name: string;
}

export type TrendDirection = "surging" | "up" | "flat" | "down";

export interface Source {
  title: string;
  publisher: string;
  url: string;
  publishedAt: string; // ISO 8601
}

/** 注目度の元になる日次の生データ（直近30日、古い順）。定義は lib/attention.ts */
export interface DailyMetrics {
  views: number[];
  posts: number[];
  comments: number[];
  mentions: number[];
}

export interface KeyStat {
  label: string;
  value: string;
  note: string;
  /** Issue.sources の添字 */
  sourceIndex?: number;
}

export interface KeyPoint {
  title: string;
  body: string;
}

export interface TimelineEntry {
  date: string; // YYYY-MM or YYYY-MM-DD
  event: string;
}

export type Stance = "pro" | "con" | "neutral";

export interface Position {
  stance: Stance;
  holder: string; // 立場の主体（例：政府・与党）
  summary: string;
}

/** 問題ページの詳細コンテンツ（編集部が執筆） */
export interface IssueDetail {
  background: string[];
  keyStats: KeyStat[];
  keyPoints: KeyPoint[];
  timeline: TimelineEntry[];
  positions: Position[];
  relatedIssueIds: string[];
  tags: string[];
}

export interface Issue extends IssueDetail {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  categoryId: CategoryId;
  sources: Source[];
  metrics: DailyMetrics;
  /** metrics から算出した日次注目度スコア（lib/attention.ts） */
  attentionSeries: number[];
  /** 前週比から判定した傾向 */
  trend: TrendDirection;
  discussionCount: number;
  createdAt: string;
  updatedAt: string;
}

/** 運営が編集できる社会問題の内容（/admin/issues）。slug・注目度などは変えない */
export type IssueEditInput = IssueDetail & Pick<Issue, "title" | "summary" | "description" | "categoryId" | "sources">;

export type WorkType = "one-panel" | "four-panel" | "illustration" | "column" | "video";

/**
 * 作品の状態（docs/moderation.md）
 * - pending: 承認待ち。新しい投稿はすべてここから始まる。作品DBには出ない
 * - published: 公開中
 * - hidden: 運営が非公開にした
 * - rejected: 運営が差し戻した（理由を moderationNote でクリエイターに伝える）
 * - deleted: 削除（行は残す。投稿数の記録や履歴のため）
 */
export type WorkStatus = "pending" | "published" | "hidden" | "rejected" | "deleted";

export interface Work {
  id: string;
  title: string;
  type: WorkType;
  description: string;
  issueId: string;
  creatorId: string;
  imageUrl: string | null;
  publishedAt: string;
  likes: number;
  comments: number;
  /** 作品ページの閲覧数の累計（同じ人の短時間の読み込み直し・ボットは除く） */
  views: number;
  sources: Source[];
  aiGenerated: boolean;
  editorsPick: boolean;
  status: WorkStatus;
  /** 差し戻し・非公開の理由（クリエイター本人と運営にだけ表示する） */
  moderationNote?: string;
  /** 削除済みにした日時。ここから30日で完全に消える（lib/moderation.ts の PURGE_AFTER_DAYS） */
  deletedAt?: string;
}

/**
 * 作成権限。定期確認の判定は lib/creator-permission.ts。
 * - verifiedAt: クリエイターが最後に権限を確認（ガイドラインに再同意）した日時
 * - reviewRequested: 運営が「確認を要求」したフラグ。次の再確認で解除される
 * - suspended: 運営による停止。再確認では解除できない
 */
export interface CreatorPermission {
  verifiedAt: string;
  reviewRequested: boolean;
  suspended: boolean;
  note?: string;
}

export interface Creator {
  id: string;
  name: string;
  initial: string;
  bio: string;
  followers: number;
  permission: CreatorPermission;
}

// ---- 訂正・削除依頼（/corrections → 運営画面 /admin/reports。docs/moderation.md） ----

/** correction: 内容の誤り / rights: 権利侵害 / defamation: 誹謗中傷・差別 / other: その他 */
export type ReportCategory = "correction" | "rights" | "defamation" | "other";
/** open: 未対応 / resolved: 対応済み / dismissed: 対応しない */
export type ReportStatus = "open" | "resolved" | "dismissed";

export interface NewReportInput {
  category: ReportCategory;
  workId?: string;
  creatorId?: string;
  /** 依頼した時点の作品タイトル・クリエイター名 */
  targetLabel?: string;
  targetUrl?: string;
  body: string;
  reporterUserId?: string;
  contactEmail?: string;
}

export interface Report extends Omit<NewReportInput, "reporterUserId"> {
  id: string;
  /** 今の作品タイトル（作品が消えていれば undefined） */
  workTitle?: string;
  creatorName?: string;
  reporterName?: string;
  status: ReportStatus;
  adminNote?: string;
  handlerName?: string;
  handledAt?: string;
  createdAt: string;
}

// ---- 自動処理の記録（運営画面の「最近の操作」。docs/moderation.md） ----

/** purge: 削除済みの完全削除 / news_ingest: ニュースの取り込み / poll_schedule: 議論テーマの自動準備 */
export type SystemEventKind = "purge" | "news_ingest" | "poll_schedule";
/** 誰が動かしたか。pg_cron / github_actions / admin（運営画面）/ manual（手で実行）/ api */
export type SystemEventSource = "pg_cron" | "github_actions" | "admin" | "manual" | "api";

export interface SystemEvent {
  id: string;
  kind: SystemEventKind;
  status: "success" | "failure";
  source: string | null;
  /** 件数など。purge: works・comments・sources / news_ingest: feed・inserted・duplicates・unmatched・invalid */
  summary: Record<string, string | number>;
  message: string | null;
  createdAt: string;
}

// ---- クリエイター登録の申請（docs/access-and-billing.md 5章） ----

/** pending: 審査中 / approved: 承認（クリエイターになった） / rejected: 却下 */
export type CreatorApplicationStatus = "pending" | "approved" | "rejected";

export interface CreatorApplicationInput {
  name: string;
  /** アイコンに出す1文字 */
  initial: string;
  bio: string;
}

export interface CreatorApplication extends CreatorApplicationInput {
  id: string;
  userId: string;
  /** 申請したユーザーの表示名 */
  userName: string;
  /** 申請したユーザーのメールアドレス（運営画面だけで使う。モック版にはない） */
  email?: string;
  status: CreatorApplicationStatus;
  /** 却下の理由（申請した本人に表示する） */
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

// ---- ユーザー・認証 ----

/** member: 一般ユーザー / creator: 作品を投稿できる / admin: 運営 */
export type Role = "member" | "creator" | "admin";

export interface User {
  id: string;
  name: string;
  role: Role;
  /** role が creator のとき、対応するクリエイター */
  creatorId?: string;
  /** デモログイン画面での説明 */
  demoNote?: string;
}

export type CommentStatus = "visible" | "hidden" | "deleted";

export interface Comment {
  id: string;
  workId: string;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

// ---- 運営の操作（docs/moderation.md） ----

/** 作品への操作。状態の移り変わりは lib/moderation.ts の WORK_TRANSITIONS */
export type WorkModeration = "approve" | "reject" | "hide" | "restore" | "delete";
export type CommentModeration = "hide" | "restore" | "delete";

/** 運営画面のコメント一覧（非表示・削除済みも含む） */
export interface AdminComment extends Comment {
  status: CommentStatus;
  workTitle: string;
  /** 削除済みにした日時 */
  deletedAt?: string;
}

export interface ModerationAction {
  id: string;
  targetType: "work" | "comment";
  targetId: string;
  /** 作品のタイトル、またはコメントの本文の先頭 */
  targetLabel: string;
  action: WorkModeration | CommentModeration | "pick" | "unpick";
  fromStatus: string | null;
  toStatus: string | null;
  reason: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface AdminWorkQuery {
  status?: WorkStatus;
  q?: string;
  page?: number;
  perPage?: number;
}

export interface AdminCommentQuery {
  status?: CommentStatus;
  q?: string;
  page?: number;
  perPage?: number;
}

/** 投稿の記録。課金判定（月間投稿数）に使う。作品を削除しても減らない */
export interface Submission {
  id: string;
  creatorId: string;
  workId: string | null;
  type: WorkType;
  submittedAt: string;
}

export interface NewWorkInput {
  title: string;
  type: WorkType;
  issueId: string;
  description: string;
  sourceUrls: string[];
  aiGenerated: boolean;
}

export interface NewsItem {
  id: string;
  title: string;
  publishedAt: string;
  issueId: string;
  /** その社会問題の公開中の作品（ニュースは社会問題に結び付き、作品はその社会問題のものすべて） */
  relatedWorkIds: string[];
  /** 記事の URL（サンプルのニュースにはない） */
  url?: string;
  /** 発行元（例：NHK） */
  publisher?: string;
}

/** ニュースの一覧ページ（/news）の1件。結び付いた社会問題の情報つき */
export interface NewsListItem extends NewsItem {
  issueTitle: string;
  issueSlug: string;
  categoryId: CategoryId;
}

export interface NewsQuery {
  categoryId?: CategoryId;
  issueId?: string;
  /** 見出しの部分一致 */
  q?: string;
  page?: number;
  perPage?: number;
}

// ---- ニュースの取り込みと運営の確認（docs/news.md） ----

/** pending: 確認待ち / approved: 表示する / rejected: 表示しない / deleted: 削除済み（2週間後に完全に消える） */
export type NewsStatus = "pending" | "approved" | "rejected" | "deleted";

export interface AdminNewsItem extends NewsItem {
  status: NewsStatus;
  issueTitle: string;
  feedName: string | null;
  /** 社会問題に結び付けたときに一致したタグ */
  matchedKeywords: string[];
  fetchedAt: string;
  /** 削除済みにした日時（削除済みのときだけ） */
  deletedAt?: string;
}

/** 関連ニュースから AI が作った「経緯」の候補（lib/timeline-ai.ts）。保存はしない */
export interface TimelineSuggestion {
  newsId: string;
  /** YYYY-MM（ニュースの日付の月） */
  date: string;
  event: string;
  newsTitle: string;
  newsUrl?: string;
  publisher?: string;
  /** YYYY-MM-DD（日本時間） */
  newsDate: string;
}

export interface NewsFeed {
  id: string;
  name: string;
  publisher: string;
  url: string;
  active: boolean;
  lastFetchedAt: string | null;
  lastResult: IngestResult | null;
}

/** 外部の取得処理から登録するニュース1件。description は結び付けにだけ使い、保存しない */
export interface IngestNewsItem {
  title: string;
  url: string;
  publishedAt?: string;
  description?: string;
  publisher?: string;
}

export interface IngestResult {
  inserted: number;
  duplicates: number;
  unmatched: number;
  invalid: number;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
  /** この選択肢と結び付く社会問題（Issue.id）。過半数を得たとき「市民の関心」として表示する */
  issueIds: string[];
  /** 「その他」。過半数の判定対象から除く */
  isOther?: boolean;
}

export interface Poll {
  id: string;
  title: string;
  question: string;
  options: PollOption[];
  startsAt: string;
  endsAt: string;
}

/** 運営が作る議論テーマ（/admin/polls。docs/debate.md 5章） */
export interface NewPollInput {
  title: string;
  question: string;
  /** 受付の開始と終了（終了の時刻は含まない） */
  startsAt: string;
  endsAt: string;
  /** その他以外の選択肢。issueIds は「市民の関心」として結び付ける社会問題 */
  options: { label: string; issueIds: string[] }[];
  /** 最後に「その他」を付けるか */
  includeOther: boolean;
}

/** 議論テーマの候補（毎晩、翌日のテーマがなければ上から1件ずつテーマになる。docs/debate.md 6章） */
export type NewPollCandidateInput = Omit<NewPollInput, "startsAt" | "endsAt">;

export interface PollCandidate extends NewPollCandidateInput {
  id: string;
  /** 小さいものから使う */
  sortOrder: number;
  /** テーマにした日時（未使用なら undefined） */
  usedAt?: string;
  usedPollId?: string;
  createdAt: string;
}

/** 翌日のテーマの準備の結果。created: 候補から作った / extended: 受付中のテーマを延ばした / exists: すでにあった / none: 用意できなかった */
export type PollScheduleResult = "created" | "extended" | "exists" | "none";

/** 締め切った議論テーマで、その他以外の選択肢が過半数を得た結果（lib/citizen-interest.ts） */
export interface CitizenInterest {
  pollId: string;
  question: string;
  endsAt: string;
  optionLabel: string;
  votes: number;
  totalVotes: number;
  /** 全投票数に対する割合（%、小数1桁） */
  percent: number;
  issueId: string;
}

export interface Feature {
  id: string;
  label: string;
  title: string[]; // 行ごとに分割した見出し
  lead: string;
  categoryIds: CategoryId[];
  issueSlug: string;
  workId: string;
  sourceCount: number;
  commentCount: number;
  publishedAt: string;
}

// ---- 検索・一覧用 ----

export type WorkSort = "popular" | "newest" | "comments";
export type WorkPeriod = "24h" | "1w" | "1m" | "1y" | "all";

export interface WorkQuery {
  q?: string;
  types?: WorkType[];
  categories?: CategoryId[];
  issueId?: string;
  creatorId?: string;
  period?: WorkPeriod;
  sourcedOnly?: boolean;
  excludeAi?: boolean;
  editorsPickOnly?: boolean;
  sort?: WorkSort;
  page?: number;
  perPage?: number;
}

export type IssueSort = "attention" | "newest" | "works";

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

/** 表示用に関連情報を結合した作品 */
export interface WorkWithRelations extends Work {
  issue: Issue;
  creator: Creator;
}

export interface IssueWithStats extends Issue {
  workCount: number;
  /** 閲覧数の累計（社会問題ページ＋その社会問題の作品ページ） */
  totalViews: number;
  /** 30日間の注目度スコア合計 */
  attention30d: number;
  /** 前週比（%） */
  weekChange: number;
  /** この問題に結び付いた「市民の関心」（新しい順） */
  citizenInterests: CitizenInterest[];
}

export interface CreatorWithStats extends Creator {
  workCount: number;
  totalLikes: number;
}
