/** S22 — Reminders: permission flow, quick-adds, editor, SW notifications. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { describeReminder, type ReminderSchedule } from "@ne0/domain";
import { Bell, Plus, Trash2 } from "lucide-react";
import { db, uuid, type Reminder } from "../db/db.js";
import { armReminders } from "../data/notifications.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Sheet } from "../ui/sheet.js";
import { Switch } from "../ui/switch.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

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
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [permission, setPermission] = useState<string>("default");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setReminders((await db.reminders.orderBy("createdAt").toArray()).reverse());
      if (typeof Notification !== "undefined") setPermission(Notification.permission);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load reminders from this device.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useSyncRefresh(refresh);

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
      scheduleJson: JSON.stringify(weekdays.length === 7 ? { kind: "daily", timeMinutes } : { kind: "weekdays", days: weekdays, timeMinutes }),
      enabled: true, createdAt: Date.now(),
    });
    await armReminders();
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Reminders"
        description="Best-effort browser notifications while the browser is alive."
        actions={<Button onClick={() => setDraft(blankDraft())}><Plus /> New reminder</Button>}
      />

      <div className="space-y-4">
        {loadError && (
          <Callout tone="destructive">
            Reminders could not be loaded: {loadError}
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => void refresh()}>Retry</Button>
          </Callout>
        )}
        {permission === "denied" && (
          <Callout tone="warning">
            Notifications are blocked in this browser. Allow them in the browser's site settings to receive reminders.
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => void Notification.requestPermission().then(refresh)}>Allow notifications</Button>
          </Callout>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => quickAdd("Journal 21:30", "journal", 21 * 60 + 30, [1, 2, 3, 4, 5, 6, 7])}>+ Journal 21:30</Button>
          <Button variant="outline" size="sm" onClick={() => quickAdd("Sunday review 20:00", "review", 20 * 60, [7])}>+ Sunday review 20:00</Button>
        </div>

        {!loadError && reminders.length === 0 ? (
          <EmptyState icon={Bell} title="No reminders yet" description="Add one with + New reminder, or use a quick-add preset." />
        ) : !loadError && (
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {reminders.map((r) => {
                  let sched: ReminderSchedule | null = null;
                  try { sched = JSON.parse(r.scheduleJson) as ReminderSchedule; } catch { /* ignore */ }
                  return (
                    <div key={r.id} className="flex items-center gap-3 px-2 py-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                        <Bell className="size-4" />
                      </span>
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => {
                          const s = sched ?? { kind: "daily" as const, timeMinutes: 540 };
                          setDraft({
                            id: r.id, title: r.title, body: r.body, kind: r.kind,
                            recurring: s.kind !== "once",
                            timeMinutes: s.kind === "once" ? 540 : s.timeMinutes,
                            weekdays: s.kind === "weekdays" ? [...s.days] : [1, 2, 3, 4, 5, 6, 7],
                            onceAt: s.kind === "once" ? new Date(s.atEpochMs).toISOString().slice(0, 16) : "",
                          });
                        }}
                      >
                        <p className="break-words text-sm font-medium leading-5">{r.title}</p>
                        <p className="break-words font-mono text-xs leading-4 text-muted-foreground">{sched ? describeReminder(sched, r.kind) : ""}</p>
                      </button>
                      <Switch
                        checked={r.enabled}
                        aria-label={`Toggle ${r.title}`}
                        onCheckedChange={async (v) => {
                          await db.reminders.update(r.id, { enabled: v });
                          await armReminders();
                          refresh();
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Callout tone="info">
          Browser notifications are not exact alarms. If reminders don't arrive, check the browser's notification and battery settings.
        </Callout>
      </div>

      <Sheet open={draft !== null} title={draft?.id ? "Edit reminder" : "New reminder"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Field label="Title"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Message (optional)"><Input value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></Field>
            <Field label="Kind">
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button key={k} type="button" aria-pressed={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}
                    className={cn("min-h-11 rounded-full border px-4 text-sm font-medium", draft.kind === k ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>
                    {k}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="When">
              <div className="flex gap-1.5">
                <button type="button" aria-pressed={draft.recurring} onClick={() => setDraft({ ...draft, recurring: true })}
                  className={cn("min-h-11 rounded-full border px-4 text-sm font-medium", draft.recurring ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>Recurring</button>
                <button type="button" aria-pressed={!draft.recurring} onClick={() => setDraft({ ...draft, recurring: false })}
                  className={cn("min-h-11 rounded-full border px-4 text-sm font-medium", !draft.recurring ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>Once</button>
              </div>
            </Field>
            {draft.recurring ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="HH">
                    <Input type="number" min={0} max={23} value={Math.floor(draft.timeMinutes / 60)} onChange={(e) => setDraft({ ...draft, timeMinutes: (Number(e.target.value) || 0) * 60 + (draft.timeMinutes % 60) })} />
                  </Field>
                  <Field label="MM">
                    <Input type="number" min={0} max={59} value={draft.timeMinutes % 60} onChange={(e) => setDraft({ ...draft, timeMinutes: Math.floor(draft.timeMinutes / 60) * 60 + (Number(e.target.value) || 0) })} />
                  </Field>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {[1, 2, 3, 4, 5, 6, 7].map((day, i) => {
                    const on = draft.weekdays.includes(day);
                    return (
                      <button key={day} type="button" aria-pressed={on} aria-label={`Weekday ${day}`}
                        onClick={() => setDraft({ ...draft, weekdays: on ? draft.weekdays.filter((x) => x !== day) : [...draft.weekdays, day] })}
                        className={cn("flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-0 text-[11px] font-bold sm:text-xs", on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground")}>
                        {WD[i]}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <Field label="Date and time"><Input type="datetime-local" value={draft.onceAt} onChange={(e) => setDraft({ ...draft, onceAt: e.target.value })} /></Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button disabled={!draft.title.trim()} onClick={() => persist(draft)}>Save</Button>
            </div>
            {draft.id && (
              <Button variant="destructive" className="w-full" onClick={async () => {
                await db.reminders.delete(draft.id!);
                setDraft(null);
                await armReminders();
                refresh();
              }}>
                <Trash2 className="size-4" /> Delete reminder
              </Button>
            )}
            <Badge variant="outline" className="justify-center">Fires via service worker when possible</Badge>
          </>
        )}
      </Sheet>
    </Page>
  );
}
