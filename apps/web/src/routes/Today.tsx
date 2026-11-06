/**
 * S03 — Today. Date navigator (future disabled), points bar, plan blocks,
 * RULE R-03 card, non-negotiables (habits), tasks with recurrence spawn,
 * journal CTA. Autosaves every change.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { addDays, describeSchedule, isoWeekday, parseDate, toDateKey } from "@ne0/domain";
import { Card, Icon, RuleCard, SectionHeader } from "@ne0/neo-ui";
import { db, uuid, type Habit, type PlanBlock, type Task } from "../db/db.js";
import { blocksForDate, habitsDueOn, minutesToHHMM, parseSchedule, tasksForDate } from "../data/queries.js";
import { recomputeDayPoints, todayProgress } from "../data/points.js";
import { addTask, parkIdea, setHabitLog, toggleTask } from "../data/tasks.js";
import { PointsBar } from "../components/bits.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Today(): JSX.Element {
  const navigate = useNavigate();
  const [date, setDate] = useState(toDateKey(new Date()));
  const [points, setPoints] = useState({ points: 0, goal: 20 });
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logged, setLogged] = useState<Map<string, 1 | 2>>(new Map());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newTask, setNewTask] = useState("");

  const today = toDateKey(new Date());
  const isFuture = date > today;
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
    refresh().catch(() => {});
  }, [refresh]);

  const d = parseDate(date);
  const dateLabel = `${WD[(isoWeekday(date) - 1 + 7) % 7]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

  const doneBlocks = blocks.filter((b) => b.done).length;
  const blockPct = blocks.length > 0 ? doneBlocks / blocks.length : 0;
  const ticked = habits.filter((h) => logged.get(h.id) !== undefined).length;

  async function toggleBlock(b: PlanBlock, minimal = false) {
    if (b.done) {
      await db.planBlocks.update(b.id, { done: false, minimal: false });
    } else {
      await db.planBlocks.update(b.id, { done: true, minimal });
    }
    await recomputeDayPoints(date);
    refresh();
  }

  async function toggleHabit(h: Habit) {
    const current = logged.get(h.id);
    await setHabitLog(h.id, date, current !== undefined ? null : 2);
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
    <div className="neo-screen">
      <header className="neo-topbar">
        <button
          type="button"
          className="neo-topbar__icon-btn"
          aria-label="Previous day"
          onClick={() => setDate(addDays(date, -1))}
        >
          <Icon name="chevron-left" size={22} />
        </button>
        <h1 className="neo-topbar__title" style={{ margin: 0, textAlign: "center" }}>
          {isToday ? "Today" : dateLabel}
          {!isToday && <span className="neo-mono-body" style={{ display: "block" }}>{dateLabel}</span>}
        </h1>
        <button
          type="button"
          className="neo-topbar__icon-btn"
          aria-label="Next day"
          disabled={isToday}
          style={isToday ? { opacity: 0.3, cursor: "not-allowed" } : undefined}
          onClick={() => !isToday && setDate(addDays(date, 1))}
        >
          <Icon name="chevron-right" size={22} />
        </button>
      </header>

      <div className="neo-content">
        <Card>{isToday && <PointsBar points={points.points} goal={points.goal} />}</Card>

        <SectionHeader title="Plan for the day" />
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-m)", marginBottom: "var(--sp-m)" }}>
            <div className="neo-ring" style={{ width: 48, height: 48, position: "relative" }}>
              <svg width={48} height={48} aria-hidden="true">
                <circle className="neo-ring__track" cx={24} cy={24} r={19} fill="none" strokeWidth={8} />
                <circle
                  className="neo-ring__bar"
                  cx={24} cy={24} r={19} fill="none" strokeWidth={8} strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 19}
                  strokeDashoffset={2 * Math.PI * 19 * (1 - blockPct)}
                />
              </svg>
              <div className="neo-ring__center"><span className="neo-mono-body" style={{ fontSize: 11 }}>{Math.round(blockPct * 100)}%</span></div>
            </div>
            <span className="neo-mono-body">{doneBlocks} of {blocks.length} blocks</span>
          </div>
          {blocks.length === 0 ? (
            <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No blocks for this template.</p>
          ) : (
            <div style={{ display: "grid" }}>
              {blocks.map((b) => (
                <div key={b.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={b.done ? `Undo ${b.title}` : `Complete ${b.title}`}
                    onClick={() => toggleBlock(b)}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: "pointer",
                      border: "2px solid var(--accent)", background: b.done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {b.done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: b.done ? "line-through" : undefined }}>
                      {b.title}
                    </span>
                    <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                      {minutesToHHMM(b.startMinutes)} · {b.durationMinutes} min
                    </span>
                  </div>
                  {!b.done && (
                    <button
                      type="button"
                      className="neo-chip"
                      aria-label={`Mark ${b.title} as 15-minute minimum (R-03)`}
                      onClick={() => toggleBlock(b, true)}
                    >
                      15 min
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <RuleCard
          ruleId="RULE R-03"
          text="Can't face a full block? Open the tool and give it 15 minutes. That still counts."
        />

        <SectionHeader title="Non-negotiables" count={habits.length} />
        <Card>
          <p className="neo-mono-body" style={{ margin: "0 0 var(--sp-s)" }}>{ticked} of {habits.length} ticked</p>
          {habits.length === 0 ? (
            <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Nothing due today.</p>
          ) : (
            habits.map((h) => {
              const done = logged.get(h.id) !== undefined;
              return (
                <div key={h.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={done ? `Unlog ${h.name}` : `Log ${h.name}`}
                    onClick={() => toggleHabit(h)}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: "pointer",
                      border: "2px solid var(--accent)", background: done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: done ? "line-through" : undefined }}>{h.name}</span>
                    <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                      {describeSchedule(parseSchedule(h.scheduleJson))}
                    </span>
                  </div>
                  <span aria-hidden="true">🔥</span>
                </div>
              );
            })
          )}
        </Card>

        <SectionHeader title="Tasks for this day" count={tasks.length} />
        <Card>
          <div style={{ display: "flex", gap: "var(--sp-s)" }}>
            <input
              className="neo-field__input"
              style={{ flex: 1, minHeight: 48 }}
              placeholder="Add a task"
              aria-label="Add a task"
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onAddTask()}
            />
            <button type="button" className="neo-btn neo-btn--tonal neo-btn--compact" onClick={onAddTask} aria-label="Add task">
              <Icon name="plus" size={20} />
            </button>
          </div>
          {tasks.length === 0 ? (
            <p className="neo-list-row__subtitle" style={{ marginTop: "var(--sp-m)" }}>No tasks for this day.</p>
          ) : (
            <div style={{ display: "grid", marginTop: "var(--sp-m)" }}>
              {tasks.map((t) => (
                <div key={t.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={t.done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                    onClick={() => toggleTask(t).then(refresh)}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: "pointer",
                      border: "2px solid var(--accent)", background: t.done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {t.done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: t.done ? "line-through" : undefined }}>{t.title}</span>
                    {t.recurrenceJson && t.recurrenceJson !== "daily" ? (
                      <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                        {describeSchedule(parseSchedule(t.recurrenceJson))}
                      </span>
                    ) : t.recurrenceJson === "daily" ? (
                      <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">Every day</span>
                    ) : null}
                  </div>
                  {!t.done && (
                    <button
                      type="button"
                      className="neo-topbar__icon-btn"
                      style={{ width: 40, height: 40 }}
                      aria-label={`Park ${t.title} for later`}
                      onClick={async () => {
                        await parkIdea(t.title);
                        await db.tasks.delete(t.id);
                        refresh();
                      }}
                    >
                      <Icon name="lightbulb" size={18} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card onClick={() => navigate("/journal")}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-m)" }}>
            <span className="neo-list-row__tile"><Icon name="edit" size={20} /></span>
            <div className="neo-list-row__body">
              <span className="neo-list-row__title">Three lines, before 22:30</span>
              <span className="neo-list-row__subtitle">Open the journal — saved automatically.</span>
            </div>
            <Icon name="chevron-right" size={20} />
          </div>
        </Card>
      </div>
    </div>
  );
}
