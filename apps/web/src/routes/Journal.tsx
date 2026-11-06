/**
 * S16 — Journal (R-04): three lines saved automatically (SAVED indicator fades
 * in 1.5s after typing stops), 1–5 energy/mood circular buttons (tap again
 * clears), privacy callout, recent entries + 14-day trend. Journal +5 points.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { addDays, isoWeekday, parseDate, toDateKey } from "@ne0/domain";
import { Callout, Icon, Sparkline, TopBar } from "@ne0/neo-ui";
import { db, type JournalEntry } from "../db/db.js";
import { recomputeDayPoints } from "../data/points.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const LINES: { key: keyof Pick<JournalEntry, "completedToday" | "learned" | "tomorrowStart">; label: string }[] = [
  { key: "completedToday", label: "What did you complete today?" },
  { key: "learned", label: "What did you learn?" },
  { key: "tomorrowStart", label: "Tomorrow's first block" },
];

export default function Journal(): JSX.Element {
  const navigate = useNavigate();
  const [date, setDate] = useState(toDateKey(new Date()));
  const [entry, setEntry] = useState<JournalEntry | undefined>();
  const [saved, setSaved] = useState(false);
  const [recent, setRecent] = useState<JournalEntry[]>([]);
  const [byDate, setByDate] = useState<Map<string, JournalEntry>>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    setEntry(await db.journalEntries.get(date));
    const all = await db.journalEntries.toArray();
    setRecent(all.filter((e) => e.date < date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10));
    setByDate(new Map(all.map((e) => [e.date, e])));
  }, [date]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function save(next: JournalEntry) {
    setEntry(next);
    await db.journalEntries.put(next);
    await recomputeDayPoints(date);
    setSaved(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 1500);
    refresh();
  }

  const d = parseDate(date);
  const isToday = date === toDateKey(new Date());
  const today = toDateKey(new Date());

  // 14-day mood/energy trend (S16)
  const trendDays = Array.from({ length: 14 }, (_, i) => addDays(today, -(13 - i)));
  const trendEntries = trendDays.map((d) => byDate.get(d)).filter(Boolean) as JournalEntry[];

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Journal" onBack={() => navigate("/")} />
      <div className="neo-content">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "var(--sp-m)" }}>
          <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            <Icon name="chevron-left" size={20} />
          </button>
          <span className="neo-mono-body">{isToday ? "Today" : `${WD[(isoWeekday(date) - 1 + 7) % 7]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`}</span>
          <button
            type="button" className="neo-topbar__icon-btn"
            aria-label="Next day" disabled={isToday}
            style={{ width: 40, height: 40, opacity: isToday ? 0.3 : 1, cursor: isToday ? "not-allowed" : "pointer" }}
            onClick={() => !isToday && setDate(addDays(date, 1))}
          >
            <Icon name="chevron-right" size={20} />
          </button>
        </div>

        <div className="neo-card">
          <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-s)", marginBottom: "var(--sp-m)" }}>
            <Icon name="lock" size={14} />
            <span className="neo-mono-label">RULE R-04 · SAVED AUTOMATICALLY</span>
            <span
              className="neo-mono-label"
              aria-live="polite"
              style={{ marginLeft: "auto", color: "var(--success)", opacity: saved ? 1 : 0, transition: "opacity var(--motion-standard)" }}
            >
              SAVED
            </span>
          </div>
          <div style={{ display: "grid", gap: "var(--sp-m)" }}>
            {LINES.map((l) => (
              <div key={l.key} className="neo-field">
                <label className="neo-field__label" htmlFor={`j-${l.key}`}>{l.label}</label>
                <textarea
                  id={`j-${l.key}`}
                  className="neo-field__input"
                  rows={2}
                  value={entry?.[l.key] ?? ""}
                  onChange={(e) => save({ ...(entry ?? { date, completedToday: "", learned: "", tomorrowStart: "" }), [l.key]: e.target.value })}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="neo-card">
          <span className="neo-mono-label">ENERGY AND MOOD</span>
          <div style={{ display: "grid", gap: "var(--sp-m)", marginTop: "var(--sp-m)" }}>
            {(["energy", "mood"] as const).map((field) => (
              <div key={field} style={{ display: "flex", gap: "var(--sp-s)", alignItems: "center" }}>
                <span className="neo-mono-body" style={{ width: 60 }}>{field}</span>
                {[1, 2, 3, 4, 5].map((n) => {
                  const selected = entry?.[field] === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${field} ${n}`}
                      aria-pressed={selected}
                      className="weekday-circle"
                      style={{
                        width: 48, height: 48,
                        background: selected ? "var(--accent)" : "var(--surface)",
                        color: selected ? "var(--on-accent)" : "var(--text-secondary)",
                      }}
                      onClick={() =>
                        save({
                          ...(entry ?? { date, completedToday: "", learned: "", tomorrowStart: "" }),
                          [field]: selected ? undefined : n,
                        })
                      }
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <Callout kind="neutral">
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Icon name="lock" size={14} /> Journal contents never leave this device and are never logged.
            </span>
          </Callout>
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>14-DAY TREND</h2>
        <div className="neo-card" style={{ display: "flex", gap: "var(--sp-xl)", flexWrap: "wrap" }}>
          <div>
            <span className="neo-mono-label">MOOD</span>
            <Sparkline values={trendEntries.map((e) => e.mood ?? 0)} />
          </div>
          <div>
            <span className="neo-mono-label">ENERGY</span>
            <Sparkline values={trendEntries.map((e) => e.energy ?? 0)} />
          </div>
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>RECENT ENTRIES</h2>
        <div className="neo-card">
          {recent.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Nothing written yet. Three lines is enough.</p>}
          {recent.map((e) => (
            <button key={e.date} type="button" className="neo-list-row" style={{ width: "100%" }} onClick={() => setDate(e.date)}>
              <div className="neo-list-row__body">
                <span className="neo-list-row__subtitle" style={{ whiteSpace: "normal", display: "block", overflow: "hidden" }}>
                  {(e.completedToday || e.learned || e.tomorrowStart).slice(0, 80)}
                </span>
                <span className="neo-mono-body">{e.date}</span>
              </div>
              <span className="neo-mono-body">M{e.mood ?? "–"} E{e.energy ?? "–"}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
