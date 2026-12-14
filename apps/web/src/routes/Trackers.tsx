/** S12 — Trackers list + editor sheet + detail (sparkline, stats, history). */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { db, uuid, type Tracker, type TrackerEntry } from "../db/db.js";
import { TRACKER_TEMPLATES } from "../data/tracker-templates.js";
import { TemplateTrackerDetail } from "../components/trackers/template-detail.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { getSyncState, subscribeSync } from "../data/sync.js";
import { localDateKey } from "@ne0/domain";

type TrackerType = Tracker["type"];
const TYPES: { value: TrackerType; label: string }[] = [
  { value: "number", label: "Number" },
  { value: "duration", label: "Duration" },
  { value: "rating", label: "Rating" },
  { value: "checklist", label: "Checklist" },
  { value: "text", label: "Text" },
];
const UNIT_HIDDEN: TrackerType[] = ["checklist", "text", "rating"];

interface Draft {
  id?: string;
  name: string;
  type: TrackerType;
  unit: string;
  direction: Tracker["direction"];
}

export default function Trackers(): JSX.Element {
  const navigate = useNavigate();
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [settingUp, setSettingUp] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const records = (await db.trackers.orderBy("createdAt").toArray()).filter((tracker) => !tracker.deletedAt);
      setTrackers(records);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load trackers.");
      throw error;
    }
  }, []);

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

  async function save() {
    if (!draft || !draft.name.trim()) return;
    setSaving(true);
    setActionError(null);
    try {
      const now = Date.now();
      if (draft.id) {
        await db.trackers.update(draft.id, { name: draft.name.trim(), type: draft.type, unit: draft.unit, direction: draft.direction, updatedAt: now });
      } else {
        await db.trackers.add({ id: uuid(), name: draft.name.trim(), type: draft.type, unit: draft.unit, direction: draft.direction, createdAt: now, updatedAt: now });
      }
      await refresh();
      setDraft(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save this tracker.");
    } finally {
      setSaving(false);
    }
  }

  async function setupPlanTrackers() {
    setSettingUp(true);
    setActionError(null);
    try {
      const now = Date.now();
      await db.transaction("rw", db.trackers, async () => {
        for (const template of TRACKER_TEMPLATES) {
          if (await db.trackers.get(template.id)) continue;
          await db.trackers.add({
            id: template.id, name: template.name, type: template.type, unit: template.unit,
            direction: template.direction, target: template.target, templateKey: template.templateKey,
            configJson: JSON.stringify(template.config), createdAt: now, updatedAt: now,
          });
        }
      });
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not set up the plan trackers.");
    } finally {
      setSettingUp(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="Trackers"
        description="Numbers, durations, ratings — over time."
        actions={<div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={settingUp} onClick={setupPlanTrackers}>{settingUp ? "Setting up…" : "Set up plan trackers"}</Button><Button onClick={() => setDraft({ name: "", type: "number", unit: "", direction: "up" })}><Plus /> New tracker</Button></div>}
      />

      {loadError && <Callout tone="destructive">Trackers could not be loaded: {loadError}</Callout>}
      {actionError && <Callout tone="destructive">{actionError}</Callout>}

      {trackers.length === 0 ? (
        <div className="space-y-3"><EmptyState icon={Plus} title="No trackers yet" description="Set up the PortSwigger labs, gym, Browser Internals, and hunt trackers for your plan." /><Button className="w-full" disabled={settingUp} onClick={setupPlanTrackers}>{settingUp ? "Setting up…" : "Set up plan trackers"}</Button></div>
      ) : (
        <Card>
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              {trackers.map((t) => (
                <div key={t.id} className="flex items-center gap-1">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => navigate(`/trackers/${t.id}`)}>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-5">{t.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{t.type}{t.unit ? ` · ${t.unit}` : ""} · {t.direction}</p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${t.name}`} onClick={() => setDraft({ id: t.id, name: t.name, type: t.type, unit: t.unit, direction: t.direction })}>
                    <Pencil />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Sheet open={draft !== null} title={draft?.id ? "Edit tracker" : "New tracker"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Field label="Name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Type">
              <Segmented options={TYPES.map((t) => t.label)} value={TYPES.find((t) => t.value === draft.type)!.label} onChange={(v) => setDraft({ ...draft, type: TYPES.find((t) => t.label === v)!.value })} className="flex-wrap" />
            </Field>
            {!UNIT_HIDDEN.includes(draft.type) && (
              <Field label="Unit"><Input value={draft.unit} placeholder="km, pages, cups…" onChange={(e) => setDraft({ ...draft, unit: e.target.value })} /></Field>
            )}
            <Field label="Direction">
              <Segmented options={["up", "down", "none"]} value={draft.direction} onChange={(v) => setDraft({ ...draft, direction: v as Tracker["direction"] })} />
            </Field>
            {actionError && <Callout tone="destructive">{actionError}</Callout>}
            <Button className="w-full" disabled={saving || !draft.name.trim()} onClick={save}>{saving ? "Saving…" : "Save tracker"}</Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}

export function TrackerDetail(): JSX.Element {
  const { trackerId } = useParams();
  const navigate = useNavigate();
  const [tracker, setTracker] = useState<Tracker | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entries, setEntries] = useState<TrackerEntry[]>([]);
  const [value, setValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    if (!trackerId) return;
    try {
      const found = await db.trackers.get(trackerId);
      const records = (await db.trackerEntries.where("trackerId").equals(trackerId).toArray())
        .filter((entry) => !entry.deletedAt)
        .sort((a, b) => b.date.localeCompare(a.date));
      setTracker(found && !found.deletedAt ? found : null);
      setEntries(records);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load this tracker.");
      throw error;
    } finally {
      setLoading(false);
    }
  }, [trackerId]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event("ne0:app-error")));
  }, [refresh]);
  useEffect(() => {
    let wasSyncing = getSyncState().status === "syncing";
    return subscribeSync((state) => {
      if (state.status === "syncing") wasSyncing = true;
      else if (state.status === "idle" && wasSyncing) {
        wasSyncing = false;
        setLoading(true);
        refresh().catch(() => window.dispatchEvent(new Event("ne0:app-error")));
      }
    });
  }, [refresh]);

  if (loading) return <Page><p className="py-10 text-center text-sm text-muted-foreground">Loading tracker…</p></Page>;
  if (loadError) {
    return (
      <Page>
        <Callout tone="destructive">Tracker data could not be loaded: {loadError}</Callout>
        <Button className="mt-4" variant="secondary" onClick={() => { setLoading(true); refresh().catch(() => window.dispatchEvent(new Event("ne0:app-error"))); }}>Retry</Button>
      </Page>
    );
  }
  if (!tracker) {
    return (
      <Page>
        <p className="py-10 text-center text-sm text-muted-foreground">Tracker not found.</p>
      </Page>
    );
  }

  if (tracker.templateKey) {
    return <TemplateTrackerDetail tracker={tracker} entries={entries} onSave={async (entry) => { await db.trackerEntries.put(entry); await refresh(); }} />;
  }

  const numeric = entries.map((e) => Number(e.value)).filter((n) => !Number.isNaN(n));
  const sum = numeric.reduce((a, b) => a + b, 0);
  const avg = numeric.length > 0 ? sum / numeric.length : 0;
  const max = Math.max(...numeric, 1);

  async function addEntry() {
    if (!trackerId || !value.trim() || savingEntry) return;
    setSavingEntry(true);
    setActionError(null);
    try {
      const now = Date.now();
      await db.trackerEntries.add({ id: uuid(), trackerId, date: localDateKey(new Date()), value: value.trim(), createdAt: now, updatedAt: now });
      setValue("");
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save this tracker entry.");
    } finally {
      setSavingEntry(false);
    }
  }

  return (
    <Page>
      <button type="button" onClick={() => navigate("/trackers")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Trackers
      </button>
      <PageHeader title={tracker.name} description={`${tracker.type}${tracker.unit ? ` · ${tracker.unit}` : ""}`} />
      {actionError && <Callout tone="destructive">{actionError}</Callout>}

      <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:gap-3">
        <Stat label="COUNT" value={String(entries.length)} />
        <Stat label="TOTAL" value={numeric.length > 0 ? `${sum}` : "—"} />
        <Stat label="AVG" value={numeric.length > 0 ? avg.toFixed(1) : "—"} />
      </div>

      <Card className="mt-4">
        <CardContent className="flex items-end gap-1.5 p-4">
          {entries.slice(0, 20).reverse().map((e) => {
            const n = Number(e.value);
            const h = Number.isNaN(n) ? 20 : Math.max(6, (n / max) * 80);
            return (
              <div key={e.id} className="flex-1 rounded-t bg-primary/70" style={{ height: `${h}px` }} title={`${e.date}: ${e.value}`} />
            );
          })}
          {entries.length === 0 && <p className="text-sm text-muted-foreground">No entries yet.</p>}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardContent className="flex gap-2 p-3">
          <Input
            placeholder={tracker.type === "text" ? "Log an entry…" : `Value${tracker.unit ? ` (${tracker.unit})` : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addEntry()}
            aria-label="New entry"
          />
          <Button size="icon" disabled={savingEntry || !value.trim()} onClick={addEntry} aria-label={savingEntry ? "Saving entry" : "Add entry"}><Plus /></Button>
        </CardContent>
      </Card>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-muted-foreground">HISTORY</h3>
      <Card>
        <CardContent className="p-2">
          {entries.length === 0 && <p className="p-4 text-sm text-muted-foreground">No entries yet.</p>}
          <div className="divide-y divide-border">
            {entries.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium leading-5">{e.value}</p>
                  <p className="font-mono text-xs text-muted-foreground">{e.date}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete entry" onClick={async () => {
                  setActionError(null);
                  try { const now = Date.now(); await db.trackerEntries.update(e.id, { deletedAt: now, updatedAt: now }); await refresh(); }
                  catch (error) { setActionError(error instanceof Error ? error.message : "Could not delete this entry."); }
                }}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Button variant="destructive" className="mt-4 w-full" onClick={() => setConfirmDelete(true)}>Delete tracker</Button>

      <Sheet open={confirmDelete} title="Delete tracker?" onClose={() => setConfirmDelete(false)}>
        <Callout tone="destructive">“{tracker.name}” and all its entries will be removed from your active trackers.</Callout>
        {actionError && <Callout tone="destructive">{actionError}</Callout>}
        <Button variant="destructive" className="w-full" disabled={deleting} onClick={async () => {
          setDeleting(true);
          setActionError(null);
          try {
            const now = Date.now();
            await db.transaction("rw", [db.trackers, db.trackerEntries], async () => {
              await db.trackers.update(tracker.id, { deletedAt: now, updatedAt: now });
              await db.trackerEntries.where("trackerId").equals(tracker.id).modify({ deletedAt: now, updatedAt: now });
            });
            navigate("/trackers");
          } catch (error) {
            setActionError(error instanceof Error ? error.message : "Could not delete this tracker.");
            setDeleting(false);
          }
        }}>{deleting ? "Deleting…" : "Delete tracker"}</Button>
        <Button variant="secondary" className="w-full" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</Button>
      </Sheet>
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-2 text-center sm:p-3">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-mono text-base font-bold tabular-nums sm:text-lg">{value}</p>
    </div>
  );
}

void cn;
