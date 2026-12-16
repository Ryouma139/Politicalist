// 社会問題ページの詳細コンテンツ（デモ用サンプル）。
// 数値・経緯は画面確認用の架空データで、実際の統計値ではない。
import type { IssueDetail, Source } from "@/lib/types";

type DetailSeed = IssueDetail & { extraSources: Source[] };

/** 出典（mock-data.ts の src と同じ。実在するページ。公表日が決まっていない資料は publishedAt を空にする） */
const s = (title: string, publisher: string, url: string, publishedAt = ""): Source => ({ title, publisher, url, publishedAt });

export const issueDetails: Record<string, DetailSeed> = {
  i1: {
    background: [
      "円安と資源価格の高止まりを背景に、食料品・日用品・電気ガス料金の値上げが続いている。企業の価格転嫁が進む一方、賃上げは大企業中心で、中小企業や非正規雇用には十分に波及していない。",
      "名目賃金は前年を上回るものの、物価上昇率を差し引いた実質賃金はマイナス圏が続き、家計の購買力低下が消費の停滞につながっているとの指摘がある。",
    ],
    keyStats: [
      { label: "実質賃金（前年同月比）", value: "−1.2%", note: "マイナスは連続で推移", sourceIndex: 0 },
      { label: "消費者物価指数（生鮮食品除く）", value: "+3.1%", note: "前年同月比", sourceIndex: 1 },
      { label: "値上げ品目数（年間）", value: "約1.4万品目", note: "主要食品メーカー集計", sourceIndex: 2 },
    ],
    keyPoints: [
      { title: "賃上げの波及", body: "大企業の賃上げを中小企業・非正規へどう広げるか。価格転嫁の商慣行や最低賃金の引き上げ幅が焦点。" },
      { title: "物価対策の効果", body: "電気・ガス補助やガソリン補助は一時的な効果にとどまり、財政負担に見合うかが問われている。" },
      { title: "金融政策との関係", body: "利上げは円安是正に寄与しうる一方、住宅ローンや中小企業の借入負担を増やす。" },
    ],
    timeline: [
      { date: "2026-02", event: "主要食品メーカーが春の一斉値上げを発表" },
      { date: "2026-04", event: "春闘の最終集計で賃上げ率が前年並みに" },
      { date: "2026-08", event: "電気・ガス料金の補助を再開" },
      { date: "2026-11", event: "日銀が追加利上げを決定" },
      { date: "2026-12", event: "実質賃金の最新値が公表、マイナス継続" },
    ],
    positions: [
      { stance: "pro", holder: "政府・与党", summary: "賃上げ促進税制と価格転嫁対策で「物価を上回る賃上げ」を定着させる。" },
      { stance: "con", holder: "野党の一部", summary: "補助金頼みではなく、消費税減税や給付で家計を直接支援すべき。" },
      { stance: "neutral", holder: "エコノミスト", summary: "賃上げの持続性は生産性向上次第で、短期的な対策の効果は限定的。" },
    ],
    relatedIssueIds: ["i6", "i8", "i5"],
    tags: ["物価", "賃金", "家計", "円安", "利上げ"],
    extraSources: [
      s("経済・物価情勢の展望（展望レポート）", "日本銀行", "https://www.boj.or.jp/mopo/outlook/index.htm"),
      s("賃金構造基本統計調査", "厚生労働省", "https://www.mhlw.go.jp/toukei/list/chinginkouzou.html"),
    ],
  },
  i2: {
    background: [
      "安全保障環境の変化を理由に、防衛費を5年間で大幅に増額する方針が決まった。財源の一部は歳出改革や決算剰余金で賄うとされたが、残りを税で確保する方針が示された。",
      "法人税・所得税・たばこ税の増税時期は何度も先送りされ、国会では「増税なき防衛力強化は可能か」をめぐって議論が続いている。",
    ],
    keyStats: [
      { label: "防衛関係費（当初予算）", value: "約8.7兆円", note: "前年度比で増額", sourceIndex: 0 },
      { label: "増税で賄う予定額（年）", value: "約1兆円強", note: "2027年度時点の想定", sourceIndex: 1 },
      { label: "建設国債の充当", value: "一部で容認", note: "艦船・施設整備など", sourceIndex: 2 },
    ],
    keyPoints: [
      { title: "財源の内訳", body: "増税・国債・歳出改革の配分。特に復興特別所得税の転用に対する批判が根強い。" },
      { title: "増税の時期", body: "景気や選挙日程を理由に先送りが続き、制度設計の透明性が問われている。" },
      { title: "予算の中身", body: "総額ありきではなく、装備の必要性・調達価格の妥当性を検証すべきとの声。" },
    ],
    timeline: [
      { date: "2026-03", event: "防衛力整備計画の中間見直しを公表" },
      { date: "2026-06", event: "骨太の方針で税制措置の時期を「適切な時期」と記載" },
      { date: "2026-11", event: "税制調査会で法人税付加税の議論を再開" },
      { date: "2026-12", event: "来年度予算案に過去最大の防衛関係費を計上" },
    ],
    positions: [
      { stance: "pro", holder: "政府・与党", summary: "抑止力強化は急務で、安定財源として一定の税負担は避けられない。" },
      { stance: "con", holder: "野党・市民団体", summary: "増額の根拠が不透明。社会保障や教育を優先すべき。" },
      { stance: "neutral", holder: "財政学者", summary: "国債依存は将来世代への負担転嫁。財源を明確にした上で規模を議論すべき。" },
    ],
    relatedIssueIds: ["i9", "i1"],
    tags: ["防衛費", "増税", "国債", "予算", "国会"],
    extraSources: [
      s(
        "「国家安全保障戦略」・「国家防衛戦略」・「防衛力整備計画」",
        "防衛省",
        "https://www.mod.go.jp/j/policy/agenda/guideline/index.html",
        "2022-12-16",
      ),
      s("予算の概要", "防衛省", "https://www.mod.go.jp/j/budget/yosan_gaiyo/index.html"),
      s("防衛白書", "防衛省", "https://www.mod.go.jp/j/press/wp/index.html"),
      s("毎年度の税制改正", "財務省", "https://www.mof.go.jp/tax_policy/tax_reform/index.html"),
    ],
  },
  i3: {
    background: [
      "文章作成・要約・データ処理などの業務で生成AIの導入が進み、事務職や一部の専門職で業務内容が大きく変わりつつある。",
      "政府はリスキリング支援に予算を投じているが、受講者が新しい職に移れているかの検証は不十分で、雇用の質の変化も議論になっている。",
    ],
    keyStats: [
      { label: "生成AIを業務利用する企業", value: "約5割", note: "従業員300人以上", sourceIndex: 0 },
      { label: "リスキリング支援予算", value: "5年で1兆円", note: "政府方針", sourceIndex: 1 },
      { label: "事務職の有効求人倍率", value: "0.4倍前後", note: "求職者に対し求人が少ない", sourceIndex: 2 },
    ],
    keyPoints: [
      { title: "雇用への影響", body: "仕事が「なくなる」のか「変わる」のか。職種・年齢による影響の偏りが懸念されている。" },
      { title: "リスキリングの実効性", body: "受講しただけで終わらず、転職・昇給につながっているかの検証が必要。" },
      { title: "ルール整備", body: "採用選考や人事評価へのAI利用について、透明性と説明責任をどう確保するか。" },
    ],
    timeline: [
      { date: "2026-01", event: "大手金融機関が事務部門の再編計画を発表" },
      { date: "2026-05", event: "AI事業者ガイドラインを改定" },
      { date: "2026-09", event: "リスキリング支援の中間評価を公表" },
      { date: "2026-12", event: "AI戦略会議で雇用影響の調査方針を議論" },
    ],
    positions: [
      { stance: "pro", holder: "経済団体", summary: "生産性向上の好機。規制より活用促進と労働移動の円滑化を。" },
      { stance: "con", holder: "労働組合", summary: "一方的な配置転換や雇止めを防ぐルールと、労使協議を義務付けるべき。" },
      { stance: "neutral", holder: "研究者", summary: "影響は職務単位で生じる。統計の整備と長期的な追跡調査が必要。" },
    ],
    relatedIssueIds: ["i8", "i1"],
    tags: ["生成AI", "雇用", "リスキリング", "労働移動"],
    extraSources: [
      s("一般職業紹介状況（職業安定業務統計）", "厚生労働省", "https://www.mhlw.go.jp/toukei/list/114-1.html"),
      s("AI事業者ガイドライン検討会", "経済産業省", "https://www.meti.go.jp/shingikai/mono_info_service/ai_shakai_jisso/index.html"),
      s("情報通信白書", "総務省", "https://www.soumu.go.jp/johotsusintokei/whitepaper/"),
    ],
  },
  i4: {
    background: [
      "出生数の減少が続くなか、児童手当の拡充や保育の充実などを柱とする少子化対策が打ち出された。財源の一部は、医療保険料に上乗せして徴収する「支援金」で賄われる。",
      "「実質的な負担増はない」とする政府説明に対し、現役世代の手取りが減るとの批判があり、政策効果の測り方も定まっていない。",
    ],
    keyStats: [
      { label: "年間出生数", value: "約68万人", note: "過去最少を更新", sourceIndex: 1 },
      { label: "支援金の負担額（月）", value: "平均約450円", note: "加入者1人あたり（試算）", sourceIndex: 0 },
      { label: "加速化プランの規模", value: "年3.6兆円", note: "完全実施時", sourceIndex: 0 },
    ],
    keyPoints: [
      { title: "負担と給付のバランス", body: "子どもがいない世帯や高齢者も負担する仕組みの公平性。" },
      { title: "政策効果の検証", body: "出生率への効果をどの指標で、どの期間で評価するのかが示されていない。" },
      { title: "経済的支援以外の要因", body: "長時間労働・住宅・教育費など、結婚・出産をためらう背景への対応。" },
    ],
    timeline: [
      { date: "2026-04", event: "支援金の徴収が始まる" },
      { date: "2026-06", event: "人口動態統計で出生数が過去最少に" },
      { date: "2026-10", event: "児童手当の拡充分の支給開始" },
      { date: "2026-11", event: "こども家庭庁が政策効果の評価手法を検討開始" },
    ],
    positions: [
      { stance: "pro", holder: "政府", summary: "社会全体で子育てを支える仕組み。歳出改革で実質負担は生じない。" },
      { stance: "con", holder: "野党・経済学者の一部", summary: "保険料の目的外利用であり、実質的な増税。税で議論すべき。" },
      { stance: "neutral", holder: "子育て当事者団体", summary: "給付は歓迎だが、保育の質や働き方の改善とセットでなければ効果は薄い。" },
    ],
    relatedIssueIds: ["i8", "i10"],
    tags: ["少子化", "支援金", "児童手当", "子育て"],
    extraSources: [
      s("人口動態調査", "厚生労働省", "https://www.mhlw.go.jp/toukei/list/81-1.html"),
      s(
        "加速化プランによる子育て支援の拡充と子ども・子育て支援金",
        "こども家庭庁",
        "https://www.cfa.go.jp/policies/kodomokosodateshienkin/",
      ),
      s(
        "日本の将来推計人口（令和5年推計）",
        "国立社会保障・人口問題研究所",
        "https://www.ipss.go.jp/pp-zenkoku/j/zenkoku2023/pp_zenkoku2023.asp",
        "2023-04-26",
      ),
    ],
  },
  i5: {
    background: [
      "猛暑や寒波のたびに電力需給が逼迫し、節電要請が繰り返されている。火力発電所の休廃止や送電網の制約、再生可能エネルギーの出力変動が背景にある。",
      "燃料価格の上昇は電気料金に反映され、家計と企業の負担になっている。電源構成をめぐっては原発再稼働の是非も含めて意見が分かれる。",
    ],
    keyStats: [
      { label: "冬季の予備率（最小）", value: "3%台", note: "安定供給の目安は3%", sourceIndex: 0 },
      { label: "家庭向け電気料金", value: "+18%", note: "3年前比（標準家庭）", sourceIndex: 1 },
      { label: "再エネ比率", value: "約23%", note: "発電電力量ベース", sourceIndex: 1 },
    ],
    keyPoints: [
      { title: "安定供給の確保", body: "老朽火力の扱い、蓄電池・揚水の活用、地域間連系線の増強。" },
      { title: "料金負担", body: "燃料費調整・再エネ賦課金の仕組みと、低所得世帯への支援。" },
      { title: "脱炭素との両立", body: "2050年目標に向けた電源構成と、原発の位置づけ。" },
    ],
    timeline: [
      { date: "2026-07", event: "猛暑で東京エリアに需給逼迫注意報" },
      { date: "2026-09", event: "エネルギー基本計画の見直し議論が始まる" },
      { date: "2026-11", event: "冬季の需給見通しを公表、各地で節電要請" },
    ],
    positions: [
      { stance: "pro", holder: "政府・電力業界", summary: "原発再稼働と火力の維持で当面の安定供給を確保すべき。" },
      { stance: "con", holder: "環境団体", summary: "再エネと省エネへの投資を加速し、化石燃料と原発への依存を減らすべき。" },
      { stance: "neutral", holder: "エネルギー研究者", summary: "送電網と調整力への投資が鍵で、電源の選択だけでは解決しない。" },
    ],
    relatedIssueIds: ["i1"],
    tags: ["電力", "節電", "再エネ", "原発", "電気料金"],
    extraSources: [
      s("エネルギー白書", "資源エネルギー庁", "https://www.enecho.meti.go.jp/about/whitepaper/index.html"),
      s("大雨や猛暑日など（極端現象）のこれまでの変化", "気象庁", "https://www.data.jma.go.jp/cpdinfo/extreme/extreme_p.html"),
      s("電力広域的運営推進機関（OCCTO）", "電力広域的運営推進機関", "https://www.occto.or.jp/"),
    ],
  },
  i6: {
    background: [
      "消費税率10%への引き上げと同時に、飲食料品などに8%の軽減税率が導入された。店内飲食は10%、持ち帰りは8%となり、同じ商品でも税率が異なる。",
      "事業者の事務負担やインボイス制度との組み合わせによる混乱が続き、制度の簡素化や食料品の税率ゼロを求める声も出ている。",
    ],
    keyStats: [
      { label: "軽減税率による減収", value: "約1兆円", note: "年間（試算）", sourceIndex: 0 },
      { label: "消費税収", value: "約24兆円", note: "国の税収で最大", sourceIndex: 1 },
    ],
    keyPoints: [
      { title: "線引きの分かりにくさ", body: "イートイン・テイクアウト、一体資産など、現場での判断が難しい。" },
      { title: "逆進性対策としての効果", body: "高所得者ほど恩恵額が大きく、給付付き税額控除の方が効率的との指摘。" },
      { title: "減税論", body: "物価高対策として食料品の税率を下げる案と、社会保障財源への影響。" },
    ],
    timeline: [
      { date: "2026-03", event: "野党が食料品の消費税ゼロ法案を提出" },
      { date: "2026-10", event: "インボイス制度の経過措置が縮小" },
      { date: "2026-12", event: "税制改正大綱で軽減税率の見直しは見送り" },
    ],
    positions: [
      { stance: "pro", holder: "与党", summary: "軽減税率は定着しており、社会保障財源の消費税は維持すべき。" },
      { stance: "con", holder: "野党の一部", summary: "物価高のいま、食料品の税率を引き下げるべき。" },
      { stance: "neutral", holder: "税理士団体", summary: "複数税率は事務負担が大きい。単一税率と給付の組み合わせが望ましい。" },
    ],
    relatedIssueIds: ["i1", "i7"],
    tags: ["消費税", "軽減税率", "インボイス", "減税"],
    extraSources: [
      s("税収に関する資料", "財務省", "https://www.mof.go.jp/tax_policy/summary/condition/a03.htm"),
      s("消費税、酒税など（消費課税）", "財務省", "https://www.mof.go.jp/tax_policy/summary/consumption/index.htm"),
      s("負担率に関する資料", "財務省", "https://www.mof.go.jp/tax_policy/summary/condition/a04.htm"),
    ],
  },
  i7: {
    background: [
      "ふるさと納税は、応援したい自治体に寄附すると住民税などが控除される制度。返礼品をめぐる競争が過熱し、寄附額は年々増加している。",
      "一方で、都市部の自治体では住民税の流出が大きく、行政サービスへの影響が懸念される。仲介サイトのポイント付与禁止など、制度の見直しが続いている。",
    ],
    keyStats: [
      { label: "寄附総額", value: "約1.2兆円", note: "年度", sourceIndex: 0 },
      { label: "経費率の上限", value: "5割", note: "返礼品・事務費など", sourceIndex: 0 },
    ],
    keyPoints: [
      { title: "返礼品競争", body: "地場産品基準の運用と、寄附の本来の趣旨とのずれ。" },
      { title: "税収の偏在", body: "都市部の減収分の一部は地方交付税で補填され、国全体の負担になる。" },
      { title: "高所得者ほど有利", body: "控除上限が所得に比例するため、受益が高所得層に偏る。" },
    ],
    timeline: [
      { date: "2026-06", event: "仲介サイトのポイント付与が禁止される" },
      { date: "2026-08", event: "現況調査で寄附額が過去最高に" },
      { date: "2026-11", event: "都市部自治体が制度見直しを要望" },
    ],
    positions: [
      { stance: "pro", holder: "地方自治体の一部", summary: "地域産業の振興に役立っており、制度は維持すべき。" },
      { stance: "con", holder: "都市部の自治体", summary: "住民サービスの財源が流出している。控除上限の引き下げを。" },
      { stance: "neutral", holder: "財政学者", summary: "返礼品をなくすか大幅に縮小し、本来の寄附制度に戻すべき。" },
    ],
    relatedIssueIds: ["i6"],
    tags: ["ふるさと納税", "返礼品", "地方財政", "住民税"],
    extraSources: [
      s("ふるさと納税 関連資料", "総務省", "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/archive/"),
      s("ふるさと納税の理念", "総務省", "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/policy/"),
    ],
  },
  i8: {
    background: [
      "健康保険・厚生年金・介護保険などの保険料率は上昇が続き、給与の額面が増えても手取りが増えにくい状況にある。",
      "高齢化に伴う給付増を現役世代の保険料で支える構造に対し、世代間の公平性や、保険料ではなく税で負担すべきかといった議論がある。",
    ],
    keyStats: [
      { label: "社会保険料率（労使合計）", value: "約30%", note: "協会けんぽ・40歳以上", sourceIndex: 0 },
      { label: "社会保障給付費", value: "約140兆円", note: "年度", sourceIndex: 0 },
      { label: "国民負担率", value: "約46%", note: "租税＋社会保障負担", sourceIndex: 1 },
    ],
    keyPoints: [
      { title: "手取りの伸び悩み", body: "賃上げ分の多くが保険料に吸収され、可処分所得が増えない。" },
      { title: "世代間の公平性", body: "高齢者医療の自己負担割合や、金融資産を考慮した負担の在り方。" },
      { title: "「年収の壁」", body: "一定の年収を超えると保険料負担が生じ、就業調整を招いている。" },
    ],
    timeline: [
      { date: "2026-03", event: "協会けんぽの保険料率改定" },
      { date: "2026-06", event: "「年収の壁」対策の延長を決定" },
      { date: "2026-11", event: "高齢者医療の負担見直しを審議会で議論" },
    ],
    positions: [
      { stance: "pro", holder: "政府", summary: "給付の効率化と負担能力に応じた負担で、制度の持続性を確保する。" },
      { stance: "con", holder: "現役世代の団体", summary: "保険料の上昇は限界。高齢者の負担増や税財源への切り替えを。" },
      { stance: "neutral", holder: "社会保障研究者", summary: "保険料と税の役割分担を整理し、制度全体を見直す必要がある。" },
    ],
    relatedIssueIds: ["i10", "i4", "i1"],
    tags: ["社会保険料", "手取り", "年収の壁", "世代間格差"],
    extraSources: [
      s("負担率に関する資料", "財務省", "https://www.mof.go.jp/tax_policy/summary/condition/a04.htm"),
      s("社会保障費用統計", "国立社会保障・人口問題研究所", "https://www.ipss.go.jp/site-ad/index_Japanese/security.html"),
      s("保険料率", "全国健康保険協会（協会けんぽ）", "https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/"),
    ],
  },
  i9: {
    background: [
      "国会審議では、官僚が作成した答弁の読み上げや、質問通告の遅れによる官僚の深夜労働、本会議中の居眠り・離席などがたびたび批判されている。",
      "審議時間の多くが不祥事の追及に割かれる一方、法案の中身が十分に議論されないまま成立するとの指摘もある。",
    ],
    keyStats: [
      { label: "政府提出法案の成立率", value: "約95%", note: "通常国会", sourceIndex: 0 },
      { label: "質問通告が前々日までの割合", value: "約4割", note: "官庁調査", sourceIndex: 1 },
    ],
    keyPoints: [
      { title: "答弁の質", body: "答弁書の読み上げや、質問に正面から答えない答弁が繰り返される。" },
      { title: "官僚の負担", body: "質問通告の遅れが深夜残業を生み、霞が関の人材流出の一因に。" },
      { title: "審議の透明性", body: "委員会日程や与野党の国対交渉が見えにくい。" },
    ],
    timeline: [
      { date: "2026-02", event: "予算委員会で答弁拒否が相次ぐ" },
      { date: "2026-06", event: "質問通告ルールの見直しを与野党で合意" },
      { date: "2026-11", event: "臨時国会で居眠り議員の映像が拡散" },
    ],
    positions: [
      { stance: "pro", holder: "与党", summary: "審議時間は十分確保しており、手続きに問題はない。" },
      { stance: "con", holder: "野党", summary: "政府が説明責任を果たしていない。資料の提出と誠実な答弁を求める。" },
      { stance: "neutral", holder: "政治学者", summary: "党議拘束の在り方を含め、実質的な討議の場をつくる国会改革が必要。" },
    ],
    relatedIssueIds: ["i2"],
    tags: ["国会", "答弁", "国会改革", "政治不信"],
    extraSources: [
      s("衆議院インターネット審議中継", "衆議院", "https://www.shugiintv.go.jp/"),
      s("参議院", "参議院", "https://www.sangiin.go.jp/"),
    ],
  },
  i10: {
    background: [
      "公的年金は、物価や賃金に応じて給付水準を自動的に調整する仕組みのもとで運営されている。財政検証では、将来の給付水準が経済前提によって大きく変わることが示された。",
      "若い世代ほど受け取る年金が相対的に少なくなるとの不安があり、基礎年金の底上げや支給開始年齢をめぐる議論が続いている。",
    ],
    keyStats: [
      { label: "所得代替率（現在）", value: "約61%", note: "モデル世帯", sourceIndex: 0 },
      { label: "将来の所得代替率", value: "50〜57%", note: "経済前提により幅", sourceIndex: 0 },
      { label: "年金積立金", value: "約250兆円", note: "運用資産", sourceIndex: 1 },
    ],
    keyPoints: [
      { title: "給付水準の低下", body: "基礎年金の目減りが大きく、低年金者の増加が懸念される。" },
      { title: "世代間格差", body: "保険料に対する給付の比率は世代によって異なる。" },
      { title: "制度改正", body: "厚生年金の適用拡大や、基礎年金の財源の在り方。" },
    ],
    timeline: [
      { date: "2026-01", event: "年金制度改正法の一部が施行" },
      { date: "2026-04", event: "年金額の改定で実質的な目減り" },
      { date: "2026-10", event: "厚生年金の適用拡大（企業規模要件の縮小）" },
    ],
    positions: [
      { stance: "pro", holder: "政府", summary: "制度は持続可能。適用拡大で給付水準の確保を図る。" },
      { stance: "con", holder: "若年層の団体", summary: "負担に見合う給付が期待できない。抜本改革を。" },
      { stance: "neutral", holder: "年金研究者", summary: "「破綻」ではなく水準の問題。基礎年金の底上げが優先課題。" },
    ],
    relatedIssueIds: ["i8", "i4"],
    tags: ["年金", "財政検証", "世代間格差", "老後"],
    extraSources: [
      s("管理・運用状況", "年金積立金管理運用独立行政法人", "https://www.gpif.go.jp/operation/"),
      s("いっしょに検証！公的年金", "厚生労働省", "https://www.mhlw.go.jp/nenkinkenshou/"),
    ],
  },
};
