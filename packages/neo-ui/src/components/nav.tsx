/** Navigation — port of NeoTopBar (home/sub) and the responsive BottomNav. */

import type { JSX, ReactNode } from "react";
import { Icon, type IconName } from "./Icon.js";

export function TopBar({
  variant = "sub",
  title,
  onBack,
  avatar,
  actions,
}: {
  variant?: "home" | "sub";
  title: ReactNode;
  onBack?: () => void;
  avatar?: ReactNode;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <header className="neo-topbar">
      {variant === "sub" && onBack && (
        <button type="button" className="neo-topbar__icon-btn" onClick={onBack} aria-label="Back">
          <Icon name="chevron-left" size={24} />
        </button>
      )}
      {variant === "home" && (avatar ?? <span className="neo-topbar__avatar">N</span>)}
      <h1 className="neo-topbar__title" style={{ margin: 0 }}>
        {title}
      </h1>
      {actions}
    </header>
  );
}

export interface NavTab {
  key: string;
  label: string;
  icon: IconName;
  href: string;
}

export function BottomNav({
  tabs,
  active,
}: {
  tabs: NavTab[];
  active: string;
}): JSX.Element {
  return (
    <nav className="neo-bottom-nav" aria-label="Primary">
      {tabs.map((t) => (
        <a
          key={t.key}
          href={t.href}
          className={`neo-bottom-nav__item ${active === t.key ? "neo-bottom-nav__item--active" : ""}`}
          aria-current={active === t.key ? "page" : undefined}
          style={{ textDecoration: "none" }}
        >
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}
