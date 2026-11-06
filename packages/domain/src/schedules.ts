/**
 * Schedules, recurrence and reminders — port of PWA_MIGRATION_GUIDE.md §7.2.
 *
 * Schedule JSON vocabulary (habits + tasks):
 *   'daily' | { weekdays: [1..7] } | { everyN: n, anchor: 'yyyy-MM-dd' }
 * Task completion spawns the next occurrence via nextAfter() (scan ≤ 400 days,
 * month/year-boundary safe).
 *
 * Reminder schedule JSON:
 *   { daily, timeMinutes } | { weekdays, timeMinutes } | { once, atEpochMs }
 */

import { addDays, diffDays, isoWeekday, parseDate, toDateKey } from "./streak.js";

export type Schedule =
  | "daily"
  | { weekdays: number[] }
  | { everyN: number; anchor: string };

const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MAX_SCAN_DAYS = 400;

export function isDueOn(schedule: Schedule, date: string): boolean {
  if (schedule === "daily") return true;
  if ("weekdays" in schedule) {
    return schedule.weekdays.includes(isoWeekday(date));
  }
  const delta = diffDays(schedule.anchor, date);
  return delta >= 0 && delta % schedule.everyN === 0;
}

export function describeSchedule(schedule: Schedule): string {
  if (schedule === "daily") return "Every day";
  if ("weekdays" in schedule) {
    if (schedule.weekdays.length === 0) return "Never";
    const names = [...schedule.weekdays].sort().map((d) => WEEKDAY_NAMES[d - 1]).join(", ");
    return `Weekdays · ${names}`;
  }
  return `Every ${schedule.everyN} days`;
}

/** First due date strictly after `afterDate`, or null. Month/year-boundary safe (≤400-day scan). */
export function nextAfter(schedule: Schedule, afterDate: string): string | null {
  let cursor = addDays(afterDate, 1);
  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    if (isDueOn(schedule, cursor)) return cursor;
    cursor = addDays(cursor, 1);
  }
  return null;
}

export type ReminderSchedule =
  | { kind: "daily"; timeMinutes: number }
  | { kind: "weekdays"; days: number[]; timeMinutes: number }
  | { kind: "once"; atEpochMs: number };

export function describeReminder(schedule: ReminderSchedule, label?: string): string {
  const time = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  switch (schedule.kind) {
    case "daily":
      return `Every day at ${time(schedule.timeMinutes)}${label ? ` · ${label}` : ""}`;
    case "weekdays": {
      if (schedule.days.length === 0) return "Never";
      const names = [...schedule.days].sort().map((d) => WEEKDAY_NAMES[d - 1]).join(", ");
      return `${names} at ${time(schedule.timeMinutes)}${label ? ` · ${label}` : ""}`;
    }
    case "once":
      return new Date(schedule.atEpochMs).toISOString().slice(0, 16).replace("T", " ");
  }
}

/** Next fire time at/after `now`, or null when the schedule never fires again. */
export function nextFire(schedule: ReminderSchedule, now: Date): Date | null {
  const atTime = (day: Date, timeMinutes: number): Date => {
    const d = new Date(day);
    d.setHours(Math.floor(timeMinutes / 60), timeMinutes % 60, 0, 0);
    return d;
  };
  switch (schedule.kind) {
    case "daily": {
      const candidate = atTime(now, schedule.timeMinutes);
      return candidate > now ? candidate : atTime(nextLocalDay(now), schedule.timeMinutes);
    }
    case "weekdays": {
      if (schedule.days.length === 0) return null;
      for (let i = 0; i < 8; i++) {
        const day = new Date(now);
        day.setDate(day.getDate() + i);
        const iso = day.getDay() === 0 ? 7 : day.getDay();
        if (!schedule.days.includes(iso)) continue;
        const candidate = atTime(day, schedule.timeMinutes);
        if (candidate > now) return candidate;
      }
      return null;
    }
    case "once":
      return schedule.atEpochMs > now.getTime() ? new Date(schedule.atEpochMs) : null;
  }
}

// Local-time helper (reminder math uses wall-clock, not UTC date keys).
function nextLocalDay(d: Date): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + 1);
  return next;
}

export { parseDate, toDateKey };
