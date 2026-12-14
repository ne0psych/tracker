/**
 * Streak engine — exact port of PWA_MIGRATION_GUIDE.md §7.1.
 *
 * Points (per day):
 *   schedule block completed            +10   (minimum/15-min session +7)
 *   habit logged full                   +5    (minimum viable +3)
 *   focus                               +1 per 5 min, cap 12/day
 *   task done                           +2, cap 10/day
 *   journal entry (three lines saved)   +5
 *   weekly review completed             +15  (counts on its week)
 *
 * Goals: Light 10 · Steady 20 (default) · Serious 40. points >= goal ⇒ day KEPT.
 * Day status: kept | missed | rest | frozen. Today is provisional; days finalize
 * at the day-start boundary (settings.dayStartHour 0..5, default 0).
 *
 * Streak: consecutive kept/frozen days ending today or yesterday.
 * Freezes: +1 per 7 kept days, stock max 2; auto-used on a missed day when
 * enabled (default on) — a frozen day keeps the streak but shows ❄.
 * Rest weekdays: user-chosen, max 2, stored ISO 1=Mon..7=Sun.
 *
 * Interpretation note: the guide defines the streak as "consecutive kept/frozen
 * days". Rest days are neither kept nor missed; they are skipped (they neither
 * extend nor break a run) — matching the intent of user-chosen rest weekdays.
 * Re-verify against the Android engine when parity-checking (guide §14).
 */

export type DayStatus = "kept" | "missed" | "rest" | "frozen";
export type StreakGoal = 10 | 20 | 40;

export const STREAK_GOALS = { light: 10, steady: 20, serious: 40 } as const;
export const MAX_FREEZES_IN_STOCK = 2;
export const FREEZE_EVERY_KEPT_DAYS = 7;
export const FOCUS_POINT_CAP = 12;
export const TASK_POINT_CAP = 10;
export const MAX_REST_WEEKDAYS = 2;

export interface DayActivity {
  blocksFull: number;
  blocksMinimal: number;
  habitsFull: number;
  habitsMinimal: number;
  focusMinutes: number;
  tasksDone: number;
  journalSaved: boolean;
  reviewCompleted: boolean;
}

export interface StreakSettings {
  goal: StreakGoal;
  autoFreeze: boolean;
  /** 0..5 — the hour at which the previous day finalizes. */
  dayStartHour: number;
  /** ISO weekdays 1=Mon..7=Sun, max 2. */
  restWeekdays: number[];
  reminderOn: boolean;
}

export const DEFAULT_STREAK_SETTINGS: StreakSettings = {
  goal: 20,
  autoFreeze: true,
  dayStartHour: 0,
  restWeekdays: [],
  reminderOn: false,
};

export const EMPTY_DAY: DayActivity = {
  blocksFull: 0,
  blocksMinimal: 0,
  habitsFull: 0,
  habitsMinimal: 0,
  focusMinutes: 0,
  tasksDone: 0,
  journalSaved: false,
  reviewCompleted: false,
};

export function computeDayPoints(a: DayActivity): number {
  const focus = Math.min(FOCUS_POINT_CAP, Math.floor(a.focusMinutes / 5));
  const tasks = Math.min(TASK_POINT_CAP, a.tasksDone * 2);
  return (
    a.blocksFull * 10 +
    a.blocksMinimal * 7 +
    a.habitsFull * 5 +
    a.habitsMinimal * 3 +
    focus +
    tasks +
    (a.journalSaved ? 5 : 0) +
    (a.reviewCompleted ? 15 : 0)
  );
}

/** ISO weekday of a `yyyy-MM-dd` date: 1=Mon..7=Sun. */
export function isoWeekday(date: string): number {
  const d = parseDate(date);
  return d.getUTCDay() === 0 ? 7 : d.getUTCDay();
}

export function parseDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Invalid date: ${date}`);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Calendar date in the device's local timezone (for "today" and real timestamps). */
export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, days: number): string {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateKey(d);
}

export function diffDays(from: string, to: string): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000);
}

export function isRestWeekday(settings: StreakSettings, date: string): boolean {
  return settings.restWeekdays.includes(isoWeekday(date));
}

export function resolveDayStatus(
  points: number,
  settings: StreakSettings,
  date: string,
): DayStatus {
  if (points >= settings.goal) return "kept";
  if (isRestWeekday(settings, date)) return "rest";
  return "missed";
}

export interface StreakDayInput {
  date: string;
  points: number;
}

export interface StreakDayResult {
  date: string;
  points: number;
  status: DayStatus;
}

export interface StreakSummary {
  days: StreakDayResult[];
  current: number;
  best: number;
  freezesEarned: number;
  freezesInStock: number;
}

/**
 * Resolves statuses (with freeze auto-use) over a chronologically sorted history
 * and computes current/best streak. `today` is provisional — it can still change.
 */
export function computeStreak(
  history: StreakDayInput[],
  settings: StreakSettings,
  today: string,
): StreakSummary {
  const sorted = [...history].sort((a, b) => (a.date < b.date ? -1 : 1));
  const days: StreakDayResult[] = [];
  let keptRun = 0;
  let freezesInStock = 0;
  let freezesEarned = 0;

  for (const day of sorted) {
    const status = resolveDayStatus(day.points, settings, day.date);
    if (status === "kept") {
      keptRun += 1;
      if (keptRun % FREEZE_EVERY_KEPT_DAYS === 0 && freezesInStock < MAX_FREEZES_IN_STOCK) {
        freezesInStock += 1;
        freezesEarned += 1;
      }
    } else if (status === "missed" && day.date !== today && settings.autoFreeze && freezesInStock > 0) {
      days.push({ date: day.date, points: day.points, status: "frozen" });
      freezesInStock -= 1;
      keptRun = 0;
      continue;
    }
    days.push({ date: day.date, points: day.points, status });
  }

  return {
    days,
    current: currentStreak(days, today),
    best: bestStreak(days),
    freezesEarned,
    freezesInStock,
  };
}

function currentStreak(days: StreakDayResult[], today: string): number {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const anchor = byDate.get(today);
  const start = anchor && (anchor.status === "kept" || anchor.status === "frozen")
    ? today
    : addDays(today, -1);
  let count = 0;
  let cursor = start;
  // Guard: walk back at most ~2 years of history.
  for (let i = 0; i < 800; i++) {
    const day = byDate.get(cursor);
    if (!day) break;
    if (day.status === "kept" || day.status === "frozen") {
      count += 1;
    } else if (day.status === "rest") {
      // Rest days neither extend nor break the run.
    } else {
      break;
    }
    cursor = addDays(cursor, -1);
  }
  return count;
}

function bestStreak(days: StreakDayResult[]): number {
  let best = 0;
  let run = 0;
  for (const day of days) {
    if (day.status === "kept" || day.status === "frozen") {
      run += 1;
      best = Math.max(best, run);
    } else if (day.status === "rest") {
      // skipped
    } else {
      run = 0;
    }
  }
  return best;
}
