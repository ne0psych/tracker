/**
 * Reminders on the web (guide §7.4): compute the next fire per enabled
 * reminder, keep the soonest in a setTimeout + SW message; re-arm on focus /
 * visibilitychange. Browser notifications are best-effort while the browser
 * lives — the UI states this honestly (S22 info card).
 */

import { nextFire, type ReminderSchedule } from "@ne0/domain";
import { db } from "../db/db.js";

let timer: ReturnType<typeof setTimeout> | null = null;

export async function armReminders(): Promise<void> {
  if (timer !== null) clearTimeout(timer);
  if (typeof Notification !== "undefined" && Notification.permission !== "granted") return;

  // `enabled` is boolean — not a valid IDB index key — filter in JS.
  const reminders = (await db.reminders.toArray()).filter((r) => r.enabled);
  const now = new Date();
  let soonest: { at: Date; title: string; body: string; id: string } | null = null;
  for (const r of reminders) {
    let schedule: ReminderSchedule;
    try {
      schedule = JSON.parse(r.scheduleJson) as ReminderSchedule;
    } catch {
      continue;
    }
    const at = nextFire(schedule, now);
    if (at && (!soonest || at < soonest.at)) {
      soonest = { at, title: r.title, body: r.body, id: r.id };
    }
  }

  if (!soonest) return;
  const delay = Math.min(Math.max(soonest.at.getTime() - Date.now(), 0), 2_147_000_000);
  timer = setTimeout(async () => {
    await fire(soonest!.title, soonest!.body, soonest!.id);
    armReminders();
  }, delay);
}

async function fire(title: string, body: string, tag: string): Promise<void> {
  // Prefer the Service Worker (works while the tab is closed, browser-controlled).
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) {
    await reg.showNotification(title, { body, tag, icon: "/icon-192.svg" });
  } else if (typeof Notification !== "undefined") {
    new Notification(title, { body, tag, icon: "/icon-192.svg" });
  }
}

export function rearmOnVisibility(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") armReminders();
  });
  window.addEventListener("focus", () => armReminders());
}
