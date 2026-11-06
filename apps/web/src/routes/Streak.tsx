/**
 * S09 — Day streak. Hero StreakBadge 96dp + display count + «day streak» +
 * mono «Best n · n freeze(s) in stock». This week: 7 day dots, points bar,
 * «How it's counted» sheet with the exact §7.1 rules table. Freezes card.
 * Settings: goal chips (Light 10/Steady 20/Serious 40), rest weekdays (max 2,
 * 3rd tap ignored + warning), auto-freeze switch, day start 00:00–05:00,
 * evening reminder. Footer info callout hidden once today's goal is met.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { computeStreak, isoWeekMonday, toDateKey } from "@ne0/domain";
import { Button, Callout, StreakBadge, SwitchRow, TopBar } from "@ne0/neo-ui";
import { db } from "../db/db.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { PointsBar, Sheet, WeekDots } from "../components/bits.js";
import type { StreakGoal } from "@ne0/domain";

const RULES: [string, string][] = [
  ["Schedule block completed", "+10 (15-min session +7)"],
  ["Habit logged full", "+5 (minimum viable +3)"],
  ["Focus", "+1 per 5 min, cap 12/day"],
  ["Task done", "+2, cap 10/day"],
  ["Journal entry (three lines)", "+5"],
  ["Weekly review completed", "+15 (counts on its week)"],
];

export default function Streak(): JSX.Element {
  const navigate = useNavigate();
  const today = toDateKey(new Date());
  const [summary, setSummary] = useState<{ current: number; best: number; freezesInStock: number; days: { date: string; status: "kept" | "missed" | "rest" | "frozen" }[] } | null>(null);
  const [points, setPoints] = useState({ points: 0, goal: 20 });
  const [settings, setSettings] = useState({ goal: 20 as StreakGoal, autoFreeze: true, dayStartHour: 0, restWeekdays: [] as number[], reminderOn: false });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [restWarning, setRestWarning] = useState(false);

  const refresh = useCallback(async () => {
    const [s, history, p] = await Promise.all([loadStreakSettings(), db.streakDays.toArray(), todayProgress()]);
    setSettings({
      goal: s.goal,
      autoFreeze: s.autoFreeze,
      dayStartHour: s.dayStartHour,
      restWeekdays: s.restWeekdays,
      reminderOn: s.reminderOn,
    });
    const r = computeStreak(history.map((d) => ({ date: d.date, points: d.points })), s, today);
    setSummary({ current: r.current, best: r.best, freezesInStock: r.freezesInStock, days: r.days });
    setPoints(p);
  }, [today]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function persist(next: typeof settings) {
    setSettings(next);
    await db.streakSettings.put({
      id: "singleton",
      goal: next.goal,
      autoFreeze: next.autoFreeze,
      dayStartHour: next.dayStartHour,
      restWeekdays: next.restWeekdays,
      reminderOn: next.reminderOn,
    });
    refresh();
  }

  // This week Mon..today
  const monday = isoWeekMonday(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(new Date(`${monday}T00:00:00`).getTime() + i * 86_400_000);
    return toDateKey(date);
  });

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Day streak" onBack={() => navigate("/")} />
      <div className="neo-content">
        {summary && (
          <div className="neo-card" style={{ display: "grid", justifyItems: "center", gap: "var(--sp-s)", textAlign: "center" }}>
            <StreakBadge count={summary.current} size={96} />
            <span className="neo-title" style={{ fontSize: 56, lineHeight: "60px" }}>{summary.current}</span>
            <span className="neo-mono-body">day streak</span>
            <span className="neo-mono-label">BEST {summary.best} · {summary.freezesInStock} FREEZE(S) IN STOCK</span>
          </div>
        )}

        <div className="neo-card">
          <span className="neo-mono-label">THIS WEEK</span>
          <div style={{ marginTop: "var(--sp-m)" }}>
            <WeekDots
              today={today}
              days={weekDays.map((d) => ({
                date: d,
                status: summary?.days.find((x) => x.date === d)?.status ?? "missed",
              }))}
            />
          </div>
          <div style={{ marginTop: "var(--sp-m)" }}>
            <PointsBar points={points.points} goal={points.goal} />
          </div>
          <button type="button" className="neo-section-header__action" style={{ margin: "var(--sp-s) auto 0", display: "block" }} onClick={() => setRulesOpen(true)}>
            How it's counted ›
          </button>
        </div>

        <div className="neo-card">
          <div style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center" }}>
            <span style={{ fontSize: 28 }}>{summary && summary.freezesInStock > 0 ? "❄️" : "❄"}</span>
            <div>
              <span style={{ fontWeight: 700 }}>Freezes</span>
              <p className="neo-list-row__subtitle" style={{ margin: 0 }}>
                Earn one per 7 kept days — stock holds 2. A frozen day keeps the streak but shows ❄.
              </p>
            </div>
          </div>
        </div>

        <div className="neo-card" style={{ display: "grid", gap: "var(--sp-m)" }}>
          <span className="neo-mono-label">SETTINGS</span>
          <div>
            <span className="neo-field__label">Daily points goal</span>
            <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-xs)" }}>
              {([["Light", 10], ["Steady", 20], ["Serious", 40]] as const).map(([label, value]) => (
                <button
                  key={value}
                  type="button"
                  className={`neo-chip ${settings.goal === value ? "neo-chip--selected" : ""}`}
                  aria-pressed={settings.goal === value}
                  onClick={() => persist({ ...settings, goal: value as StreakGoal })}
                >
                  {label} ({value})
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="neo-field__label">Rest weekdays (max 2)</span>
            <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-xs)" }}>
              {["M", "T", "W", "T", "F", "S", "S"].map((label, i) => {
                const day = i + 1;
                const on = settings.restWeekdays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    className={`weekday-circle ${on ? "weekday-circle--on" : ""}`}
                    aria-pressed={on}
                    aria-label={`Rest weekday ${day}`}
                    onClick={() => {
                      if (on) {
                        persist({ ...settings, restWeekdays: settings.restWeekdays.filter((d) => d !== day) });
                      } else if (settings.restWeekdays.length >= 2) {
                        setRestWarning(true); // 3rd tap ignored + warning
                      } else {
                        persist({ ...settings, restWeekdays: [...settings.restWeekdays, day] });
                      }
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {restWarning && (
              <Callout kind="warning">Two rest weekdays max — untap one first.</Callout>
            )}
          </div>

          <SwitchRow
            title="Auto-use freezes"
            helper="A missed day is frozen automatically while stock lasts."
            checked={settings.autoFreeze}
            onChange={(v) => persist({ ...settings, autoFreeze: v })}
          />

          <div>
            <span className="neo-field__label">Day starts at</span>
            <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-xs)", flexWrap: "wrap" }}>
              {[0, 1, 2, 3, 4, 5].map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`neo-chip ${settings.dayStartHour === h ? "neo-chip--selected" : ""}`}
                  aria-pressed={settings.dayStartHour === h}
                  onClick={() => persist({ ...settings, dayStartHour: h })}
                >
                  {String(h).padStart(2, "0")}:00
                </button>
              ))}
            </div>
          </div>

          <SwitchRow
            title="Evening reminder"
            helper="A nudge before the day closes (best-effort on the web)."
            checked={settings.reminderOn}
            onChange={(v) => persist({ ...settings, reminderOn: v })}
          />
        </div>

        {points.points < points.goal && (
          <Callout kind="info">
            {points.goal - points.points} points to go — a block and a habit gets you most of the way.
          </Callout>
        )}
      </div>

      <Sheet open={rulesOpen} title="How the streak is counted" onClose={() => setRulesOpen(false)}>
        <div className="neo-card" style={{ padding: 0 }}>
          {RULES.map(([rule, pts]) => (
            <div key={rule} className="neo-list-row" style={{ cursor: "default" }}>
              <div className="neo-list-row__body">
                <span className="neo-list-row__title" style={{ fontSize: "var(--type-body-small-size)" }}>{rule}</span>
              </div>
              <span className="neo-mono-body">{pts}</span>
            </div>
          ))}
        </div>
        <Callout kind="neutral">
          A day is KEPT at points ≥ goal. Rest weekdays don't break the streak. Missed days are frozen
          automatically while freeze stock lasts (best {summary?.best ?? 0} so far).
        </Callout>
        <Button label="Got it" fullWidth onClick={() => setRulesOpen(false)} />
      </Sheet>
    </div>
  );
}
