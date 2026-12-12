import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/Breadcrumb";
import { operationStatus } from "@/lib/operation";
import { getRepository } from "@/lib/repository";

// 運営系の静的ページ。本文は仮置き。CMS導入時はここをCMS取得に置き換える。
const pages: Record<string, { title: string; body: string[] }> = {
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
  privacy: {
    title: "プライバシーポリシー",
    body: ["本サービスにおける個人情報の取り扱いについて定めます。（本文は準備中です）"],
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
        <article className="card detail-card prose" style={{ maxWidth: 820 }}>
          {page.body.map((p) => (
            <p key={p} style={{ marginBottom: 12 }}>
              {p}
            </p>
          ))}
        </article>
      </div>
    </>
  );
}
