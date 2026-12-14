/** S04 — Plans list (Active | Archived) + S05 editor sheet. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { Link } from "react-router-dom";
import { Flag, Lock, Plus } from "lucide-react";
import { db, uuid, type Plan } from "../db/db.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input, Textarea } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { Switch } from "../ui/switch.js";
import { Callout, EmptyState } from "../ui/misc.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

export default function Plans(): JSX.Element {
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
  useSyncRefresh(refresh);

  async function save() {
    if (!editing || !editing.name.trim()) return;
    if (editing.id) await db.plans.update(editing.id, { ...editing });
    else await db.plans.add({ ...editing, id: uuid() });
    setEditing(null);
    refresh();
  }

  async function duplicate(p: Plan) {
    await db.plans.add({ ...p, id: uuid(), name: `${p.name} (copy)`, status: "upcoming", locked: false });
    setEditing(null);
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Plans"
        description="Structure your weeks around what matters."
        actions={
          <Button onClick={() => setEditing({ id: "", name: "", mission: "", status: "active", locked: false })}>
            <Plus /> New plan
          </Button>
        }
      />

      <Segmented options={["Active", "Archived"]} value={tab} onChange={(v) => setTab(v as "Active" | "Archived")} className="mb-4" />

      {plans.length === 0 ? (
        <EmptyState
          icon={Flag}
          title={tab === "Active" ? "No active plans" : "Nothing archived"}
          description={tab === "Active" ? "Create a plan to give your weeks a shape." : undefined}
        />
      ) : (
        <div className={`grid gap-3 ${plans.length > 1 ? "md:grid-cols-2" : ""}`}>
          {plans.map((p) => (
            <Link key={p.id} to={`/plans/${p.id}`} className="block rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2">
            <Card className="h-full transition-colors hover:border-primary/40">
              <CardContent className="p-4">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <h3 className="min-w-0 break-words font-semibold leading-5">{p.name}</h3>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {p.locked && <Lock className="size-3.5 text-muted-foreground" />}
                    <Badge variant="outline">{p.status}</Badge>
                  </div>
                </div>
                {p.mission && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{p.mission}</p>}
                <p className="mt-3 font-mono text-xs text-muted-foreground">
                  {p.startDate ?? "—"} → {p.endDate ?? "—"}
                </p>
              </CardContent>
            </Card>
            </Link>
          ))}
        </div>
      )}

      <Sheet
        open={editing !== null}
        title={editing?.id ? "Edit plan" : "New plan"}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <>
            <Field label="Name">
              <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Field>
            <Field label="Mission">
              <Textarea value={editing.mission} onChange={(e) => setEditing({ ...editing, mission: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Start">
                <Input type="date" value={editing.startDate ?? ""} onChange={(e) => setEditing({ ...editing, startDate: e.target.value || undefined })} />
              </Field>
              <Field label="End">
                <Input type="date" value={editing.endDate ?? ""} onChange={(e) => setEditing({ ...editing, endDate: e.target.value || undefined })} />
              </Field>
            </div>
            <Field label="Status">
              <Segmented
                options={["upcoming", "active", "completed", "archived"]}
                value={editing.status}
                onChange={(v) => setEditing({ ...editing, status: v as Plan["status"] })}
                className="w-full"
              />
            </Field>
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-3">
              <div>
                <p className="text-sm font-medium">Locked</p>
                <p className="text-xs text-muted-foreground">Locked plans are read-only everywhere.</p>
              </div>
              <Switch checked={editing.locked} onCheckedChange={(v) => setEditing({ ...editing, locked: v })} aria-label="Lock plan" />
            </div>
            <Button className="w-full" onClick={save} disabled={!editing.name.trim()}>Save plan</Button>
            {editing.id && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button variant="secondary" onClick={() => duplicate(editing)}>Duplicate</Button>
                <Button variant="destructive" onClick={() => setConfirmDelete(editing)}>Delete</Button>
              </div>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={confirmDelete !== null} title="Delete plan?" onClose={() => setConfirmDelete(null)}>
        {confirmDelete && (
          <>
            <Callout tone="destructive">
              “{confirmDelete.name}” and its blocks, milestones, checklists, topics and tasks will be removed. This cannot be undone.
            </Callout>
            <Button
              variant="destructive"
              className="w-full"
              onClick={async () => {
                const id = confirmDelete.id;
                await db.transaction("rw", [db.plans, db.planBlocks, db.planLabs, db.planMilestones, db.planTopics, db.planPhases, db.planTracks, db.planRuns, db.tasks], async () => {
                  await Promise.all([
                    db.planBlocks.where("planId").equals(id).delete(),
                    db.planLabs.where("planId").equals(id).delete(),
                    db.planMilestones.where("planId").equals(id).delete(),
                    db.planTopics.where("planId").equals(id).delete(),
                    db.planPhases.where("planId").equals(id).delete(),
                    db.planTracks.where("planId").equals(id).delete(),
                    db.planRuns.where("planId").equals(id).delete(),
                  ]);
                  await db.tasks.where("planId").equals(id).delete();
                  await db.plans.delete(id);
                });
                setConfirmDelete(null);
                setEditing(null);
                refresh();
              }}
            >
              Delete plan
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}
