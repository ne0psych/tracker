/**
 * S04b — Plan detail: 5 tabs (Overview · Roadmap · Schedule · Tasks · Notes).
 * Locked plans are read-only. Milestones toggle/edit/delete; vision checklists
 * (labs) with Career/Health track colours; roadmap topics stepping; schedule
 * blocks; per-plan tasks; notes link through.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Callout, EmptyState, Icon, SectionHeader, Segmented, TextField, TopBar } from "@ne0/neo-ui";
import { db, uuid, type Plan, type PlanBlock, type PlanLab, type PlanMilestone, type PlanTopic, type Task } from "../db/db.js";
import { minutesToHHMM } from "../data/queries.js";
import { Sheet } from "../components/bits.js";

const TABS = ["Overview", "Roadmap", "Schedule", "Tasks", "Notes"] as const;
type Tab = (typeof TABS)[number];

const TRACK_COLORS: Record<string, string> = {
  career: "var(--info)",
  health: "var(--success)",
  personal: "var(--purple, #7c3aed)",
};

export default function PlanDetail(): JSX.Element {
  const { planId } = useParams();
  const navigate = useNavigate();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [tab, setTab] = useState<Tab>("Overview");
  const [labs, setLabs] = useState<PlanLab[]>([]);
  const [milestones, setMilestones] = useState<PlanMilestone[]>([]);
  const [topics, setTopics] = useState<PlanTopic[]>([]);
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
    setBlocks((await db.planBlocks.where("planId").equals(planId).toArray()).sort((a, b) => a.startMinutes - b.startMinutes));
    setTasks(await db.tasks.where("planId").equals(planId).toArray());
  }, [planId]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  if (!plan) {
    return (
      <div className="neo-screen">
        <TopBar variant="sub" title="Plan" onBack={() => navigate("/plans")} />
        <EmptyState icon="flag" title="Plan not found" />
      </div>
    );
  }

  const ro = plan.locked;
  const doneMilestones = milestones.filter((m) => m.done).length;
  const progress = milestones.length > 0 ? doneMilestones / milestones.length : 0;

  async function addLab() {
    if (!planId || !newLab.trim()) return;
    await db.planLabs.add({ id: uuid(), planId, title: newLab.trim(), done: false, orderIndex: labs.length });
    setNewLab("");
    refresh();
  }
  async function addMilestone() {
    if (!planId || !newMilestone.trim()) return;
    await db.planMilestones.add({ id: uuid(), planId, title: newMilestone.trim(), done: false, orderIndex: milestones.length });
    setNewMilestone("");
    refresh();
  }
  async function addTopic() {
    if (!planId || !newTopic.trim()) return;
    await db.planTopics.add({ id: uuid(), planId, title: newTopic.trim(), orderIndex: topics.length, current: false });
    setNewTopic("");
    refresh();
  }
  async function addBlock() {
    if (!planId || !newBlock.title.trim()) return;
    const [h, m] = newBlock.start.split(":").map(Number);
    await db.planBlocks.add({
      id: uuid(),
      planId,
      kind: "block",
      date: newBlock.date || null,
      title: newBlock.title.trim(),
      startMinutes: (h ?? 9) * 60 + (m ?? 0),
      durationMinutes: newBlock.minutes,
      done: false,
      minimal: false,
    });
    setNewBlock({ title: "", start: "09:00", minutes: 60, date: "" });
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar
        variant="sub"
        title={plan.name}
        onBack={() => navigate("/plans")}
        actions={plan.locked ? <span className="neo-mono-label">🔒 locked</span> : undefined}
      />
      <div style={{ padding: "0 var(--gutter)", maxWidth: 600, margin: "0 auto" }}>
        <div role="tablist" style={{ display: "flex", gap: "var(--sp-s)", overflowX: "auto", padding: "var(--sp-s) 0" }}>
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`neo-chip ${tab === t ? "neo-chip--selected" : ""}`}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="neo-content">
        {tab === "Overview" && (
          <>
            {plan.mission && <Card2><p style={{ margin: 0 }}>{plan.mission}</p></Card2>}
            <Card2>
              <SectionHeader title="Dates that matter" />
              <p className="neo-mono-body" style={{ margin: "var(--sp-s) 0 0" }}>
                {plan.startDate ?? "—"} → {plan.endDate ?? "—"}
              </p>
              <div className="neo-hbar__track" style={{ marginTop: "var(--sp-m)" }}>
                <div className="neo-hbar__fill" style={{ width: `${progress * 100}%` }} />
              </div>
              <span className="neo-mono-body">{doneMilestones}/{milestones.length} milestones</span>
            </Card2>

            <SectionHeader title="Milestones" count={milestones.length} />
            <Card2>
              {milestones.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No dated milestones ahead.</p>}
              {milestones.map((m) => (
                <div key={m.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={m.done ? `Reopen ${m.title}` : `Complete ${m.title}`}
                    disabled={ro}
                    onClick={async () => {
                      await db.planMilestones.update(m.id, { done: !m.done });
                      refresh();
                    }}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: ro ? "not-allowed" : "pointer",
                      border: "2px solid var(--accent)", background: m.done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {m.done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: m.done ? "line-through" : undefined }}>{m.title}</span>
                    {m.date && <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">{m.date}</span>}
                  </div>
                  {m.trackKey && <span style={{ width: 10, height: 10, borderRadius: 3, background: TRACK_COLORS[m.trackKey] }} />}
                  {!ro && (
                    <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Edit ${m.title}`} onClick={() => setEditingMilestone(m)}>
                      <Icon name="edit" size={16} />
                    </button>
                  )}
                </div>
              ))}
              {!ro && (
                <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-m)" }}>
                  <input className="neo-field__input" style={{ flex: 1, minHeight: 48 }} placeholder="Add milestone" aria-label="Add milestone" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addMilestone()} />
                  <button type="button" className="neo-btn neo-btn--tonal neo-btn--compact" aria-label="Add milestone" onClick={addMilestone}><Icon name="plus" size={18} /></button>
                </div>
              )}
            </Card2>

            <SectionHeader title="Vision checklist" count={labs.length} />
            <Card2>
              {labs.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Nothing on the vision checklist yet.</p>}
              {labs.map((l) => (
                <div key={l.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={l.done ? `Uncheck ${l.title}` : `Check ${l.title}`}
                    disabled={ro}
                    onClick={async () => {
                      await db.planLabs.update(l.id, { done: !l.done });
                      refresh();
                    }}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: ro ? "not-allowed" : "pointer",
                      border: "2px solid var(--accent)", background: l.done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {l.done && <Icon name="check" size={16} />}
                  </button>
                  <span className="neo-list-row__title" style={{ textDecoration: l.done ? "line-through" : undefined }}>{l.title}</span>
                </div>
              ))}
              {!ro && (
                <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-m)" }}>
                  <input className="neo-field__input" style={{ flex: 1, minHeight: 48 }} placeholder="Add checklist item" aria-label="Add checklist item" value={newLab} onChange={(e) => setNewLab(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLab()} />
                  <button type="button" className="neo-btn neo-btn--tonal neo-btn--compact" aria-label="Add checklist item" onClick={addLab}><Icon name="plus" size={18} /></button>
                </div>
              )}
            </Card2>

            <Callout kind="info">
              When a plan's end date passes it stays available here — mark it completed or archive it from the editor.
            </Callout>
          </>
        )}

        {tab === "Roadmap" && (
          <>
            <SectionHeader title="Topics" count={topics.length} />
            <Card2>
              {topics.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Add the topics you'll move through, in order.</p>}
              {topics.map((t, i) => (
                <div key={t.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    className={`neo-chip ${t.current ? "neo-chip--selected" : ""}`}
                    aria-pressed={t.current}
                    disabled={ro}
                    onClick={async () => {
                      await db.transaction("rw", db.planTopics, async () => {
                        await Promise.all(topics.map((o) => db.planTopics.update(o.id, { current: o.id === t.id })));
                      });
                      refresh();
                    }}
                  >
                    {t.current ? "current" : `step ${i + 1}`}
                  </button>
                  <span className="neo-list-row__title" style={{ fontWeight: t.current ? 700 : 600 }}>{t.title}</span>
                </div>
              ))}
              {!ro && (
                <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-m)" }}>
                  <input className="neo-field__input" style={{ flex: 1, minHeight: 48 }} placeholder="Add topic" aria-label="Add topic" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTopic()} />
                  <button type="button" className="neo-btn neo-btn--tonal neo-btn--compact" aria-label="Add topic" onClick={addTopic}><Icon name="plus" size={18} /></button>
                </div>
              )}
            </Card2>
          </>
        )}

        {tab === "Schedule" && (
          <>
            <SectionHeader title="Blocks" count={blocks.length} />
            <Card2>
              {blocks.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No blocks yet. Template blocks (no date) repeat every day.</p>}
              {blocks.map((b) => (
                <div key={b.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title">{b.title}</span>
                    <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                      {minutesToHHMM(b.startMinutes)} · {b.durationMinutes} min{b.date ? ` · ${b.date}` : " · every day"}
                    </span>
                  </div>
                  {!ro && (
                    <button
                      type="button"
                      className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }}
                      aria-label={`Delete ${b.title}`}
                      onClick={async () => { await db.planBlocks.delete(b.id); refresh(); }}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  )}
                </div>
              ))}
            </Card2>
            {!ro && (
              <Card2>
                <TextField label="Block title" value={newBlock.title} onChange={(e) => setNewBlock({ ...newBlock, title: e.target.value })} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
                  <TextField label="Start" type="time" value={newBlock.start} onChange={(e) => setNewBlock({ ...newBlock, start: e.target.value })} />
                  <TextField label="Minutes" type="number" value={String(newBlock.minutes)} onChange={(e) => setNewBlock({ ...newBlock, minutes: Number(e.target.value) || 60 })} />
                </div>
                <TextField label="Specific date (empty = every day)" type="date" value={newBlock.date} onChange={(e) => setNewBlock({ ...newBlock, date: e.target.value })} />
                <Button label="Add block" onClick={addBlock} disabled={!newBlock.title.trim()} fullWidth />
              </Card2>
            )}
          </>
        )}

        {tab === "Tasks" && (
          <>
            <SectionHeader title="Plan tasks" count={tasks.length} />
            <Card2>
              {tasks.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: 0 }}>No tasks in this plan yet.</p>}
              {tasks.map((t) => (
                <div key={t.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <button
                    type="button"
                    aria-label={t.done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                    disabled={ro}
                    onClick={async () => { await db.tasks.update(t.id, { done: !t.done }); refresh(); }}
                    style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0, cursor: ro ? "not-allowed" : "pointer",
                      border: "2px solid var(--accent)", background: t.done ? "var(--accent)" : "transparent",
                      color: "var(--on-accent)", display: "grid", placeItems: "center",
                    }}
                  >
                    {t.done && <Icon name="check" size={16} />}
                  </button>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title" style={{ textDecoration: t.done ? "line-through" : undefined }}>{t.title}</span>
                    {t.date && <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">{t.date}</span>}
                  </div>
                </div>
              ))}
            </Card2>
          </>
        )}

        {tab === "Notes" && (
          <EmptyState
            icon="edit"
            title="Notes arrive with the Notes screen"
            body="Plan-linked notes land in Phase 2 — the schema is already in place."
          />
        )}
      </div>

      <Sheet open={editingMilestone !== null} title="Edit milestone" onClose={() => setEditingMilestone(null)}>
        {editingMilestone && (
          <>
            <TextField label="Title" value={editingMilestone.title} onChange={(e) => setEditingMilestone({ ...editingMilestone, title: e.target.value })} />
            <TextField label="Date" type="date" value={editingMilestone.date ?? ""} onChange={(e) => setEditingMilestone({ ...editingMilestone, date: e.target.value || undefined })} />
            <TextField label="Track" value={editingMilestone.trackKey ?? ""} placeholder="career | health | personal" onChange={(e) => setEditingMilestone({ ...editingMilestone, trackKey: (e.target.value || undefined) as PlanMilestone["trackKey"] })} />
            <Button
              label="Save milestone"
              fullWidth
              onClick={async () => {
                await db.planMilestones.update(editingMilestone.id, { ...editingMilestone });
                setEditingMilestone(null);
                refresh();
              }}
            />
            <Button variant="danger" label="Delete milestone" fullWidth onClick={async () => { await db.planMilestones.delete(editingMilestone.id); setEditingMilestone(null); refresh(); }} />
          </>
        )}
      </Sheet>
    </div>
  );
}

function Card2({ children }: { children: React.ReactNode }): JSX.Element {
  return <div className="neo-card">{children}</div>;
}
