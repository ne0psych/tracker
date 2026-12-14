import { cloneElement, isValidElement, useId, type InputHTMLAttributes, type JSX, type LabelHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "../lib/utils.js";

export function Input({ className, type = "text", ...props }: InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base shadow-none transition-colors md:h-10 md:text-sm",
        "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>): JSX.Element {
  return (
    <textarea
      className={cn(
        "flex min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-base transition-colors md:text-sm",
        "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return <select className={cn("flex h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-base transition-colors md:h-10 md:text-sm", "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50", className)} {...props} />;
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>): JSX.Element {
  return (
    <label
      className={cn("text-sm font-medium leading-none text-foreground/90", className)}
      {...props}
    />
  );
}

export function Field({
  label,
  error,
  children,
  className,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}): JSX.Element {
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const controlId = isValidElement<Record<string, unknown>>(children) && typeof children.props.id === "string"
    ? children.props.id
    : id;
  const control = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(children, {
        id: controlId,
        "aria-labelledby": children.props["aria-labelledby"] ?? labelId,
        ...(error ? {
          "aria-invalid": true,
          "aria-describedby": [children.props["aria-describedby"], errorId].filter(Boolean).join(" "),
        } : {}),
      } as Record<string, unknown>)
    : children;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label id={labelId} htmlFor={controlId}>{label}</Label>
      {control}
      {error && <p id={errorId} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
