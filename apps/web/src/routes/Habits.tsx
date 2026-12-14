/** S06 — Habits (Today / Paused) + S07 editor sheet. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { addDays, isDueOn, localDateKey } from "@ne0/domain";
import { Check, ChevronRight, CircleCheck, Plus } from "lucide-react";
import { db, uuid, type Habit } from "../db/db.js";
import { allHabits, parseSchedule } from "../data/queries.js";
import { setHabitLog } from "../data/tasks.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

export const TRACK_KEYS = ["slate", "green", "blue", "purple", "amber", "pink", "orange"] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];
const TRACK_CLASS: Record<TrackKey, string> = {
  slate: "bg-slate-500", green: "bg-primary", blue: "bg-blue-500", purple: "bg-purple-500",
  amber: "bg-amber-500", pink: "bg-pink-500", orange: "bg-orange-500",
};
const WD = ["M", "T", "W", "T", "F", "S", "S"];

export interface Draft {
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

export function draftFrom(h?: Habit): Draft {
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

export function scheduleJsonOf(d: Draft): string {
  if (d.mode === "daily") return "daily";
  if (d.mode === "weekdays") return JSON.stringify({ weekdays: d.weekdays });
  return JSON.stringify({ everyN: d.everyN, anchor: localDateKey(new Date()) });
}

function habitStreak(h: Habit, logSet: Set<string>, today: string): number {
  let count = 0;
  let cursor = today;
  for (let i = 0; i < 400; i++) {
    if (isDueOn(parseSchedule(h.scheduleJson), cursor)) {
      if (logSet.has(cursor)) count += 1;
      else if (cursor !== today) break;
    }
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function HabitEditor({
  draft,
  setDraft,
  onSaved,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  onSaved: () => void;
}): JSX.Element {
  const [habitsCount, setHabitsCount] = useState(0);
  useEffect(() => {
    allHabits().then((h) => setHabitsCount(h.length));
  }, []);

  async function save() {
    if (!draft.name.trim()) return;
    const base = {
      name: draft.name.trim(),
      description: draft.description,
      scheduleJson: scheduleJsonOf(draft),
      allowMinimal: draft.allowMinimal,
      colorKey: draft.colorKey,
      paused: draft.paused,
    };
    if (draft.id) await db.habits.update(draft.id, base);
    else await db.habits.add({ ...base, id: uuid(), orderIndex: habitsCount });
    setDraft(null);
    onSaved();
  }

  return (
    <>
      <Field label="Name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
      <Field label="Short value"><Input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
      <Field label="Schedule">
        <Segmented
          options={["Daily", "Weekdays", `Every ${draft.everyN} days`]}
          value={draft.mode === "daily" ? "Daily" : draft.mode === "weekdays" ? "Weekdays" : `Every ${draft.everyN} days`}
          onChange={(v) => {
            if (v === "Daily") setDraft({ ...draft, mode: "daily" });
            else if (v === "Weekdays") setDraft({ ...draft, mode: "weekdays" });
            else setDraft({ ...draft, mode: "everyN" });
          }}
        />
      </Field>
      {draft.mode === "weekdays" && (
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((d, i) => {
            const on = draft.weekdays.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-label={`Weekday ${d}`}
                aria-pressed={on}
                onClick={() => setDraft({
                  ...draft,
                  weekdays: on ? draft.weekdays.filter((x) => x !== d) : [...draft.weekdays, d],
                })}
                className={cn(
                  "flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-0 text-xs font-bold transition-colors",
                  on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
                )}
              >
                {WD[i]}
              </button>
            );
          })}
        </div>
      )}
      {draft.mode === "everyN" && (
        <Segmented
          options={["Every 2 days", "Every 3 days", "Every 7 days"]}
          value={`Every ${draft.everyN} days`}
          onChange={(v) => setDraft({ ...draft, everyN: Number(v.match(/\d+/)?.[0] ?? 2) })}
        />
      )}
      <Field label="Minimum viable session">
        <Segmented options={["Allowed", "Full only"]} value={draft.allowMinimal ? "Allowed" : "Full only"} onChange={(v) => setDraft({ ...draft, allowMinimal: v === "Allowed" })} />
      </Field>
      <Field label="Track colour">
        <div className="flex flex-wrap gap-2">
          {TRACK_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-label={`Track colour ${k}`}
              aria-pressed={draft.colorKey === k}
              onClick={() => setDraft({ ...draft, colorKey: k })}
              className={cn(
                "size-8 rounded-full border-2 transition-transform",
                TRACK_CLASS[k],
                draft.colorKey === k ? "scale-110 border-foreground" : "border-transparent",
              )}
            />
          ))}
        </div>
      </Field>
      {draft.id && (
        <Button variant="secondary" className="w-full" onClick={() => setDraft({ ...draft, paused: !draft.paused })}>
          {draft.paused ? "Resume habit" : "Pause habit"}
        </Button>
      )}
      <Button className="w-full" onClick={save} disabled={!draft.name.trim()}>Save habit</Button>
    </>
  );
}

export default function Habits(): JSX.Element {
  const navigate = useNavigate();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logDates, setLogDates] = useState<Map<string, Set<string>>>(new Map());
  const [logs, setLogs] = useState<Map<string, 1 | 2>>(new Map());
  const [draft, setDraft] = useState<Draft | null>(null);
  const today = localDateKey(new Date());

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
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const due = habits.filter((h) => !h.paused && isDueOn(parseSchedule(h.scheduleJson), today));
  const paused = habits.filter((h) => h.paused);

  return (
    <Page>
      <PageHeader
        title="Habits"
        description="Non-negotiables, every day they're due."
        actions={<Button onClick={() => setDraft(draftFrom())}><Plus /> New habit</Button>}
      />

      {due.length === 0 && paused.length === 0 ? (
        <EmptyState icon={CircleCheck} title="No habits yet" description="Routines that happen on a schedule — daily, weekdays or every N days." />
      ) : (
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">TODAY</h2>
            <Card>
              <CardContent className="p-2">
                {due.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">Nothing due today.</p>
                ) : (
                  <div className="divide-y divide-border">
                    {due.map((h) => {
                      const value = logs.get(h.id);
                      const done = value !== undefined;
                      return (
                        <div key={h.id} className="grid min-w-0 grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-2 py-3 sm:py-2.5">
                          <button
                            type="button"
                            aria-label={done ? `Unlog ${h.name}` : `Log ${h.name} full`}
                            onClick={async () => { await setHabitLog(h.id, today, done ? null : 2); refresh(); }}
                            className="flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent/50"
                          >
                            <span className={cn("flex size-7 items-center justify-center rounded-full text-white", TRACK_CLASS[(h.colorKey as TrackKey) ?? "green"], done && "opacity-90")}>{done && <Check className="size-4" />}</span>
                          </button>
                          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`/habits/${h.id}`)}>
                            <p className={cn("break-words text-sm font-medium leading-5", done && "text-muted-foreground line-through")}>{h.name}</p>
                          </button>
                          <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono">🔥 {habitStreak(h, logDates.get(h.id) ?? new Set(), today)}</Badge>
                          {h.allowMinimal && (
                            <Button
                              variant={value === 1 ? "secondary" : "outline"}
                              size="sm"
                              onClick={async () => { await setHabitLog(h.id, today, value === 1 ? null : 1); refresh(); }}
                            >
                              {value === 1 ? "min ✓" : "min"}
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" aria-label={`Open ${h.name}`} onClick={() => navigate(`/habits/${h.id}`)}>
                            <ChevronRight />
                          </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          {paused.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">PAUSED</h2>
              <Card>
                <CardContent className="p-2">
                  <div className="divide-y divide-border">
                    {paused.map((h) => (
                      <button key={h.id} type="button" className="flex w-full items-center gap-3 px-2 py-2.5 text-left opacity-60 transition-opacity hover:opacity-100" onClick={() => navigate(`/habits/${h.id}`)}>
                        <span className={cn("size-7 shrink-0 rounded-full", TRACK_CLASS[(h.colorKey as TrackKey) ?? "green"])} />
                        <span className="min-w-0 flex-1 break-words text-left text-sm font-medium leading-5">{h.name}</span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </section>
          )}
        </div>
      )}

      <Sheet open={draft !== null} title={draft?.id ? "Edit habit" : "New habit"} onClose={() => setDraft(null)}>
        {draft && <HabitEditor draft={draft} setDraft={setDraft} onSaved={refresh} />}
      </Sheet>
    </Page>
  );
}
