import type { JSX } from "react";
import { cn } from "../lib/utils.js";

/** Underline tabs (shadcn Tabs visual) — keyboard-accessible radiogroup. */
export function Tabs({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: string[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
}): JSX.Element {
  return (
    <div
      role="tablist"
      className={cn("flex gap-1 overflow-x-auto border-b border-border no-scrollbar", className)}
    >
      {tabs.map((t) => {
        const active = t === value;
        return (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t)}
            className={cn(
              "relative whitespace-nowrap px-3 pb-2 pt-1.5 text-sm font-medium transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t}
            {active && (
              <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Pill segmented control — for compact form choices. */
export function Segmented({
  options,
  value,
  onChange,
  className,
}: {
  options: string[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
}): JSX.Element {
  return (
    <div
      role="radiogroup"
      className={cn(
        "inline-flex w-fit items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "rounded-md px-3 py-1 text-sm font-medium transition-colors",
            o === value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
