/**
 * The 12 dashboard widgets (guide §4.3). Data flows in via props; Home owns
 * loading. Every widget has an intentional empty state (§5.1).
 */

import type { JSX, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card, Icon, StreakBadge, type IconName } from "@ne0/neo-ui";
import { PointsBar, TripleRing } from "./bits.js";
import { minutesToHHMM } from "../data/queries.js";
import type { Habit, Plan, PlanBlock, PlanMilestone, Task } from "../db/db.js";

export type WidgetKey =
  | "greeting" | "streak" | "completion" | "plans" | "milestones" | "schedule"
  | "tasks" | "habits" | "focus" | "capture" | "review" | "later";

function Widget({ title, action, to, children }: { title?: string; action?: string; to?: string; children: ReactNode }): JSX.Element {
  return (
    <Card>
      {(title || action) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--sp-m)" }}>
          {title && <span className="neo-mono-label">{title}</span>}
          {action && to && (
            <Link to={to} style={{ color: "var(--accent)", fontWeight: 700, fontSize: "var(--type-body-small-size)", textDecoration: "none" }}>
              {action} ›
            </Link>
          )}
        </div>
      )}
      {children}
    </Card>
  );
}

// 1 — Greeting and day
export function GreetingWidget({ dateLabel, greeting, nowLabel }: { dateLabel: string; greeting: string; nowLabel: string }): JSX.Element {
  return (
    <Card>
      <p className="neo-mono-label" style={{ margin: "0 0 var(--sp-xs)" }}>{dateLabel}</p>
      <h2 className="neo-section" style={{ margin: 0 }}>{greeting}</h2>
      <p className="neo-mono-body" style={{ margin: "var(--sp-xs) 0 0" }}>Today · no template · now {nowLabel}</p>
    </Card>
  );
}

// 2 — Day streak
export function StreakWidget({ count, best, freezes, points, goal }: { count: number; best: number; freezes: number; points: number; goal: number }): JSX.Element {
  return (
    <Widget title="DAY STREAK">
      <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-m)" }}>
        <StreakBadge count={count} size={36} />
        <span className="neo-title" style={{ fontSize: 36, lineHeight: "40px" }}>{count}</span>
        <span className="neo-mono-body">Best {best} · {freezes} freeze(s)</span>
      </div>
      <div style={{ marginTop: "var(--sp-m)" }}>
        <PointsBar points={points} goal={goal} />
      </div>
      <Link to="/streak" style={{ display: "block", marginTop: "var(--sp-s)", color: "var(--accent)", fontWeight: 700, textDecoration: "none" }}>
        Keep it going ›
      </Link>
    </Widget>
  );
}

// 3 — Today's completion
export function CompletionWidget({ blocks, tasks, habits, overdue }: { blocks: number; tasks: number; habits: number; overdue: number }): JSX.Element {
  return (
    <Widget title="TODAY'S COMPLETION" action="Insights" to="/insights">
      <TripleRing blocks={blocks} tasks={tasks} habits={habits} />
      {overdue > 0 && (
        <span className="neo-chip" style={{ marginTop: "var(--sp-m)", borderColor: "var(--danger)", color: "var(--danger-text)" }}>
          {overdue} overdue
        </span>
      )}
    </Widget>
  );
}

// 4 — Active plans
export function ActivePlansWidget({ plans }: { plans: Plan[] }): JSX.Element {
  return (
    <Widget title="ACTIVE PLANS" action="View all" to="/plans">
      {plans.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
          <Icon name="flag" size={16} /> No active plans — start one to structure your weeks.
        </p>
      ) : (
        plans.slice(0, 3).map((p) => (
          <Link key={p.id} to={`/plans/${p.id}`} style={{ display: "block", padding: "var(--sp-s) 0", textDecoration: "none", color: "inherit", borderBottom: "1px solid var(--outline)" }}>
            <span style={{ fontWeight: 600 }}>{p.name}</span>
            <span className="neo-mono-body" style={{ display: "block" }}>{p.startDate ?? "—"} → {p.endDate ?? "—"}</span>
          </Link>
        ))
      )}
    </Widget>
  );
}

// 5 — Upcoming milestones
export function MilestonesWidget({ milestones }: { milestones: PlanMilestone[] }): JSX.Element {
  return (
    <Widget title="UPCOMING MILESTONES">
      {milestones.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No dated milestones ahead.</p>
      ) : (
        milestones.map((m) => (
          <div key={m.id} style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center", padding: "var(--sp-s) 0" }}>
            <div className="neo-mono-body" style={{ width: 48, height: 48, display: "grid", placeItems: "center", background: "var(--surface-alt)", borderRadius: "var(--radius-sm)", flexShrink: 0 }}>
              {m.date?.slice(8)}.{m.date?.slice(5, 7)}
            </div>
            <span style={{ fontWeight: 600, fontSize: "var(--type-body-small-size)" }}>{m.title}</span>
          </div>
        ))
      )}
    </Widget>
  );
}

// 6 — Today's schedule
export function ScheduleWidget({ blocks }: { blocks: PlanBlock[] }): JSX.Element {
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  return (
    <Widget title="TODAY'S SCHEDULE" action="Today" to="/today">
      {blocks.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Nothing scheduled today.</p>
      ) : (
        <>
          {blocks.slice(0, 5).map((b) => {
            const isNow = !b.done && b.startMinutes <= nowM && nowM < b.startMinutes + b.durationMinutes;
            return (
              <div key={b.id} style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center", padding: "var(--sp-s) 0" }}>
                <span className="neo-mono-body" style={{ width: 44 }}>{minutesToHHMM(b.startMinutes)}</span>
                <span style={{ flex: 1, fontWeight: 600, fontSize: "var(--type-body-small-size)", textDecoration: b.done ? "line-through" : undefined }}>{b.title}</span>
                {isNow && <span className="neo-chip neo-chip--selected" style={{ minHeight: 22 }}>NOW</span>}
              </div>
            );
          })}
          {blocks.length > 5 && <span className="neo-mono-body">+{blocks.length - 5} more</span>}
        </>
      )}
    </Widget>
  );
}

// 7 — Today's tasks
export function TasksWidget({ tasks, onToggle }: { tasks: Task[]; onToggle: (t: Task) => void }): JSX.Element {
  return (
    <Widget title="TODAY'S TASKS" action="Today" to="/today">
      {tasks.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No tasks for today.</p>
      ) : (
        tasks.slice(0, 6).map((t) => (
          <div key={t.id} style={{ display: "flex", gap: "var(--sp-s)", alignItems: "center", padding: "var(--sp-s) 0" }}>
            <button
              type="button"
              aria-label={t.done ? `Reopen ${t.title}` : `Complete ${t.title}`}
              onClick={() => onToggle(t)}
              style={{
                width: 24, height: 24, borderRadius: "50%", flexShrink: 0, cursor: "pointer",
                border: "2px solid var(--accent)", background: t.done ? "var(--accent)" : "transparent",
                color: "var(--on-accent)", display: "grid", placeItems: "center",
              }}
            >
              {t.done && <Icon name="check" size={14} />}
            </button>
            <span style={{ fontSize: "var(--type-body-small-size)", fontWeight: 600, textDecoration: t.done ? "line-through" : undefined }}>{t.title}</span>
          </div>
        ))
      )}
    </Widget>
  );
}

// 8 — Habits due today
export function HabitsDueWidget({ habits, logged, onToggle }: { habits: Habit[]; logged: Set<string>; onToggle: (h: Habit) => void }): JSX.Element {
  return (
    <Widget title="HABITS DUE TODAY" action="Habits" to="/habits">
      {habits.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Nothing due today.</p>
      ) : (
        habits.map((h) => {
          const done = logged.has(h.id);
          return (
            <div key={h.id} style={{ display: "flex", gap: "var(--sp-s)", alignItems: "center", padding: "var(--sp-s) 0" }}>
              <button
                type="button"
                className={`track-disc track-${h.colorKey}`}
                aria-label={done ? `Unlog ${h.name}` : `Log ${h.name}`}
                onClick={() => onToggle(h)}
              >
                {done && <Icon name="check" size={14} />}
              </button>
              <span style={{ fontSize: "var(--type-body-small-size)", fontWeight: 600, textDecoration: done ? "line-through" : undefined }}>{h.name}</span>
            </div>
          );
        })
      )}
    </Widget>
  );
}

// 9 — Focus timer
export function FocusWidget({ todayMinutes }: { todayMinutes: number }): JSX.Element {
  return (
    <Widget title="FOCUS">
      <p className="neo-mono-body" style={{ margin: "0 0 var(--sp-m)" }}>{todayMinutes} min focused today</p>
      <Link
        to="/focus"
        className="neo-btn neo-btn--primary"
        style={{ width: "100%", textDecoration: "none" }}
      >
        <Icon name="play" size={20} /> Start focus
      </Link>
    </Widget>
  );
}

// 10 — Quick capture
export function QuickCaptureWidget(): JSX.Element {
  const tiles: { label: string; icon: IconName; to: string }[] = [
    { label: "Task", icon: "check", to: "/today" },
    { label: "Note", icon: "edit", to: "/notes" },
    { label: "Later", icon: "lightbulb", to: "/later" },
    { label: "Journal", icon: "calendar", to: "/journal" },
  ];
  return (
    <Widget title="QUICK CAPTURE">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-s)" }}>
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className="neo-choice-tile" style={{ padding: "var(--sp-m)", textAlign: "center", textDecoration: "none", color: "inherit" }}>
            <Icon name={t.icon} size={20} />
            <span style={{ fontWeight: 700, fontSize: "var(--type-body-small-size)" }}>{t.label}</span>
          </Link>
        ))}
      </div>
    </Widget>
  );
}

// 11 — Weekly review status
export function ReviewStatusWidget({ completedAt, weekLabel }: { completedAt?: number; weekLabel: string }): JSX.Element {
  return (
    <Widget title="WEEKLY REVIEW">
      <span className="neo-mono-body" style={{ display: "block", marginBottom: "var(--sp-s)" }}>{weekLabel}</span>
      {completedAt ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Review complete ✓ · {new Date(completedAt).toLocaleString()}</p>
      ) : (
        <>
          <p className="neo-list-row__subtitle" style={{ margin: "0 0 var(--sp-m)" }}>This week's review is open — 15 minutes before 21:00 on Sunday.</p>
          <Link to="/review" className="neo-btn neo-btn--tonal" style={{ width: "100%", textDecoration: "none", justifyContent: "center" }}>
            Open review
          </Link>
        </>
      )}
    </Widget>
  );
}

// 12 — Later list
export function LaterWidget({ ideas }: { ideas: { id: string; text: string }[] }): JSX.Element {
  return (
    <Widget title="LATER LIST" action="Open" to="/later">
      {ideas.length === 0 ? (
        <p className="neo-list-row__subtitle" style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
          <Icon name="lightbulb" size={16} /> Park an idea when it isn't part of this week.
        </p>
      ) : (
        ideas.map((i) => (
          <p key={i.id} className="neo-list-row__subtitle" style={{ margin: "var(--sp-xs) 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {i.text}
          </p>
        ))
      )}
    </Widget>
  );
}
