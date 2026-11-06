/**
 * S12 — Trackers list + editor sheet (name, type chips number/duration/rating/
 * checklist/text, unit hidden for checklist/text/rating, direction up/down/none)
 * + detail (sparkline, stats, history, delete confirm).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Callout, EmptyState, Fab, Icon, Segmented, Sparkline, TextField, TopBar } from "@ne0/neo-ui";
import { db, uuid, type Tracker, type TrackerEntry } from "../db/db.js";
import { Sheet } from "../components/bits.js";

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
    setTrackers((await db.trackers.orderBy("createdAt").toArray()));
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
    <div className="neo-screen">
      <TopBar variant="sub" title="Trackers" onBack={() => navigate("/more")} />
      <div className="neo-content">
        {trackers.length === 0 ? (
          <EmptyState icon="bolt" title="No trackers yet" body="Track numbers, durations, ratings or simple checklists over time." />
        ) : (
          <div className="neo-card" style={{ padding: 0 }}>
            {trackers.map((t) => {
              const dirIcon = t.direction === "up" ? "chevron-right" : t.direction === "down" ? "chevron-left" : "info";
              return (
                <button key={t.id} type="button" className="neo-list-row" style={{ width: "100%" }} onClick={() => navigate(`/trackers/${t.id}`)}>
                  <span className="neo-list-row__tile"><Icon name={dirIcon} size={18} /></span>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title">{t.name}</span>
                    <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                      {t.type}{t.unit ? ` · ${t.unit}` : ""}
                    </span>
                  </div>
                  <Icon name="chevron-right" size={18} />
                </button>
              );
            })}
          </div>
        )}
      </div>
      <Fab icon="plus" label="New tracker" onClick={() => setDraft({ name: "", type: "number", unit: "", direction: "up" })} />

      <Sheet open={draft !== null} title={draft?.id ? "Edit tracker" : "New tracker"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <TextField label="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <div>
              <span className="neo-field__label">Type</span>
              <Segmented options={TYPES.map((t) => t.label)} value={TYPES.find((t) => t.value === draft.type)!.label} onChange={(v) => setDraft({ ...draft, type: TYPES.find((t) => t.label === v)!.value })} />
            </div>
            {!UNIT_HIDDEN.includes(draft.type) && (
              <TextField label="Unit" value={draft.unit} placeholder="km, pages, cups…" onChange={(e) => setDraft({ ...draft, unit: e.target.value })} />
            )}
            <div>
              <span className="neo-field__label">Direction</span>
              <Segmented options={["up", "down", "none"]} value={draft.direction} onChange={(v) => setDraft({ ...draft, direction: v as Tracker["direction"] })} />
            </div>
            <Button label="Save" disabled={!draft.name.trim()} fullWidth onClick={save} />
          </>
        )}
      </Sheet>
    </div>
  );
}

/** S12 detail — sparkline, stats, history, add entry. */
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
      <div className="neo-screen">
        <TopBar variant="sub" title="Tracker" onBack={() => navigate("/trackers")} />
        <EmptyState icon="bolt" title="Tracker not found" />
      </div>
    );
  }

  const numeric = entries.map((e) => Number(e.value)).filter((n) => !Number.isNaN(n));
  const sum = numeric.reduce((a, b) => a + b, 0);
  const avg = numeric.length > 0 ? sum / numeric.length : 0;

  async function addEntry() {
    if (!trackerId || !value.trim()) return;
    await db.trackerEntries.add({ id: uuid(), trackerId, date: new Date().toISOString().slice(0, 10), value: value.trim(), createdAt: Date.now() });
    setValue("");
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar
        variant="sub"
        title={tracker.name}
        onBack={() => navigate("/trackers")}
        actions={<span className="neo-mono-label">{tracker.type}{tracker.unit ? ` · ${tracker.unit}` : ""}</span>}
      />
      <div className="neo-content">
        <div className="neo-card" style={{ display: "grid", gap: "var(--sp-m)", justifyItems: "start" }}>
          <Sparkline values={[...numeric].reverse()} width={220} />
          <div style={{ display: "flex", gap: "var(--sp-xl)", flexWrap: "wrap" }}>
            <Stat label="COUNT" value={String(entries.length)} />
            {numeric.length > 0 && <Stat label="TOTAL" value={`${sum}${tracker.unit ? ` ${tracker.unit}` : ""}`} />}
            {numeric.length > 0 && <Stat label="AVG" value={avg.toFixed(1)} />}
          </div>
        </div>

        <div className="neo-card">
          <div style={{ display: "flex", gap: "var(--sp-s)" }}>
            <input
              className="neo-field__input"
              style={{ flex: 1, minHeight: 48 }}
              placeholder={tracker.type === "text" ? "Log an entry…" : `Value${tracker.unit ? ` (${tracker.unit})` : ""}`}
              aria-label="New entry"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addEntry()}
            />
            <button type="button" className="neo-btn neo-btn--tonal neo-btn--compact" style={{ height: 48 }} aria-label="Add entry" onClick={addEntry}>
              <Icon name="plus" size={18} />
            </button>
          </div>
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>HISTORY</h2>
        <div className="neo-card" style={{ padding: 0 }}>
          {entries.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: "var(--sp-m)" }}>No entries yet.</p>}
          {entries.map((e) => (
            <div key={e.id} className="neo-list-row" style={{ cursor: "default" }}>
              <div className="neo-list-row__body">
                <span className="neo-list-row__title">{e.value}</span>
                <span className="neo-mono-body">{e.date}</span>
              </div>
              <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label="Delete entry"
                onClick={async () => { await db.trackerEntries.delete(e.id); refresh(); }}>
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
        </div>

        <Button variant="danger" label="Delete tracker" fullWidth onClick={() => setConfirmDelete(true)} />
      </div>

      <Sheet open={confirmDelete} title="Delete tracker?" onClose={() => setConfirmDelete(false)}>
        <Callout kind="danger">“{tracker.name}” and all its entries will be removed. This cannot be undone.</Callout>
        <Button variant="danger" label="Delete tracker" fullWidth onClick={async () => { await db.trackers.delete(tracker.id); navigate("/trackers"); }} />
        <Button variant="secondary" label="Cancel" fullWidth onClick={() => setConfirmDelete(false)} />
      </Sheet>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div>
      <span className="neo-mono-label">{label}</span>
      <div className="neo-mono-body" style={{ fontSize: "var(--type-mono-value-size)" }}>{value}</div>
    </div>
  );
}
