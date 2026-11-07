import type { LucideIcon } from "lucide-react";
import {
  BookOpen, Bug, CalendarDays, ChartNoAxesColumn, Flame, FolderOpen,
  Goal, House, Lightbulb, NotebookPen, PenLine, Search, Settings, ShieldCheck,
  Sparkles, StickyNote, Timer, TrendingUp, Upload, Bell, Download, CircleCheck,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

/** Information architecture — sidebar (desktop) / menu sheet (mobile). */
export const NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { label: "Dashboard", to: "/", icon: House },
      { label: "Today", to: "/today", icon: CalendarDays },
    ],
  },
  {
    label: "Plan",
    items: [
      { label: "Plans", to: "/plans", icon: Goal },
      { label: "Habits", to: "/habits", icon: CircleCheck },
      { label: "Focus", to: "/focus", icon: Timer },
      { label: "Goals", to: "/goals", icon: TrendingUp },
      { label: "Trackers", to: "/trackers", icon: ChartNoAxesColumn },
    ],
  },
  {
    label: "Capture",
    items: [
      { label: "Journal", to: "/journal", icon: NotebookPen },
      { label: "Notes", to: "/notes", icon: StickyNote },
      { label: "Later", to: "/later", icon: Lightbulb },
      { label: "Pages", to: "/pages", icon: PenLine },
      { label: "Library", to: "/library", icon: FolderOpen },
    ],
  },
  {
    label: "Bounty",
    items: [
      { label: "Bounty tracker", to: "/bounty", icon: Bug },
      { label: "Connections", to: "/bounty/connections", icon: ShieldCheck },
    ],
  },
  {
    label: "System",
    items: [
      { label: "Insights", to: "/insights", icon: ChartNoAxesColumn },
      { label: "Streak", to: "/streak", icon: Flame },
      { label: "Weekly review", to: "/review", icon: CalendarDays },
      { label: "Search", to: "/search", icon: Search },
      { label: "Reminders", to: "/reminders", icon: Bell },
      { label: "Backup", to: "/backup", icon: Download },
      { label: "Import", to: "/import", icon: Upload },
      { label: "AI prompts", to: "/prompts", icon: Sparkles },
      { label: "Settings", to: "/settings", icon: Settings },
      { label: "About", to: "/about", icon: BookOpen },
    ],
  },
];

export const MOBILE_TABS: NavItem[] = [
  { label: "Home", to: "/", icon: House },
  { label: "Today", to: "/today", icon: CalendarDays },
  { label: "Bounty", to: "/bounty", icon: Bug },
  { label: "Journal", to: "/journal", icon: NotebookPen },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);
