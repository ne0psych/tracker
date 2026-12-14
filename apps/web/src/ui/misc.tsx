import type { JSX, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils.js";

/** Page scaffold: centered content column + consistent header. */
export function Page({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-5xl min-w-0 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-6 lg:pb-10",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="mb-5 grid min-w-0 grid-cols-1 gap-3 sm:mb-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
      <div className="min-w-0">
        <h1 className="break-words text-xl font-bold leading-7 tracking-tight sm:text-2xl sm:leading-8">{title}</h1>
        {description && <p className="mt-1 max-w-prose break-words text-sm leading-5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:justify-end">{actions}</div>}
    </div>
  );
}

/** Stat card — dashboard metric with optional icon + hint. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  className?: string;
}): JSX.Element {
  return (
    <div
      className={cn(
        "min-w-0 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/30 sm:p-4",
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <span className="min-w-0 break-words text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
      </div>
      <p className="mt-2 min-w-0 break-words text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <section className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-6 py-14 text-center" role="status">
      <div className="flex size-11 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </section>
  );
}

export function Progress({
  value,
  className,
  barClassName,
  label = "Progress",
}: {
  /** 0..1 */
  value: number;
  className?: string;
  barClassName?: string;
  label?: string;
}): JSX.Element {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}%`}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full bg-primary transition-all", barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Avatar({ name = "N" }: { name?: string }): JSX.Element {
  return (
    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

export function Callout({
  tone = "info",
  icon: Icon,
  children,
  className,
}: {
  tone?: "info" | "warning" | "destructive" | "primary";
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  const tones: Record<string, string> = {
    info: "border-sky-500/25 bg-sky-500/10 text-foreground",
    warning: "border-amber-500/25 bg-amber-500/10 text-foreground",
    destructive: "border-destructive/25 bg-destructive/10 text-foreground",
    primary: "border-primary/25 bg-primary/10 text-foreground",
  };
  return (
    <div
      role={tone === "destructive" ? "alert" : "status"}
      aria-live={tone === "destructive" ? "assertive" : "polite"}
      className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-sm", tones[tone], className)}
    >
      {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Ring gauge (focus timer, completion). SVG, CSP-safe inline attrs only. */
export function Ring({
  size,
  stroke = 10,
  progress,
  children,
  className,
}: {
  size: number;
  stroke?: number;
  /** 0..1 */
  progress: number;
  children?: ReactNode;
  className?: string;
}): JSX.Element {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(1, Math.max(0, progress));
  return (
    <div className={cn("relative inline-grid place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="block shrink-0 -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped)}
          className="stroke-primary transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}
