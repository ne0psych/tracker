/** Rows, fields & collection states — port of NeoListRow, NeoTextField,
    NeoSwitchRow, NeoSegmented, NeoEmptyState, NeoSearchField. */

import type { InputHTMLAttributes, JSX, ReactNode, TextareaHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon.js";

export function ListRow({
  icon,
  title,
  titleColor,
  subtitle,
  subtitleMono,
  trailing,
  onClick,
}: {
  icon?: IconName;
  title: ReactNode;
  titleColor?: string;
  subtitle?: ReactNode;
  subtitleMono?: boolean;
  trailing?: ReactNode;
  onClick?: () => void;
}): JSX.Element {
  const cls = "neo-list-row";
  const body = (
    <>
      {icon && (
        <span className="neo-list-row__tile">
          <Icon name={icon} size={20} />
        </span>
      )}
      <span className="neo-list-row__body">
        <span className="neo-list-row__title" style={titleColor ? { color: titleColor } : undefined}>
          {title}
        </span>
        {subtitle && (
          <span className={`neo-list-row__subtitle ${subtitleMono ? "neo-list-row__subtitle--mono" : ""}`}>
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span className="neo-list-row__trailing">{trailing}</span>}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

export function TextField({
  label,
  error,
  mono,
  multiline,
  password,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> &
  TextareaHTMLAttributes<HTMLTextAreaElement> & {
    label: string;
    error?: string;
    mono?: boolean;
    multiline?: boolean;
    password?: boolean;
  }): JSX.Element {
  const id = rest.id ?? `f-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const cls = `neo-field__input ${mono ? "neo-field__input--mono" : ""} ${error ? "neo-field__input--error" : ""}`;
  return (
    <div className="neo-field">
      <label className="neo-field__label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className={cls}
          rows={rest.rows ?? 3}
          {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <input
          id={id}
          className={cls}
          type={password ? "password" : rest.type ?? "text"}
          {...(rest as InputHTMLAttributes<HTMLInputElement>)}
        />
      )}
      {error && (
        <span className="neo-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function SwitchRow({
  title,
  helper,
  checked,
  onChange,
}: {
  title: string;
  helper?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="neo-switch-row"
      onClick={() => onChange(!checked)}
    >
      <span>
        <span style={{ display: "block", fontWeight: 600 }}>{title}</span>
        {helper && (
          <span className="neo-list-row__subtitle" style={{ display: "block" }}>
            {helper}
          </span>
        )}
      </span>
      <span className={`neo-switch ${checked ? "neo-switch--on" : ""}`}>
        <span className="neo-switch__thumb" />
      </span>
    </button>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (next: string) => void;
}): JSX.Element {
  return (
    <div className="neo-segmented" role="radiogroup">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          role="radio"
          aria-checked={opt === value}
          className={`neo-segmented__opt ${opt === value ? "neo-segmented__opt--selected" : ""}`}
          onClick={() => onChange(opt)}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <div className="neo-empty">
      <span className="neo-empty__icon">
        <Icon name={icon} size={40} />
      </span>
      <span className="neo-empty__title">{title}</span>
      {body && <span>{body}</span>}
      {action}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = "Search",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}): JSX.Element {
  return (
    <div className="neo-field" style={{ position: "relative" }}>
      <span
        style={{ position: "absolute", top: 26, insetInlineStart: 12, color: "var(--text-tertiary)" }}
        aria-hidden="true"
      >
        <Icon name="search" size={20} />
      </span>
      <input
        type="search"
        className="neo-field__input"
        style={{ paddingInlineStart: 44 }}
        placeholder={placeholder}
        value={value}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
