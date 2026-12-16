import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { operationStatus } from "@/lib/operation";
import { getRepository } from "@/lib/repository";

// 運営系の静的ページ。CMS導入時はここをCMS取得に置き換える。
// 本文は段落（文字列）のほか、見出し（{ h }）と箇条書き（{ ul }）を並べられる。
type Block = string | { h: string } | { ul: string[] };

const pages: Record<string, { title: string; body: Block[]; updated?: string }> = {
  about: {
    title: "運営方針",
    body: [
      "風刺の広場は、社会問題とそれを題材にした風刺作品を、出典とともに記録・検索できるデータベースです。",
      "公人の公的な言動や政策は風刺の対象としますが、私人や属性（国籍・性別・障害など）への攻撃は掲載しません。",
      "【稼働期間】本サービスは、サイト全体のいいね数の累計が 2,696,638 を超えるまで運営を続け、超えた時点で運営を終了します。",
      "この 2,696,638 という数は、日本で年間の出生数が最も多かった1949年（昭和24年）の出生数 2,696,638人 に由来します。",
      "いいね数は、サイト開設からの累計で数えます。いいねの取り消しや作品の削除があっても減りません。同じユーザーが同じ作品に付けたいいねは、取り消して付け直しても1回として数えます。",
    ],
  },
  guidelines: {
    title: "投稿ガイドライン",
    body: [
      "1. 作品は必ずいずれかの社会問題ページに紐づけてください。",
      "2. 元になった報道・統計・公的資料などの出典を明記してください。",
      "3. 生成AIを使用した作品はその旨を申告してください。実在人物の写実的な合成画像は禁止です。",
      "4. 私人の特定・誹謗中傷、差別的表現を含む作品は掲載しません。",
    ],
  },
  corrections: {
    title: "訂正・削除依頼",
    body: [
      "掲載内容の誤りや、権利侵害・誹謗中傷に該当すると考えられる作品については、対象ページのURLと理由を添えてご連絡ください。",
      "（問い合わせフォームは準備中です）",
    ],
  },
  // 【 】の部分は公開前に差し替える（docs/privacy.md）
  privacy: {
    title: "プライバシーポリシー",
    updated: "【制定日】",
    body: [
      "【運営者名】（以下「運営者」といいます）は、「風刺の広場」（以下「本サービス」といいます）における利用者の個人情報を、個人情報の保護に関する法律その他の法令を守って、次のとおり取り扱います。",
      { h: "1. 取得する情報" },
      { ul: [
        "アカウントの情報：メールアドレス、パスワード（暗号化した形で認証サービスが保存し、運営者は元の文字列を知ることができません）、表示名",
        "クリエイター登録の情報：クリエイター名、アイコンの文字、紹介文、申請時と作成権限の確認時に同意した事項と日時",
        "投稿・利用の情報：作品とその説明・出典、コメント、いいね、議論テーマへの投票、クリエイターのフォロー、月ごとの投稿数",
        "お支払いの情報：支払いの有無・対象月・金額。カード番号などの決済情報は決済代行事業者が取り扱い、本サービスでは保存しません（決済は準備中です）",
        "お問い合わせの情報：訂正・削除依頼などで送られた内容と連絡先",
        "アクセスの情報：IP アドレス、ブラウザの種類（User-Agent）、閲覧したページと日時、Cookie",
      ] },
      { h: "2. 利用する目的" },
      { ul: [
        "本サービスを提供するため（ログイン、投稿、コメント、いいね、投票、フォローなど）",
        "クリエイター登録の審査、作成権限の定期的な確認、投稿の審査のため",
        "月ごとの投稿数にもとづく料金の判定と、お支払いの確認のため",
        "閲覧数や注目度など、サービス内の統計を作るため（個人を特定しない形で集計します）",
        "利用規約や投稿ガイドラインに反する行為、不正なアクセス、閲覧数の水増しなどを防ぎ、対応するため",
        "お問い合わせや、権利侵害・誹謗中傷の申し立てに対応するため",
        "本サービスに関する重要なお知らせを送るため",
      ] },
      { h: "3. 公開される情報" },
      { ul: [
        "コメントには表示名を表示します。",
        "クリエイター名・アイコンの文字・紹介文・投稿した作品・フォロワー数は、クリエイターのページなどで公開します。",
        "いいね、投票、フォローについて、誰が行ったかは公開しません（件数だけを表示します）。",
        "メールアドレスは公開しません。運営者のうち、本サービスの運営に必要な者だけが見ることができます。",
      ] },
      { h: "4. Cookie" },
      "本サービスは、次の目的で Cookie を使います。広告や、外部のアクセス解析のための Cookie は使っていません。",
      { ul: [
        "ログインした状態を保つため",
        "同じブラウザで同じページを短い時間（30分）に開き直したときに、閲覧数を重ねて数えないため",
      ] },
      "ブラウザの設定で Cookie を無効にすると、ログインできなくなります。",
      { h: "5. 第三者への提供" },
      "運営者は、次の場合を除き、本人の同意なく個人情報を第三者に提供しません。",
      { ul: [
        "法令にもとづく場合（裁判所・警察などからの法令にもとづく照会を含みます）",
        "人の生命・身体・財産を守るために必要で、本人の同意を得ることが難しい場合",
        "権利侵害や誹謗中傷について、法令にもとづく発信者情報の開示請求を受けた場合",
      ] },
      { h: "6. 取り扱いの委託と外部サービス" },
      "本サービスの運営に必要な範囲で、個人情報の取り扱いを次の事業者に委託します。委託先は、契約などで適切に管理します。",
      { ul: [
        "Supabase（データベースとログインの認証）：データの保存先の国・地域は【保存先の国・地域】です",
        "【ホスティング事業者】（サイトの配信。アクセスの情報を記録します）：【所在国】",
        "【決済代行事業者】（料金のお支払い。決済の導入後）：【所在国】",
      ] },
      "外国にある事業者に委託する場合は、その国の個人情報の保護に関する制度と、委託先がとっている保護の措置を、お問い合わせに応じてお知らせします。",
      { h: "7. 保存する期間" },
      { ul: [
        "削除した作品・コメントは、削除から30日たつと完全に消去します。それまでの間は、誤った削除を元に戻すために保存します。",
        "月ごとの投稿数の記録、お支払いの記録、作成権限の確認の記録、運営による操作の記録は、料金の判定や不正の防止、申し立てへの対応のために、作品を削除した後も保存します。",
        "アカウントの削除を希望する場合は、下記の窓口にご連絡ください。投稿した作品やコメントの扱いを確認したうえで対応します。",
      ] },
      { h: "8. 安全管理" },
      "個人情報への不正なアクセス、漏えい、改ざんを防ぐため、通信の暗号化、データベースへのアクセスの制限（ブラウザから直接読み書きできない設定）、運営者の権限の管理などの措置をとります。",
      { h: "9. 開示・訂正・利用停止などの請求" },
      "本人から、保有する個人情報の利用目的の通知、開示、訂正・追加・削除、利用の停止・消去、第三者への提供の停止を求められた場合は、本人であることを確認したうえで、法令にしたがって遅滞なく対応します。下記の窓口にご連絡ください。",
      { h: "10. お問い合わせの窓口" },
      { ul: ["運営者：【運営者名】", "住所：【住所】", "代表者：【代表者名（法人の場合）】", "連絡先：【連絡先（メールアドレスまたはお問い合わせフォーム）】"] },
      { h: "11. このポリシーの変更" },
      "法令の改正やサービスの変更にあわせて、このポリシーを変更することがあります。重要な変更は、本サービス上でお知らせします。変更後のポリシーは、このページに掲載した時点から効力を持ちます。",
    ],
  },
  help: {
    title: "ヘルプ",
    body: [
      "社会問題DB：政策・社会課題を出典付きで整理しています。",
      "作品DB：作品の種類・カテゴリ・掲載時期などで風刺作品を絞り込めます。",
    ],
  },
};

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: pages[(await params).slug]?.title };
}

async function OperationCard() {
  const op = operationStatus(await getRepository().getCumulativeLikes());
  return (
    <section id="operation" className="card detail-card op-card" style={{ maxWidth: 820 }}>
      <h2>稼働状況</h2>
      <dl className="op-figures">
        <div>
          <dt>いいねの累計</dt>
          <dd>{op.total.toLocaleString("ja-JP")}</dd>
        </div>
        <div className="remaining">
          <dt>{op.ended ? "状態" : "稼働終了まで あと"}</dt>
          <dd>{op.ended ? "稼働終了" : op.remaining.toLocaleString("ja-JP")}</dd>
        </div>
        <div>
          <dt>上限</dt>
          <dd>{op.limit.toLocaleString("ja-JP")}</dd>
        </div>
      </dl>
      <div className="bar op-bar" role="progressbar" aria-valuenow={op.percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="bar-fill" style={{ width: `${op.percent}%` }} />
      </div>
      <p className="muted small" style={{ marginTop: 6 }}>
        進捗 {op.percent}% ・ いいねの累計が {op.limit.toLocaleString("ja-JP")} を超えた時点で運営を終了します。
      </p>
    </section>
  );
}

export default async function InfoPage({ params }: Props) {
  const { slug } = await params;
  const page = pages[slug];
  if (!page) notFound();
  return (
    <>
      <PageHeader crumbs={[{ label: "ホーム", href: "/" }, { label: page.title }]} title={page.title} />
      <div className="container" style={{ marginTop: 24 }}>
        {slug === "about" && <OperationCard />}
        <article className="card detail-card prose info-body" style={{ maxWidth: 820 }}>
          {page.body.map((b, i) =>
            typeof b === "string" ? (
              <p key={i}>{b}</p>
            ) : "h" in b ? (
              <h2 key={i}>{b.h}</h2>
            ) : (
              <ul key={i}>
                {b.ul.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            ),
          )}
          {page.updated && <p className="muted small">制定：{page.updated}</p>}
        </article>
      </div>
    </>
  );
}
