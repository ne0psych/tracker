import type { ButtonHTMLAttributes, JSX } from "react";
import { cn } from "../lib/utils.js";

type Variant = "default" | "secondary" | "outline" | "ghost" | "destructive";
type Size = "sm" | "default" | "lg" | "icon";

const VARIANTS: Record<Variant, string> = {
  default:
    "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 active:bg-primary/80",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
  outline:
    "border border-border bg-transparent hover:bg-accent hover:text-accent-foreground",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  destructive:
    "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-10 px-3 text-sm md:min-h-9",
  default: "min-h-11 px-4 text-sm md:min-h-10",
  lg: "min-h-12 px-6 text-base",
  icon: "size-11 md:size-10",
};

export function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
}): JSX.Element {
  return (
    <button
      className={cn(
        "inline-flex max-w-full items-center justify-center gap-2 whitespace-normal text-center leading-5 rounded-lg font-medium transition-colors active:scale-[0.98] sm:whitespace-nowrap",
        "focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
        "ui-button [&_svg]:pointer-events-none [&_svg]:shrink-0",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

export { VARIANTS as buttonVariants };
