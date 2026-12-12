import Link from "next/link";
import { MAJORITY_THRESHOLD } from "@/lib/citizen-interest";
import { formatDate } from "@/lib/format";
import type { CitizenInterest } from "@/lib/types";

/** 社会問題ページの「市民の関心」。該当がなければ何も表示しない */
export function CitizenInterestSection({ items }: { items: CitizenInterest[] }) {
  if (items.length === 0) return null;
  return (
    <section id="citizen-interest" className="card detail-card">
      <div className="section-head">
        <h2 style={{ margin: 0 }}>市民の関心</h2>
        <Link href="/debate#results" className="link-more">
          議論テーマの結果一覧 →
        </Link>
      </div>
      <ul className="interest-list">
        {items.map((c) => (
          <li key={c.pollId}>
            <div className="interest-q">
              {formatDate(c.endsAt)} 締切の議論テーマ「{c.question.replace(/\n/g, "")}」
            </div>
            <div className="interest-answer">
              <strong>{c.optionLabel}</strong>
              <span className="interest-pct">{c.percent}%</span>
            </div>
            <div className="bar">
              <div className="bar-fill" style={{ width: `${c.percent}%` }} />
            </div>
            <div className="muted small">
              {c.votes.toLocaleString("ja-JP")} / {c.totalVotes.toLocaleString("ja-JP")} 票
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">
        議論テーマの投票で、「その他」を除く選択肢が全投票数の{MAJORITY_THRESHOLD}%を超えた場合に、その選択肢と結び付く社会問題に表示しています。投票はログインユーザーによる1人1票で、無作為抽出の世論調査ではありません。
      </p>
    </section>
  );
}
