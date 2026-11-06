/**
 * S06 — Habits (Today / Paused groups) + S07 editor sheet:
 * name, short value, schedule (Daily | Weekdays | Every 2 days + weekday
 * circles), minimum viable session, track colour (7 swatches). Save gated on name.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, Fab, Icon, Segmented, TextField, TopBar } from "@ne0/neo-ui";
import { addDays, isDueOn, toDateKey } from "@ne0/domain";
import { db, uuid, type Habit } from "../db/db.js";
import { allHabits, parseSchedule } from "../data/queries.js";
import { setHabitLog } from "../data/tasks.js";
import { Sheet } from "../components/bits.js";

export const TRACK_KEYS = ["slate", "green", "blue", "purple", "amber", "pink", "orange"] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];

const WD = ["M", "T", "W", "T", "F", "S", "S"];

interface Draft {
  id?: string;
  name: string;
  description: string;
  mode: "daily" | "weekdays" | "everyN";
  weekdays: number[];
  everyN: number;
  allowMinimal: boolean;
  colorKey: TrackKey;
  paused: boolean;
}

function draftFrom(h?: Habit): Draft {
  const s = h ? parseSchedule(h.scheduleJson) : "daily";
  return {
    id: h?.id,
    name: h?.name ?? "",
    description: h?.description ?? "",
    mode: s === "daily" ? "daily" : "weekdays" in s ? "weekdays" : "everyN",
    weekdays: s !== "daily" && "weekdays" in s ? [...s.weekdays] : [1, 2, 3, 4, 5],
    everyN: s !== "daily" && "everyN" in s ? s.everyN : 2,
    allowMinimal: h?.allowMinimal ?? false,
    colorKey: (h?.colorKey as TrackKey) ?? "green",
    paused: h?.paused ?? false,
  };
}

export type { Draft };
export { draftFrom };

export function scheduleJsonOf(d: Draft): string {
  if (d.mode === "daily") return "daily";
  if (d.mode === "weekdays") return JSON.stringify({ weekdays: d.weekdays });
  return JSON.stringify({ everyN: d.everyN, anchor: toDateKey(new Date()) });
}

export default function Habits(): JSX.Element {
  const navigate = useNavigate();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<Map<string, 1 | 2>>(new Map());
  const [logDates, setLogDates] = useState<Map<string, Set<string>>>(new Map());
  const [draft, setDraft] = useState<Draft | null>(null);
  const today = toDateKey(new Date());

  const refresh = useCallback(async () => {
    const [all, allLogs] = await Promise.all([allHabits(), db.habitLogs.toArray()]);
    setHabits(all);
    setLogs(new Map(allLogs.filter((l) => l.date === today).map((l) => [l.habitId, l.value])));
    const byHabit = new Map<string, Set<string>>();
    for (const l of allLogs) {
      const set = byHabit.get(l.habitId) ?? new Set<string>();
      set.add(l.date);
      byHabit.set(l.habitId, set);
    }
    setLogDates(byHabit);
  }, [today]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  const due = habits.filter((h) => !h.paused && isDueOn(parseSchedule(h.scheduleJson), today));
  const paused = habits.filter((h) => h.paused);

  async function save() {
    if (!draft || !draft.name.trim()) return;
    const base = {
      name: draft.name.trim(),
      description: draft.description,
      scheduleJson: scheduleJsonOf(draft),
      allowMinimal: draft.allowMinimal,
      colorKey: draft.colorKey,
      paused: draft.paused,
    };
    if (draft.id) {
      await db.habits.update(draft.id, base);
    } else {
      await db.habits.add({ ...base, id: uuid(), orderIndex: habits.length });
    }
    setDraft(null);
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Habits" onBack={() => navigate("/")} />
      <div className="neo-content">
        <section>
          <h2 className="neo-mono-label" style={{ margin: "0 0 var(--sp-s)" }}>TODAY</h2>
          {due.length === 0 ? (
            <p className="neo-list-row__subtitle">Nothing due today.</p>
          ) : (
            due.map((h) => {
              const value = logs.get(h.id);
              const done = value !== undefined;
              return (
                <div key={h.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    className={`track-disc track-${h.colorKey}`}
                    aria-label={done ? `Unlog ${h.name}` : `Log ${h.name} full`}
                    onClick={async () => {
                      await setHabitLog(h.id, today, done ? null : 2);
                      refresh();
                    }}
                  >
                    {done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: done ? "line-through" : undefined }}>
                      {h.name}
                    </span>
                    {h.allowMinimal && (
                      <button
                        type="button"
                        className="neo-chip"
                        style={{ minHeight: 24 }}
                        aria-label={`Log ${h.name} as minimum viable session`}
                        onClick={async () => {
                          await setHabitLog(h.id, today, value === 1 ? null : 1);
                          refresh();
                        }}
                      >
                        {value === 1 ? "minimal ✓" : "min viable"}
                      </button>
                    )}
                  </div>
                  <span className="neo-mono-body">🔥 {habitStreak(h, logDates.get(h.id) ?? new Set(), today)}</span>
                  <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Open ${h.name}`} onClick={() => navigate(`/habits/${h.id}`)}>
                    <Icon name="chevron-right" size={18} />
                  </button>
                </div>
              );
            })
          )}
        </section>

        {paused.length > 0 && (
          <section>
            <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>PAUSED</h2>
            {paused.map((h) => (
              <div key={h.id} className="neo-list-row" style={{ cursor: "default", opacity: 0.5 }} onClick={() => navigate(`/habits/${h.id}`)}>
                <span className={`track-disc track-${h.colorKey}`} />
                <span className="neo-list-row__title">{h.name}</span>
                <Icon name="chevron-right" size={18} />
              </div>
            ))}
          </section>
        )}
      </div>
      <Fab icon="plus" label="New habit" onClick={() => setDraft(draftFrom())} />

      <Sheet open={draft !== null} title={draft?.id ? "Edit habit" : "New habit"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <TextField label="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <TextField label="Short value" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            <div>
              <span className="neo-field__label">Schedule</span>
              <Segmented options={["Daily", "Weekdays", `Every ${draft.everyN} days`]} value={draft.mode === "daily" ? "Daily" : draft.mode === "weekdays" ? "Weekdays" : `Every ${draft.everyN} days`} onChange={(v) => {
                if (v === "Daily") setDraft({ ...draft, mode: "daily" });
                else if (v === "Weekdays") setDraft({ ...draft, mode: "weekdays" });
                else setDraft({ ...draft, mode: "everyN" });
              }} />
            </div>
            {draft.mode === "weekdays" && (
              <div style={{ display: "flex", gap: "var(--sp-s)" }}>
                {[1, 2, 3, 4, 5, 6, 7].map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-label={`Weekday ${d}`}
                    aria-pressed={draft.weekdays.includes(d)}
                    className={`weekday-circle ${draft.weekdays.includes(d) ? "weekday-circle--on" : ""}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        weekdays: draft.weekdays.includes(d)
                          ? draft.weekdays.filter((x) => x !== d)
                          : [...draft.weekdays, d],
                      })
                    }
                  >
                    {WD[i]}
                  </button>
                ))}
              </div>
            )}
            {draft.mode === "everyN" && (
              <Segmented options={["Every 2 days", "Every 3 days", "Every 7 days"]} value={`Every ${draft.everyN} days`} onChange={(v) => setDraft({ ...draft, everyN: Number(v.match(/\d+/)?.[0] ?? 2) })} />
            )}
            <div>
              <span className="neo-field__label">Minimum viable session</span>
              <Segmented options={["Allowed", "Full only"]} value={draft.allowMinimal ? "Allowed" : "Full only"} onChange={(v) => setDraft({ ...draft, allowMinimal: v === "Allowed" })} />
            </div>
            <div>
              <span className="neo-field__label">Track colour</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                {TRACK_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={`Track colour ${k}`}
                    aria-pressed={draft.colorKey === k}
                    className={`track-swatch track-${k} ${draft.colorKey === k ? "track-swatch--selected" : ""}`}
                    onClick={() => setDraft({ ...draft, colorKey: k })}
                  />
                ))}
              </div>
            </div>
            {draft.id && (
              <Button variant="secondary" label={draft.paused ? "Resume habit" : "Pause habit"} fullWidth onClick={() => setDraft({ ...draft, paused: !draft.paused })} />
            )}
            <Button label="Save" onClick={save} disabled={!draft.name.trim()} fullWidth />
          </>
        )}
      </Sheet>
    </div>
  );
}

/** Consecutive due-and-logged days ending today (today unlogged doesn't break it). */
function habitStreak(h: Habit, logSet: Set<string>, today: string): number {
  let count = 0;
  let cursor = today;
  for (let i = 0; i < 400; i++) {
    if (isDueOn(parseSchedule(h.scheduleJson), cursor)) {
      if (logSet.has(cursor)) {
        count += 1;
      } else if (cursor !== today) {
        break;
      }
    }
    cursor = addDays(cursor, -1);
  }
  return count;
}
