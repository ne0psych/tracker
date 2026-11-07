/**
 * App shell — Watermelon-style: fixed sidebar on ≥lg (logo, grouped nav,
 * footer), slim header everywhere (page title, ⌘K search, theme toggle),
 * bottom tab bar + menu sheet on mobile. Everything else is content.
 */

import { useEffect, useState, type JSX } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, Moon, Search, Sun } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { MOBILE_TABS, NAV, navForRole, type NavItem } from "./nav.js";
import { CommandPalette } from "./command-palette.js";
import { Avatar } from "../../ui/misc.js";
import { useIdentity } from "../../state/identity.js";
import { resolvedTheme, useTheme } from "../../state/theme.js";
import { Sheet } from "../../ui/sheet.js";

function NavLinkItem({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}): JSX.Element {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active && "text-primary")} />
      {item.label}
    </Link>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }): JSX.Element {
  const { pathname } = useLocation();
  const role = useIdentity((s) => s.role);
  const visible = NAV.map((g) => ({ ...g, items: g.items.filter((i) => role !== "member" || !i.ownerOnly) }))
    .filter((g) => g.items.length > 0);
  return (
    <div className="flex h-full flex-col">
      <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 px-3 pb-5 pt-1">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground">
          N
        </span>
        <span className="text-[15px] font-bold tracking-tight">Ne0</span>
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3" aria-label="Primary">
        {visible.map((group, gi) => (
          <div key={group.label ?? `g${gi}`}>
            {group.label && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLinkItem
                  key={item.to}
                  item={item}
                  active={item.to === "/" ? pathname === "/" : pathname.startsWith(item.to)}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <SidebarFooter />
    </div>
  );
}

function SidebarFooter(): JSX.Element {
  const { themeMode, setThemeMode } = useTheme();
  const cycle = () => {
    const order = ["light", "dark", "oled", "auto"] as const;
    const next = order[(order.indexOf(themeMode) + 1) % order.length] ?? "auto";
    setThemeMode(next);
  };
  return (
    <div className="border-t border-sidebar-border px-3 py-3">
      <button
        type="button"
        onClick={cycle}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
      >
        {resolvedTheme(themeMode) === "light" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        Theme: {themeMode === "auto" ? "System" : resolvedTheme(themeMode)}
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }): JSX.Element {
  const { pathname } = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const identity = useIdentity();
  useEffect(() => {
    identity.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const role = useIdentity((s) => s.role);
  const current = navForRole(role).find(
    (i) => (i.to === "/" ? pathname === "/" : pathname.startsWith(i.to)),
  );

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-sidebar-border bg-sidebar lg:block">
        <SidebarContent />
      </aside>

      {/* Main column */}
      <div className="flex min-h-dvh flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="size-5" />
          </button>
          <span className="truncate text-sm font-semibold">{current?.label ?? "Ne0"}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8 items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Search className="size-3.5" />
              <span className="hidden sm:inline">Search…</span>
              <kbd className="hidden rounded border border-border bg-background px-1.5 font-mono text-[10px] sm:inline">
                ⌘K
              </kbd>
            </button>
            <Link to="/settings" aria-label="Settings" className="hidden sm:block">
              <Avatar name={identity.name ?? "N"} />
            </Link>
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Primary"
      >
        {MOBILE_TABS.filter((t) => role !== "member" || !t.ownerOnly).map((t) => {
          const Icon = t.icon;
          const active = t.to === "/" ? pathname === "/" : pathname.startsWith(t.to);
          return (
            <Link
              key={t.to}
              to={t.to}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {t.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium text-muted-foreground"
        >
          <Menu className="size-5" />
          More
        </button>
      </nav>

      {/* Mobile menu sheet */}
      <Sheet open={menuOpen} title="Navigate" onClose={() => setMenuOpen(false)}>
        <div className="space-y-5">
          {NAV.map((group, gi) => (
            <div key={group.label ?? `g${gi}`}>
              {group.label && (
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.label}
                </p>
              )}
              <div className="grid grid-cols-2 gap-1">
                {group.items.map((item) => (
                  <NavLinkItem key={item.to} item={item} active={false} onNavigate={() => setMenuOpen(false)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Sheet>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
