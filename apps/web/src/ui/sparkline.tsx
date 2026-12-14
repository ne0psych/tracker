import type { JSX } from "react";

/** Compact sparkline — used by journal trends and insights. */
export function Sparkline({
  values,
  width = 160,
  height = 36,
}: {
  values: number[];
  width?: number;
  height?: number;
}): JSX.Element {
  const real = values.filter((v) => v > 0);
  if (real.length < 2) {
    return (
      <div
        className="flex min-w-0 items-center gap-3"
        style={{ minHeight: height }}
        role="img"
        aria-label="Trend appears after two rated entries"
      >
        <span className="h-px min-w-6 flex-1 border-t border-dashed border-border" aria-hidden="true" />
        <span className="shrink-0 text-xs text-muted-foreground">Add another rating to see a trend</span>
      </div>
    );
  }
  const max = Math.max(...real, 1);
  const pts: string[] = [];
  let started = false;
  values.forEach((v, i) => {
    const x = values.length > 1 ? (i / (values.length - 1)) * width : 0;
    const y = v > 0 ? height - (v / max) * (height - 4) - 2 : height - 2;
    pts.push(`${started ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`);
    if (v > 0) started = true;
  });
  return (
    <svg width={width} height={height} className="max-w-full" aria-hidden="true">
      <path d={pts.join(" ")} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
