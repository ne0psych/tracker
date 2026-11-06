/**
 * Task operations — recurrence spawn in the same transaction as completion
 * (§6.4), park-it (R-02 Later list), and habit logging helpers.
 */

import { nextAfter, type Schedule } from "@ne0/domain";
import { db, uuid, type Task } from "../db/db.js";
import { recomputeDayPoints } from "./points.js";

export async function addTask(title: string, date: string, planId?: string, recurrence?: Schedule): Promise<Task> {
  const task: Task = {
    id: uuid(),
    planId,
    title,
    date,
    done: false,
    recurrenceJson: recurrence ? JSON.stringify(recurrence) : "",
  };
  await db.tasks.add(task);
  await recomputeDayPoints(date);
  return task;
}

/** Completes (or un-completes) a task; completing spawns the next occurrence (§7.2). */
export async function toggleTask(task: Task): Promise<void> {
  const nowDone = !task.done;
  await db.transaction("rw", db.tasks, db.streakDays, async () => {
    if (nowDone && task.recurrenceJson) {
      const schedule = JSON.parse(task.recurrenceJson) as Schedule;
      const after = task.date ?? new Date().toISOString().slice(0, 10);
      const next = nextAfter(schedule, after);
      if (next) {
        await db.tasks.add({
          ...task,
          id: uuid(),
          date: next,
          done: false,
        });
      }
    }
    await db.tasks.update(task.id, { done: nowDone });
  });
  await recomputeDayPoints(task.date ?? new Date().toISOString().slice(0, 10));
}

export async function parkIdea(text: string): Promise<void> {
  await db.parkedIdeas.add({ id: uuid(), text, createdAt: Date.now() });
}

/** habitLogs value: 2=full (+5) | 1=minimal viable (+3). Toggle-off deletes. */
export async function setHabitLog(habitId: string, date: string, value: 1 | 2 | null): Promise<void> {
  const existing = await db.habitLogs.where("[habitId+date]").equals([habitId, date]).first();
  if (value === null) {
    if (existing?.id !== undefined) await db.habitLogs.delete(existing.id);
  } else if (existing?.id !== undefined) {
    await db.habitLogs.update(existing.id, { value });
  } else {
    await db.habitLogs.add({ id: uuid(), habitId, date, value });
  }
  await recomputeDayPoints(date);
}
