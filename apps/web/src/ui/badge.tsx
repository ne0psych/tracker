import type { HTMLAttributes, JSX } from "react";
import { cn } from "../lib/utils.js";

type Variant =
  | "default"
  | "secondary"
  | "outline"
  | "success"
  | "warning"
  | "destructive"
  | "info"
  | "primary";

const VARIANTS: Record<Variant, string> = {
  default: "bg-primary/15 text-primary border-primary/25",
  primary: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  outline: "text-muted-foreground border-border",
  success: "bg-emerald-500/15 text-emerald-500 border-emerald-500/25",
  warning: "bg-amber-500/15 text-amber-500 border-amber-500/25",
  destructive: "bg-destructive/15 text-destructive border-destructive/25",
  info: "bg-sky-500/15 text-sky-500 border-sky-500/25",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: Variant }): JSX.Element {
  return (
    <span
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
