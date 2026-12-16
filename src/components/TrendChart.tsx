import type { TrendDirection } from "@/lib/types";
import { smooth } from "./Sparkline";

const stroke: Record<TrendDirection, string> = {
  surging: "var(--danger)",
  up: "var(--primary)",
  flat: "var(--primary)",
  down: "var(--muted)",
};

/** 30日間の注目度を示す面グラフ（ライブラリ不要のSVG） */
export function TrendChart({
  values,
  trend,
  height = 160,
  showAxis = true,
}: {
  values: number[];
  trend: TrendDirection;
  height?: number;
  showAxis?: boolean;
}) {
  const width = 600;
  const padL = showAxis ? 32 : 0;
  const padB = showAxis ? 20 : 0;
  const data = smooth(values);
  // データがすべて0（集計を始めたばかり・数値を消した直後）のときは、0で割らないよう縦軸の上限を1にする
  const max = Math.max(...data) * 1.1 || 1;
  const x = (i: number) => padL + (i / (data.length - 1)) * (width - padL);
  const y = (v: number) => (1 - v / max) * (height - padB - 4) + 4;
  const line = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${padL},${height - padB} ${line} ${width},${height - padB}`;
  const ticks = [0, 0.5, 1].map((r) => Math.round(max * r));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="30日間の注目度推移">
      {showAxis &&
        ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width} y1={y(t)} y2={y(t)} stroke="var(--border)" />
            <text x={padL - 6} y={y(t) + 4} fontSize="10" textAnchor="end" fill="var(--muted)">
              {t}
            </text>
          </g>
        ))}
      <polygon points={area} fill={stroke[trend]} opacity="0.08" />
      <polyline points={line} fill="none" stroke={stroke[trend]} strokeWidth="2" strokeLinejoin="round" />
      {showAxis && (
        <>
          <text x={padL} y={height - 4} fontSize="10" fill="var(--muted)">
            30日前
          </text>
          <text x={width} y={height - 4} fontSize="10" fill="var(--muted)" textAnchor="end">
            今日
          </text>
        </>
      )}
    </svg>
  );
}
