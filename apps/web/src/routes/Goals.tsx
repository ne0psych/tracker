/**
 * S11 — Goals: Career/Health/Personal groups (mono eyebrows), GoalCard (ring
 * or "—", status tag, target date, snapped manual progress 0/25/50/75/100,
 * menu: status list / Key results / Edit), editor sheet (name, description,
 * group, progress mode Manual | Key results), KR sheet with −/+ steppers.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, EmptyState, Fab, Icon, Segmented, TextField, TopBar } from "@ne0/neo-ui";
import { db, uuid, type Goal, type GoalGroup, type KeyResult } from "../db/db.js";
import { Sheet } from "../components/bits.js";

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
    refresh().catch(() => {});
  }, [refresh]);

  const byGroup = (g: GoalGroup) => goals.filter((x) => x.groupKey === g && x.status !== "archived");
  const krProgress = (goal: Goal): number | null => {
    const mine = krs.filter((k) => k.goalId === goal.id);
    if (goal.progressMode !== "keyResults" || mine.length === 0) return null;
    return mine.reduce((n, k) => n + Math.min(1, k.currentValue / Math.max(1, k.targetValue)), 0) / mine.length;
  };

  async function save() {
    if (!draft || !draft.title.trim()) return;
    if (draft.id) {
      await db.goals.update(draft.id, { ...draft });
    } else {
      await db.goals.add({ ...draft, id: uuid() });
    }
    setDraft(null);
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Goals" onBack={() => navigate("/more")} />
      <div className="neo-content">
        {goals.length === 0 && (
          <EmptyState icon="bolt" title="No goals yet" body="Set a direction — career, health or personal." />
        )}
        {GROUPS.map((g) => {
          const list = byGroup(g.key);
          if (list.length === 0) return null;
          return (
            <section key={g.key}>
              <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>{g.label}</h2>
              {list.map((goal) => {
                const frac = goal.progressMode === "manual" ? goal.manualProgress / 100 : krProgress(goal);
                const mine = krs.filter((k) => k.goalId === goal.id);
                return (
                  <div key={goal.id} className="neo-card" style={{ marginBottom: "var(--sp-m)" }}>
                    <div style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center" }}>
                      {frac !== null ? (
                        <div style={{ position: "relative", width: 44, height: 44, flexShrink: 0 }}>
                          <svg width={44} height={44} aria-hidden="true">
                            <circle className="neo-ring__track" cx={22} cy={22} r={18} fill="none" strokeWidth={6} />
                            <circle className="neo-ring__bar" cx={22} cy={22} r={18} fill="none" strokeWidth={6} strokeLinecap="round"
                              strokeDasharray={2 * Math.PI * 18} strokeDashoffset={2 * Math.PI * 18 * (1 - frac)} />
                          </svg>
                        </div>
                      ) : (
                        <span className="neo-title" style={{ width: 44, textAlign: "center" }}>—</span>
                      )}
                      <div className="neo-list-row__body">
                        <span className="neo-list-row__title">{goal.title}</span>
                        <span className="neo-mono-body">
                          {goal.status}{goal.targetDate ? ` · by ${goal.targetDate}` : ""}
                        </span>
                      </div>
                      <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Actions for ${goal.title}`} onClick={() => setDraft({
                        id: goal.id, title: goal.title, description: goal.description, groupKey: goal.groupKey,
                        status: goal.status, progressMode: goal.progressMode, manualProgress: goal.manualProgress, targetDate: goal.targetDate,
                      })}>
                        <Icon name="more" size={18} />
                      </button>
                    </div>

                    {goal.progressMode === "manual" && goal.status === "active" && (
                      <div style={{ marginTop: "var(--sp-m)" }}>
                        <input
                          type="range" min={0} max={100} step={25} value={goal.manualProgress}
                          aria-label={`${goal.title} progress`}
                          style={{ width: "100%", accentColor: "var(--accent)" }}
                          onChange={async (e) => {
                            const v = Number(e.target.value);
                            await db.goals.update(goal.id, { manualProgress: v });
                            refresh();
                          }}
                        />
                        <span className="neo-mono-body">{goal.manualProgress}%</span>
                      </div>
                    )}

                    {goal.progressMode === "keyResults" && mine.length > 0 && (
                      <div style={{ marginTop: "var(--sp-m)", display: "grid", gap: "var(--sp-xs)" }}>
                        {mine.map((k) => (
                          <div key={k.id} className="neo-list-row" style={{ cursor: "default", minHeight: 40 }}>
                            <div className="neo-list-row__body">
                              <span className="neo-list-row__subtitle">{k.title}</span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <button type="button" className="neo-chip" aria-label={`Decrease ${k.title}`} onClick={async () => { await db.keyResults.update(k.id, { currentValue: Math.max(0, k.currentValue - 1), done: k.currentValue - 1 >= k.targetValue }); refresh(); }}>−</button>
                              <span className="neo-mono-body">{k.currentValue} / {k.targetValue} {k.unit}</span>
                              <button type="button" className="neo-chip" aria-label={`Increase ${k.title}`} onClick={async () => { await db.keyResults.update(k.id, { currentValue: k.currentValue + 1, done: k.currentValue + 1 >= k.targetValue }); refresh(); }}>+</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-m)" }}>
                      <Button compact variant="tonal" label="Key results" onClick={() => setKrGoal(goal)} />
                      <Button compact variant="secondary" label="Status" onClick={async () => {
                        const idx = STATUSES.indexOf(goal.status);
                        const next = STATUSES[(idx + 1) % STATUSES.length];
                        await db.goals.update(goal.id, { status: next });
                        refresh();
                      }} />
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
      <Fab icon="plus" label="New goal" onClick={() => setDraft({ title: "", description: "", groupKey: "personal", status: "active", progressMode: "manual", manualProgress: 0 })} />

      <Sheet open={draft !== null} title={draft?.id ? "Edit goal" : "New goal"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <TextField label="Name" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <TextField label="Description" multiline value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            <div>
              <span className="neo-field__label">Group</span>
              <Segmented options={["Career", "Health", "Personal"]} value={draft.groupKey.charAt(0).toUpperCase() + draft.groupKey.slice(1)} onChange={(v) => setDraft({ ...draft, groupKey: v.toLowerCase() as GoalGroup })} />
            </div>
            <div>
              <span className="neo-field__label">Progress mode</span>
              <Segmented options={["Manual", "Key results"]} value={draft.progressMode === "manual" ? "Manual" : "Key results"} onChange={(v) => setDraft({ ...draft, progressMode: v === "Manual" ? "manual" : "keyResults" })} />
            </div>
            <TextField label="Target date" type="date" value={draft.targetDate ?? ""} onChange={(e) => setDraft({ ...draft, targetDate: e.target.value || undefined })} />
            <Button label="Save" disabled={!draft.title.trim()} fullWidth onClick={save} />
            {draft.id && (
              <Button variant="danger" label="Archive goal" fullWidth onClick={async () => { await db.goals.update(draft.id!, { status: "archived" }); setDraft(null); refresh(); }} />
            )}
          </>
        )}
      </Sheet>

      <Sheet open={krGoal !== null} title="Key results" onClose={() => setKrGoal(null)}>
        {krGoal && (
          <>
            {krs.filter((k) => k.goalId === krGoal.id).map((k) => (
              <div key={k.id} className="neo-list-row" style={{ cursor: "default" }}>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title">{k.title}</span>
                  <span className="neo-mono-body">{k.currentValue} / {k.targetValue} {k.unit}</span>
                </div>
                <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Delete ${k.title}`} onClick={async () => { await db.keyResults.delete(k.id); refresh(); }}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
            <TextField label="Key result" value={newKr.title} onChange={(e) => setNewKr({ ...newKr, title: e.target.value })} />
            <TextField label="Target" type="number" value={String(newKr.target)} onChange={(e) => setNewKr({ ...newKr, target: Number(e.target.value) || 1 })} />
            <Button
              label="Add key result"
              fullWidth
              disabled={!newKr.title.trim()}
              onClick={async () => {
                await db.keyResults.add({ id: uuid(), goalId: krGoal.id, title: newKr.title.trim(), unit: "", currentValue: 0, targetValue: newKr.target, done: false });
                setNewKr({ title: "", target: 10 });
                setKrGoal(null);
                refresh();
              }}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}
