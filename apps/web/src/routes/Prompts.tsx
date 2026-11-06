/**
 * S24 — AI import prompts. Info callout with Bolt; 5 scrollable tabs (Full
 * plan / Goals / Tasks / Habits / Schedule); copy button → «Copied ✓» for 2s
 * + haptic; selectable mono viewer with expand/collapse.
 */

import { useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Callout, Icon, TopBar } from "@ne0/neo-ui";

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
  const navigate = useNavigate();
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
    <div className="neo-screen">
      <TopBar variant="sub" title="AI import prompts" onBack={() => navigate("/more")} />
      <div className="neo-content">
        <Callout kind="info">
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Icon name="bolt" size={16} />
            Paste a prompt into any AI chat, fill the bracketed part, and import the JSON it returns from the Import screen.
          </span>
        </Callout>

        <div role="tablist" style={{ display: "flex", gap: "var(--sp-s)", overflowX: "auto", paddingBottom: 4 }}>
          {PROMPTS.map((p, i) => (
            <button
              key={p.tab}
              role="tab"
              aria-selected={i === tab}
              type="button"
              className={`neo-chip ${i === tab ? "neo-chip--selected" : ""}`}
              onClick={() => setTab(i)}
            >
              {p.tab}
            </button>
          ))}
        </div>

        <div style={{ position: "relative" }}>
          <pre
            style={{
              margin: 0, background: "var(--surface-alt)", borderRadius: "var(--radius-md)", padding: 16,
              fontFamily: "var(--font-mono)", fontSize: 13, lineHeight: "20px", whiteSpace: "pre-wrap",
              maxHeight: expanded ? "none" : 360, overflow: "hidden", userSelect: "text",
              maskImage: expanded ? undefined : "linear-gradient(to bottom, black 80%, transparent)",
              WebkitMaskImage: expanded ? undefined : "linear-gradient(to bottom, black 80%, transparent)",
            }}
          >
            {prompt.text}
          </pre>
        </div>

        <div style={{ display: "flex", gap: "var(--sp-m)" }}>
          <button type="button" className="neo-btn neo-btn--primary" style={{ flex: 1 }} onClick={copy} aria-label="Copy prompt">
            <Icon name={copied ? "check" : "download"} size={18} /> {copied ? "Copied ✓" : "Copy"}
          </button>
          <button type="button" className="neo-btn neo-btn--secondary" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Collapse" : "Expand"}
          </button>
        </div>
      </div>
    </div>
  );
}
