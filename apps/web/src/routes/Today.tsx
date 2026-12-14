/**
 * Today (S03) — date navigator, points card, plan blocks (R-03), habits,
 * tasks with recurrence spawn, journal CTA.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { addDays, describeSchedule, isoWeekday, localDateKey, parseDate } from "@ne0/domain";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Lightbulb, PenLine, Plus } from "lucide-react";
import { db, type Habit, type PlanBlock, type Task } from "../db/db.js";
import { blocksForDate, habitsDueOn, minutesToHHMM, parseSchedule, tasksForDate } from "../data/queries.js";
import { recomputeDayPoints, todayProgress } from "../data/points.js";
import { addTask, parkIdea, setHabitLog, toggleTask } from "../data/tasks.js";
import { Page } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
import { Progress } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Today(): JSX.Element {
  const navigate = useNavigate();
  const [date, setDate] = useState(localDateKey(new Date()));
  const [points, setPoints] = useState({ points: 0, goal: 20 });
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logged, setLogged] = useState<Map<string, 1 | 2>>(new Map());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newTask, setNewTask] = useState("");

  const today = localDateKey(new Date());
  const isToday = date === today;

  const refresh = useCallback(async () => {
    const [p, b, h, t] = await Promise.all([
      todayProgress(),
      blocksForDate(date),
      habitsDueOn(date),
      tasksForDate(date),
    ]);
    setPoints(p);
    setBlocks(b);
    setHabits(h);
    setTasks(t);
    const logs = await db.habitLogs.where("date").equals(date).toArray();
    setLogged(new Map(logs.map((l) => [l.habitId, l.value])));
  }, [date]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const d = parseDate(date);
  const dateLabel = `${WD[(isoWeekday(date) - 1 + 7) % 7]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const doneBlocks = blocks.filter((b) => b.done).length;
  const ticked = habits.filter((h) => logged.get(h.id) !== undefined).length;

  async function toggleBlock(b: PlanBlock, minimal = false) {
    const done = !b.done;
    if (b.date == null) {
      await db.planBlockLogs.put({ id: `${b.id}:${date}`, blockId: b.id, date, done, minimal: done && minimal, updatedAt: Date.now() });
    } else {
      await db.planBlocks.update(b.id, { done, minimal: done && minimal });
    }
    await recomputeDayPoints(date);
    await refresh();
  }

  async function toggleHabit(h: Habit) {
    await setHabitLog(h.id, date, logged.get(h.id) !== undefined ? null : 2);
    refresh();
  }

  async function onAddTask() {
    const title = newTask.trim();
    if (!title) return;
    setNewTask("");
    await addTask(title, date);
    refresh();
  }

  return (
    <Page>
      {/* Date navigator */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <div className="text-center">
          <h1 className="text-lg font-bold">{isToday ? "Today" : dateLabel}</h1>
          {!isToday && <p className="text-xs text-muted-foreground">{dateLabel}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next day"
          disabled={isToday}
          onClick={() => !isToday && setDate(addDays(date, 1))}
        >
          <ChevronRight />
        </Button>
      </div>

      <div className="space-y-4">
        {/* Points */}
        <Card>
          <CardContent className="flex items-center justify-between gap-4 py-4">
            <div className="flex-1">
              <div className="mb-1.5 flex justify-between text-sm">
                <span className="font-semibold">{points.points} / {points.goal} pts</span>
                {points.points >= points.goal && <Badge variant="success">goal met</Badge>}
              </div>
              <Progress label="Today’s points" value={points.goal ? points.points / points.goal : 0} />
            </div>
            <CalendarDays className="size-5 text-muted-foreground" />
          </CardContent>
        </Card>

        {/* Plan for the day */}
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Plan for the day</h2>
          <Card>
            <CardContent className="p-2">
              {blocks.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No blocks for this template.</p>
              ) : (
                <div className="divide-y divide-border">
                  {blocks.map((b) => (
                    <div key={b.id} className="flex min-w-0 items-start gap-2 px-1.5 py-3 sm:items-center sm:gap-3 sm:px-2 sm:py-2.5">
                      <button
                        type="button"
                        aria-label={b.done ? `Undo ${b.title}` : `Complete ${b.title}`}
                        onClick={() => toggleBlock(b)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent/60"
                      >
                        <span className={cn("flex size-5 items-center justify-center rounded-full border-2 transition-colors", b.done ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{b.done && <Check className="size-3" />}</span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("break-words text-[15px] font-medium leading-5", b.done && "text-muted-foreground line-through")}>{b.title}</p>
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">{minutesToHHMM(b.startMinutes)} · {b.durationMinutes} min</p>
                      </div>
                      {!b.done && (
                        <Button variant="outline" size="sm" onClick={() => toggleBlock(b, true)}>
                          15 min
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <p className="mt-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-mono font-semibold text-primary">RULE R-03</span> · Can't face a full
            block? Open the tool and give it 15 minutes. That still counts.
          </p>
        </section>

        {/* Non-negotiables */}
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Non-negotiables · {ticked} of {habits.length}</h2>
          <Card>
            <CardContent className="p-2">
              {habits.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Nothing due today.</p>
              ) : (
                <div className="divide-y divide-border">
                  {habits.map((h) => {
                    const done = logged.get(h.id) !== undefined;
                    return (
                      <div key={h.id} className="flex min-w-0 items-start gap-2 px-1.5 py-3 sm:items-center sm:gap-3 sm:px-2 sm:py-2.5">
                        <button
                          type="button"
                          aria-label={done ? `Unlog ${h.name}` : `Log ${h.name}`}
                          onClick={() => toggleHabit(h)}
                          className="flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent/60"
                        >
                          <span className={cn("flex size-5 items-center justify-center rounded-full border-2 transition-colors", done ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{done && <Check className="size-3" />}</span>
                        </button>
                        <p className={cn("min-w-0 flex-1 break-words pt-2.5 text-[15px] font-medium leading-5 sm:pt-0", done && "text-muted-foreground line-through")}>{h.name}</p>
                        <span className="shrink-0 pt-3 font-mono text-[11px] text-muted-foreground sm:pt-0 sm:text-xs">{describeSchedule(parseSchedule(h.scheduleJson))}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Tasks */}
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Tasks for this day</h2>
          <Card>
            <CardContent className="p-3">
              <div className="flex gap-2">
                <Input
                  placeholder="Add a task…"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && onAddTask()}
                  aria-label="Add a task"
                />
                <Button size="icon" onClick={onAddTask} aria-label="Add task">
                  <Plus />
                </Button>
              </div>
              {tasks.length > 0 && (
                <div className="mt-2 divide-y divide-border">
                  {tasks.map((t) => (
                    <div key={t.id} className="flex min-w-0 items-start gap-2 px-1 py-3 sm:items-center sm:gap-3 sm:py-2.5">
                      <button
                        type="button"
                        aria-label={t.done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                        onClick={() => toggleTask(t).then(refresh)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent/60"
                      >
                        <span className={cn("flex size-5 items-center justify-center rounded-full border-2 transition-colors", t.done ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{t.done && <Check className="size-3" />}</span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("break-words text-[15px] font-medium leading-5", t.done && "text-muted-foreground line-through")}>{t.title}</p>
                        {t.recurrenceJson && (
                          <p className="font-mono text-xs text-muted-foreground">
                            {describeSchedule(parseSchedule(t.recurrenceJson))}
                          </p>
                        )}
                      </div>
                      {!t.done && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Park ${t.title} for later`}
                          onClick={async () => {
                            await parkIdea(t.title);
                            await db.tasks.delete(t.id);
                            refresh();
                          }}
                        >
                          <Lightbulb />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Journal CTA */}
        <button
          type="button"
          onClick={() => navigate("/journal")}
          className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40"
        >
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <PenLine className="size-4" />
          </span>
          <span className="flex-1">
            <span className="block text-sm font-semibold">Three lines, before 22:30</span>
            <span className="block text-xs text-muted-foreground">Open the journal — saved automatically.</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </button>
      </div>
    </Page>
  );
}

