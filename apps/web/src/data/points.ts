/**
 * Points wiring (guide §7.1): instead of incremental deltas, every mutation
 * recomputes the day's activity from raw data via the domain engine and
 * persists the resolved streak day. Journal +5, review +15, focus cap, task
 * cap — all enforced by computeDayPoints.
 */

import {
  computeDayPoints,
  DEFAULT_STREAK_SETTINGS,
  isoWeekKey,
  isoWeekWindow,
  resolveDayStatus,
  toDateKey,
  type DayActivity,
  type StreakSettings,
} from "@ne0/domain";
import { db } from "../db/db.js";
import { touchSync } from "./sync.js";

export async function loadStreakSettings(): Promise<StreakSettings> {
  const row = await db.streakSettings.get("singleton");
  if (!row) return DEFAULT_STREAK_SETTINGS;
  return {
    goal: row.goal,
    autoFreeze: row.autoFreeze,
    dayStartHour: row.dayStartHour,
    restWeekdays: row.restWeekdays,
    reminderOn: row.reminderOn,
  };
}

export async function dayActivity(date: string): Promise<DayActivity> {
  const dayStart = new Date(`${date}T00:00:00`);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const [blocks, logs, tasks, journal, sessions, week] = await Promise.all([
    db.planBlocks.where("date").equals(date).toArray(),
    db.habitLogs.where("date").equals(date).toArray(),
    db.tasks.where("date").equals(date).toArray(),
    db.journalEntries.get(date),
    db.focusSessions.where("startAt").between(dayStart.getTime(), dayEnd.getTime()).toArray(),
    db.reviews.get(isoWeekKey(date)),
  ]);

  // Template blocks (date=null) are scheduled every day.
  const templates = await db.planBlocks.filter((b) => b.date == null).toArray();
  const allBlocks = [...blocks, ...templates];
  const reviewCompletedToday =
    week?.completedAt !== undefined &&
    toDateKey(new Date(week.completedAt)) === date;

  return {
    blocksFull: allBlocks.filter((b) => b.done && !b.minimal).length,
    blocksMinimal: allBlocks.filter((b) => b.done && b.minimal).length,
    habitsFull: logs.filter((l) => l.value === 2).length,
    habitsMinimal: logs.filter((l) => l.value === 1).length,
    focusMinutes: sessions
      .filter((s) => s.state === "completed")
      .reduce((n, s) => n + (s.actualMinutes ?? 0), 0),
    tasksDone: tasks.filter((t) => t.done).length,
    journalSaved:
      journal !== undefined &&
      Boolean(journal.completedToday || journal.learned || journal.tomorrowStart),
    reviewCompleted: reviewCompletedToday,
  };
}

/** Recompute + persist one day's points and status. Called after every mutation. */
export async function recomputeDayPoints(date: string): Promise<number> {
  const settings = await loadStreakSettings();
  const activity = await dayActivity(date);
  const points = computeDayPoints(activity);
  const status = resolveDayStatus(points, settings, date);
  await db.streakDays.put({ date, points, status, goal: settings.goal });
  touchSync();
  return points;
}

/** Today's points vs goal for bars (provisional day). */
export async function todayProgress(): Promise<{ points: number; goal: number }> {
  const settings = await loadStreakSettings();
  const today = toDateKey(new Date());
  const row = await db.streakDays.get(today);
  if (row) return { points: row.points, goal: row.goal };
  const activity = await dayActivity(today);
  return { points: computeDayPoints(activity), goal: settings.goal };
}

/** Weekly review completion stamps `completedAt`; points count on its week (§7.1). */
export async function weekReviewProgress(date: string): Promise<{ weekKey: string; completedAt?: number }> {
  const weekKey = isoWeekKey(date);
  const review = await db.reviews.get(weekKey);
  return { weekKey, completedAt: review?.completedAt };
}

export function weekWindowFor(date: string): { start: string; end: string } {
  return isoWeekWindow(date);
}
