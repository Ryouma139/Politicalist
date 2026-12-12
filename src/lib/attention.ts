// 「注目度」指標の定義。計算式・重み・判定しきい値はすべてここに集約し、
// 画面上の説明文（MetricsGuide など）もこの定数から生成する。

import type { DailyMetrics, TrendDirection } from "./types";

export type MetricKey = keyof DailyMetrics;

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit: string;
  /** 注目度スコアへの換算係数（1単位あたりのポイント） */
  weight: number;
  weightLabel: string;
  description: string;
}

export const METRICS: MetricDef[] = [
  {
    key: "views",
    label: "閲覧数",
    unit: "回",
    weight: 0.01,
    weightLabel: "100閲覧 = 1pt",
    description: "社会問題ページと関連作品ページの閲覧数の合計（同一ユーザーの短時間の再読込は除外）。",
  },
  {
    key: "posts",
    label: "作品投稿",
    unit: "件",
    weight: 5,
    weightLabel: "1件 = 5pt",
    description: "その日にこの社会問題へ紐づけて公開された風刺作品の数。",
  },
  {
    key: "comments",
    label: "議論コメント",
    unit: "件",
    weight: 0.5,
    weightLabel: "1件 = 0.5pt",
    description: "問題ページ・関連作品・議論テーマに投稿されたコメント数（削除・非表示分は除外）。",
  },
  {
    key: "mentions",
    label: "ニュース言及",
    unit: "件",
    weight: 3,
    weightLabel: "1件 = 3pt",
    description: "提携ニュースソースのうち、この問題のキーワードを見出し・本文に含む記事数。",
  },
];

/** 前週比の判定しきい値（%）。上から順に評価する */
export const TREND_RULES: { trend: TrendDirection; label: string; min: number; rule: string }[] = [
  { trend: "surging", label: "急上昇", min: 20, rule: "前週比 +20% 以上" },
  { trend: "up", label: "上昇", min: 5, rule: "前週比 +5% 以上 +20% 未満" },
  { trend: "flat", label: "横ばい", min: -5, rule: "前週比 -5% 超 +5% 未満" },
  { trend: "down", label: "下降", min: -Infinity, rule: "前週比 -5% 以下" },
];

export const ATTENTION_FORMULA = METRICS.map((m) => `${m.label}×${m.weight}`).join(" ＋ ");

/** 1日分のスコア */
export function dailyScore(m: DailyMetrics, day: number): number {
  return METRICS.reduce((sum, def) => sum + m[def.key][day] * def.weight, 0);
}

/** 30日分の注目度スコア系列（小数1桁に丸め） */
export function attentionSeries(m: DailyMetrics): number[] {
  return m.views.map((_, d) => Math.round(dailyScore(m, d) * 10) / 10);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** 直近7日と、その前の7日の合計を比較した変化率（%） */
export function weekOverWeek(series: number[]): { recent: number; previous: number; change: number } {
  const recent = sum(series.slice(-7));
  const previous = sum(series.slice(-14, -7));
  const change = previous === 0 ? 0 : Math.round(((recent - previous) / previous) * 1000) / 10;
  return { recent: Math.round(recent), previous: Math.round(previous), change };
}

export function classifyTrend(change: number): TrendDirection {
  return TREND_RULES.find((r) => change >= r.min)!.trend;
}

/** 内訳: 各要素の30日合計と、スコアに占める割合 */
export function breakdown(m: DailyMetrics) {
  const rows = METRICS.map((def) => {
    const raw = sum(m[def.key]);
    return { ...def, raw, points: raw * def.weight };
  });
  const total = sum(rows.map((r) => r.points)) || 1;
  return rows.map((r) => ({ ...r, share: Math.round((r.points / total) * 1000) / 10 }));
}
