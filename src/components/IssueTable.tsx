import Link from "next/link";
import { categoryNames, formatDate, trendLabels } from "@/lib/format";
import type { IssueWithStats } from "@/lib/types";
import { COLUMN_HELP, HelpMark } from "./MetricsGuide";
import { Sparkline } from "./Sparkline";

/**
 * @param helpHref 見出しの「?」の飛び先。一覧ページ内なら "#metrics-guide"、
 *                 それ以外（ホームなど）は "/issues#metrics-guide"。
 */
export function IssueTable({
  issues,
  helpHref = "/issues#metrics-guide",
}: {
  issues: IssueWithStats[];
  helpHref?: string;
}) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>
            社会問題 <HelpMark text={COLUMN_HELP.issue} href={helpHref} />
          </th>
          <th className="hide-sm">
            カテゴリ <HelpMark text={COLUMN_HELP.category} href={helpHref} />
          </th>
          <th className="num">
            関連作品 <HelpMark text={COLUMN_HELP.works} href={helpHref} />
          </th>
          <th className="num hide-sm">
            出典 <HelpMark text={COLUMN_HELP.sources} href={helpHref} />
          </th>
          <th>
            注目度（30日） <HelpMark text={COLUMN_HELP.attention} href={helpHref} />
          </th>
          <th className="hide-sm">
            最終更新 <HelpMark text={COLUMN_HELP.updated} href={helpHref} />
          </th>
        </tr>
      </thead>
      <tbody>
        {issues.map((issue) => (
          <tr key={issue.id}>
            <td>
              <Link href={`/issues/${issue.slug}`} className="issue-name">
                {issue.title}
              </Link>
              <span className="issue-sum">{issue.summary}</span>
              {issue.citizenInterests.length > 0 && (
                <Link
                  href={`/issues/${issue.slug}#citizen-interest`}
                  className="interest-badge"
                  title={`議論テーマ「${issue.citizenInterests[0].question.replace(/\n/g, "")}」で「${issue.citizenInterests[0].optionLabel}」が${issue.citizenInterests[0].percent}%`}
                >
                  市民の関心 {issue.citizenInterests[0].percent}%
                </Link>
              )}
            </td>
            <td className="hide-sm">{categoryNames[issue.categoryId]}</td>
            <td className="num">{issue.workCount}</td>
            <td className="num hide-sm">{issue.sources.length}</td>
            <td>
              <span
                className="trend-cell"
                title={`30日合計 ${issue.attention30d.toLocaleString("ja-JP")}pt ・ 前週比 ${issue.weekChange >= 0 ? "+" : ""}${issue.weekChange}%`}
              >
                <Sparkline values={issue.attentionSeries} trend={issue.trend} />
                <span className={issue.trend === "surging" ? "trend-surging" : undefined}>
                  {trendLabels[issue.trend]}
                  <span className="trend-pct">
                    {issue.weekChange >= 0 ? "+" : ""}
                    {issue.weekChange}%
                  </span>
                </span>
              </span>
            </td>
            <td className="hide-sm">{formatDate(issue.updatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
