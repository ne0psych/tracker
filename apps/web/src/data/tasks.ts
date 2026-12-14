/**
 * Task operations — recurrence spawn in the same transaction as completion
 * (§6.4), park-it (R-02 Later list), and habit logging helpers.
 */

import { localDateKey, nextAfter, type Schedule } from "@ne0/domain";
import { db, uuid, type Task } from "../db/db.js";
import { recomputeDayPoints } from "./points.js";
import { parseSchedule } from "./queries.js";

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
      const schedule = parseSchedule(task.recurrenceJson);
      const after = task.date ?? localDateKey(new Date());
      const next = nextAfter(schedule, after);
      if (next) {
        const recurrenceId = task.recurrenceId ?? task.id;
        const existing = await db.tasks.where("[recurrenceId+date]").equals([recurrenceId, next]).first();
        if (!existing) await db.tasks.add({
          ...task,
          id: uuid(),
          recurrenceId,
          date: next,
          done: false,
        });
      }
    }
    await db.tasks.update(task.id, { done: nowDone });
  });
  await recomputeDayPoints(task.date ?? localDateKey(new Date()));
}

export async function parkIdea(text: string): Promise<void> {
  await db.parkedIdeas.add({ id: uuid(), text, createdAt: Date.now() });
}

/** habitLogs value: 2=full (+5) | 1=minimal viable (+3). Toggle-off deletes. */
export async function setHabitLog(habitId: string, date: string, value: 1 | 2 | null): Promise<void> {
  await db.transaction("rw", db.habitLogs, async () => {
    const existing = await db.habitLogs.where("[habitId+date]").equals([habitId, date]).first();
    if (value === null) {
      if (existing?.id !== undefined) await db.habitLogs.delete(existing.id);
    } else if (existing?.id !== undefined) {
      await db.habitLogs.update(existing.id, { value });
    } else {
      await db.habitLogs.add({ id: uuid(), habitId, date, value });
    }
  });
  await recomputeDayPoints(date);
}
