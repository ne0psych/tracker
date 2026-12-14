import type { JSX } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils.js";

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  "aria-label": ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  "aria-label"?: string;
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={cn(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-transparent transition-colors",
        "focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        "hover:bg-accent/50",
      )}
      onClick={() => onCheckedChange(!checked)}
    >
      <span
        className={cn(
          "pointer-events-none relative block h-[22px] w-9 rounded-full transition-colors",
          checked ? "bg-primary" : "bg-input",
        )}
      ><span className={cn("absolute top-[3px] size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-[3px]")} /></span>
    </button>
  );
}

/** Settings row: title + description on the left, control on the right. */
export function SettingRow({
  title,
  description,
  children,
  onClick,
  icon: Icon,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  onClick?: () => void;
  icon?: LucideIcon;
}): JSX.Element {
  const body = (
    <>
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
        {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground sm:mt-0" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{title}</p>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
      {onClick && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-14 w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-accent/50 sm:items-center sm:gap-4 sm:py-3"
      >
        {body}
      </button>
    );
  }
  return <div className="flex min-h-14 items-start justify-between gap-3 px-3 py-2 sm:items-center sm:gap-4 sm:py-3">{body}</div>;
}
