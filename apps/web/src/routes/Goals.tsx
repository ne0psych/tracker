/** S11 — Goals: Career/Health/Personal groups, ring or manual progress, KRs. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Plus, Target, Trash2 } from "lucide-react";
import { db, uuid, type Goal, type GoalGroup, type KeyResult } from "../db/db.js";
import { Page, PageHeader, Progress, Ring, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input, Textarea } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const GROUPS: { key: GoalGroup; label: string }[] = [
  { key: "career", label: "CAREER" },
  { key: "health", label: "HEALTH" },
  { key: "personal", label: "PERSONAL" },
];
const STATUSES: Goal["status"][] = ["planned", "active", "done", "paused", "later", "archived"];

interface Draft {
  id?: string;
  title: string;
  description: string;
  groupKey: GoalGroup;
  status: Goal["status"];
  progressMode: Goal["progressMode"];
  manualProgress: number;
  targetDate?: string;
}

export default function Goals(): JSX.Element {
  const navigate = useNavigate();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [krs, setKrs] = useState<KeyResult[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [krGoal, setKrGoal] = useState<Goal | null>(null);
  const [newKr, setNewKr] = useState({ title: "", target: 10 });

  const refresh = useCallback(async () => {
    setGoals(await db.goals.toArray());
    setKrs(await db.keyResults.toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const byGroup = (g: GoalGroup) => goals.filter((x) => x.groupKey === g && x.status !== "archived");
  const krProgress = (goal: Goal): number | null => {
    const mine = krs.filter((k) => k.goalId === goal.id);
    if (goal.progressMode !== "keyResults" || mine.length === 0) return null;
    return mine.reduce((n, k) => n + Math.min(1, k.currentValue / Math.max(1, k.targetValue)), 0) / mine.length;
  };

  async function save() {
    if (!draft || !draft.title.trim()) return;
    if (draft.id) await db.goals.update(draft.id, { ...draft });
    else await db.goals.add({ ...draft, id: uuid() });
    setDraft(null);
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Goals"
        description="Direction over speed — career, health, personal."
        actions={
          <Button onClick={() => setDraft({ title: "", description: "", groupKey: "personal", status: "active", progressMode: "manual", manualProgress: 0 })}>
            <Plus /> New goal
          </Button>
        }
      />

      {goals.length === 0 && (
        <EmptyState icon={Target} title="No goals yet" description="Set a direction — career, health or personal." />
      )}

      {GROUPS.map((g) => {
        const list = byGroup(g.key);
        if (list.length === 0) return null;
        return (
          <section key={g.key} className="mb-6">
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{g.label}</h2>
            <div className="space-y-3">
              {list.map((goal) => {
                const frac = goal.progressMode === "manual" ? goal.manualProgress / 100 : krProgress(goal);
                const mine = krs.filter((k) => k.goalId === goal.id);
                return (
                  <Card key={goal.id}>
                    <CardContent className="p-4">
                      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                        {frac !== null ? (
                          <Ring size={44} stroke={5} progress={frac} className="shrink-0">
                            <span className="font-mono text-[9px] font-semibold tabular-nums">{Math.round(frac * 100)}%</span>
                          </Ring>
                        ) : (
                          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">—</span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <h3 className="min-w-0 flex-1 break-words font-semibold leading-5">{goal.title}</h3>
                            <Badge variant="outline">{goal.status}</Badge>
                          </div>
                          <p className="break-words text-xs leading-4 text-muted-foreground">
                            {goal.progressMode === "keyResults" ? `${mine.length} key results` : "manual progress"}
                            {goal.targetDate ? ` · by ${goal.targetDate}` : ""}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="shrink-0"
                          aria-label={`Edit ${goal.title}`}
                          onClick={() => setDraft({
                            id: goal.id, title: goal.title, description: goal.description, groupKey: goal.groupKey,
                            status: goal.status, progressMode: goal.progressMode, manualProgress: goal.manualProgress,
                            targetDate: goal.targetDate,
                          })}
                        >
                          <ChevronRight />
                        </Button>
                      </div>

                      {goal.progressMode === "manual" && goal.status === "active" && (
                        <div className="mt-3">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={25}
                            value={goal.manualProgress}
                            aria-label={`${goal.title} progress`}
                            className="w-full accent-[var(--primary)]"
                            onChange={async (e) => {
                              await db.goals.update(goal.id, { manualProgress: Number(e.target.value) });
                              refresh();
                            }}
                          />
                          <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                            <span>0%</span><span>{goal.manualProgress}%</span><span>100%</span>
                          </div>
                        </div>
                      )}

                      {goal.progressMode === "keyResults" && mine.length > 0 && (
                        <div className="mt-3 space-y-1.5">
                          {mine.map((k) => (
                            <div key={k.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
                              <span className="break-words text-sm leading-5">{k.title}</span>
                              <div className="flex shrink-0 items-center gap-2">
                                <Button variant="outline" size="icon" className="size-6" aria-label={`Decrease ${k.title}`}
                                  onClick={async () => { await db.keyResults.update(k.id, { currentValue: Math.max(0, k.currentValue - 1), done: k.currentValue - 1 >= k.targetValue }); refresh(); }}>
                                  −
                                </Button>
                                <span className="w-16 text-center font-mono text-xs tabular-nums">{k.currentValue}/{k.targetValue} {k.unit}</span>
                                <Button variant="outline" size="icon" className="size-6" aria-label={`Increase ${k.title}`}
                                  onClick={async () => { await db.keyResults.update(k.id, { currentValue: k.currentValue + 1, done: k.currentValue + 1 >= k.targetValue }); refresh(); }}>
                                  +
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button variant="secondary" size="sm" onClick={() => setKrGoal(goal)}>Key results</Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            const next = STATUSES[(STATUSES.indexOf(goal.status) + 1) % STATUSES.length];
                            await db.goals.update(goal.id, { status: next });
                            refresh();
                          }}
                        >
                          Cycle status
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}

      <Sheet open={draft !== null} title={draft?.id ? "Edit goal" : "New goal"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Field label="Name"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Description"><Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <Field label="Group">
              <Segmented
                options={["Career", "Health", "Personal"]}
                value={draft.groupKey.charAt(0).toUpperCase() + draft.groupKey.slice(1)}
                onChange={(v) => setDraft({ ...draft, groupKey: v.toLowerCase() as GoalGroup })}
              />
            </Field>
            <Field label="Progress mode">
              <Segmented options={["Manual", "Key results"]} value={draft.progressMode === "manual" ? "Manual" : "Key results"} onChange={(v) => setDraft({ ...draft, progressMode: v === "Manual" ? "manual" : "keyResults" })} />
            </Field>
            <Field label="Target date"><Input type="date" value={draft.targetDate ?? ""} onChange={(e) => setDraft({ ...draft, targetDate: e.target.value || undefined })} /></Field>
            <Button className="w-full" disabled={!draft.title.trim()} onClick={save}>Save goal</Button>
            {draft.id && (
              <Button variant="destructive" className="w-full" onClick={async () => { await db.goals.update(draft.id!, { status: "archived" }); setDraft(null); refresh(); }}>
                <Trash2 className="size-4" /> Archive goal
              </Button>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={krGoal !== null} title="Key results" onClose={() => setKrGoal(null)}>
        {krGoal && (
          <>
            {krs.filter((k) => k.goalId === krGoal.id).map((k) => (
              <div key={k.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <div>
                  <p className="text-sm font-medium">{k.title}</p>
                  <p className="font-mono text-xs text-muted-foreground">{k.currentValue} / {k.targetValue} {k.unit}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Delete ${k.title}`} onClick={async () => { await db.keyResults.delete(k.id); refresh(); }}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Field label="Key result"><Input value={newKr.title} onChange={(e) => setNewKr({ ...newKr, title: e.target.value })} /></Field>
            <Field label="Target"><Input type="number" value={String(newKr.target)} onChange={(e) => setNewKr({ ...newKr, target: Number(e.target.value) || 1 })} /></Field>
            <Button
              className="w-full"
              disabled={!newKr.title.trim()}
              onClick={async () => {
                await db.keyResults.add({ id: uuid(), goalId: krGoal.id, title: newKr.title.trim(), unit: "", currentValue: 0, targetValue: newKr.target, done: false });
                setNewKr({ title: "", target: 10 });
                setKrGoal(null);
                refresh();
              }}
            >
              Add key result
            </Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}
