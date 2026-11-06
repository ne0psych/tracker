/**
 * Responsive navigation (§4.2): BottomNav <600px (5 tabs, labels always
 * visible), navigation rail 600–1023px (icons+labels, left, 80dp), sidebar
 * ≥1024px (240dp: tabs + persistent sub-links). Content width stays ≤600dp.
 */

import { useEffect, useState, type JSX } from "react";
import { useLocation } from "react-router-dom";
import { BottomNav, Icon, type IconName, type NavTab } from "@ne0/neo-ui";

const TABS: NavTab[] = [
  { key: "home", label: "Home", icon: "home", href: "/" },
  { key: "today", label: "Today", icon: "check", href: "/today" },
  { key: "plans", label: "Plans", icon: "flag", href: "/plans" },
  { key: "habits", label: "Habits", icon: "refresh", href: "/habits" },
  { key: "more", label: "More", icon: "more", href: "/more" },
];

const SUB_LINKS: { label: string; icon: IconName; href: string }[] = [
  { label: "Insights", icon: "bolt", href: "/insights" },
  { label: "Streak", icon: "flame", href: "/streak" },
  { label: "Goals", icon: "flag", href: "/goals" },
  { label: "Trackers", icon: "info", href: "/trackers" },
  { label: "Journal", icon: "calendar", href: "/journal" },
  { label: "Notes", icon: "edit", href: "/notes" },
  { label: "Library", icon: "download", href: "/library" },
  { label: "Search", icon: "search", href: "/search" },
  { label: "Reminders", icon: "bell", href: "/reminders" },
  { label: "Backup", icon: "upload", href: "/backup" },
  { label: "Settings", icon: "more", href: "/settings" },
];

function useBreakpoint(): "phone" | "tablet" | "desktop" {
  const [bp, setBp] = useState<"phone" | "tablet" | "desktop">(() => {
    if (typeof window === "undefined") return "phone";
    if (window.innerWidth >= 1024) return "desktop";
    if (window.innerWidth >= 600) return "tablet";
    return "phone";
  });
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) setBp("desktop");
      else if (window.innerWidth >= 600) setBp("tablet");
      else setBp("phone");
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return bp;
}

const ACTIVE: Record<string, string> = {
  "/": "home",
  "/today": "today",
  "/plans": "plans",
  "/habits": "habits",
  "/more": "more",
};

export default function ResponsiveNav(): JSX.Element | null {
  const bp = useBreakpoint();
  const { pathname } = useLocation();
  const active = ACTIVE[pathname] ?? (pathname === "/more" ? "more" : "");

  if (bp === "phone") return <BottomNav tabs={TABS} active={active} />;

  const isRail = bp === "tablet";
  return (
    <nav
      className={isRail ? "neo-rail" : "neo-sidebar"}
      aria-label="Primary"
    >
      {TABS.map((t) => (
        <a
          key={t.key}
          href={t.href}
          className={`neo-rail__item ${active === t.key ? "neo-rail__item--active" : ""}`}
          aria-current={active === t.key ? "page" : undefined}
        >
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </a>
      ))}
      {!isRail && (
        <div style={{ borderTop: "1px solid var(--outline)", marginTop: "var(--sp-m)", paddingTop: "var(--sp-m)", display: "grid", gap: 2 }}>
          {SUB_LINKS.map((s) => (
            <a key={s.label} href={s.href} className="neo-rail__item neo-rail__item--sub">
              <Icon name={s.icon} size={18} />
              <span>{s.label}</span>
            </a>
          ))}
        </div>
      )}
    </nav>
  );
}
