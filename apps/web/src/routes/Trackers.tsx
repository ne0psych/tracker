/** S12 — Trackers list + editor sheet + detail (sparkline, stats, history). */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { db, uuid, type Tracker, type TrackerEntry } from "../db/db.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";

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

  const refresh = useCallback(async () => {
    setTrackers(await db.trackers.orderBy("createdAt").toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function save() {
    if (!draft || !draft.name.trim()) return;
    if (draft.id) {
      await db.trackers.update(draft.id, { name: draft.name.trim(), type: draft.type, unit: draft.unit, direction: draft.direction });
    } else {
      await db.trackers.add({ id: uuid(), name: draft.name.trim(), type: draft.type, unit: draft.unit, direction: draft.direction, createdAt: Date.now() });
    }
    setDraft(null);
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Trackers"
        description="Numbers, durations, ratings — over time."
        actions={<Button onClick={() => setDraft({ name: "", type: "number", unit: "", direction: "up" })}><Plus /> New tracker</Button>}
      />

      {trackers.length === 0 ? (
        <EmptyState icon={Plus} title="No trackers yet" description="Track anything measurable — pages read, km run, mood ratings." />
      ) : (
        <Card>
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              {trackers.map((t) => (
                <button key={t.id} type="button" className="flex w-full items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => navigate(`/trackers/${t.id}`)}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{t.type}{t.unit ? ` · ${t.unit}` : ""} · {t.direction}</p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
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
            <Button className="w-full" disabled={!draft.name.trim()} onClick={save}>Save tracker</Button>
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
  const [entries, setEntries] = useState<TrackerEntry[]>([]);
  const [value, setValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = useCallback(async () => {
    if (!trackerId) return;
    setTracker((await db.trackers.get(trackerId)) ?? null);
    setEntries((await db.trackerEntries.where("trackerId").equals(trackerId).toArray()).sort((a, b) => b.date.localeCompare(a.date)));
  }, [trackerId]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  if (!tracker) {
    return (
      <Page>
        <p className="py-10 text-center text-sm text-muted-foreground">Tracker not found.</p>
      </Page>
    );
  }

  const numeric = entries.map((e) => Number(e.value)).filter((n) => !Number.isNaN(n));
  const sum = numeric.reduce((a, b) => a + b, 0);
  const avg = numeric.length > 0 ? sum / numeric.length : 0;
  const max = Math.max(...numeric, 1);

  async function addEntry() {
    if (!trackerId || !value.trim()) return;
    await db.trackerEntries.add({ id: uuid(), trackerId, date: new Date().toISOString().slice(0, 10), value: value.trim(), createdAt: Date.now() });
    setValue("");
    refresh();
  }

  return (
    <Page>
      <button type="button" onClick={() => navigate("/trackers")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← Trackers
      </button>
      <PageHeader title={tracker.name} description={`${tracker.type}${tracker.unit ? ` · ${tracker.unit}` : ""}`} />

      <div className="grid grid-cols-3 gap-3">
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
          <Button size="icon" onClick={addEntry} aria-label="Add entry"><Plus /></Button>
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
                  <p className="truncate text-sm font-medium">{e.value}</p>
                  <p className="font-mono text-xs text-muted-foreground">{e.date}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete entry" onClick={async () => { await db.trackerEntries.delete(e.id); refresh(); }}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Button variant="destructive" className="mt-4 w-full" onClick={() => setConfirmDelete(true)}>Delete tracker</Button>

      <Sheet open={confirmDelete} title="Delete tracker?" onClose={() => setConfirmDelete(false)}>
        <Callout tone="destructive">“{tracker.name}” and all its entries will be removed. This cannot be undone.</Callout>
        <Button variant="destructive" className="w-full" onClick={async () => { await db.trackers.delete(tracker.id); navigate("/trackers"); }}>Delete tracker</Button>
        <Button variant="secondary" className="w-full" onClick={() => setConfirmDelete(false)}>Cancel</Button>
      </Sheet>
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-xl border border-border bg-card p-3 text-center">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}

void cn;
