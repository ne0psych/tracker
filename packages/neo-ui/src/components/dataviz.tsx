/** Data-viz components — port of NeoRing, NeoStreakBadge, NeoSparkline,
    NeoHBar / NeoBarChart (stub bars for zero). */

import type { JSX } from "react";
import { Icon } from "./Icon.js";

export function Ring({
  size,
  stroke = 10,
  progress,
  center,
}: {
  size: number;
  stroke?: number;
  /** 0..1 */
  progress: number;
  center?: React.ReactNode;
}): JSX.Element {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(1, Math.max(0, progress));
  return (
    <div className="neo-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="neo-ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="neo-ring__bar"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped)}
        />
      </svg>
      <div className="neo-ring__center">{center}</div>
    </div>
  );
}

/** Outline flame at 0, filled flame above (§3.2). */
export function StreakBadge({ count, size = 24 }: { count: number; size?: number }): JSX.Element {
  return (
    <span
      className="neo-streak-badge"
      title={`${count} day streak`}
      style={{ opacity: count > 0 ? 1 : 0.45 }}
    >
      <Icon name="flame" size={size} />
    </span>
  );
}

export function Sparkline({
  values,
  width = 120,
  height = 36,
}: {
  values: number[];
  width?: number;
  height?: number;
}): JSX.Element {
  if (values.length < 2) {
    return <svg width={width} height={height} aria-hidden="true" />;
  }
  const max = Math.max(...values, 1);
  const step = width / (values.length - 1);
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * (height - 4) - 2).toFixed(1)}`)
    .join(" ");
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function HBar({
  label,
  value,
  max,
  valueText,
}: {
  label: string;
  value: number;
  max: number;
  valueText?: string;
}): JSX.Element {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="neo-hbar">
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="neo-mono-body">{valueText ?? value}</span>
      </div>
      <div className="neo-hbar__track">
        <div className="neo-hbar__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Vertical bars; zero values render as stub bars (§3.2). */
export function BarChart({
  values,
  labels,
  height = 96,
}: {
  values: number[];
  labels?: string[];
  height?: number;
}): JSX.Element {
  const max = Math.max(...values, 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: "var(--sp-s)", height }}>
      {values.map((v, i) => {
        const pct = (v / max) * 100;
        return (
          <div key={i} style={{ flex: 1, display: "grid", gap: 4, justifyItems: "center", height: "100%", alignItems: "end" }}>
            <div
              title={labels?.[i]}
              style={{
                width: "100%",
                height: v === 0 ? 2 : `${Math.max(pct, 2)}%`,
                minHeight: 2,
                borderRadius: 4,
                background: v === 0 ? "var(--outline)" : "var(--accent)",
              }}
            />
            {labels?.[i] && <span className="neo-mono-label">{labels[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}
