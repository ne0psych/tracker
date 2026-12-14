/** S06b — Habit detail: ring stats, 26-week heatmap, history. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { addDays, describeSchedule, isDueOn, localDateKey } from "@ne0/domain";
import { Pencil, RefreshCcw } from "lucide-react";
import { db, type Habit } from "../db/db.js";
import { parseSchedule } from "../data/queries.js";
import { draftFrom, HabitEditor, type Draft } from "./Habits.js";
import { Page, PageHeader, Progress, Ring } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

interface HeatCell { date: string; due: boolean; logged: boolean }

export default function HabitDetail(): JSX.Element {
  const { habitId } = useParams();
  const navigate = useNavigate();
  const [habit, setHabit] = useState<Habit | null>(null);
  const [dates, setDates] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);

  const refresh = useCallback(async () => {
    if (!habitId) return;
    const h = await db.habits.get(habitId);
    setHabit(h ?? null);
    const logs = await db.habitLogs.toArray();
    setDates(new Set(logs.filter((l) => l.habitId === habitId).map((l) => l.date)));
  }, [habitId]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  if (!habit) {
    return (
      <Page>
        <p className="py-10 text-center text-sm text-muted-foreground">Habit not found.</p>
      </Page>
    );
  }

  const today = localDateKey(new Date());
  const schedule = parseSchedule(habit.scheduleJson);

  const cells: HeatCell[] = [];
  for (let i = 26 * 7 - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const due = isDueOn(schedule, date);
    cells.push({ date, due, logged: dates.has(date) });
  }
  const dueCells = cells.filter((c) => c.due);
  const loggedDue = dueCells.filter((c) => c.logged).length;
  const pct = dueCells.length > 0 ? loggedDue / dueCells.length : 0;
  const recent = [...dates].sort().reverse().slice(0, 10);

  return (
    <Page>
      <button type="button" onClick={() => navigate("/habits")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← Habits
      </button>
      <PageHeader
        title={habit.name}
        description={habit.description || describeSchedule(schedule)}
        actions={
          <Button variant="outline" size="icon" aria-label="Edit habit" onClick={() => setDraft(draftFrom(habit))}>
            <Pencil />
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <Card className="flex items-center justify-center p-6">
          <Ring size={110} stroke={10} progress={pct}>
            <div className="text-center">
              <p className="text-xl font-bold tabular-nums">{Math.round(pct * 100)}%</p>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">26 weeks</p>
            </div>
          </Ring>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-semibold">{loggedDue} of {dueCells.length} due days</p>
            <Progress label={`${habit.name} progress`} value={pct} className="mt-2" />
            <div className="mt-4 grid grid-cols-[repeat(26,1fr)] gap-[3px]">
              {cells.map((c) => (
                <div
                  key={c.date}
                  title={`${c.date}${c.due ? (c.logged ? " · done" : " · missed") : " · not scheduled"}`}
                  className={cn(
                    "aspect-square rounded-[3px]",
                    c.logged ? "bg-primary" : c.due ? "bg-muted" : "bg-transparent",
                    !c.logged && c.due && "border border-border",
                  )}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-muted-foreground">RECENT LOGS</h3>
      <Card>
        <CardContent className="p-2">
          {recent.length === 0 && <p className="p-4 text-sm text-muted-foreground">No logs yet — today is a good day to start.</p>}
          <div className="divide-y divide-border">
            {recent.map((d) => (
              <div key={d} className="flex items-center justify-between px-2 py-2.5">
                <span className="text-sm font-medium">{d}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" })}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="mt-4 grid gap-3">
        <Button
          variant="secondary"
          className="w-full"
          onClick={async () => {
            await db.habits.update(habit.id, { paused: !habit.paused });
            refresh();
          }}
        >
          <RefreshCcw className="size-4" /> {habit.paused ? "Resume habit" : "Pause habit"}
        </Button>
        <Button
          variant="destructive"
          className="w-full"
          onClick={async () => {
            await db.transaction("rw", [db.habits, db.habitLogs], async () => {
              const logs = await db.habitLogs.toArray();
              await Promise.all(logs.filter((l) => l.habitId === habit.id).map((l) => db.habitLogs.delete(l.id)));
              await db.habits.delete(habit.id);
            });
            navigate("/habits");
          }}
        >
          Delete habit
        </Button>
      </div>

      <Sheet open={draft !== null} title="Edit habit" onClose={() => setDraft(null)}>
        {draft && <HabitEditor draft={draft} setDraft={setDraft} onSaved={() => { setDraft(null); refresh(); }} />}
      </Sheet>
    </Page>
  );
}
