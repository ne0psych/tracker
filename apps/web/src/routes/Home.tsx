/**
 * Dashboard (/) — Watermelon-style: stat row + widget cards on a dark canvas.
 * Widget order/visibility from the dashboard store (Settings manages it).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  computeStreak, humanWeekRange, isoWeekKey, localDateKey,
} from "@ne0/domain";
import {
  Bug, CalendarCheck, ChevronRight, Flame, Plus, Timer, Zap,
} from "lucide-react";
import { db } from "../db/db.js";
import { blocksForDate, habitsDueOn, minutesToHHMM, tasksForDate, activePlans, upcomingMilestones } from "../data/queries.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { setHabitLog, toggleTask } from "../data/tasks.js";
import { useDashboard, type WidgetKey } from "../state/dashboard.js";
import { useIdentity } from "../state/identity.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { Progress, Ring, StatCard } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { getSyncState, subscribeSync } from "../data/sync.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface HomeData {
  streak: { current: number; best: number; freezesInStock: number };
  points: { points: number; goal: number };
  blocks: Awaited<ReturnType<typeof blocksForDate>>;
  tasks: Awaited<ReturnType<typeof tasksForDate>>;
  habits: Awaited<ReturnType<typeof habitsDueOn>>;
  loggedIds: Set<string>;
  plans: Awaited<ReturnType<typeof activePlans>>;
  milestones: Awaited<ReturnType<typeof upcomingMilestones>>;
  parked: { id: string; text: string }[];
  reviewCompletedAt?: number;
  focusMinutes: number;
  bountyTotal: string;
  overdue: number;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function Home(): JSX.Element {
  const dash = useDashboard(); // hooks run unconditionally — before any early return
  const navigate = useNavigate();
  const identity = useIdentity();
  useEffect(() => {
    identity.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [data, setData] = useState<HomeData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const today = localDateKey(new Date());

  const refresh = useCallback(async () => {
    setLoadError(null);
    const dayStart = new Date(`${today}T00:00:00`);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const [settings, history, points, blocks, tasks, habits, logs, plans, milestones, parked, review, focusToday, bounties] =
      await Promise.all([
        loadStreakSettings(),
        db.streakDays.toArray(),
        todayProgress(),
        blocksForDate(today),
        tasksForDate(today),
        habitsDueOn(today),
        db.habitLogs.where("date").equals(today).toArray(),
        activePlans(),
        upcomingMilestones(today),
        db.parkedIdeas.orderBy("createdAt").reverse().limit(3).toArray(),
        db.reviews.get(isoWeekKey(today)),
        db.focusSessions.where("startAt").between(dayStart.getTime(), dayEnd.getTime()).toArray(),
        db.bountyReports.toArray(),
      ]);

    const streak = computeStreak(
      history.map((d) => ({ date: d.date, points: d.points })),
      settings,
      today,
    );
    const overdue = (await db.tasks.toArray()).filter((t) => !t.done && t.date && t.date < today).length;
    const bountySum = bounties.reduce((n, r) => n + (r.bountyAmount ?? 0), 0);

    setData({
      streak: { current: streak.current, best: streak.best, freezesInStock: streak.freezesInStock },
      points,
      blocks,
      tasks,
      habits,
      loggedIds: new Set(logs.map((l) => l.habitId)),
      plans,
      milestones,
      parked: parked.map((p) => ({ id: p.id, text: p.text })),
      reviewCompletedAt: review?.completedAt,
      focusMinutes: focusToday.filter((s) => s.state === "completed").reduce((n, s) => n + (s.actualMinutes ?? 0), 0),
      bountyTotal: bountySum > 0 ? bountySum.toLocaleString() : "0",
      overdue,
    });
  }, [today]);

  useEffect(() => {
    refresh().catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : "Could not load your dashboard.");
    });
  }, [refresh]);

  useEffect(() => {
    let wasSyncing = getSyncState().status === "syncing";
    return subscribeSync((state) => {
      if (state.status === "syncing") wasSyncing = true;
      else if (state.status === "idle" && wasSyncing) {
        wasSyncing = false;
        refresh().catch((error: unknown) => {
          setLoadError(error instanceof Error ? error.message : "Could not refresh your dashboard.");
        });
      }
    });
  }, [refresh]);

  if (!data) return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6" role={loadError ? "alert" : "status"}>
      {loadError ? (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h1 className="text-lg font-semibold">Dashboard data could not be loaded</h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
          <Button className="mt-5" onClick={() => refresh().catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Could not load your dashboard."))}>Try again</Button>
        </section>
      ) : <p className="text-sm text-muted-foreground">Loading your dashboard…</p>}
    </main>
  );

  const now = new Date();
  const widgets = new Map<WidgetKey, JSX.Element>([
    ["greeting", <GreetingCard key="greeting" now={now} />],
    ["streak", <StreakCard key="streak" data={data} />],
    ["completion", <CompletionCard key="completion" data={data} />],
    ["plans", <PlansCard key="plans" data={data} />],
    ["milestones", <MilestonesCard key="milestones" data={data} />],
    ["schedule", <ScheduleCard key="schedule" data={data} />],
    ["tasks", <TasksCard key="tasks" data={data} onToggle={async (t) => { await toggleTask(t); refresh(); }} />],
    ["habits", <HabitsCard key="habits" data={data} today={today} onToggle={async (h) => {
      await setHabitLog(h.id, today, data.loggedIds.has(h.id) ? null : 2);
      refresh();
    }} />],
    ["focus", <FocusCard key="focus" data={data} />],
    ["capture", <QuickCaptureCard key="capture" />],
    ["review", <ReviewCard key="review" data={data} today={today} />],
    ["later", <LaterCard key="later" data={data} />],
  ]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-6 lg:pb-10">
      {/* Greeting */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {WEEKDAYS[now.getDay()]}, {MONTHS[now.getMonth()]} {now.getDate()}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight">
            {greeting()}{identity.name ? `, ${identity.name}` : ""}
          </h1>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => navigate("/today")}>
            <Plus /> Today
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate("/focus")}>
            <Timer /> Focus
          </Button>
        </div>
      </div>


      {/* Stat row */}
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Day streak" value={String(data.streak.current)} hint={`Best ${data.streak.best} · ${data.streak.freezesInStock} freeze(s)`} icon={Flame} />
        <StatCard label="Points" value={`${data.points.points}/${data.points.goal}`} hint="today" icon={Zap} />
        <StatCard label="Focus" value={`${data.focusMinutes}m`} hint="today" icon={Timer} />
        <StatCard label="Bounties" value={data.bountyTotal} hint="earned" icon={Bug} />
      </div>

      {/* Widget grid */}
      <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {dash.order.filter((k) => !dash.hidden.includes(k)).map((k) => widgets.get(k))}
      </div>
    </div>
  );
}

function WidgetShell({ title, action, to, children, className }: {
  title: string;
  action?: string;
  to?: string;
  children: React.ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <Card className={cn("flex w-full min-w-0 flex-col", className)}>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-sm font-semibold text-muted-foreground">{title}</CardTitle>
        {action && to && (
          <Link to={to} className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            {action} <ChevronRight className="size-3" />
          </Link>
        )}
      </CardHeader>
      <CardContent className="flex-1">{children}</CardContent>
    </Card>
  );
}

function GreetingCard({ now }: { now: Date }): JSX.Element {
  return (
    <Card className="min-w-0 border-primary/25 bg-gradient-to-br from-primary/10 to-transparent sm:col-span-2">
      <CardContent className="flex min-w-0 items-center justify-between gap-4 py-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Plan the day before it plans you.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")} · no template · offline-ready, syncs when connected
          </p>
        </div>
        <Ring size={56} stroke={6} progress={0} className="shrink-0">
          <span className="font-mono text-xs">0%</span>
        </Ring>
      </CardContent>
    </Card>
  );
}

type HomeProps = { data: HomeData };

function StreakCard({ data }: HomeProps): JSX.Element {
  const d = data;
  return (
    <WidgetShell title="DAY STREAK" action="Details" to="/streak">
      <div className="flex items-center gap-4">
        <Flame className={cn("size-9", d.streak.current > 0 ? "text-primary" : "text-muted-foreground/40")} />
        <div>
          <p className="text-2xl font-bold tabular-nums">{d.streak.current}</p>
          <p className="text-xs text-muted-foreground">Best {d.streak.best} · {d.streak.freezesInStock} freeze(s)</p>
        </div>
      </div>
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
          <span>{d.points.points} / {d.points.goal} pts</span>
          <span>{Math.round(Math.min(1, d.points.goal ? d.points.points / d.points.goal : 0) * 100)}%</span>
        </div>
        <Progress label="Today’s points" value={d.points.goal ? d.points.points / d.points.goal : 0} />
      </div>
    </WidgetShell>
  );
}

function CompletionCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  const blocks = d.blocks.length ? d.blocks.filter((b) => b.done).length / d.blocks.length : 0;
  const tasks = d.tasks.length ? d.tasks.filter((t) => t.done).length / d.tasks.length : 0;
  const habits = d.habits.length ? d.habits.filter((h) => d.loggedIds.has(h.id)).length / d.habits.length : 0;
  return (
    <WidgetShell title="TODAY'S COMPLETION" action="Insights" to="/insights">
      <div className="flex items-center gap-5">
        <Ring size={84} stroke={9} progress={blocks}>
          <span className="text-sm font-bold tabular-nums">{Math.round(blocks * 100)}%</span>
        </Ring>
        <div className="grid flex-1 gap-2 text-sm">
          <LegendRow label="Blocks" frac={blocks} />
          <LegendRow label="Tasks" frac={tasks} />
          <LegendRow label="Habits" frac={habits} />
          {d.overdue > 0 && (
            <Badge variant="destructive" className="w-fit">{d.overdue} overdue</Badge>
          )}
        </div>
      </div>
    </WidgetShell>
  );
}

function LegendRow({ label, frac }: { label: string; frac: number }): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex flex-1 items-center gap-2">
        <Progress label={`${label} completion`} value={frac} className="flex-1" />
        <span className="w-9 text-right font-mono text-xs tabular-nums">{Math.round(frac * 100)}%</span>
      </div>
    </div>
  );
}

function PlansCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="ACTIVE PLANS" action="All" to="/plans">
      {d.plans.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active plans — start one to structure your weeks.</p>
      ) : (
        <div className="space-y-1">
          {d.plans.slice(0, 3).map((p) => (
            <Link key={p.id} to={`/plans/${p.id}`} className="flex min-w-0 items-start justify-between gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-accent/50 sm:items-center">
              <span className="min-w-0 flex-1 break-words text-sm font-medium leading-5">{p.name}</span>
              <Badge variant="outline" className="shrink-0">{p.status}</Badge>
            </Link>
          ))}
        </div>
      )}
    </WidgetShell>
  );
}

function MilestonesCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="UPCOMING MILESTONES" action="Plans" to="/plans">
      {d.milestones.length === 0 ? (
        <p className="text-sm text-muted-foreground">No dated milestones ahead.</p>
      ) : (
        <div className="space-y-2">
          {d.milestones.map((m) => (
            <div key={m.id} className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg border border-border font-mono text-[10px] leading-tight">
                <span>{m.date?.slice(8)}</span>
                <span className="text-muted-foreground">{m.date?.slice(5, 7)}</span>
              </div>
              <span className="min-w-0 flex-1 break-words text-sm font-medium leading-5">{m.title}</span>
            </div>
          ))}
        </div>
      )}
    </WidgetShell>
  );
}

function ScheduleCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  return (
    <WidgetShell title="TODAY'S SCHEDULE" action="Today" to="/today">
      {d.blocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing scheduled today.</p>
      ) : (
        <div className="space-y-1">
          {d.blocks.slice(0, 5).map((b) => {
            const isNow = !b.done && b.startMinutes <= nowM && nowM < b.startMinutes + b.durationMinutes;
            return (
              <div key={b.id} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-1.5">
                <span className="w-10 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{minutesToHHMM(b.startMinutes)}</span>
                <span className={cn("min-w-0 flex-1 break-words text-sm leading-5", b.done && "text-muted-foreground line-through")}>{b.title}</span>
                {isNow && <Badge className="shrink-0">NOW</Badge>}
              </div>
            );
          })}
          {d.blocks.length > 5 && <p className="px-2 text-xs text-muted-foreground">+{d.blocks.length - 5} more</p>}
        </div>
      )}
    </WidgetShell>
  );
}

function TasksCard({ data, onToggle }: { data: HomeData; onToggle: (t: Awaited<ReturnType<typeof tasksForDate>>[number]) => void }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="TODAY'S TASKS" action="Today" to="/today">
      {d.tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tasks for today.</p>
      ) : (
        <div className="space-y-1">
          {d.tasks.slice(0, 6).map((t) => (
            <label key={t.id} className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent/50">
              <input
                type="checkbox"
                checked={t.done}
                onChange={() => onToggle(t)}
                className="size-4 rounded border-input accent-[var(--primary)]"
                aria-label={`Complete ${t.title}`}
              />
              <span className={cn("min-w-0 flex-1 break-words text-sm leading-5", t.done && "text-muted-foreground line-through")}>{t.title}</span>
            </label>
          ))}
        </div>
      )}
    </WidgetShell>
  );
}

function HabitsCard({ data, today, onToggle }: {
  data: HomeData;
  today: string;
  onToggle: (h: Awaited<ReturnType<typeof habitsDueOn>>[number]) => void;
}): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="HABITS DUE" action="All" to="/habits">
      {d.habits.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing due today.</p>
      ) : (
        <div className="space-y-1">
          {d.habits.map((h) => {
            const done = d.loggedIds.has(h.id);
            return (
            <label key={h.id} className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent/50">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => onToggle(h)}
                  className="size-4 rounded border-input accent-[var(--primary)]"
                  aria-label={`Log ${h.name}`}
                />
                <span className={cn("min-w-0 flex-1 break-words text-sm leading-5", done && "text-muted-foreground line-through")}>{h.name}</span>
              </label>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">{today}</p>
    </WidgetShell>
  );
}

function FocusCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="FOCUS">
      <p className="text-sm text-muted-foreground">{d.focusMinutes} minutes focused today</p>
      <Link to="/focus" className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
        <Timer className="size-4" /> Start focus
      </Link>
    </WidgetShell>
  );
}

function QuickCaptureCard(): JSX.Element {
  const tiles = [
    { label: "Task", to: "/today", icon: CalendarCheck },
    { label: "Note", to: "/notes", icon: Plus },
    { label: "Later", to: "/later", icon: Plus },
    { label: "Journal", to: "/journal", icon: Plus },
  ];
  return (
    <WidgetShell title="QUICK CAPTURE">
      <div className="grid grid-cols-4 gap-2">
        {tiles.map((t) => (
          <Link
            key={t.label}
            to={t.to}
            className="flex flex-col items-center gap-1.5 rounded-lg border border-border py-3 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-accent/40"
          >
            <t.icon className="size-4 text-primary" />
            {t.label}
          </Link>
        ))}
      </div>
    </WidgetShell>
  );
}

function ReviewCard({ data, today }: { data: HomeData; today: string }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="WEEKLY REVIEW">
      <p className="font-mono text-xs text-muted-foreground">{humanWeekRange(isoWeekKey(today))}</p>
      {d.reviewCompletedAt ? (
        <p className="mt-2 text-sm text-emerald-500">Review complete ✓</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">This week's review is open — 15 minutes before 21:00 on Sunday.</p>
          <Link to="/review" className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-lg border border-border text-sm font-medium transition-colors hover:bg-accent">
            Open review
          </Link>
        </>
      )}
    </WidgetShell>
  );
}

function LaterCard({ data }: { data: HomeData }): JSX.Element {
  const d = data!;
  return (
    <WidgetShell title="LATER LIST" action="Open" to="/later">
      {d.parked.length === 0 ? (
        <p className="text-sm text-muted-foreground">Park an idea when it isn't part of this week.</p>
      ) : (
        <div className="space-y-1.5">
          {d.parked.map((i) => (
            <p key={i.id} className="break-words text-sm leading-5 text-muted-foreground">· {i.text}</p>
          ))}
        </div>
      )}
    </WidgetShell>
  );
}

