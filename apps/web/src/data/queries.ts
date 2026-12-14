/** Shared read helpers for screens/widgets. All read-only; live screens
    re-query on focus or via dexie.liveQuery where it matters. */

import { isDueOn, type Schedule } from "@ne0/domain";
import { db, type Habit, type Plan, type PlanBlock, type Task } from "../db/db.js";

export function parseSchedule(json: string): Schedule {
  if (!json || json === "daily") return "daily";
  try {
    const value = JSON.parse(json) as unknown;
    if (!value || typeof value !== "object") return { weekdays: [] };
    const schedule = value as { weekdays?: unknown; everyN?: unknown; anchor?: unknown };
    if (Array.isArray(schedule.weekdays) && schedule.weekdays.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) {
      return { weekdays: [...new Set(schedule.weekdays as number[])] };
    }
    if (Number.isInteger(schedule.everyN) && (schedule.everyN as number) >= 1 && (schedule.everyN as number) <= 400 &&
        typeof schedule.anchor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(schedule.anchor) &&
        Number.isFinite(Date.parse(`${schedule.anchor}T00:00:00Z`))) {
      return { everyN: schedule.everyN as number, anchor: schedule.anchor };
    }
    return { weekdays: [] };
  } catch {
    return { weekdays: [] };
  }
}

export async function activePlans(): Promise<Plan[]> {
  const all = await db.plans.toArray();
  return all
    .filter((p) => p.status === "active" || p.status === "upcoming")
    .sort((a, b) => (a.startDate ?? "9999").localeCompare(b.startDate ?? "9999"));
}

/** Blocks scheduled on `date`: template blocks (date=null, incl. plan-less AI
    imports) + dated blocks. Template blocks from inactive plans stay hidden. */
export async function blocksForDate(date: string): Promise<PlanBlock[]> {
  const [dated, templates] = await Promise.all([
    db.planBlocks.where("date").equals(date).toArray(),
    db.planBlocks.filter((b) => b.date == null).toArray(),
  ]);
  const completionLogs = await db.planBlockLogs.where("date").equals(date).toArray();
  const completions = new Map(completionLogs.map((log) => [log.blockId, log]));
  const activeIds = new Set((await activePlans()).map((p) => p.id));
  return [...dated, ...templates]
    .filter((b) => (b.planId == null || activeIds.has(b.planId)) &&
      (b.date != null || !b.scheduleJson || isDueOn(parseSchedule(b.scheduleJson), date)))
    .map((b) => {
      if (b.date != null) return b;
      const log = completions.get(b.id);
      return { ...b, done: log?.done ?? false, minimal: log?.minimal ?? false };
    })
    .sort((a, b) => a.startMinutes - b.startMinutes);
}

export async function tasksForDate(date: string): Promise<Task[]> {
  return db.tasks.where("date").equals(date).toArray();
}

export async function habitsDueOn(date: string): Promise<Habit[]> {
  // `paused` is boolean — not a valid IDB key — so filter in JS, never by index.
  const habits = await db.habits.toArray();
  return habits
    .filter((h) => !h.paused && isDueOn(parseSchedule(h.scheduleJson), date))
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

export async function allHabits(): Promise<Habit[]> {
  return db.habits.orderBy("orderIndex").toArray();
}

export async function upcomingMilestones(from: string, limit = 5) {
  const all = await db.planMilestones.toArray();
  return all
    .filter((m) => m.date && m.date >= from && !m.done)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
    .slice(0, limit);
}

export function minutesToHHMM(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
