/**
 * S06b — Habit detail: ring stats (today %), 26-week heatmap, recent log
 * history, pause/archive/delete. Reuses the Habits editor sheet.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, Icon, TopBar } from "@ne0/neo-ui";
import { addDays, describeSchedule, isDueOn, parseDate, toDateKey } from "@ne0/domain";
import { db, type Habit } from "../db/db.js";
import { parseSchedule } from "../data/queries.js";
import { draftFrom, scheduleJsonOf, type Draft } from "./Habits.js";
import { Sheet } from "../components/bits.js";

interface HeatCell {
  date: string;
  due: boolean;
  logged: boolean;
}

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
    refresh().catch(() => {});
  }, [refresh]);

  if (!habit) {
    return (
      <div className="neo-screen">
        <TopBar variant="sub" title="Habit" onBack={() => navigate("/habits")} />
        <EmptyState icon="refresh" title="Habit not found" />
      </div>
    );
  }

  const today = toDateKey(new Date());
  const schedule = parseSchedule(habit.scheduleJson);

  // 26-week heatmap: oldest → newest, one cell per day.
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
    <div className="neo-screen">
      <TopBar
        variant="sub"
        title={habit.name}
        onBack={() => navigate("/habits")}
        actions={
          <button type="button" className="neo-topbar__icon-btn" aria-label="Edit habit" onClick={() => setDraft(draftFrom(habit))}>
            <Icon name="edit" size={20} />
          </button>
        }
      />
      <div className="neo-content">
        <div className="neo-card" style={{ display: "flex", gap: "var(--sp-l)", alignItems: "center" }}>
          <div style={{ position: "relative", width: 64, height: 64 }}>
            <svg width={64} height={64} aria-hidden="true">
              <circle className="neo-ring__track" cx={32} cy={32} r={26} fill="none" strokeWidth={8} />
              <circle
                className="neo-ring__bar" cx={32} cy={32} r={26} fill="none" strokeWidth={8} strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 26}
                strokeDashoffset={2 * Math.PI * 26 * (1 - pct)}
              />
            </svg>
          </div>
          <div>
            <span className="neo-title" style={{ fontSize: 24 }}>{Math.round(pct * 100)}%</span>
            <p className="neo-mono-body" style={{ margin: 0 }}>{loggedDue} of {dueCells.length} due days in 26 weeks</p>
            <p className="neo-mono-body" style={{ margin: 0 }}>
              {habit.description || describeSchedule(schedule)}
            </p>
          </div>
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-m) 0 var(--sp-s)" }}>26 WEEKS</h2>
        <div className="neo-card">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(26, 1fr)", gap: 3 }}>
            {cells.map((c) => (
              <div
                key={c.date}
                title={`${c.date}${c.due ? (c.logged ? " · done" : " · missed") : " · not scheduled"}`}
                style={{
                  aspectRatio: "1",
                  borderRadius: 3,
                  background: c.logged ? "var(--accent)" : c.due ? "var(--surface-alt)" : "transparent",
                  border: c.due ? "1px solid var(--outline)" : "none",
                }}
              />
            ))}
          </div>
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>RECENT LOGS</h2>
        <div className="neo-card">
          {recent.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No logs yet — today is a good day to start.</p>}
          {recent.map((d) => (
            <div key={d} className="neo-list-row" style={{ cursor: "default" }}>
              <span className="neo-list-row__title">{d}</span>
              <span className="neo-mono-body">{new Date(parseDate(d).getTime()).toLocaleDateString(undefined, { weekday: "short" })}</span>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gap: "var(--sp-m)" }}>
          <Button
            variant="secondary"
            label={habit.paused ? "Resume habit" : "Pause habit"}
            fullWidth
            onClick={async () => {
              await db.habits.update(habit.id, { paused: !habit.paused });
              refresh();
            }}
          />
          <Button
            variant="danger"
            label="Delete habit"
            fullWidth
            onClick={async () => {
              await db.transaction("rw", [db.habits, db.habitLogs], async () => {
                const logs = await db.habitLogs.toArray();
                await Promise.all(
                  logs.filter((l) => l.habitId === habit.id).map((l) => db.habitLogs.delete(l.id)),
                );
                await db.habits.delete(habit.id);
              });
              navigate("/habits");
            }}
          />
        </div>
      </div>

      <Sheet open={draft !== null} title="Edit habit" onClose={() => setDraft(null)}>
        {draft && <HabitDraftForm draft={draft} setDraft={setDraft} onSaved={() => { setDraft(null); refresh(); }} />}
      </Sheet>
    </div>
  );
}

/** Full editor form for an existing habit (same fields as S07). */
function HabitDraftForm({
  draft,
  setDraft,
  onSaved,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  onSaved: () => void;
}): JSX.Element {
  return (
    <div style={{ display: "grid", gap: "var(--sp-m)" }}>
      <input
        className="neo-field__input"
        value={draft.name}
        aria-label="Habit name"
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
      />
      <input
        className="neo-field__input"
        value={draft.description}
        aria-label="Short value"
        placeholder="Short value"
        onChange={(e) => setDraft({ ...draft, description: e.target.value })}
      />
      <Button
        label="Save"
        disabled={!draft.name.trim()}
        fullWidth
        onClick={async () => {
          if (!draft.id) return;
          await db.habits.update(draft.id, {
            name: draft.name.trim(),
            description: draft.description,
            scheduleJson: scheduleJsonOf(draft),
            allowMinimal: draft.allowMinimal,
            colorKey: draft.colorKey,
          });
          onSaved();
        }}
      />
    </div>
  );
}
