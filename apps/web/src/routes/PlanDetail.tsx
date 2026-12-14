/** S04b — Plan detail: Overview · Roadmap · Schedule · Tasks · Notes tabs. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, ChevronLeft, Info, Lock, Plus, Trash2 } from "lucide-react";
import { db, uuid, type Plan, type PlanBlock, type PlanLab, type PlanMilestone, type PlanPhase, type PlanTopic, type PlanTrack, type Task } from "../db/db.js";
import { minutesToHHMM, parseSchedule } from "../data/queries.js";
import { describeSchedule } from "@ne0/domain";
import { Page, PageHeader, Progress } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Tabs } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { Callout, EmptyState } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { getSyncState, subscribeSync } from "../data/sync.js";

const TABS = ["Overview", "Roadmap", "Schedule", "Tasks", "Notes"];
const TRACK_COLORS: Record<string, string> = {
  career: "bg-sky-500",
  health: "bg-emerald-500",
  personal: "bg-purple-500",
  bscp: "bg-blue-500",
  csapp: "bg-violet-500",
  ai: "bg-pink-500",
  emapt: "bg-amber-500",
  cve: "bg-slate-500",
  alert: "bg-orange-500",
  android: "bg-slate-500",
};

export default function PlanDetail(): JSX.Element {
  const { planId } = useParams();
  const navigate = useNavigate();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [tab, setTab] = useState("Overview");
  const [labs, setLabs] = useState<PlanLab[]>([]);
  const [milestones, setMilestones] = useState<PlanMilestone[]>([]);
  const [topics, setTopics] = useState<PlanTopic[]>([]);
  const [phases, setPhases] = useState<PlanPhase[]>([]);
  const [tracks, setTracks] = useState<PlanTrack[]>([]);
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newTask, setNewTask] = useState("");
  const [newLab, setNewLab] = useState("");
  const [newMilestone, setNewMilestone] = useState("");
  const [newTopic, setNewTopic] = useState("");
  const [newBlock, setNewBlock] = useState({ title: "", start: "09:00", minutes: 60, date: "" });
  const [editingMilestone, setEditingMilestone] = useState<PlanMilestone | null>(null);

  const refresh = useCallback(async () => {
    if (!planId) return;
    const p = await db.plans.get(planId);
    setPlan(p ?? null);
    if (!p) return;
    setLabs((await db.planLabs.where("planId").equals(planId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    setMilestones((await db.planMilestones.where("planId").equals(planId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    setTopics((await db.planTopics.where("planId").equals(planId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    setPhases((await db.planPhases.where("planId").equals(planId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    setTracks((await db.planTracks.where("planId").equals(planId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    setBlocks((await db.planBlocks.where("planId").equals(planId).toArray()).sort((a, b) => a.startMinutes - b.startMinutes));
    setTasks(await db.tasks.where("planId").equals(planId).toArray());
  }, [planId]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);

  useEffect(() => {
    let wasSyncing = getSyncState().status === "syncing";
    return subscribeSync((state) => {
      if (state.status === "syncing") wasSyncing = true;
      else if (state.status === "idle" && wasSyncing) {
        wasSyncing = false;
        refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
      }
    });
  }, [refresh]);

  if (!plan) {
    return (
      <Page>
        <EmptyState icon={Lock} title="Plan not found" />
      </Page>
    );
  }

  const ro = plan.locked;
  const checklistLabs = labs.filter((l) => !l.kind || l.kind === "vision");
  const planNotes = labs.filter((l) => l.kind && l.kind !== "vision");
  const doneMilestones = milestones.filter((m) => m.done).length;
  const progress = milestones.length > 0 ? doneMilestones / milestones.length : 0;

  const adders = {
    lab: async () => {
      if (!planId || !newLab.trim()) return;
      await db.planLabs.add({ id: uuid(), planId, title: newLab.trim(), done: false, orderIndex: labs.length });
      setNewLab("");
      refresh();
    },
    milestone: async () => {
      if (!planId || !newMilestone.trim()) return;
      await db.planMilestones.add({ id: uuid(), planId, title: newMilestone.trim(), done: false, orderIndex: milestones.length });
      setNewMilestone("");
      refresh();
    },
    topic: async () => {
      if (!planId || !newTopic.trim()) return;
      await db.planTopics.add({ id: uuid(), planId, title: newTopic.trim(), orderIndex: topics.length, current: false });
      setNewTopic("");
      refresh();
    },
    block: async () => {
      if (!planId || !newBlock.title.trim()) return;
      const [h, m] = newBlock.start.split(":").map(Number);
      await db.planBlocks.add({
        id: uuid(), planId, kind: "block", date: newBlock.date || null,
        title: newBlock.title.trim(), startMinutes: (h ?? 9) * 60 + (m ?? 0),
        durationMinutes: newBlock.minutes, done: false, minimal: false,
      });
      setNewBlock({ title: "", start: "09:00", minutes: 60, date: "" });
      refresh();
    },
  };

  return (
    <Page>
      <button type="button" onClick={() => navigate("/plans")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft className="size-4" /> Plans
      </button>
      <PageHeader
        title={plan.name}
        description={plan.mission || undefined}
        actions={plan.locked ? <Badge variant="outline"><Lock className="size-3" /> locked</Badge> : undefined}
      />

      <Tabs tabs={TABS} value={tab} onChange={setTab} className="mb-5" />

      {tab === "Overview" && (
        <div className="space-y-4">
          {tracks.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Tracks</h3>
              <Card><CardContent className="grid gap-3 p-3 sm:grid-cols-2">
                {tracks.map((track) => (
                  <div key={track.id} className="flex min-w-0 items-start gap-3 rounded-lg bg-muted/40 p-3">
                    <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", TRACK_COLORS[track.colorKey ?? ""] ?? "bg-primary")} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{track.name}</p>
                      {track.description && <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{track.description}</p>}
                    </div>
                  </div>
                ))}
              </CardContent></Card>
            </section>
          )}
          {phases.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Plan phases</h3>
              <Card><CardContent className="divide-y divide-border p-2">
                {phases.map((phase) => (
                  <div key={phase.id} className="px-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {phase.tag && <Badge variant="outline">{phase.tag}</Badge>}
                      {tracks.find((track) => track.id === phase.trackId) && <Badge variant="outline">{tracks.find((track) => track.id === phase.trackId)!.name}</Badge>}
                      <p className="text-sm font-semibold">{phase.title}</p>
                    </div>
                    {(phase.startDate || phase.endDate) && <p className="mt-1 font-mono text-xs text-muted-foreground">{phase.startDate ?? "Date TBD"} → {phase.endDate ?? "Date TBD"}</p>}
                    {phase.description && <p className="mt-1 text-sm text-muted-foreground">{phase.description}</p>}
                  </div>
                ))}
              </CardContent></Card>
            </section>
          )}
          <Card>
            <CardContent className="py-4">
              <div className="mb-1.5 flex justify-between text-sm">
                <span className="font-semibold">{doneMilestones}/{milestones.length} milestones</span>
                <span className="font-mono text-xs text-muted-foreground">{plan.startDate ?? "—"} → {plan.endDate ?? "—"}</span>
              </div>
              <Progress label="Plan completion" value={progress} />
            </CardContent>
          </Card>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Milestones</h3>
            <Card>
              <CardContent className="p-2">
                {milestones.length === 0 && <p className="p-4 text-sm text-muted-foreground">No dated milestones ahead.</p>}
                <div className="divide-y divide-border">
                  {milestones.map((m) => (
                    <div key={m.id} className="flex min-w-0 items-start gap-2 px-1.5 py-3 sm:items-center sm:gap-3 sm:px-2 sm:py-2.5">
                      <button
                        type="button"
                        aria-label={m.done ? `Reopen ${m.title}` : `Complete ${m.title}`}
                        disabled={ro}
                        onClick={async () => { await db.planMilestones.update(m.id, { done: !m.done }); refresh(); }}
                        className="flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent/60 disabled:opacity-40"
                      >
                        <span className={cn("flex size-5 items-center justify-center rounded-full border-2", m.done ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{m.done && <Check className="size-3" />}</span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("break-words text-sm font-medium leading-5", m.done && "text-muted-foreground line-through")}>{m.title}</p>
                        {m.date && <p className="font-mono text-xs text-muted-foreground">{m.date}</p>}
                      </div>
                      {m.trackKey && <span className={cn("size-2.5 rounded-full", TRACK_COLORS[m.trackKey])} />}
                      {!ro && (
                        <Button variant="ghost" size="icon" aria-label={`Edit ${m.title}`} onClick={() => setEditingMilestone(m)}>
                          <span className="text-xs underline">edit</span>
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                {!ro && (
                  <div className="flex gap-2 p-2">
                    <Input placeholder="Add milestone…" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} onKeyDown={(e) => e.key === "Enter" && adders.milestone()} aria-label="Add milestone" />
                    <Button size="icon" onClick={adders.milestone} aria-label="Add milestone"><Plus /></Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Vision checklist</h3>
            <Card>
              <CardContent className="p-2">
                {checklistLabs.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nothing on the vision checklist yet.</p>}
                <div className="divide-y divide-border">
                  {checklistLabs.map((l) => (
                  <label key={l.id} className="flex min-w-0 cursor-pointer items-start gap-3 px-2 py-3 sm:items-center sm:py-2.5">
                      <input
                        type="checkbox"
                        checked={l.done}
                        disabled={ro}
                        onChange={async () => { await db.planLabs.update(l.id, { done: !l.done }); refresh(); }}
                        className="mt-1 size-4 shrink-0 rounded border-input accent-[var(--primary)] sm:mt-0"
                        aria-label={l.title}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block break-words text-sm leading-5", l.done && "text-muted-foreground line-through")}>{l.title}</span>
                        {l.description && <span className="mt-0.5 block break-words text-xs leading-4 text-muted-foreground">{l.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                {!ro && (
                  <div className="flex gap-2 p-2">
                    <Input placeholder="Add checklist item…" value={newLab} onChange={(e) => setNewLab(e.target.value)} onKeyDown={(e) => e.key === "Enter" && adders.lab()} aria-label="Add checklist item" />
                    <Button size="icon" onClick={adders.lab} aria-label="Add checklist item"><Plus /></Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          {planNotes.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Plan notes</h3>
              <Card><CardContent className="divide-y divide-border p-2">
                {planNotes.map((note) => (
                  <div key={note.id} className="px-2 py-3">
                    <div className="flex items-center gap-2">
                      {note.kind && <Badge variant="outline">{note.kind.replaceAll("_", " ")}</Badge>}
                      <p className="text-sm font-medium">{note.title}</p>
                    </div>
                    {note.description && <p className="mt-1 text-sm text-muted-foreground">{note.description}</p>}
                  </div>
                ))}
              </CardContent></Card>
            </section>
          )}

          <Callout tone="info" icon={Info}>
            When a plan's end date passes it stays available here — mark it completed or archive it from the editor.
          </Callout>
        </div>
      )}

      {tab === "Roadmap" && (
        <Card>
          <CardContent className="p-2">
            {topics.length === 0 && <p className="p-4 text-sm text-muted-foreground">Add the topics you'll move through, in order.</p>}
            <div className="divide-y divide-border">
              {topics.map((t, i) => (
                <div key={t.id} className="flex min-w-0 items-start gap-2 px-1.5 py-3 sm:items-center sm:gap-3 sm:px-2 sm:py-2.5">
                  <button
                    type="button"
                    disabled={ro}
                    onClick={async () => {
                      await db.transaction("rw", db.planTopics, async () => {
                        await Promise.all(topics.map((o) => db.planTopics.update(o.id, { current: o.id === t.id })));
                      });
                      refresh();
                    }}
                    className={cn("min-h-10 shrink-0 rounded-lg border px-2 font-mono text-xs", t.current ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}
                  >
                    {t.current ? "current" : `step ${i + 1}`}
                  </button>
                  <p className={cn("min-w-0 flex-1 break-words pt-2 text-sm font-medium leading-5 sm:pt-0", t.current && "text-primary")}>{t.title}</p>
                </div>
              ))}
            </div>
            {!ro && (
              <div className="flex gap-2 p-2">
                <Input placeholder="Add topic…" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} onKeyDown={(e) => e.key === "Enter" && adders.topic()} aria-label="Add topic" />
                <Button size="icon" onClick={adders.topic} aria-label="Add topic"><Plus /></Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "Schedule" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-2">
              {blocks.length === 0 && <p className="p-4 text-sm text-muted-foreground">No blocks yet. Template blocks can repeat on selected days.</p>}
              <div className="divide-y divide-border">
                {blocks.map((b) => (
                  <div key={b.id} className="flex min-w-0 items-start gap-2 px-1.5 py-3 sm:items-center sm:gap-3 sm:px-2 sm:py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-5">{b.title}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {minutesToHHMM(b.startMinutes)} · {b.durationMinutes} min{b.date ? ` · ${b.date}` : b.scheduleJson ? ` · ${describeSchedule(parseSchedule(b.scheduleJson))}` : " · every day"}
                      </p>
                      {b.description && <p className="mt-1 text-xs text-muted-foreground">{b.description}</p>}
                    </div>
                    {!ro && (
                      <Button variant="ghost" size="icon" aria-label={`Delete ${b.title}`} onClick={async () => {
                        await db.transaction("rw", [db.planBlocks, db.planBlockLogs], async () => {
                          await db.planBlocks.delete(b.id);
                          await db.planBlockLogs.where("blockId").equals(b.id).delete();
                        });
                        refresh();
                      }}>
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          {!ro && (
            <Card>
              <CardContent className="grid gap-3 p-4">
                <Field label="Block title"><Input value={newBlock.title} onChange={(e) => setNewBlock({ ...newBlock, title: e.target.value })} /></Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Start"><Input type="time" value={newBlock.start} onChange={(e) => setNewBlock({ ...newBlock, start: e.target.value })} /></Field>
                  <Field label="Minutes"><Input type="number" value={String(newBlock.minutes)} onChange={(e) => setNewBlock({ ...newBlock, minutes: Number(e.target.value) || 60 })} /></Field>
                </div>
                <Field label="Specific date (empty = every day)"><Input type="date" value={newBlock.date} onChange={(e) => setNewBlock({ ...newBlock, date: e.target.value })} /></Field>
                <Button onClick={adders.block} disabled={!newBlock.title.trim()} className="w-full">Add block</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "Tasks" && (
        <Card>
          <CardContent className="p-2">
            {tasks.length === 0 && <p className="p-4 text-sm text-muted-foreground">No tasks in this plan yet.</p>}
            <div className="divide-y divide-border">
              {tasks.map((t) => (
                <label key={t.id} className="flex min-w-0 cursor-pointer items-start gap-3 px-2 py-3 sm:items-center sm:py-2.5">
                  <input
                    type="checkbox"
                    checked={t.done}
                    disabled={ro}
                    onChange={async () => { await db.tasks.update(t.id, { done: !t.done }); refresh(); }}
                    className="mt-1 size-4 shrink-0 rounded border-input accent-[var(--primary)] sm:mt-0"
                    aria-label={t.title}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={cn("break-words text-sm font-medium leading-5", t.done && "text-muted-foreground line-through")}>{t.title}</p>
                    {t.date && <p className="font-mono text-xs text-muted-foreground">{t.date}</p>}
                  </div>
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "Notes" && (
        <EmptyState icon={Info} title="Notes arrive with the Notes screen" description="Plan-linked notes land with the Notes feature — the schema is already in place." />
      )}

      <Sheet open={editingMilestone !== null} title="Edit milestone" onClose={() => setEditingMilestone(null)}>
        {editingMilestone && (
          <>
            <Field label="Title"><Input value={editingMilestone.title} onChange={(e) => setEditingMilestone({ ...editingMilestone, title: e.target.value })} /></Field>
            <Field label="Date"><Input type="date" value={editingMilestone.date ?? ""} onChange={(e) => setEditingMilestone({ ...editingMilestone, date: e.target.value || undefined })} /></Field>
            <Field label="Track (career | health | personal)">
              <Input value={editingMilestone.trackKey ?? ""} onChange={(e) => setEditingMilestone({ ...editingMilestone, trackKey: (e.target.value || undefined) as PlanMilestone["trackKey"] })} />
            </Field>
            <Button className="w-full" onClick={async () => { await db.planMilestones.update(editingMilestone.id, { ...editingMilestone }); setEditingMilestone(null); refresh(); }}>Save milestone</Button>
            <Button variant="destructive" className="w-full" onClick={async () => { await db.planMilestones.delete(editingMilestone.id); setEditingMilestone(null); refresh(); }}>Delete milestone</Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}
