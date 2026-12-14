/** S16 — Journal (R-04): three lines autosaved, energy/mood, trends. */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { addDays, localDateKey } from "@ne0/domain";
import { ChevronLeft, ChevronRight, Lock, ShieldCheck } from "lucide-react";
import { db, type JournalEntry } from "../db/db.js";
import { recomputeDayPoints } from "../data/points.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Textarea } from "../ui/input.js";
import { Sparkline } from "../ui/sparkline.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const LINES: { key: keyof Pick<JournalEntry, "completedToday" | "learned" | "tomorrowStart">; label: string }[] = [
  { key: "completedToday", label: "What did you complete today?" },
  { key: "learned", label: "What did you learn?" },
  { key: "tomorrowStart", label: "Tomorrow's first block" },
];

export default function Journal(): JSX.Element {
  const [date, setDate] = useState(localDateKey(new Date()));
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
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  async function save(next: JournalEntry) {
    setEntry(next);
    await db.journalEntries.put(next);
    await recomputeDayPoints(date);
    setSaved(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 1500);
    refresh();
  }

  const today = localDateKey(new Date());
  const isToday = date === today;
  const trendDays = Array.from({ length: 14 }, (_, i) => addDays(today, -(13 - i)));
  const trendEntries = trendDays.map((d) => byDate.get(d)).filter(Boolean) as JournalEntry[];

  return (
    <Page>
      <PageHeader
        title="Journal"
        description="RULE R-04 · three lines, saved automatically."
        actions={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft /></Button>
            <span className="w-24 text-center font-mono text-xs text-muted-foreground">{isToday ? "Today" : date}</span>
            <Button variant="ghost" size="icon" aria-label="Next day" disabled={isToday} onClick={() => !isToday && setDate(addDays(date, 1))}><ChevronRight /></Button>
          </div>
        }
      />

      <div className="space-y-4">
        <Card className="border-primary/25">
          <CardContent className="relative grid gap-4 p-4">
            <span
              aria-live="polite"
              className={cn(
                "absolute right-4 top-3 font-mono text-[10px] font-bold uppercase tracking-widest text-primary transition-opacity",
                saved ? "opacity-100" : "opacity-0",
              )}
            >
              SAVED
            </span>
            {LINES.map((l) => (
              <div key={l.key}>
                <label htmlFor={`j-${l.key}`} className="mb-1.5 block text-sm font-medium">{l.label}</label>
                <Textarea
                  id={`j-${l.key}`}
                  rows={2}
                  value={entry?.[l.key] ?? ""}
                  onChange={(e) => save({ ...(entry ?? { date, completedToday: "", learned: "", tomorrowStart: "" }), [l.key]: e.target.value })}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="mb-3 text-sm font-semibold">Energy and mood</p>
            <div className="space-y-3">
              {(["energy", "mood"] as const).map((field) => (
                <div key={field} className="flex items-center gap-3">
                  <span className="w-14 font-mono text-xs uppercase text-muted-foreground">{field}</span>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const selected = entry?.[field] === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-label={`${field} ${n}`}
                          aria-pressed={selected}
                          onClick={() => save({ ...(entry ?? { date, completedToday: "", learned: "", tomorrowStart: "" }), [field]: selected ? undefined : n })}
                          className={cn(
                            "size-9 rounded-lg border text-sm font-semibold transition-colors",
                            selected ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/40",
                          )}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardContent className="p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mood · 14 days</p>
              <Sparkline values={trendEntries.map((e) => e.mood ?? 0)} width={260} height={40} />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Energy · 14 days</p>
              <Sparkline values={trendEntries.map((e) => e.energy ?? 0)} width={260} height={40} />
            </CardContent>
          </Card>
        </div>

        <Callout tone="primary" icon={ShieldCheck}>
          Journal contents never leave this device and are never logged.
        </Callout>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">RECENT ENTRIES</h2>
          <Card>
            <CardContent className="p-2">
              {recent.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nothing written yet. Three lines is enough.</p>}
              <div className="divide-y divide-border">
                {recent.map((e) => (
                  <button key={e.date} type="button" className="flex w-full min-w-0 items-start gap-3 px-2 py-3 text-left hover:bg-accent/50 sm:items-center" onClick={() => setDate(e.date)}>
                    <Lock className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 break-words text-sm">{(e.completedToday || e.learned || e.tomorrowStart).slice(0, 80)}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">M{e.mood ?? "–"} E{e.energy ?? "–"}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </Page>
  );
}
