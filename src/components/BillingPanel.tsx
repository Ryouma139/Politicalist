import { feeLabel, monthLabel, type RuleStatus } from "@/lib/billing";

function ruleMessage(s: RuleStatus): string {
  if (s.paid) return `今月分は支払い済みです（${feeLabel(s.rule)}）。投稿できます。`;
  if (s.blocked) return `${s.rule.threshold}件目以降の投稿にはお支払いが必要です。今月はこれ以上投稿できません。`;
  return `無料で投稿できるのはあと${s.freeRemaining}件です（${s.rule.threshold}件目から有料）。`;
}

export function BillingPanel({ month, statuses }: { month: string; statuses: RuleStatus[] }) {
  const blocked = statuses.filter((s) => s.blocked);
  return (
    <section className="card detail-card" id="billing">
      <h2>{monthLabel(month)}の投稿数と料金</h2>
      {blocked.length > 0 ? (
        <div className="error-box" role="alert">
          <strong>投稿が停止されています</strong>
          <p>
            {blocked.map((s) => s.rule.label).join("・")}
            は今月の上限に達したため、お支払いが済むまで投稿できません（{feeLabel(blocked[0].rule)}）。
          </p>
          <button type="button" className="btn btn-sm btn-outline" disabled>
            支払う（準備中）
          </button>
        </div>
      ) : (
        <p className="billing-summary">今月は無料で投稿できます。</p>
      )}
      <ul className="billing-rules">
        {statuses.map((s) => {
          const pct = Math.min(100, Math.round((s.count / s.rule.threshold) * 100));
          return (
            <li key={s.rule.id}>
              <div className="billing-row">
                <strong>{s.rule.label}</strong>
                <span>
                  <strong>{s.count}</strong> / {s.rule.threshold} 件
                </span>
              </div>
              <div className="bar">
                <div className={`bar-fill${s.blocked ? " danger" : ""}`} style={{ width: `${pct}%` }} />
              </div>
              <div className={s.blocked ? "form-error small" : "muted small"} style={{ margin: "4px 0 0" }}>
                {ruleMessage(s)}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="muted small">
        日本時間の暦月ごとに、受け付けた投稿の数を種類別に数えます。各種類とも{statuses[0]?.rule.threshold ?? 30}
        件目からは、その月の料金を支払うまで投稿できません。投稿を削除しても件数は減りません。風刺コラム・動画は対象外です。
        決済機能は準備中です。
      </p>
    </section>
  );
}
