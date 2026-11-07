/** S24 — AI import prompts: 5 tabs, copy with confirmation, expandable viewer. */

import { useState, type JSX } from "react";
import { Check, Copy, Zap } from "lucide-react";
import { Page, PageHeader } from "../ui/misc.js";
import { Callout } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Tabs } from "../ui/tabs.js";
import { cn } from "../lib/utils.js";

const PROMPTS: { tab: string; text: string }[] = [
  {
    tab: "Full plan",
    text: `You are helping me build a personal plan for Ne0, my offline personal operating system.
Return ONLY valid JSON matching this shape (no markdown, no commentary):
{
  "plans": [{ "id": "string", "name": "string", "mission": "string", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "status": "active|upcoming|completed|archived", "locked": false }],
  "planLabs": [{ "id": "string", "planId": "string", "title": "string", "done": false, "orderIndex": 0 }],
  "planMilestones": [{ "id": "string", "planId": "string", "title": "string", "date": "YYYY-MM-DD", "done": false, "orderIndex": 0 }],
  "planTopics": [{ "id": "string", "planId": "string", "title": "string", "orderIndex": 0, "current": false }],
  "goals": [], "keyResults": [], "habits": [], "tasks": [], "planBlocks": []
}
Rules: ids are unique slugs; planId references must resolve; dates are ISO; status is one of the listed values; orderIndex starts at 0 and increments.
My plan: [DESCRIBE YOUR PLAN HERE]`,
  },
  {
    tab: "Goals",
    text: `Return ONLY valid JSON (no markdown):
{ "goals": [{ "id": "string", "title": "string", "description": "string", "groupKey": "career|health|personal", "status": "active", "progressMode": "manual|keyResults", "manualProgress": 0, "targetDate": "YYYY-MM-DD" }], "keyResults": [{ "id": "string", "goalId": "string", "title": "string", "unit": "string", "currentValue": 0, "targetValue": 10, "done": false }] }
Rules: key results only for goals with progressMode "keyResults"; unit is a short word like "books" or "kg".
My goals: [DESCRIBE YOUR GOALS HERE]`,
  },
  {
    tab: "Tasks",
    text: `Return ONLY valid JSON (no markdown):
{ "tasks": [{ "id": "string", "planId": null, "title": "string", "date": "YYYY-MM-DD", "done": false, "recurrenceJson": "" }] }
Rules: recurrenceJson is "" | "daily" | '{"weekdays":[1..7]}' | '{"everyN":n,"anchor":"YYYY-MM-DD"}' (1=Monday..7=Sunday).
My tasks: [LIST OR DESCRIBE YOUR TASKS HERE]`,
  },
  {
    tab: "Habits",
    text: `Return ONLY valid JSON (no markdown):
{ "habits": [{ "id": "string", "name": "string", "description": "string", "colorKey": "slate|green|blue|purple|amber|pink|orange", "scheduleJson": "daily", "allowMinimal": false, "paused": false, "orderIndex": 0 }] }
Rules: scheduleJson is "daily" | '{"weekdays":[1..7]}' | '{"everyN":n,"anchor":"YYYY-MM-DD"}'; allowMinimal=true when a shorter minimum session still counts.
My habits: [DESCRIBE YOUR ROUTINES HERE]`,
  },
  {
    tab: "Schedule",
    text: `Return ONLY valid JSON (no markdown):
{ "planBlocks": [{ "id": "string", "planId": "string", "kind": "block", "date": null, "title": "string", "startMinutes": 540, "durationMinutes": 60, "done": false, "minimal": false }] }
Rules: date null = template block that repeats every day; a "YYYY-MM-DD" string pins it to one day; startMinutes is minutes from midnight (09:00 = 540).
My typical day: [DESCRIBE YOUR DAILY SCHEDULE HERE]`,
  },
];

export default function Prompts(): JSX.Element {
  const [tab, setTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const prompt = PROMPTS[tab]!;

  async function copy() {
    await navigator.clipboard.writeText(prompt.text);
    navigator.vibrate?.(30);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Page>
      <PageHeader title="AI import prompts" description="Paste into any AI chat, fill the bracketed part, import the JSON it returns." />

      <Callout tone="primary" icon={Zap} className="mb-4">
        The prompts return exactly the shape the importer accepts — no manual mapping needed.
      </Callout>

      <Tabs tabs={PROMPTS.map((p) => p.tab)} value={prompt.tab} onChange={(t) => setTab(PROMPTS.findIndex((p) => p.tab === t))} className="mb-4" />

      <pre
        className={cn(
          "overflow-hidden whitespace-pre-wrap rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed",
          !expanded && "max-h-80 [mask-image:linear-gradient(to_bottom,black_75%,transparent)]",
        )}
      >
        {prompt.text}
      </pre>

      <div className="mt-4 flex gap-2">
        <Button className="flex-1" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? "Copied ✓" : "Copy prompt"}
        </Button>
        <Button variant="secondary" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Collapse" : "Expand"}
        </Button>
      </div>
    </Page>
  );
}
