import { useMemo, useState, type JSX } from "react";
import { ExternalLink, FlaskConical, Plus } from "lucide-react";
import type { TrackerEntry } from "../../db/db.js";
import { uuid } from "../../db/db.js";
import { PORTSWIGGER_TOPICS, type PortSwiggerTopic } from "../../data/tracker-templates.js";
import { Button } from "../../ui/button.js";
import { Card, CardContent } from "../../ui/card.js";
import { Field, Input, Select, Textarea } from "../../ui/input.js";
import { Progress, Page, PageHeader, Callout } from "../../ui/misc.js";
import { Sheet } from "../../ui/sheet.js";
import { localIsoDate } from "./common.js";
import type { TemplateDetailProps } from "./template-detail.js";

const AREAS = ["All areas", "Server-side", "Client-side", "Advanced", "Essential skills"] as const;
const LEVELS = ["Apprentice", "Practitioner", "Expert"] as const;

export function PortSwiggerDetail({ tracker, entries, config, onSave }: TemplateDetailProps): JSX.Element {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<(typeof AREAS)[number]>("All areas");
  const [selected, setSelected] = useState<PortSwiggerTopic | null>(null);
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("Apprentice");
  const [labTitle, setLabTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const topics = (Array.isArray(config.topics) ? config.topics : PORTSWIGGER_TOPICS) as PortSwiggerTopic[];
  const counts = useMemo(() => {
    const byTopic = new Map<string, number>();
    for (const entry of entries) {
      if (entry.deletedAt || !entry.dataJson) continue;
      try {
        const data = JSON.parse(entry.dataJson) as { kind?: string; topicId?: string; delta?: number };
        if (data.kind === "topic-lab" && data.topicId && typeof data.delta === "number") {
          byTopic.set(data.topicId, Math.max(0, (byTopic.get(data.topicId) ?? 0) + data.delta));
        }
      } catch { /* Ignore malformed historical metadata while preserving its row. */ }
    }
    return byTopic;
  }, [entries]);
  const visible = topics.filter((topic) => (area === "All areas" || topic.area === area) && topic.name.toLowerCase().includes(query.trim().toLowerCase()));
  const completed = topics.reduce((sum, topic) => sum + Math.min(topic.labs, counts.get(topic.id) ?? 0), 0);
  const total = Number(config.totalLabs) || topics.reduce((sum, topic) => sum + topic.labs, 0);

  async function saveLab() {
    if (!selected || saving || (counts.get(selected.id) ?? 0) >= selected.labs) return;
    setSaving(true);
    setError("");
    const now = Date.now();
    const entry: TrackerEntry = {
      id: uuid(), trackerId: tracker.id, date: localIsoDate(), value: "1",
      note: [labTitle.trim(), notes.trim()].filter(Boolean).join(" — ") || undefined,
      dataJson: JSON.stringify({ kind: "topic-lab", topicId: selected.id, topicName: selected.name, level, labTitle: labTitle.trim() || undefined, delta: 1 }),
      createdAt: now, updatedAt: now,
    };
    try {
      await onSave(entry);
      setSelected(null);
      setLabTitle("");
      setNotes("");
      setLevel("Apprentice");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this lab.");
    } finally {
      setSaving(false);
    }
  }

  const baseline = config.learningPathBaseline as { completed?: number; total?: number } | undefined;
  return (
    <Page>
      <PageHeader title={tracker.name} description="Log each completed lab under its topic. Learning-path exercise totals stay separate from the topic lab count." />
      <div className="space-y-4">
        <Card className="border-primary/25">
          <CardContent className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Topic lab progress</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{completed} <span className="text-base font-medium text-muted-foreground">/ {total} labs logged</span></p>
              <Progress value={total ? completed / total : 0} className="mt-3" label="PortSwigger topic labs" />
            </div>
            {baseline && <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm sm:max-w-56">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plan baseline</p>
              <p className="mt-1 font-semibold tabular-nums">{baseline.completed ?? 0} / {baseline.total ?? 0} exercises</p>
              <p className="mt-1 text-xs text-muted-foreground">Separate measure; not added to the {total} topic labs.</p>
            </div>}
          </CardContent>
        </Card>
        <Callout tone="info" icon={FlaskConical}>
          Catalog snapshot: {topics.length} topics. Lab totals are from PortSwigger’s official topic catalog; check the source if it changes.
          <a className="ml-1 inline-flex min-h-10 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline" href="https://portswigger.net/web-security/learning-paths" target="_blank" rel="noreferrer">Learning paths <ExternalLink className="size-3.5" /></a>
          <span aria-hidden="true">·</span>
          <a className="inline-flex min-h-10 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline" href={String(config.source ?? "https://portswigger.net/web-security/all-topics")} target="_blank" rel="noreferrer">All topics and labs <ExternalLink className="size-3.5" /></a>
        </Callout>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input type="search" aria-label="Search PortSwigger topics" placeholder="Search topics…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select aria-label="Filter by topic area" value={area} onChange={(event) => setArea(event.target.value as (typeof AREAS)[number])}>
            {AREAS.map((option) => <option key={option}>{option}</option>)}
          </Select>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((topic) => {
            const done = Math.min(topic.labs, counts.get(topic.id) ?? 0);
            return <Card key={topic.id}>
              <CardContent className="grid gap-3 p-4">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{topic.area}</p>
                    <h2 className="mt-1 break-words font-semibold leading-5">{topic.name}</h2>
                  </div>
                  <span className="shrink-0 rounded-md border border-border px-2 py-1 font-mono text-xs tabular-nums">{done}/{topic.labs}</span>
                </div>
                <Progress value={topic.labs ? done / topic.labs : 0} label={`${topic.name} labs`} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground" href={topic.url} target="_blank" rel="noreferrer">Study topic <ExternalLink className="size-3.5" /></a>
                  <Button size="sm" disabled={done >= topic.labs} onClick={() => { setSelected(topic); setError(""); }}><Plus className="size-4" /> Log lab</Button>
                </div>
              </CardContent>
            </Card>;
          })}
        </div>
      </div>
      <Sheet open={selected !== null} title={selected ? `Log ${selected.name} lab` : "Log lab"} onClose={() => setSelected(null)}>
        {selected && <>
          <Field label="Difficulty"><Select value={level} onChange={(event) => setLevel(event.target.value as (typeof LEVELS)[number])}>{LEVELS.map((item) => <option key={item}>{item}</option>)}</Select></Field>
          <Field label="Lab title (optional)"><Input value={labTitle} onChange={(event) => setLabTitle(event.target.value)} placeholder="Name the lab you completed" /></Field>
          <Field label="Notes (optional)"><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Key technique or takeaway" /></Field>
          {error && <Callout tone="destructive">{error}</Callout>}
          <Button className="w-full" disabled={saving} onClick={saveLab}>{saving ? "Saving…" : "Save completed lab"}</Button>
        </>}
      </Sheet>
    </Page>
  );
}
