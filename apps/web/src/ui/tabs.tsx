import type { JSX } from "react";
import { cn } from "../lib/utils.js";

/** Underline choices for switching between mutually exclusive views. */
export function Tabs({
  tabs,
  value,
  onChange,
  className,
  label = "Choose view",
}: {
  tabs: string[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
  label?: string;
}): JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex min-h-12 min-w-0 gap-1 overflow-x-auto border-b border-border no-scrollbar", className)}
    >
      {tabs.map((t) => {
        const active = t === value;
        return (
          <button
            key={t}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(t)}
            className={cn(
              "relative min-h-11 shrink-0 whitespace-nowrap px-3 text-sm font-medium transition-colors",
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
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-invalid": ariaInvalid,
}: {
  options: string[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-invalid"?: boolean;
}): JSX.Element {
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={ariaLabelledBy}
      aria-invalid={ariaInvalid}
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "min-h-10 shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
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
