import { ATTENTION_FORMULA, METRICS, TREND_RULES } from "@/lib/attention";

/** 社会問題DBの各列の定義。表の見出しにある「?」からここへ飛ぶ。 */
export const COLUMN_HELP = {
  issue: "編集部が政策・社会課題の単位で登録した項目。下段は1行の要約。",
  category: "9つの社会問題カテゴリのうち、最も関係の深い1つ。",
  works: "この社会問題に紐づけて公開されている風刺作品の数（非公開・削除済みを除く）。",
  sources: "問題ページに登録された出典の数。公的統計・政府資料・報道記事など、編集部が内容を確認したもの。",
  attention: "閲覧・作品投稿・議論コメント・ニュース言及を重み付けして合計した日次スコア。グラフは直近30日の推移、ラベルは前週比による判定。",
  updated: "概要・出典・データのいずれかを編集部が最後に更新した日。",
} as const;

export function HelpMark({ text, href = "#metrics-guide" }: { text: string; href?: string }) {
  return (
    <a href={href} className="help-mark" title={text} aria-label={`説明: ${text}`}>
      ?
    </a>
  );
}

export function MetricsGuide() {
  return (
    <section id="metrics-guide" className="card detail-card metrics-guide">
      <h2>各項目の見方</h2>
      <dl className="guide-list">
        <dt>社会問題</dt>
        <dd>{COLUMN_HELP.issue}</dd>
        <dt>カテゴリ</dt>
        <dd>{COLUMN_HELP.category}</dd>
        <dt>関連作品</dt>
        <dd>{COLUMN_HELP.works}</dd>
        <dt>出典</dt>
        <dd>{COLUMN_HELP.sources}</dd>
        <dt>最終更新</dt>
        <dd>{COLUMN_HELP.updated}</dd>
        <dt>注目度（30日）</dt>
        <dd>
          <p>{COLUMN_HELP.attention}</p>
          <p className="formula">
            日次スコア ＝ {ATTENTION_FORMULA}
          </p>
          <table className="data-table guide-table">
            <thead>
              <tr>
                <th>要素</th>
                <th>換算</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => (
                <tr key={m.key}>
                  <td style={{ whiteSpace: "nowrap" }}>{m.label}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{m.weightLabel}</td>
                  <td>{m.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginTop: 12 }}>
            傾向ラベルは、直近7日間のスコア合計を、その前の7日間の合計と比べた<strong>前週比</strong>で判定します。
          </p>
          <ul className="rule-list">
            {TREND_RULES.map((r) => (
              <li key={r.trend}>
                <span className={`trend-pill trend-${r.trend}`}>{r.label}</span>
                {r.rule}
              </li>
            ))}
          </ul>
          <p style={{ marginTop: 12 }}>
            一覧の「注目度順」は、30日間のスコア合計が大きい順に並べています。
          </p>
          <p className="muted small" style={{ marginTop: 8 }}>
            重みは、行動の「重さ」（閲覧より作品投稿やニュース報道の方が関心の強さを表す）と、各要素の件数の規模の差を踏まえて設定しています。
            ボットによる閲覧や、同じユーザーの連続コメントは集計から除外します。
          </p>
        </dd>
      </dl>
    </section>
  );
}
