/** Core surfaces & actions — port of NeoCard, NeoSectionHeader, NeoChip,
    NeoCallout, NeoButton*, NeoFab, NeoRuleCard. */

import type { ButtonHTMLAttributes, JSX, ReactNode } from "react";
import { Icon, type IconName } from "./Icon.js";

export function Card({
  children,
  inset,
  onClick,
  className = "",
}: {
  children: ReactNode;
  inset?: boolean;
  onClick?: () => void;
  className?: string;
}): JSX.Element {
  const cls = `neo-card ${inset ? "neo-card--inset" : ""} ${onClick ? "neo-card--clickable" : ""} ${className}`;
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} style={{ width: "100%" }}>
        {children}
      </button>
    );
  }
  return <div className={cls}>{children}</div>;
}

export function SectionHeader({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
}): JSX.Element {
  return (
    <div className="neo-section-header">
      <h2 className="neo-section" style={{ margin: 0 }}>
        {title}
        {count !== undefined && (
          <span className="neo-mono-body" style={{ marginInlineStart: "var(--sp-s)" }}>
            {count}
          </span>
        )}
      </h2>
      {actionLabel && onAction && (
        <button type="button" className="neo-section-header__action" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Chip({
  label,
  selected,
  icon,
  onClick,
}: {
  label: string;
  selected?: boolean;
  icon?: IconName;
  onClick?: () => void;
}): JSX.Element {
  const cls = `neo-chip ${selected ? "neo-chip--selected" : ""} ${onClick ? "" : "neo-chip--fact"}`;
  if (!onClick) {
    return (
      <span className={cls}>
        {icon && <Icon name={icon} size={16} />}
        {label}
        {selected && <span aria-hidden="true">✓</span>}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      aria-pressed={selected}
      onClick={onClick}
    >
      {icon && <Icon name={icon} size={16} />}
      {label}
      {selected && <span aria-hidden="true">✓</span>}
    </button>
  );
}

export type ButtonVariant = "primary" | "secondary" | "tonal" | "danger";

export function Button({
  variant = "primary",
  label,
  icon,
  compact,
  fullWidth,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  label: string;
  icon?: IconName;
  compact?: boolean;
  fullWidth?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      className={`neo-btn neo-btn--${variant} ${compact ? "neo-btn--compact" : ""}`}
      style={fullWidth ? { width: "100%" } : undefined}
      {...rest}
    >
      {icon && <Icon name={icon} size={20} />}
      {label}
    </button>
  );
}

const CALLOUT_ICONS: Record<string, IconName> = {
  info: "info",
  warning: "warning",
  danger: "warning",
  neutral: "info",
};

export function Callout({
  kind = "info",
  children,
}: {
  kind?: "info" | "warning" | "danger" | "neutral";
  children: ReactNode;
}): JSX.Element {
  return (
    <div className={`neo-callout neo-callout--${kind}`} role={kind === "danger" ? "alert" : "note"}>
      <span className="neo-callout__icon">
        <Icon name={CALLOUT_ICONS[kind] ?? "info"} size={20} />
      </span>
      <div>{children}</div>
    </div>
  );
}

export function Fab({
  icon,
  label,
  onClick,
}: {
  icon: IconName;
  label?: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <button type="button" className="neo-fab" onClick={onClick} aria-label={label ?? "Add"}>
      <Icon name={icon} size={24} />
      {label && <span>{label}</span>}
    </button>
  );
}

export function RuleCard({ ruleId, text }: { ruleId: string; text: string }): JSX.Element {
  return (
    <div className="neo-rule-card">
      <span className="neo-mono-label">{ruleId}</span>
      <span className="neo-rule-card__text">{text}</span>
    </div>
  );
}
