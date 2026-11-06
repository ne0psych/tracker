/**
 * Dashboard widget order/visibility (§4.3) — persisted instantly.
 * Settings → Dashboard widgets toggles/reorders; Home applies live.
 */

import { create } from "zustand";

export const WIDGET_KEYS = [
  "greeting", "streak", "completion", "plans", "milestones", "schedule",
  "tasks", "habits", "focus", "capture", "review", "later",
] as const;
export type WidgetKey = (typeof WIDGET_KEYS)[number];

const LABELS: Record<WidgetKey, string> = {
  greeting: "Greeting and day",
  streak: "Day streak",
  completion: "Today's completion",
  plans: "Active plans",
  milestones: "Upcoming milestones",
  schedule: "Today's schedule",
  tasks: "Today's tasks",
  habits: "Habits due today",
  focus: "Focus timer",
  capture: "Quick capture",
  review: "Weekly review status",
  later: "Later list",
};

export function widgetLabel(k: WidgetKey): string {
  return LABELS[k];
}

interface DashboardState {
  order: WidgetKey[];
  hidden: WidgetKey[];
  toggle: (k: WidgetKey) => void;
  move: (k: WidgetKey, dir: -1 | 1) => void;
  restoreDefaults: () => void;
}

function load(): { order: WidgetKey[]; hidden: WidgetKey[] } {
  try {
    const order = JSON.parse(localStorage.getItem("ne0.dashOrder") ?? "null") as WidgetKey[] | null;
    const hidden = JSON.parse(localStorage.getItem("ne0.dashHidden") ?? "null") as WidgetKey[] | null;
    const validOrder = order?.filter((k) => WIDGET_KEYS.includes(k)) ?? [];
    const missing = WIDGET_KEYS.filter((k) => !validOrder.includes(k));
    return { order: [...validOrder, ...missing], hidden: hidden ?? [] };
  } catch {
    return { order: [...WIDGET_KEYS], hidden: [] };
  }
}

function persist(order: WidgetKey[], hidden: WidgetKey[]): void {
  try {
    localStorage.setItem("ne0.dashOrder", JSON.stringify(order));
    localStorage.setItem("ne0.dashHidden", JSON.stringify(hidden));
  } catch {
    /* non-fatal */
  }
}

export const useDashboard = create<DashboardState>((set, get) => ({
  ...load(),
  toggle: (k) => {
    const hidden = get().hidden.includes(k)
      ? get().hidden.filter((x) => x !== k)
      : [...get().hidden, k];
    persist(get().order, hidden);
    set({ hidden });
  },
  move: (k, dir) => {
    const order = [...get().order];
    const i = order.indexOf(k);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    persist(order, get().hidden);
    set({ order });
  },
  restoreDefaults: () => {
    persist([...WIDGET_KEYS], []);
    set({ order: [...WIDGET_KEYS], hidden: [] });
  },
}));
