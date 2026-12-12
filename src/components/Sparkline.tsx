import type { TrendDirection } from "@/lib/types";

interface Props {
  values: number[];
  trend: TrendDirection;
  width?: number;
  height?: number;
}

const colors: Record<TrendDirection, string> = {
  surging: "var(--danger)",
  up: "var(--primary)",
  flat: "var(--primary)",
  down: "var(--muted)",
};

export function Sparkline({ values, trend, width = 64, height = 20 }: Props) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pad = 2;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = pad + (1 - (v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="sparkline">
      <polyline points={points} fill="none" stroke={colors[trend]} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** 移動平均で系列をならす（大きめのグラフ用） */
export function smooth(values: number[], window = 3): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}
