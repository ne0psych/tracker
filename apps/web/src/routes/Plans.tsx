/**
 * S04 — Plans list (Active | Archived) + S05 editor sheet.
 * Locked plans are read-only everywhere.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, Fab, Segmented, TextField, TopBar, EmptyState, Callout, SwitchRow } from "@ne0/neo-ui";
import { db, uuid, type Plan } from "../db/db.js";
import { Sheet } from "../components/bits.js";

function statusTag(p: Plan): string {
  return p.status;
}

function PlanCard({ plan, onOpen }: { plan: Plan; onOpen: () => void }): JSX.Element {
  return (
    <Card onClick={onOpen}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--sp-m)", alignItems: "baseline" }}>
        <span className="neo-card-title">{plan.name}</span>
        <span className="neo-mono-label">{statusTag(plan)}{plan.locked ? " · 🔒" : ""}</span>
      </div>
      {plan.mission && (
        <p className="neo-list-row__subtitle" style={{ margin: "var(--sp-xs) 0" }}>{plan.mission}</p>
      )}
      <p className="neo-mono-body" style={{ margin: 0 }}>
        {plan.startDate ?? "—"} → {plan.endDate ?? "—"}
      </p>
    </Card>
  );
}

export default function Plans(): JSX.Element {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"Active" | "Archived">("Active");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Plan | null>(null);

  const refresh = useCallback(() => {
    db.plans.toArray().then((all) =>
      setPlans(all.filter((p) => (tab === "Active" ? p.status !== "archived" : p.status === "archived"))),
    );
  }, [tab]);

  useEffect(refresh, [refresh]);

  async function save() {
    if (!editing || !editing.name.trim()) return;
    if (editing.id) {
      await db.plans.update(editing.id, { ...editing });
    } else {
      await db.plans.add({ ...editing, id: uuid() });
    }
    setEditing(null);
    refresh();
  }

  async function duplicate(p: Plan) {
    await db.plans.add({ ...p, id: uuid(), name: `${p.name} (copy)`, status: "upcoming", locked: false });
    setEditing(null);
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Plans" onBack={() => navigate("/")} />
      <div className="neo-content">
        <Segmented options={["Active", "Archived"]} value={tab} onChange={(v) => setTab(v as "Active" | "Archived")} />
        {plans.length === 0 ? (
          <EmptyState
            icon="flag"
            title={tab === "Active" ? "No active plans" : "Nothing archived"}
            body={tab === "Active" ? "Create a plan to structure your weeks." : undefined}
          />
        ) : (
          plans.map((p) => <PlanCard key={p.id} plan={p} onOpen={() => navigate(`/plans/${p.id}`)} />)
        )}
      </div>
      <Fab icon="plus" label="New plan" onClick={() => setEditing({ id: "", name: "", mission: "", status: "active", locked: false })} />

      <Sheet open={editing !== null} title={editing?.id ? "Edit plan" : "New plan"} onClose={() => setEditing(null)}>
        {editing && (
          <>
            <TextField label="Name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <TextField label="Mission" multiline value={editing.mission} onChange={(e) => setEditing({ ...editing, mission: e.target.value })} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <TextField label="Start" type="date" value={editing.startDate ?? ""} onChange={(e) => setEditing({ ...editing, startDate: e.target.value || undefined })} />
              <TextField label="End" type="date" value={editing.endDate ?? ""} onChange={(e) => setEditing({ ...editing, endDate: e.target.value || undefined })} />
            </div>
            <div>
              <span className="neo-field__label">Status</span>
              <Segmented
                options={["upcoming", "active", "completed", "archived"]}
                value={editing.status}
                onChange={(v) => setEditing({ ...editing, status: v as Plan["status"] })}
              />
            </div>
            <SwitchRow
              title="Locked"
              helper="Locked plans are read-only everywhere."
              checked={editing.locked}
              onChange={(v) => setEditing({ ...editing, locked: v })}
            />
            <Button label="Save" onClick={save} disabled={!editing.name.trim()} fullWidth />
            {editing.id && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
                <Button variant="secondary" label="Duplicate" onClick={() => duplicate(editing)} />
                <Button variant="danger" label="Delete" onClick={() => setConfirmDelete(editing)} />
              </div>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={confirmDelete !== null} title="Delete plan?" onClose={() => setConfirmDelete(null)}>
        {confirmDelete && (
          <>
            <Callout kind="danger">
              “{confirmDelete.name}” and its blocks, milestones, labs, topics and tasks will be removed. This cannot be undone.
            </Callout>
            <Button
              variant="danger"
              label="Delete plan"
              fullWidth
              onClick={async () => {
                const id = confirmDelete.id;
                await db.transaction("rw", [db.plans, db.planBlocks, db.planLabs, db.planMilestones, db.planTopics, db.planPhases, db.planRuns, db.tasks], async () => {
                  await Promise.all([
                    db.planBlocks.where("planId").equals(id).delete(),
                    db.planLabs.where("planId").equals(id).delete(),
                    db.planMilestones.where("planId").equals(id).delete(),
                    db.planTopics.where("planId").equals(id).delete(),
                    db.planPhases.where("planId").equals(id).delete(),
                    db.planRuns.where("planId").equals(id).delete(),
                  ]);
                  await db.tasks.where("planId").equals(id).delete();
                  await db.plans.delete(id);
                });
                setConfirmDelete(null);
                setEditing(null);
                refresh();
              }}
            />
            <Button variant="secondary" label="Cancel" fullWidth onClick={() => setConfirmDelete(null)} />
          </>
        )}
      </Sheet>
    </div>
  );
}
