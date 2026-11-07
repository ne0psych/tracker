/**
 * S02 — Home: the 12-widget responsive grid (1 col phone → 2 ≥768 → 3 ≥1280).
 * Widget order/visibility come from the dashboard store (Settings, Phase 4).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { computeStreak, humanWeekRange, isoWeekKey, toDateKey } from "@ne0/domain";
import { db } from "../db/db.js";
import { blocksForDate, habitsDueOn, tasksForDate, activePlans, upcomingMilestones } from "../data/queries.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { setHabitLog, toggleTask } from "../data/tasks.js";
import {
  ActivePlansWidget, CompletionWidget, FocusWidget, GreetingWidget, HabitsDueWidget,
  LaterWidget, MilestonesWidget, QuickCaptureWidget, ReviewStatusWidget, ScheduleWidget,
  StreakWidget, TasksWidget,
} from "../components/widgets.js";
import { useDashboard, type WidgetKey } from "../state/dashboard.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function Home(): JSX.Element {
  const [data, setData] = useState<{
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
    overdue: number;
  } | null>(null);
  // All hooks MUST run unconditionally before any early return (React #310).
  const dash = useDashboard();

  const today = toDateKey(new Date());

  const refresh = useCallback(async () => {
    const dayStart = new Date(`${today}T00:00:00`);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const [settings, history, points, blocks, tasks, habits, logs, plans, milestones, parked, review, focusToday] =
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
      ]);

    const streak = computeStreak(
      history.map((d) => ({ date: d.date, points: d.points })),
      settings,
      today,
    );
    const overdue = (await db.tasks.toArray()).filter((t) => !t.done && t.date && t.date < today).length;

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
      overdue,
    });
  }, [today]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  if (!data) return <div className="neo-screen" />;

  const now = new Date();
  const overdue = data.overdue;
  const doneBlocks = data.blocks.filter((b) => b.done).length;
  const doneTasks = data.tasks.filter((t) => t.done).length;
  const doneHabits = data.habits.filter((h) => data.loggedIds.has(h.id)).length;

  const widgets = new Map<WidgetKey, JSX.Element>([
    ["greeting", <GreetingWidget
      key="greeting"
      dateLabel={`${WEEKDAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`}
      greeting={greeting()}
      nowLabel={`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`}
    />],
    ["streak", <StreakWidget key="streak" count={data.streak.current} best={data.streak.best}
      freezes={data.streak.freezesInStock} points={data.points.points} goal={data.points.goal} />],
    ["completion", <CompletionWidget key="completion"
      blocks={data.blocks.length ? doneBlocks / data.blocks.length : 0}
      tasks={data.tasks.length ? doneTasks / data.tasks.length : 0}
      habits={data.habits.length ? doneHabits / data.habits.length : 0}
      overdue={overdue} />],
    ["plans", <ActivePlansWidget key="plans" plans={data.plans} />],
    ["milestones", <MilestonesWidget key="milestones" milestones={data.milestones} />],
    ["schedule", <ScheduleWidget key="schedule" blocks={data.blocks} />],
    ["tasks", <TasksWidget key="tasks" tasks={data.tasks} onToggle={async (t) => { await toggleTask(t); refresh(); }} />],
    ["habits", <HabitsDueWidget key="habits" habits={data.habits} logged={data.loggedIds}
      onToggle={async (h) => {
        await setHabitLog(h.id, today, data.loggedIds.has(h.id) ? null : 2);
        refresh();
      }} />],
    ["focus", <FocusWidget key="focus" todayMinutes={data.focusMinutes} />],
    ["capture", <QuickCaptureWidget key="capture" />],
    ["review", <ReviewStatusWidget key="review" completedAt={data.reviewCompletedAt}
      weekLabel={humanWeekRange(isoWeekKey(today))} />],
    ["later", <LaterWidget key="later" ideas={data.parked} />],
  ]);

  return (
    <div className="neo-screen">
      <header className="neo-topbar">
        <span className="neo-topbar__avatar" aria-hidden="true">N</span>
        <h1 className="neo-topbar__title" style={{ margin: 0 }}>Ne0</h1>
      </header>
      <div className="neo-content">
        <div className="neo-widget-grid">
          {dash.order.filter((k) => !dash.hidden.includes(k)).map((k) => widgets.get(k))}
        </div>
      </div>
    </div>
  );
}
