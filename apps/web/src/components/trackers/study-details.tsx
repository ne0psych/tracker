import { useMemo, useState, type JSX } from "react";
import { Bug, Clock3, GraduationCap, Plus, ShieldCheck } from "lucide-react";
import type { TrackerEntry } from "../../db/db.js";
import { uuid } from "../../db/db.js";
import { Button } from "../../ui/button.js";
import { Card, CardContent } from "../../ui/card.js";
import { Field, Input, Select, Textarea } from "../../ui/input.js";
import { Callout, Page, PageHeader, Progress, StatCard } from "../../ui/misc.js";
import { localIsoDate, weekStart } from "./common.js";
import { entriesOfKind, numberField, textField } from "./common.js";
import type { TemplateDetailProps } from "./template-detail.js";

export function BrowserInternalsDetail({ tracker, entries, config, onSave }: TemplateDetailProps): JSX.Element {
  const areas = Array.isArray(config.areas) ? config.areas.filter((area): area is string => typeof area === "string") : [];
  const sessions = useMemo(() => entriesOfKind(entries, "browser-study"), [entries]);
  const [area, setArea] = useState(areas[0] ?? "Browser fundamentals and architecture");
  const [minutes, setMinutes] = useState("60");
  const [days, setDays] = useState("1");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dayTarget = numberField(config.curriculumDays, 50);
  const calendarDays = numberField(config.sprintCalendarDays, 30);
  const minutesTotal = sessions.reduce((sum, item) => sum + numberField(item.data.minutes), 0);
  const daysCovered = Math.min(dayTarget, sessions.reduce((sum, item) => sum + numberField(item.data.curriculumDays), 0));
  const areaMinutes = new Map<string, number>();
  for (const session of sessions) {
    const key = textField(session.data.area);
    areaMinutes.set(key, (areaMinutes.get(key) ?? 0) + numberField(session.data.minutes));
  }

  async function saveSession() {
    const minutesValue = Number(minutes);
    const dayValue = Number(days);
    if (saving || !Number.isFinite(minutesValue) || minutesValue < 1 || !Number.isFinite(dayValue) || dayValue < 0 || dayValue > dayTarget) return;
    setSaving(true); setError("");
    const now = Date.now();
    const record: TrackerEntry = {
      id: uuid(), trackerId: tracker.id, date: localIsoDate(), value: String(minutesValue), note: notes.trim() || undefined,
      dataJson: JSON.stringify({ kind: "browser-study", area, minutes: minutesValue, curriculumDays: dayValue, notes: notes.trim() || undefined }),
      createdAt: now, updatedAt: now,
    };
    try { await onSave(record); setNotes(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this study session."); }
    finally { setSaving(false); }
  }

  return (
    <Page>
      <PageHeader title={tracker.name} description={`Preserve all ${dayTarget} curriculum days across a ${calendarDays}-day calendar sprint.`} />
      <div className="space-y-4">
        <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
          <StatCard label="Curriculum days" value={`${daysCovered}/${dayTarget}`} />
          <StatCard label="Study time" value={`${(minutesTotal / 60).toFixed(1)}h`} />
          <StatCard label="Sessions" value={String(sessions.length)} className="col-span-2 sm:col-span-1" />
        </div>
        <Card className="border-primary/25">
          <CardContent className="grid gap-3 p-4">
            <div className="flex items-center gap-2"><GraduationCap className="size-4 text-primary" /><h2 className="font-semibold">Log a study session</h2></div>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Coverage area"><Select value={area} onChange={(event) => setArea(event.target.value)}>{areas.map((item) => <option key={item}>{item}</option>)}</Select></Field>
              <Field label="Minutes studied"><Input type="number" min={1} max={1440} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></Field>
              <Field label="Curriculum days covered"><Input type="number" min={0} max={dayTarget} value={days} onChange={(event) => setDays(event.target.value)} /><span className="text-xs text-muted-foreground">Use 0 for reading or review that does not complete a new curriculum day.</span></Field>
              <Field label="Notes"><Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Topic, experiment, source, or next step" /></Field>
            </div>
            {error && <Callout tone="destructive">{error}</Callout>}
            <Button className="w-full sm:w-fit" disabled={saving || Number(minutes) < 1} onClick={saveSession}><Plus className="size-4" /> {saving ? "Saving…" : "Save session"}</Button>
          </CardContent>
        </Card>
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">CURRICULUM COVERAGE</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {areas.map((item) => {
              const covered = areaMinutes.get(item) ?? 0;
              return <Card key={item}><CardContent className="grid min-w-0 gap-2 p-3">
                <div className="flex min-w-0 items-start justify-between gap-2"><span className="min-w-0 break-words text-sm font-medium">{item}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{covered} min</span></div>
                <Progress value={minutesTotal ? covered / minutesTotal : 0} label={`${item} study share`} />
              </CardContent></Card>;
            })}
          </div>
        </section>
        <SessionHistory entries={sessions.map(({ entry, data }) => ({ entry, title: textField(data.area), detail: `${numberField(data.minutes)} min · ${numberField(data.curriculumDays)} curriculum days`, note: textField(data.notes) }))} empty="Study sessions will appear here." />
      </div>
    </Page>
  );
}

export function HuntDetail({ tracker, entries, config, onSave }: TemplateDetailProps): JSX.Element {
  const sessions = useMemo(() => entriesOfKind(entries, "hunt-session"), [entries]);
  const [minutes, setMinutes] = useState(String(numberField(config.dailyTargetMinutes, 60)));
  const [target, setTarget] = useState("");
  const [surface, setSurface] = useState("");
  const [reproduced, setReproduced] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [reward, setReward] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const weekMinutes = sessions.filter(({ entry }) => entry.date >= weekStart()).reduce((sum, item) => sum + numberField(item.data.minutes), 0);
  const totalMinutes = sessions.reduce((sum, item) => sum + numberField(item.data.minutes), 0);
  const repros = sessions.filter(({ data }) => data.reproduced === true).length;
  const reports = sessions.filter(({ data }) => data.reportSubmitted === true).length;
  const acceptedCount = sessions.filter(({ data }) => data.accepted === true).length;
  const rewardByCurrency = new Map<string, number>();
  for (const session of sessions) {
    if (typeof session.data.reward !== "number") continue;
    const code = textField(session.data.currency, "USD");
    rewardByCurrency.set(code, (rewardByCurrency.get(code) ?? 0) + session.data.reward);
  }
  const weeklyTarget = numberField(config.weeklyTargetMinutes, 420);

  async function saveSession() {
    const minuteValue = Number(minutes);
    const rewardValue = Number(reward);
    if (saving || !Number.isFinite(minuteValue) || minuteValue < 1 || (reward && (!Number.isFinite(rewardValue) || rewardValue < 0))) return;
    setSaving(true); setError("");
    const now = Date.now();
    const data = {
      kind: "hunt-session", minutes: minuteValue, target: target.trim() || undefined, attackSurface: surface.trim() || undefined,
      reproduced, reportSubmitted, accepted, reward: reward ? rewardValue : undefined, currency,
      notes: notes.trim() || undefined,
    };
    const record: TrackerEntry = {
      id: uuid(), trackerId: tracker.id, date: localIsoDate(), value: String(minuteValue), note: notes.trim() || undefined,
      dataJson: JSON.stringify(data), createdAt: now, updatedAt: now,
    };
    try {
      await onSave(record);
      setTarget(""); setSurface(""); setReproduced(false); setReportSubmitted(false); setAccepted(false); setReward(""); setNotes("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this research session."); }
    finally { setSaving(false); }
  }

  return (
    <Page>
      <PageHeader title={tracker.name} description="Record focused research time, validation, reports, responses, and rewards." />
      <div className="space-y-4">
        <Card className="border-primary/25"><CardContent className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">This week</p><p className="mt-1 text-2xl font-bold tabular-nums">{weekMinutes}<span className="ml-1 text-base font-medium text-muted-foreground">/ {weeklyTarget} min</span></p><Progress className="mt-3" value={weekMinutes / weeklyTarget} label="Weekly bug hunting time" /></div>
          <p className="text-sm text-muted-foreground">Daily target: {numberField(config.dailyTargetMinutes, 60)} min</p>
        </CardContent></Card>
        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total time" value={`${(totalMinutes / 60).toFixed(1)}h`} />
          <StatCard label="Reproduced" value={String(repros)} />
          <StatCard label="Reports sent" value={String(reports)} />
          <StatCard label="Accepted" value={String(acceptedCount)} />
        </div>
        <Card><CardContent className="grid gap-3 p-4">
          <div className="flex items-center gap-2"><Bug className="size-4 text-primary" /><h2 className="font-semibold">Log research</h2></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Minutes focused"><Input type="number" min={1} max={1440} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></Field>
            <Field label="Target or program"><Input value={target} onChange={(event) => setTarget(event.target.value)} placeholder="Authorized target or program" /></Field>
            <Field label="Attack surface"><Input value={surface} onChange={(event) => setSurface(event.target.value)} placeholder="API, auth, upload, web socket…" /></Field>
            <Field label="Notes"><Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What you tested and the next step" /></Field>
            <div className="grid gap-2 sm:col-span-2 sm:grid-cols-3">
              <Toggle label="Reproduced a vulnerability" checked={reproduced} onChange={setReproduced} />
              <Toggle label="Submitted a report" checked={reportSubmitted} onChange={setReportSubmitted} />
              <Toggle label="Accepted finding" checked={accepted} onChange={setAccepted} />
            </div>
            <Field label="Reward (optional)"><Input type="number" min={0} step="0.01" value={reward} onChange={(event) => setReward(event.target.value)} placeholder="0" /></Field>
            <Field label="Currency"><Select value={currency} onChange={(event) => setCurrency(event.target.value)}><option>USD</option><option>INR</option><option>EUR</option><option>GBP</option></Select></Field>
          </div>
          {error && <Callout tone="destructive">{error}</Callout>}
          <Button className="w-full sm:w-fit" disabled={saving || Number(minutes) < 1} onClick={saveSession}><Plus className="size-4" /> {saving ? "Saving…" : "Save research session"}</Button>
        </CardContent></Card>
        <Callout tone="info" icon={ShieldCheck}>Use this for programs and targets you are authorized to assess. Store sensitive proof or credentials in the dedicated local vault, not in shared notes.</Callout>
        {rewardByCurrency.size > 0 && <Card><CardContent className="grid gap-1 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rewards by currency</p><p className="break-words font-mono text-xl font-bold tabular-nums">{[...rewardByCurrency].map(([code, amount]) => {
          try { return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(amount); }
          catch { return `${code} ${amount.toFixed(2)}`; }
        }).join(" · ")}</p></CardContent></Card>}
        <SessionHistory entries={sessions.map(({ entry, data }) => ({
          entry,
          title: textField(data.target, "Research session"),
          detail: `${numberField(data.minutes)} min${data.attackSurface ? ` · ${textField(data.attackSurface)}` : ""}${data.reportSubmitted ? " · report sent" : ""}${data.accepted ? " · accepted" : ""}`,
          note: textField(data.notes),
        }))} empty="Research sessions will appear here." />
      </div>
    </Page>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }): JSX.Element {
  return <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    <span>{label}</span>
  </label>;
}

function SessionHistory({ entries, empty }: { entries: { entry: TrackerEntry; title: string; detail: string; note: string }[]; empty: string }): JSX.Element {
  const recent = [...entries].sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.entry.createdAt - a.entry.createdAt).slice(0, 8);
  return <section><h2 className="mb-2 text-sm font-semibold text-muted-foreground">RECENT SESSIONS</h2><Card><CardContent className="divide-y divide-border p-2">
    {recent.length === 0 ? <p className="p-3 text-sm text-muted-foreground">{empty}</p> : recent.map(({ entry, title, detail, note }) => <div key={entry.id} className="grid min-w-0 gap-1 px-2 py-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2"><span className="min-w-0 break-words text-sm font-medium">{title}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{entry.date}</span></div>
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="size-3.5" /> {detail}</p>
      {note && <p className="break-words text-sm text-muted-foreground">{note}</p>}
    </div>)}
  </CardContent></Card></section>;
}
