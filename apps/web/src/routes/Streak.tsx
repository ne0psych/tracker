/**
 * S09 — Streak: hero, week dots, rules sheet, freezes, settings
 * (goal chips, rest weekdays max 2, auto-freeze, day start, reminder).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { addDays, computeStreak, isoWeekMonday, localDateKey, type StreakGoal } from "@ne0/domain";
import { ArrowRight, Check, Flame, Snowflake } from "lucide-react";
import { db } from "../db/db.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { Page, PageHeader, Progress } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Switch } from "../ui/switch.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const RULES: [string, string][] = [
  ["Schedule block completed", "+10 (15-min session +7)"],
  ["Habit logged full", "+5 (minimum viable +3)"],
  ["Focus", "+1 per 5 min, cap 12/day"],
  ["Task done", "+2, cap 10/day"],
  ["Journal entry (three lines)", "+5"],
  ["Weekly review completed", "+15 (counts on its week)"],
];
const WD = ["M", "T", "W", "T", "F", "S", "S"];

export default function Streak(): JSX.Element {
  const today = localDateKey(new Date());
  const [summary, setSummary] = useState<{ current: number; best: number; freezesInStock: number; days: { date: string; status: "kept" | "missed" | "rest" | "frozen" }[] } | null>(null);
  const [points, setPoints] = useState({ points: 0, goal: 20 });
  const [settings, setSettings] = useState({ goal: 20 as StreakGoal, autoFreeze: true, dayStartHour: 0, restWeekdays: [] as number[], reminderOn: false });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [restWarning, setRestWarning] = useState(false);

  const refresh = useCallback(async () => {
    const [s, history, p] = await Promise.all([loadStreakSettings(), db.streakDays.toArray(), todayProgress()]);
    setSettings({ goal: s.goal, autoFreeze: s.autoFreeze, dayStartHour: s.dayStartHour, restWeekdays: s.restWeekdays, reminderOn: s.reminderOn });
    const r = computeStreak(history.map((d) => ({ date: d.date, points: d.points })), s, today);
    setSummary({ current: r.current, best: r.best, freezesInStock: r.freezesInStock, days: r.days });
    setPoints(p);
  }, [today]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  async function persist(next: typeof settings) {
    setSettings(next);
    await db.streakSettings.put({ id: "singleton", goal: next.goal, autoFreeze: next.autoFreeze, dayStartHour: next.dayStartHour, restWeekdays: next.restWeekdays, reminderOn: next.reminderOn });
    refresh();
  }

  const monday = isoWeekMonday(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  return (
    <Page>
      <PageHeader title="Day streak" description="Consecutive kept or frozen days." />

      <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr]">
        {/* Hero */}
        <Card className="border-primary/25">
          <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
            <Flame className={cn("size-14", summary && summary.current > 0 ? "text-primary" : "text-muted-foreground/40")} />
            <p className="text-5xl font-bold tabular-nums">{summary?.current ?? 0}</p>
            <p className="text-sm text-muted-foreground">day streak</p>
            <Badge variant="outline" className="font-mono">BEST {summary?.best ?? 0} · {summary?.freezesInStock ?? 0} ❄ IN STOCK</Badge>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {/* This week */}
          <Card>
            <CardContent className="p-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">This week</p>
              <div className="flex justify-between">
                {weekDays.map((d) => {
                  const st = summary?.days.find((x) => x.date === d)?.status ?? "missed";
                  return (
                    <div key={d} className="flex flex-col items-center gap-1">
                      <div
                        title={`${d} · ${st}`}
                        className={cn(
                          "grid size-9 place-items-center rounded-full border text-sm font-bold",
                          d === today ? "border-primary" : "border-border",
                          st === "kept" && "bg-emerald-500/15 text-emerald-500",
                          st === "frozen" && "bg-sky-500/15 text-sky-400",
                        )}
                      >
                        {st === "kept" ? <Check className="size-3.5" aria-label="Kept" /> : st === "frozen" ? <Snowflake className="size-3.5" aria-label="Frozen" /> : st === "rest" ? "–" : ""}
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground">{d.slice(8)}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
                  <span>{points.points} / {points.goal} pts</span>
                  <button type="button" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary" onClick={() => setRulesOpen(true)}>How it's counted <ArrowRight className="size-4" aria-hidden="true" /></button>
                </div>
                <Progress label="Today’s points" value={points.goal ? points.points / points.goal : 0} />
              </div>
            </CardContent>
          </Card>

          {/* Freezes */}
          <Card>
            <CardContent className="flex items-center gap-3 p-4">
              <Snowflake className="size-6 text-sky-400" />
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">Freezes</span> — earn one per 7 kept days, stock holds 2.
                A frozen day keeps the streak but shows ❄.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Settings */}
      <h2 className="mb-2 mt-8 text-sm font-semibold text-muted-foreground">STREAK SETTINGS</h2>
      <div className="space-y-4">
        <Card>
          <CardContent className="grid gap-4 p-4">
            <div>
              <p className="mb-2 text-sm font-medium">Daily points goal</p>
              <div className="flex flex-wrap gap-2">
                {([["Light", 10], ["Steady", 20], ["Serious", 40]] as const).map(([label, value]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={settings.goal === value}
                    onClick={() => persist({ ...settings, goal: value as StreakGoal })}
                    className={cn(
                      "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                      settings.goal === value ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label} ({value})
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Rest weekdays <span className="text-muted-foreground">(max 2)</span></p>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((day, i) => {
                  const on = settings.restWeekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-label={`Rest weekday ${day}`}
                      onClick={() => {
                        if (on) persist({ ...settings, restWeekdays: settings.restWeekdays.filter((d) => d !== day) });
                        else if (settings.restWeekdays.length >= 2) setRestWarning(true);
                        else persist({ ...settings, restWeekdays: [...settings.restWeekdays, day] });
                      }}
                      className={cn(
                        "size-9 rounded-lg border text-xs font-bold transition-colors",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
                      )}
                    >
                      {WD[i]}
                    </button>
                  );
                })}
              </div>
              {restWarning && <Callout tone="warning">Two rest weekdays max — untap one first.</Callout>}
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Auto-use freezes</p>
                <p className="text-xs text-muted-foreground">A missed day is frozen automatically while stock lasts.</p>
              </div>
              <Switch checked={settings.autoFreeze} onCheckedChange={(v) => persist({ ...settings, autoFreeze: v })} aria-label="Auto-use freezes" />
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Day starts at</p>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3, 4, 5].map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={settings.dayStartHour === h}
                    onClick={() => persist({ ...settings, dayStartHour: h })}
                    className={cn(
                      "rounded-full border px-3 py-1 font-mono text-xs transition-colors",
                      settings.dayStartHour === h ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground",
                    )}
                  >
                    {String(h).padStart(2, "0")}:00
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Evening reminder</p>
                <p className="text-xs text-muted-foreground">A nudge before the day closes (best-effort on the web).</p>
              </div>
              <Switch checked={settings.reminderOn} onCheckedChange={(v) => persist({ ...settings, reminderOn: v })} aria-label="Evening reminder" />
            </div>
          </CardContent>
        </Card>

        {points.points < points.goal && (
          <Callout tone="primary">
            {points.goal - points.points} points to go — a block and a habit gets you most of the way.
          </Callout>
        )}
      </div>

      <Sheet open={rulesOpen} title="How the streak is counted" onClose={() => setRulesOpen(false)}>
        <div className="overflow-hidden rounded-xl border border-border">
          {RULES.map(([rule, pts]) => (
            <div key={rule} className="flex items-center justify-between border-b border-border px-3 py-2.5 last:border-0">
              <span className="text-sm">{rule}</span>
              <span className="font-mono text-xs text-muted-foreground">{pts}</span>
            </div>
          ))}
        </div>
        <Callout tone="primary">
          A day is KEPT at points ≥ goal. Rest weekdays don't break the streak. Missed days are frozen automatically while stock lasts.
        </Callout>
        <Button className="w-full" onClick={() => setRulesOpen(false)}>Got it</Button>
      </Sheet>
    </Page>
  );
}
