/**
 * ISO week keys — guide §7.6. Week key `2026-W45`, window Mon–Sun.
 * Weekly review cycles and "counts on its week" points use these.
 */

import { addDays, parseDate } from "./streak.js";

/** ISO 8601 week key for a `yyyy-MM-dd` date, e.g. `2026-W45`. */
export function isoWeekKey(date: string): string {
  const d = parseDate(date);
  // ISO week: Thursday's year owns the week; Monday = day 1.
  const day = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + 4 - day); // move to this week's Thursday
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Monday of the ISO week containing `date`, as `yyyy-MM-dd`. */
export function isoWeekMonday(date: string): string {
  const d = parseDate(date);
  const day = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  return addDays(date, 1 - day);
}

/** Mon–Sun window for the ISO week containing `date`. */
export function isoWeekWindow(date: string): { start: string; end: string } {
  const start = isoWeekMonday(date);
  return { start, end: addDays(start, 6) };
}

export function humanWeekRange(weekKey: string): string {
  const [y, w] = weekKey.split("-W").map(Number);
  if (!y || !w) return weekKey;
  // Jan 4 is always in ISO week 1.
  const jan4 = parseDate(`${y}-01-04`);
  const start = addDays(isoWeekMonday(toDateKeySafe(jan4)), (w - 1) * 7);
  const end = addDays(start, 6);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const s = parseDate(start);
  const e = parseDate(end);
  return `Mon ${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]} – Sun ${e.getUTCDate()} ${MONTHS[e.getUTCMonth()]}`;
}

function toDateKeySafe(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
