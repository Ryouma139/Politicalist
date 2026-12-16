// 開発用のモックデータ。DB導入後はシード投入の元データとしても使える。
import { attentionSeries, classifyTrend, weekOverWeek } from "@/lib/attention";
import type {
  Category,
  Comment,
  Creator,
  CreatorPermission,
  DailyMetrics,
  Feature,
  Issue,
  IssueDetail,
  NewsItem,
  Poll,
  Source,
  Submission,
  User,
  Work,
  WorkType,
} from "@/lib/types";
import { POSTABLE_WORK_TYPES } from "@/lib/format";
import { issueDetails } from "./issue-details";

export const categories: Category[] = [
  { id: "politics", name: "政治・行政" },
  { id: "economy", name: "経済・税" },
  { id: "labor", name: "労働・働き方" },
  { id: "social-security", name: "社会保障" },
  { id: "education", name: "教育・子育て" },
  { id: "environment", name: "環境・エネルギー" },
  { id: "technology", name: "テクノロジー・AI" },
  { id: "international", name: "国際情勢" },
  { id: "media", name: "メディア" },
];

/**
 * 決定的な疑似乱数で30日分の生データ（閲覧・投稿・コメント・言及）を作る。
 * level は「その日の注目度スコアの目安」。各要素の重み（lib/attention.ts）で
 * 換算すると、おおよそ 閲覧40%・投稿20%・コメント25%・言及15% の構成になる。
 */
function metricSeries(base: number, slope: number, seed: number): DailyMetrics {
  let s = seed;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const m: DailyMetrics = { views: [], posts: [], comments: [], mentions: [] };
  for (let i = 0; i < 30; i++) {
    const level = Math.max(1, base + slope * i + (rand() - 0.5) * base * 0.25);
    m.views.push(Math.round(level * 40 * (0.85 + rand() * 0.3)));
    m.posts.push(Math.round(level * 0.04 * (0.4 + rand() * 1.2)));
    m.comments.push(Math.round(level * 0.5 * (0.8 + rand() * 0.4)));
    m.mentions.push(Math.round(level * 0.05 * (0.5 + rand())));
  }
  return m;
}

/**
 * 出典。どれも実在する公的機関などのページ（2026-12-16 に開けることを確認）。
 * publishedAt は、決まった公表日がある資料だけに入れる。統計や制度の案内など更新され続けるページは空にする
 */
export function src(title: string, publisher: string, url: string, publishedAt = ""): Source {
  return { title, publisher, url, publishedAt };
}

type IssueBase = Omit<Issue, keyof IssueDetail | "attentionSeries" | "trend">;

const issueBases: IssueBase[] = [
  {
    id: "i1",
    slug: "inflation-and-real-wages",
    title: "物価高と実質賃金",
    summary: "食料品・光熱費の値上げが家計を圧迫",
    description:
      "食料品やエネルギー価格の上昇が続き、名目賃金の伸びが物価上昇に追いつかない状態が続いている。実質賃金のマイナスが家計消費に与える影響や、政府の物価対策の効果が議論されている。",
    categoryId: "economy",
    sources: [
      src("毎月勤労統計調査", "厚生労働省", "https://www.mhlw.go.jp/toukei/list/30-1.html"),
      src("消費者物価指数（CPI）", "総務省統計局", "https://www.stat.go.jp/data/cpi/index.html"),
    ],
    metrics: metricSeries(30, 5, 11),
    discussionCount: 2340,
    createdAt: "2026-01-15",
    updatedAt: "2026-12-12",
  },
  {
    id: "i2",
    slug: "defense-budget-and-tax",
    title: "防衛費の財源と増税議論",
    summary: "財源確保の手段をめぐる国会審議",
    description:
      "防衛費の大幅増額に伴い、その財源を増税・国債・歳出改革のいずれで賄うかが国会で議論されている。所得税・法人税・たばこ税の扱いが主な論点。",
    categoryId: "politics",
    sources: [
      src("予算", "財務省", "https://www.mof.go.jp/policy/budget/budger_workflow/budget/index.html"),
      src("税制調査会", "内閣府", "https://www.cao.go.jp/zei-cho/"),
    ],
    metrics: metricSeries(50, 1.2, 23),
    discussionCount: 1812,
    createdAt: "2026-02-03",
    updatedAt: "2026-12-11",
  },
  {
    id: "i3",
    slug: "generative-ai-and-jobs",
    title: "生成AIと雇用の再編",
    summary: "事務職の自動化とリスキリング政策",
    description:
      "生成AIの業務利用が広がり、事務職を中心に仕事の再編が進む。政府のリスキリング支援策の実効性や、AI導入に伴う雇用の在り方が問われている。",
    categoryId: "technology",
    sources: [src("AI戦略会議", "内閣府", "https://www8.cao.go.jp/cstp/ai/ai_senryaku/ai_senryaku.html")],
    metrics: metricSeries(45, 0.1, 37),
    discussionCount: 1106,
    createdAt: "2026-03-10",
    updatedAt: "2026-12-10",
  },
  {
    id: "i4",
    slug: "birthrate-policy-funding",
    title: "少子化対策の財源と効果",
    summary: "支援金制度の負担と給付のバランス",
    description:
      "医療保険料に上乗せする形で徴収される「子ども・子育て支援金」について、負担と給付のバランスや政策効果の検証方法が議論されている。",
    categoryId: "education",
    sources: [src("こども未来戦略会議", "内閣官房", "https://www.cas.go.jp/jp/seisaku/kodomo_mirai/index.html")],
    metrics: metricSeries(48, -0.8, 41),
    discussionCount: 870,
    createdAt: "2026-01-20",
    updatedAt: "2026-12-09",
  },
  {
    id: "i5",
    slug: "extreme-weather-power-supply",
    title: "異常気象と電力需給",
    summary: "猛暑・寒波時の需給逼迫と料金",
    description:
      "猛暑や寒波の際に電力需給が逼迫し、節電要請や電気料金の上昇が繰り返されている。再エネ・原発・火力の電源構成をめぐる議論が続く。",
    categoryId: "environment",
    sources: [src("エネルギー基本計画について", "資源エネルギー庁", "https://www.enecho.meti.go.jp/category/others/basic_plan/index.html")],
    metrics: metricSeries(30, 0.6, 53),
    discussionCount: 512,
    createdAt: "2026-04-02",
    updatedAt: "2026-12-08",
  },
  {
    id: "i6",
    slug: "consumption-tax-reduced-rate",
    title: "消費税と軽減税率",
    summary: "イートイン・テイクアウトの線引き問題",
    description:
      "軽減税率制度の導入以来、イートインとテイクアウトの税率差が現場の混乱を生んでいる。制度の簡素化や一律減税を求める声もある。",
    categoryId: "economy",
    sources: [
      src(
        "消費税の軽減税率制度・適格請求書等保存方式（インボイス制度）",
        "国税庁",
        "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/index.htm",
      ),
    ],
    metrics: metricSeries(25, 0.4, 61),
    discussionCount: 640,
    createdAt: "2026-05-11",
    updatedAt: "2026-12-02",
  },
  {
    id: "i7",
    slug: "furusato-nozei-design",
    title: "ふるさと納税の制度設計",
    summary: "返礼品競争と自治体間の税収格差",
    description:
      "返礼品競争の過熱や、都市部自治体の税収流出が問題視されている。ポータルサイトのポイント付与禁止など制度見直しが続く。",
    categoryId: "economy",
    sources: [src("ふるさと納税のしくみ", "総務省", "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/")],
    metrics: metricSeries(20, 0.2, 71),
    discussionCount: 433,
    createdAt: "2026-06-01",
    updatedAt: "2026-11-30",
  },
  {
    id: "i8",
    slug: "social-insurance-burden",
    title: "社会保険料の負担増",
    summary: "手取りが増えない構造と世代間の不公平感",
    description:
      "社会保険料率の上昇が続き、額面が増えても手取りが増えにくい構造が指摘されている。現役世代と高齢世代の負担の公平性が論点。",
    categoryId: "social-security",
    sources: [src("社会保障全般", "厚生労働省", "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/hokabunya/shakaihoshou/index.html")],
    metrics: metricSeries(28, 0.5, 83),
    discussionCount: 978,
    createdAt: "2026-02-14",
    updatedAt: "2026-11-20",
  },
  {
    id: "i9",
    slug: "diet-deliberation",
    title: "国会審議のあり方",
    summary: "質疑の形骸化と居眠り・欠席問題",
    description:
      "答弁の読み上げや質問通告の遅れ、本会議中の居眠りなど、国会審議の質をめぐる批判が繰り返されている。",
    categoryId: "politics",
    sources: [src("国会会議録検索システム", "国立国会図書館", "https://kokkai.ndl.go.jp/")],
    metrics: metricSeries(22, 0.3, 97),
    discussionCount: 701,
    createdAt: "2026-03-01",
    updatedAt: "2026-11-26",
  },
  {
    id: "i10",
    slug: "pension-generation-gap",
    title: "年金制度と世代間格差",
    summary: "マクロ経済スライドと将来の給付水準",
    description:
      "公的年金の財政検証の結果を受け、将来世代の給付水準や支給開始年齢の議論が再燃している。",
    categoryId: "social-security",
    sources: [
      src(
        "将来の公的年金の財政見通し（財政検証）",
        "厚生労働省",
        "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/nenkin/nenkin/zaisei-kensyo/index.html",
      ),
    ],
    metrics: metricSeries(26, 0.4, 101),
    discussionCount: 978,
    createdAt: "2026-01-05",
    updatedAt: "2026-11-18",
  },
];

export const issues: Issue[] = issueBases.map((base) => {
  const detail = issueDetails[base.id];
  const attention = attentionSeries(base.metrics);
  return {
    ...base,
    ...detail,
    sources: [...base.sources, ...detail.extraSources],
    attentionSeries: attention,
    trend: classifyTrend(weekOverWeek(attention).change),
  };
});

const DAY_MS = 24 * 60 * 60 * 1000;
/** 現在から n 日前の ISO 日時（デモの状態が日付に左右されないよう相対で作る） */
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString();

const perm = (verifiedDaysAgo: number, extra: Partial<CreatorPermission> = {}): CreatorPermission => ({
  verifiedAt: daysAgo(verifiedDaysAgo),
  reviewRequested: false,
  suspended: false,
  ...extra,
});

export const creators: Creator[] = [
  { id: "c1", name: "風刺マン", initial: "風", bio: "政治と税をテーマに風刺イラストを描いています。", followers: 31000, permission: perm(10) },
  { id: "c2", name: "社会風刺士", initial: "社", bio: "国会・行政ウォッチャー。イラスト中心。", followers: 24000, permission: perm(80) },
  { id: "c3", name: "エコ風刺家", initial: "エ", bio: "環境・エネルギー問題を描くイラストレーター。", followers: 12000, permission: perm(30) },
  { id: "c4", name: "家計簿まんが部", initial: "家", bio: "家計目線で物価と賃金を描くイラストユニット。", followers: 18000, permission: perm(45) },
  { id: "c5", name: "ドット絵師K", initial: "K", bio: "ドット絵で社会を切り取る。AI生成作品も一部あり。", followers: 9800, permission: perm(120) },
  {
    id: "c6",
    name: "サラリー風刺",
    initial: "サ",
    bio: "会社員の視点から社会保障と働き方を描く。",
    followers: 7600,
    permission: perm(20, { reviewRequested: true, note: "出典の記載漏れが続いたため、ガイドラインの再確認をお願いします。" }),
  },
  {
    id: "c7",
    name: "こそだて風刺",
    initial: "こ",
    bio: "子育て当事者として少子化政策を描く。",
    followers: 6400,
    permission: perm(60, { suspended: true, note: "権利侵害の申し立てを確認中のため、作成権限を一時停止しています。" }),
  },
];

/** デモログイン用アカウント。本番では認証サービスのユーザーに置き換える */
export const users: User[] = [
  { id: "u-member", name: "一般ユーザー", role: "member", demoNote: "閲覧・いいね・コメント・投票・フォローができる。投稿は不可" },
  { id: "u-c1", name: "風刺マン", role: "creator", creatorId: "c1", demoNote: "作成権限が有効。今月の投稿は少なく無料" },
  { id: "u-c4", name: "家計簿まんが部", role: "creator", creatorId: "c4", demoNote: "今月のイラスト投稿が28件。あと1件は無料、30件目からは支払いが必要でエラーになる" },
  { id: "u-c3", name: "エコ風刺家", role: "creator", creatorId: "c3", demoNote: "今月のイラストが上限超過・未払い。イラストは投稿エラー（コラムなどは投稿可）" },
  { id: "u-c2", name: "社会風刺士", role: "creator", creatorId: "c2", demoNote: "作成権限の確認期限が近い" },
  { id: "u-c5", name: "ドット絵師K", role: "creator", creatorId: "c5", demoNote: "確認期限切れ（フラグあり）。再確認するまで投稿不可" },
  { id: "u-c6", name: "サラリー風刺", role: "creator", creatorId: "c6", demoNote: "運営から確認を要求されている（フラグあり）" },
  { id: "u-c7", name: "こそだて風刺", role: "creator", creatorId: "c7", demoNote: "運営により作成権限が停止中" },
  { id: "u-admin", name: "運営スタッフ", role: "admin", demoNote: "クリエイターの作成権限を管理できる" },
];

type WorkSeed = [
  id: string,
  title: string,
  type: WorkType,
  issueId: string,
  creatorId: string,
  publishedAt: string,
  likes: number,
  comments: number,
  sourceCount: number,
  flags?: { ai?: boolean; pick?: boolean },
];

const workSeeds: WorkSeed[] = [
  ["w1", "増税のその先にあるもの", "one-panel", "i2", "c1", "2026-11-27", 12000, 342, 3, { pick: true }],
  ["w2", "給料日のレシート", "four-panel", "i1", "c4", "2026-12-05", 9840, 288, 2],
  ["w3", "店内か、持ち帰りか", "one-panel", "i6", "c2", "2026-12-02", 7215, 194, 4],
  ["w4", "返礼品カタログの国", "four-panel", "i7", "c5", "2026-11-30", 5630, 121, 2, { ai: true }],
  ["w5", "財布の中の防衛線", "one-panel", "i2", "c1", "2026-11-22", 4982, 167, 5],
  ["w6", "手取りが消える手品", "four-panel", "i8", "c6", "2026-11-20", 4410, 203, 3],
  ["w7", "値札だけが成長中", "one-panel", "i1", "c4", "2026-11-18", 3876, 98, 2],
  ["w8", "支援金という名の請求書", "four-panel", "i4", "c7", "2026-11-15", 3512, 176, 3],
  ["w9", "やる気のない議場", "illustration", "i9", "c2", "2026-11-26", 8723, 271, 2, { pick: true }],
  ["w10", "泣いている地球", "illustration", "i5", "c3", "2026-11-25", 6159, 198, 3],
  ["w11", "面接官はAIです", "four-panel", "i3", "c5", "2026-11-24", 5402, 155, 1, { ai: true }],
  ["w12", "操り人形の議場", "illustration", "i2", "c2", "2026-12-10", 15400, 1203, 17, { pick: true }],
  ["w13", "スーパーの値上げカレンダー", "illustration", "i1", "c4", "2026-12-11", 2210, 64, 2],
  ["w14", "リスキリング研修の行方", "column", "i3", "c6", "2026-12-08", 1980, 87, 4],
  ["w15", "節電要請と暖房のジレンマ", "one-panel", "i5", "c3", "2026-12-07", 2650, 71, 2],
  ["w16", "年金定期便の未来予想図", "four-panel", "i10", "c6", "2026-12-04", 4120, 190, 2],
  ["w17", "国会の居眠りチャンピオン", "video", "i9", "c1", "2026-12-03", 6870, 320, 1],
  ["w18", "少子化対策ガチャ", "illustration", "i4", "c7", "2026-12-01", 3320, 145, 2],
  ["w19", "AIに仕事を奪われた男の朝", "column", "i3", "c2", "2026-11-12", 2890, 112, 3],
  ["w20", "電気代メーターの悲鳴", "one-panel", "i5", "c3", "2026-11-08", 2410, 58, 1],
  ["w21", "税率8%と10%の境界線", "four-panel", "i6", "c4", "2026-10-28", 3150, 99, 2],
  ["w22", "ふるさとはどこですか", "illustration", "i7", "c3", "2026-10-15", 1780, 44, 1],
  ["w23", "給与明細の読み方講座", "column", "i8", "c6", "2026-10-02", 2240, 133, 4],
  ["w24", "防衛予算ジェンガ", "one-panel", "i2", "c1", "2026-09-20", 7800, 260, 3],
  ["w25", "物価と賃金のマラソン", "video", "i1", "c5", "2026-08-30", 5100, 140, 2, { ai: true }],
  ["w26", "保育園の椅子取りゲーム", "four-panel", "i4", "c7", "2026-07-18", 6020, 230, 2],
  ["w27", "猛暑日のブラックアウト", "illustration", "i5", "c3", "2026-07-02", 4300, 120, 0],
  ["w28", "答弁書の朗読会", "one-panel", "i9", "c2", "2026-05-11", 9100, 401, 2, { pick: true }],
  ["w29", "年金のゴールポスト", "one-panel", "i10", "c1", "2026-03-22", 11000, 512, 3, { pick: true }],
  ["w30", "AIアシスタントの残業", "illustration", "i3", "c5", "2026-02-10", 3900, 88, 0, { ai: true }],
  ["w31", "国債という名の未来への手紙", "column", "i2", "c2", "2025-11-30", 4700, 230, 5],
  ["w32", "値上げのお知らせ（第48弾）", "four-panel", "i1", "c4", "2025-06-12", 8600, 300, 1],
];

const typeLabels: Record<WorkType, string> = {
  "one-panel": "1コマ漫画",
  "four-panel": "4コマ・ストーリー漫画",
  illustration: "イラスト",
  column: "風刺コラム",
  video: "動画・アニメ",
};

export const works: Work[] = workSeeds.map(
  ([id, title, type, issueId, creatorId, publishedAt, likes, comments, sourceCount, flags]) => {
    const issue = issues.find((i) => i.id === issueId)!;
    // 作品の出典は、その社会問題の出典から先頭の sourceCount 件（社会問題の出典の数が上限）
    const sources = issue.sources.slice(0, sourceCount);
    return {
      id,
      title,
      type,
      description: `「${issue.title}」をテーマにした${typeLabels[type]}作品。${issue.summary}という状況を風刺的に描いています。`,
      issueId,
      creatorId,
      imageUrl: null,
      publishedAt: `${publishedAt}T09:00:00+09:00`,
      likes,
      comments,
      views: 0,
      sources,
      aiGenerated: flags?.ai ?? false,
      editorsPick: flags?.pick ?? false,
      // 2026-12：作品の種類をイラストと動画だけにしたため、それ以外のサンプルは削除済みにしている
      status: POSTABLE_WORK_TYPES.includes(type) ? ("published" as const) : ("deleted" as const),
    };
  },
);

export const news: NewsItem[] = [
  { id: "n1", title: "日銀、追加利上げを決定　市場に動揺", publishedAt: "2026-11-27", issueId: "i1", relatedWorkIds: ["w2", "w7", "w13"] },
  { id: "n2", title: "働き方改革、次の一手は", publishedAt: "2026-11-26", issueId: "i3", relatedWorkIds: ["w11", "w14"] },
  { id: "n3", title: "冬の電力需給、各地で節電要請", publishedAt: "2026-11-25", issueId: "i5", relatedWorkIds: ["w10", "w15", "w20"] },
];

/** 日本時間で「今日から offset 日後」の0時（ISO）。投票期間をデモ実行日に合わせて作る */
function jstMidnight(offsetDays: number): string {
  const JST = 9 * 60 * 60 * 1000;
  const jst = new Date(Date.now() + JST);
  const utc = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() + offsetDays) - JST;
  return new Date(utc).toISOString();
}

/** 1日1テーマ。offset=0 が今日（投票中）、マイナスが締め切り済み */
function dailyPoll(offset: number, id: string, question: string, options: Poll["options"]): Poll {
  return {
    id,
    title: "今日の議論テーマ",
    question,
    options,
    startsAt: jstMidnight(offset),
    endsAt: new Date(new Date(jstMidnight(offset + 1)).getTime() - 60_000).toISOString(), // 23:59
  };
}

const other = (id: string, votes: number) => ({ id, label: "その他", votes, issueIds: [], isOther: true });

export const polls: Poll[] = [
  // 投票中
  dailyPoll(0, "p0", "この社会、どこへ向かう？\nいちばん風刺すべき問題は", [
    { id: "o1", label: "物価・税負担", votes: 1436, issueIds: ["i1", "i6"] },
    { id: "o2", label: "政治への不信", votes: 1060, issueIds: ["i9", "i2"] },
    { id: "o3", label: "働き方・雇用", votes: 615, issueIds: ["i3"] },
    other("o4", 307),
  ]),
  // 締め切り済み：社会保険料が過半数（55.5%）→「社会保険料の負担増」に表示
  dailyPoll(-1, "p-1", "いま一番、手取りを減らしていると\n感じるものは", [
    { id: "o1", label: "社会保険料", votes: 2210, issueIds: ["i8"] },
    { id: "o2", label: "消費税", votes: 980, issueIds: ["i6"] },
    { id: "o3", label: "物価の上昇", votes: 640, issueIds: ["i1"] },
    other("o4", 150),
  ]),
  // 締め切り済み：最多でも44.1%で過半数なし
  dailyPoll(-2, "p-2", "防衛費の財源、\nどう確保すべき？", [
    { id: "o1", label: "歳出の削減", votes: 1500, issueIds: ["i2"] },
    { id: "o2", label: "国債の発行", votes: 900, issueIds: ["i2"] },
    { id: "o3", label: "増税", votes: 700, issueIds: ["i2"] },
    other("o4", 300),
  ]),
  // 締め切り済み：その他が61.8%で最多だが対象外。ほかは過半数なし
  dailyPoll(-3, "p-3", "今の国会に\n一番足りないものは？", [
    { id: "o1", label: "説明責任", votes: 900, issueIds: ["i9"] },
    { id: "o2", label: "議論の時間", votes: 400, issueIds: ["i9"] },
    other("o3", 2100),
  ]),
  // 締め切り済み：将来の給付水準が過半数（64.2%）→「年金制度と世代間格差」に表示
  dailyPoll(-4, "p-4", "年金制度で\n一番不安なことは？", [
    { id: "o1", label: "将来の給付水準", votes: 2600, issueIds: ["i10"] },
    { id: "o2", label: "保険料の負担", votes: 900, issueIds: ["i8"] },
    { id: "o3", label: "制度の分かりにくさ", votes: 400, issueIds: ["i10"] },
    other("o4", 150),
  ]),
];

export const feature: Feature = {
  id: "f1",
  label: "今週の特集",
  title: ["その政策、本当に必要？", "――「操り人形」の議場を描く"],
  lead: "増税・補助金・給付をめぐる議論を、データと風刺の両面から整理。政策の経緯、主要な論点、関連する風刺作品をまとめて読めます。",
  categoryIds: ["politics", "economy"],
  issueSlug: "defense-budget-and-tax",
  workId: "w12",
  sourceCount: 17,
  commentCount: 1203,
  publishedAt: "2026-12-10",
};

// ---- 投稿履歴（課金判定用） ----

/** 今月1日0時（日本時間）から現在までの間で、i 番目の日時を均等に割り振る */
function thisMonthSlot(i: number, total: number): string {
  const now = Date.now();
  const jst = new Date(now + 9 * 60 * 60 * 1000);
  const monthStart = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), 1) - 9 * 60 * 60 * 1000;
  const span = Math.max(1, now - monthStart - 60_000);
  return new Date(monthStart + (span * (i + 1)) / (total + 1)).toISOString();
}

/**
 * 公開中の作品ぶんの投稿記録に加えて、課金のデモ用に「今月の投稿履歴」を追加している。
 * 追加分は作品DBには出ない（非公開・取り下げ済みの投稿という想定。投稿数には数える）。
 */
const extraThisMonth: { creatorId: string; type: WorkType; count: number }[] = [
  { creatorId: "c4", type: "illustration", count: 27 },
  { creatorId: "c3", type: "illustration", count: 31 },
];

export const submissions: Submission[] = [
  ...works.map((w) => ({ id: `s-${w.id}`, creatorId: w.creatorId, workId: w.id, type: w.type, submittedAt: w.publishedAt })),
  ...extraThisMonth.flatMap(({ creatorId, type, count }) =>
    Array.from({ length: count }, (_, i) => ({
      id: `s-x-${creatorId}-${i}`,
      creatorId,
      workId: null,
      type,
      submittedAt: thisMonthSlot(i, count),
    })),
  ),
];

export const comments: Comment[] = [
  { id: "cm1", workId: "w1", userId: "u-member", authorName: "一般ユーザー", body: "財源の議論がいつも後回しになる感じがよく出ていますね。", createdAt: daysAgo(3) },
  { id: "cm2", workId: "w1", userId: "u-c4", authorName: "家計簿まんが部", body: "家計目線だと、この「その先」が一番怖いです。", createdAt: daysAgo(1) },
  { id: "cm3", workId: "w2", userId: "u-c1", authorName: "風刺マン", body: "レシートの長さで物価高を表すの、うまい。", createdAt: daysAgo(2) },
];

// 作品のコメント数は、上のコメントの実際の件数に合わせる（2026-12：数字だけのサンプル値をやめた）。
// 特集のコメント数も、その作品のコメント数と同じにする
for (const w of works) w.comments = comments.filter((c) => c.workId === w.id).length;
feature.commentCount = works.find((w) => w.id === feature.workId)?.comments ?? 0;
