/** Small app-level composites: Sheet (modal), PointsBar, TripleRing, WeekDots. */

import { useEffect, useRef, type JSX, type ReactNode } from "react";
import { Ring } from "@ne0/neo-ui";

/** Bottom sheet (phone) — fixed-height rows never shrink text containers. */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const first = ref.current?.querySelector<HTMLElement>("input, textarea, button, select");
    first?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="neo-scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="neo-sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="neo-sheet__handle" aria-hidden="true" />
        <h2 className="neo-section" style={{ margin: "0 0 var(--sp-m)" }}>{title}</h2>
        <div style={{ display: "grid", gap: "var(--sp-m)" }}>{children}</div>
      </div>
    </div>
  );
}

export function PointsBar({ points, goal }: { points: number; goal: number }): JSX.Element {
  const pct = goal > 0 ? Math.min(100, (points / goal) * 100) : 0;
  const met = points >= goal;
  return (
    <div style={{ display: "grid", gap: "var(--sp-xs)" }}>
      <div className="neo-hbar__track">
        <div
          className="neo-hbar__fill"
          style={{ width: `${pct}%`, background: met ? "var(--success)" : "var(--accent)" }}
        />
      </div>
      <span className="neo-mono-body">
        {points} / {goal} pts{met ? " · goal met ✓" : ""}
      </span>
    </div>
  );
}

/** TripleRing — 3 concentric rings + legend (§3.2): Blocks / Tasks / Habits. */
export function TripleRing({
  blocks,
  tasks,
  habits,
  size = 120,
}: {
  blocks: number;
  tasks: number;
  habits: number;
  size?: number;
}): JSX.Element {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-l)" }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <Ring size={size} stroke={8} progress={blocks} center={<span className="neo-mono-body">{Math.round(blocks * 100)}%</span>} />
        <div style={{ position: "absolute", inset: 12 }}>
          <Ring size={size - 24} stroke={8} progress={tasks} />
        </div>
        <div style={{ position: "absolute", inset: 24 }}>
          <Ring size={size - 48} stroke={8} progress={habits} />
        </div>
      </div>
      <div style={{ display: "grid", gap: "var(--sp-xs)", fontSize: "var(--type-body-small-size)" }}>
        <Legend color="var(--accent)" label="Blocks" frac={blocks} />
        <Legend color="var(--info)" label="Tasks" frac={tasks} />
        <Legend color="var(--flame)" label="Habits" frac={habits} />
      </div>
    </div>
  );
}

function Legend({ color, label, frac }: { color: string; label: string; frac: number }): JSX.Element {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: "var(--sp-s)" }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
      <span>{label}</span>
      <span className="neo-mono-body">{Math.round(frac * 100)}%</span>
    </span>
  );
}

/** Week dots for S09: ✓ kept, ❄ frozen, today ringed. */
export function WeekDots({
  days,
  today,
}: {
  days: { date: string; status: "kept" | "missed" | "rest" | "frozen" }[];
  today: string;
}): JSX.Element {
  return (
    <div style={{ display: "flex", gap: "var(--sp-m)", justifyContent: "space-between" }}>
      {days.map((d) => (
        <div
          key={d.date}
          title={`${d.date} · ${d.status}`}
          style={{
            width: 36,
            height: 36,
            display: "grid",
            placeItems: "center",
            borderRadius: "50%",
            border: d.date === today ? "2px solid var(--accent)" : "1px solid var(--outline)",
            background:
              d.status === "kept"
                ? "var(--success-bg)"
                : d.status === "frozen"
                  ? "var(--info-bg)"
                  : "var(--surface-alt)",
            color: d.status === "kept" ? "var(--success)" : d.status === "frozen" ? "var(--info)" : "var(--text-tertiary)",
            fontWeight: 700,
          }}
        >
          {d.status === "kept" ? "✓" : d.status === "frozen" ? "❄" : d.status === "rest" ? "–" : ""}
        </div>
      ))}
    </div>
  );
}
