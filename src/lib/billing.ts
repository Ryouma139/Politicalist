// 課金ルール。しきい値・対象種別・料金はすべてここで設定する。
// 実際の決済（Stripe など）は未実装。ここでは「課金対象かどうか」の判定だけを行う。

import type { WorkType } from "./types";

export interface BillingRule {
  id: string;
  label: string;
  /** この種別の投稿数を合算して数える */
  types: WorkType[];
  /** 月間投稿数がこの値以上になった月は課金対象 */
  threshold: number;
  /** 月額料金（円）。null = 未定 */
  feeYen: number | null;
}

/**
 * - 漫画（1コマ・4コマ）とイラストを別々に数え、それぞれ月30件以上で課金対象。
 * - 風刺コラム・動画は課金の対象外（ルールに含めていない）。
 * 対象を変えるときは types を、件数を変えるときは threshold を編集する。
 */
export const BILLING_RULES: BillingRule[] = [
  { id: "manga", label: "漫画（1コマ・4コマ）", types: ["one-panel", "four-panel"], threshold: 30, feeYen: null },
  { id: "illustration", label: "イラスト", types: ["illustration"], threshold: 30, feeYen: null },
];

/** 課金の集計期間は日本時間の暦月。"2026-12" の形式 */
export function monthKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  return `${y}年${Number(m)}月`;
}

export interface RuleStatus {
  rule: BillingRule;
  count: number;
  /** 無料で投稿できる残り件数（threshold - 1 件までが無料） */
  freeRemaining: number;
  /** この月の料金を支払い済みか */
  paid: boolean;
  /** 今月は課金対象（件数が threshold 以上） */
  billable: boolean;
  /** 未払いのため、この種類はこれ以上投稿できない（次の投稿が threshold 件目以降になる） */
  blocked: boolean;
}

/**
 * 種別ごとの月間投稿数から、ルールごとの状態を出す。
 * threshold 件目以降の投稿は、その月の料金を支払うまで受け付けない（エラー）。
 */
export function evaluateBilling(
  countsByType: Partial<Record<WorkType, number>>,
  paidRuleIds: readonly string[] = [],
): RuleStatus[] {
  return BILLING_RULES.map((rule) => {
    const count = rule.types.reduce((sum, t) => sum + (countsByType[t] ?? 0), 0);
    const paid = paidRuleIds.includes(rule.id);
    return {
      rule,
      count,
      freeRemaining: Math.max(0, rule.threshold - 1 - count),
      paid,
      billable: count >= rule.threshold,
      blocked: !paid && count + 1 >= rule.threshold,
    };
  });
}

/** type の作品を次に投稿しようとしたとき、未払いで止まるルール（なければ null） */
export function blockingRule(
  countsByType: Partial<Record<WorkType, number>>,
  type: WorkType,
  paidRuleIds: readonly string[] = [],
): RuleStatus | null {
  return evaluateBilling(countsByType, paidRuleIds).find((s) => s.blocked && s.rule.types.includes(type)) ?? null;
}

export function paymentRequiredMessage(s: RuleStatus): string {
  return `今月の${s.rule.label}の投稿が${s.count}件に達しています。${s.rule.threshold}件目以降の投稿には今月分のお支払い（${feeLabel(s.rule)}）が必要です。`;
}

export function feeLabel(rule: BillingRule): string {
  return rule.feeYen === null ? "金額未定" : `月額 ${rule.feeYen.toLocaleString("ja-JP")}円`;
}
