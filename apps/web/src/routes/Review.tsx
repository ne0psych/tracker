/** S14 — Weekly review: week-in-numbers, questions, complete/reopen (+15 pts). */

import { useCallback, useEffect, useState, type JSX } from "react";
import { addDays, isoWeekKey, isoWeekday, localDateKey, isDueOn } from "@ne0/domain";
import { Check, CheckCircle2, RotateCcw } from "lucide-react";
import { db } from "../db/db.js";
import { recomputeDayPoints } from "../data/points.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { blocksForDate, parseSchedule } from "../data/queries.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

interface Answer {
  checked: boolean;
  note: string;
}

export default function Review(): JSX.Element {
  const today = localDateKey(new Date());
  const weekKey = isoWeekKey(today);
  const [review, setReview] = useState<{ answersJson: string; completedAt?: number } | undefined>();
  const [questions, setQuestions] = useState<{ id: string; title: string }[]>([]);
  const [numbers, setNumbers] = useState({ blocks: "—", habits: "—", tasks: 0, focus: 0, journal: 0 });
  const [weekStartDay, setWeekStartDay] = useState<1 | 2>(1);

  const refresh = useCallback(async () => {
    setReview(await db.reviews.get(weekKey));
    const labs = await db.planLabs.toArray();
    const activePlans = await db.plans.toArray();
    const activeIds = new Set(activePlans.filter((p) => p.status === "active").map((p) => p.id));
    setQuestions(labs.filter((l) => l.planId !== undefined && activeIds.has(l.planId)).map((l) => ({ id: l.id, title: l.title })));

    const weekStart = Number((await db.settings.get("weekStart"))?.value ?? "1") === 2 ? 7 : 1;
    setWeekStartDay(weekStart === 7 ? 2 : 1);
    const start = addDays(today, -((isoWeekday(today) - weekStart + 7) % 7));
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const [dailyBlocks, logs, habits, tasks, journal, sessions] = await Promise.all([
      Promise.all(days.map((day) => blocksForDate(day))),
      db.habitLogs.toArray(),
      db.habits.toArray(),
      db.tasks.toArray(),
      db.journalEntries.bulkGet(days),
      db.focusSessions.toArray(),
    ]);
    let dueCount = 0;
    let loggedCount = 0;
    for (const h of habits.filter((habit) => !habit.paused)) {
      for (const day of days) {
        if (!isDueOn(parseSchedule(h.scheduleJson), day)) continue;
        dueCount += 1;
        if (logs.some((l) => l.habitId === h.id && l.date === day)) loggedCount += 1;
      }
    }
    const allBlocks = dailyBlocks.flat();
    setNumbers({
      blocks: allBlocks.length > 0 ? `${allBlocks.filter((b) => b.done).length}/${allBlocks.length}` : "—",
      habits: dueCount > 0 ? `${Math.round((loggedCount / dueCount) * 100)}%` : "—",
      tasks: tasks.filter((t) => t.done && t.date && days.includes(t.date)).length,
      focus: Math.round(
        sessions
          .filter((s) => s.state === "completed" && days.some((d) => (s.actualMinutes ?? 0) > 0 && localDateKey(new Date(s.startAt)) === d))
          .reduce((n, s) => n + (s.actualMinutes ?? 0), 0),
      ),
      journal: journal.filter((j) => j !== undefined).length,
    });
  }, [weekKey, today]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const answers = parseAnswers(review?.answersJson);
  const weekRangeStart = addDays(today, -((isoWeekday(today) - (weekStartDay === 2 ? 7 : 1) + 7) % 7));
  const weekRangeEnd = addDays(weekRangeStart, 6);

  async function saveAnswer(qid: string, next: Answer) {
    const merged = { ...answers, [qid]: next };
    await db.reviews.put({ weekKey, answersJson: JSON.stringify(merged), completedAt: review?.completedAt });
    setReview({ answersJson: JSON.stringify(merged), completedAt: review?.completedAt });
  }

  return (
    <Page>
      <PageHeader
        title="Weekly review"
        description={`${weekKey} · ${weekRangeStart} – ${weekRangeEnd}`}
        actions={
          review?.completedAt ? (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await db.reviews.put({ weekKey, answersJson: review.answersJson });
                refresh();
              }}
            >
              <RotateCcw className="size-3.5" /> Reopen
            </Button>
          ) : undefined
        }
      />

      <div className="space-y-4">
        <Card>
          <CardContent className="p-5">
            <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">The week in numbers</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Blocks" value={numbers.blocks} />
              <Stat label="Habit show-up" value={numbers.habits} />
              <Stat label="Tasks done" value={String(numbers.tasks)} />
              <Stat label="Focus" value={`${numbers.focus}m`} />
            </div>
            <p className="mt-3 font-mono text-xs text-muted-foreground">Journal entries: {numbers.journal}/7</p>
          </CardContent>
        </Card>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">REVIEW QUESTIONS</h2>
          {questions.length === 0 ? (
            <Callout tone="info">No review questions yet — they come from your active plan's vision checklist.</Callout>
          ) : (
            <div className="space-y-3">
              {questions.map((q) => {
                const a = answers[q.id] ?? { checked: false, note: "" };
                return (
                  <Card key={q.id}>
                    <CardContent className="p-4">
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={a.checked}
                          onChange={() => saveAnswer(q.id, { ...a, checked: !a.checked })}
                          className="size-4 rounded border-input accent-[var(--primary)]"
                          aria-label={q.title}
                        />
                        <span className="text-sm font-medium">{q.title}</span>
                      </label>
                      <Input
                        className="mt-2.5"
                        placeholder="One-line note…"
                        aria-label={`Note for ${q.title}`}
                        value={a.note}
                        onChange={(e) => saveAnswer(q.id, { ...a, note: e.target.value })}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <div className="sticky bottom-20 lg:bottom-6">
          {review?.completedAt ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3">
              <CheckCircle2 className="size-5 text-primary" />
              <span className="inline-flex items-center gap-1.5 font-semibold text-primary"><Check className="size-4" aria-hidden="true" /> Review complete</span>
              <Badge variant="outline" className="font-mono">{new Date(review.completedAt).toLocaleString()}</Badge>
            </div>
          ) : (
            <Button
              size="lg"
              className="w-full"
              onClick={async () => {
                const completedAt = Date.now();
                await db.reviews.put({ weekKey, answersJson: review?.answersJson ?? "{}", completedAt });
                await recomputeDayPoints(today);
                refresh();
              }}
            >
              Mark this week's review complete
            </Button>
          )}
        </div>
      </div>
    </Page>
  );
}

function parseAnswers(json?: string): Record<string, Answer> {
  if (!json) return {};
  try {
    return JSON.parse(json) as Record<string, Answer>;
  } catch {
    return {};
  }
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg bg-muted/60 p-3 text-center">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}
