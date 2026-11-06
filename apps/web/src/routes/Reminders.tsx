/**
 * S22 — Reminders. List first; permission-denied warning + «Allow
 * notifications» when denied; quick-add chips «+ Journal 21:30» / «+ Sunday
 * review 20:00»; rows (bell tile, title, mono subtitle, trailing switch, tap →
 * editor); info cards; extended FAB «New reminder». Editor: title, message,
 * Kind chips, When Recurring|Once, HH/MM fields (default 09/00), weekday
 * circles or datetime, Delete, Cancel/Save (gated).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { describeReminder, type ReminderSchedule } from "@ne0/domain";
import { Button, Callout, Fab, Icon, TopBar } from "@ne0/neo-ui";
import { db, uuid, type Reminder } from "../db/db.js";
import { armReminders } from "../data/notifications.js";
import { Sheet } from "../components/bits.js";

const KINDS: Reminder["kind"][] = ["habit", "block", "goal", "journal", "review", "custom", "streak"];
const WD = ["M", "T", "W", "T", "F", "S", "S"];

interface Draft {
  id?: string;
  title: string;
  body: string;
  kind: Reminder["kind"];
  recurring: boolean;
  timeMinutes: number;
  weekdays: number[];
  onceAt: string;
}

function blankDraft(): Draft {
  return { title: "", body: "", kind: "custom", recurring: true, timeMinutes: 9 * 60, weekdays: [1, 2, 3, 4, 5, 6, 7], onceAt: "" };
}

function scheduleOf(d: Draft): ReminderSchedule {
  if (!d.recurring) return { kind: "once", atEpochMs: d.onceAt ? new Date(d.onceAt).getTime() : Date.now() + 3_600_000 };
  if (d.weekdays.length === 7) return { kind: "daily", timeMinutes: d.timeMinutes };
  return { kind: "weekdays", days: d.weekdays, timeMinutes: d.timeMinutes };
}

export default function Reminders(): JSX.Element {
  const navigate = useNavigate();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [permission, setPermission] = useState<string>("default");
  const [draft, setDraft] = useState<Draft | null>(null);

  const refresh = useCallback(async () => {
    setReminders((await db.reminders.orderBy("createdAt").toArray()).reverse());
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function persist(next: Draft) {
    const row: Reminder = {
      id: next.id ?? uuid(),
      title: next.title.trim(),
      body: next.body,
      kind: next.kind,
      scheduleJson: JSON.stringify(scheduleOf(next)),
      enabled: true,
      createdAt: Date.now(),
    };
    await db.reminders.put(row);
    setDraft(null);
    await armReminders();
    refresh();
  }

  async function quickAdd(title: string, kind: Reminder["kind"], timeMinutes: number, weekdays: number[]) {
    await db.reminders.add({
      id: uuid(), title, body: "", kind,
      scheduleJson: JSON.stringify({ kind: weekdays.length === 7 ? "daily" : "weekdays", timeMinutes, ...(weekdays.length === 7 ? {} : { days: weekdays }) } as ReminderSchedule),
      enabled: true, createdAt: Date.now(),
    });
    await armReminders();
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Reminders" onBack={() => navigate("/more")} />
      <div className="neo-content">
        {permission === "denied" && (
          <Callout kind="warning">
            Notifications are blocked in this browser. Allow them in the browser's site settings to receive reminders.
            <Button variant="tonal" label="Allow notifications" compact onClick={() => void Notification.requestPermission().then(refresh)} />
          </Callout>
        )}

        <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
          <button type="button" className="neo-chip" onClick={() => quickAdd("Journal 21:30", "journal", 21 * 60 + 30, [1, 2, 3, 4, 5, 6, 7])}>+ Journal 21:30</button>
          <button type="button" className="neo-chip" onClick={() => quickAdd("Sunday review 20:00", "review", 20 * 60, [7])}>+ Sunday review 20:00</button>
        </div>

        {reminders.length === 0 ? (
          <Callout kind="neutral">No reminders yet — add one with + New reminder.</Callout>
        ) : (
          <div className="neo-card" style={{ padding: 0 }}>
            {reminders.map((r) => {
              let sched: ReminderSchedule | null = null;
              try { sched = JSON.parse(r.scheduleJson) as ReminderSchedule; } catch { /* ignore */ }
              return (
                <div key={r.id} className="neo-list-row" style={{ cursor: "default" }}>
                  <span className="neo-list-row__tile"><Icon name="bell" size={18} /></span>
                  <button type="button" className="neo-list-row__body" style={{ background: "none", border: 0, textAlign: "start", cursor: "pointer", padding: 0, color: "inherit" }}
                    onClick={() => {
                      const s = sched ?? { kind: "daily" as const, timeMinutes: 540 };
                      setDraft({
                        id: r.id, title: r.title, body: r.body, kind: r.kind,
                        recurring: s.kind !== "once",
                        timeMinutes: s.kind === "once" ? 540 : s.timeMinutes,
                        weekdays: s.kind === "weekdays" ? [...s.days] : [1, 2, 3, 4, 5, 6, 7],
                        onceAt: s.kind === "once" ? new Date(s.atEpochMs).toISOString().slice(0, 16) : "",
                      });
                    }}>
                    <span className="neo-list-row__title" style={{ display: "block" }}>{r.title}</span>
                    <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                      {sched ? describeReminder(sched, r.kind) : ""}
                    </span>
                  </button>
                  <button
                    type="button" role="switch" aria-checked={r.enabled} aria-label={`Toggle ${r.title}`}
                    className={`neo-switch ${r.enabled ? "neo-switch--on" : ""}`}
                    onClick={async () => {
                      await db.reminders.update(r.id, { enabled: !r.enabled });
                      await armReminders();
                      refresh();
                    }}
                  >
                    <span className="neo-switch__thumb" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <Callout kind="info">
          Browser notifications are best-effort while the browser is alive — they are not exact alarms. If reminders
          don't arrive, check the browser's notification and battery settings.
        </Callout>
      </div>

      <Fab icon="plus" label="New reminder" onClick={() => setDraft(blankDraft())} />

      <Sheet open={draft !== null} title={draft?.id ? "Edit reminder" : "New reminder"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <input className="neo-field__input" placeholder="Title" aria-label="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <input className="neo-field__input" placeholder="Message (optional)" aria-label="Message" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            <div>
              <span className="neo-field__label">Kind</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                {KINDS.map((k) => (
                  <button key={k} type="button" className={`neo-chip ${draft.kind === k ? "neo-chip--selected" : ""}`} aria-pressed={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}>
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="neo-field__label">When</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", marginTop: "var(--sp-xs)" }}>
                <button type="button" className={`neo-chip ${draft.recurring ? "neo-chip--selected" : ""}`} aria-pressed={draft.recurring} onClick={() => setDraft({ ...draft, recurring: true })}>Recurring</button>
                <button type="button" className={`neo-chip ${!draft.recurring ? "neo-chip--selected" : ""}`} aria-pressed={!draft.recurring} onClick={() => setDraft({ ...draft, recurring: false })}>Once</button>
              </div>
            </div>
            {draft.recurring ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
                  <label style={{ display: "grid", gap: 4 }}>
                    <span className="neo-field__label">HH</span>
                    <input className="neo-field__input" type="number" min={0} max={23} value={Math.floor(draft.timeMinutes / 60)}
                      onChange={(e) => setDraft({ ...draft, timeMinutes: (Number(e.target.value) || 0) * 60 + (draft.timeMinutes % 60) })} />
                  </label>
                  <label style={{ display: "grid", gap: 4 }}>
                    <span className="neo-field__label">MM</span>
                    <input className="neo-field__input" type="number" min={0} max={59} value={draft.timeMinutes % 60}
                      onChange={(e) => setDraft({ ...draft, timeMinutes: Math.floor(draft.timeMinutes / 60) * 60 + (Number(e.target.value) || 0) })} />
                  </label>
                </div>
                <div style={{ display: "flex", gap: "var(--sp-s)" }}>
                  {[1, 2, 3, 4, 5, 6, 7].map((d, i) => (
                    <button key={d} type="button"
                      className={`weekday-circle ${draft.weekdays.includes(d) ? "weekday-circle--on" : ""}`}
                      aria-pressed={draft.weekdays.includes(d)} aria-label={`Weekday ${d}`}
                      onClick={() => setDraft({
                        ...draft,
                        weekdays: draft.weekdays.includes(d) ? draft.weekdays.filter((x) => x !== d) : [...draft.weekdays, d],
                      })}>
                      {WD[i]}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <input className="neo-field__input" type="datetime-local" aria-label="Date and time" value={draft.onceAt} onChange={(e) => setDraft({ ...draft, onceAt: e.target.value })} />
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <Button variant="secondary" label="Cancel" onClick={() => setDraft(null)} />
              <Button label="Save" disabled={!draft.title.trim()} onClick={() => persist(draft)} />
            </div>
            {draft.id && (
              <Button variant="danger" label="Delete reminder" fullWidth onClick={async () => {
                await db.reminders.delete(draft.id!);
                setDraft(null);
                await armReminders();
                refresh();
              }} />
            )}
          </>
        )}
      </Sheet>
    </div>
  );
}
