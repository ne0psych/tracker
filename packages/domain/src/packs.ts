/**
 * AI import-pack normalizer (guide §5 S23/S24, seed ai-prompts.seed.json).
 *
 * The Android AI prompts return "packs": a JSON object with `packType`
 * ("plan" | "goals" | "tasks" | "habits" | "blocks"), `schemaVersion: 1`
 * and pack-specific entity lists (planEntries, dayTemplates, tracks, …).
 * This module translates pack rows into the web schema — pure functions,
 * no storage. Stable snake_case ids are preserved so re-importing the same
 * pack updates in place instead of duplicating (guide §6.4 / seed rules).
 */

import {
  normalizeSeverity,
  normalizeStatus,
  type NormalizedReport,
} from "./bounty.js";
import { localDateKey } from "./streak.js";

export type PackType = "plan" | "goals" | "tasks" | "habits" | "blocks" | "findings" | "trackers";

export interface PackRow {
  [k: string]: unknown;
}

export interface RawPack {
  packType: PackType;
  schemaVersion: number;
  name?: string;
  plans?: PackRow[];
  milestones?: PackRow[];
  phases?: PackRow[];
  planEntries?: PackRow[];
  dayTemplates?: PackRow[];
  templateBlocks?: PackRow[];
  habits?: PackRow[];
  goals?: PackRow[];
  keyResults?: PackRow[];
  tasks?: PackRow[];
  tracks?: PackRow[];
  trackers?: PackRow[];
  trackerEntries?: PackRow[];
  findings?: PackRow[];
}

/** Normalized rows — 1:1 with the web Dexie tables (db.ts). */
export interface NormalizedPack {
  packType: PackType;
  name: string;
  plans: {
    id: string; name: string; mission: string; startDate?: string; endDate?: string;
    status: "active" | "upcoming" | "completed" | "archived"; locked: boolean;
  }[];
  milestones: {
    id: string; planId?: string; title: string; date?: string; done: boolean; orderIndex: number;
  }[];
  phases: {
    id: string; planId: string; title: string; description?: string;
    startDate?: string; endDate?: string; trackId?: string; tag?: string; orderIndex: number;
  }[];
  planTracks: {
    id: string; planId?: string; name: string; colorKey?: string; description?: string; orderIndex: number;
  }[];
  topics: {
    id: string; planId?: string; title: string; orderIndex: number; current: boolean;
  }[];
  labs: {
    id: string; planId?: string; title: string; description?: string; kind?: string; done: boolean; orderIndex: number;
  }[];
  blocks: {
    id: string; planId?: string; title: string; startMinutes: number; durationMinutes: number;
    kind: string; scheduleJson?: string; description?: string; done: boolean; minimal: boolean;
  }[];
  habits: {
    id: string; name: string; description: string; colorKey: string;
    scheduleJson: string; allowMinimal: boolean; paused: boolean; orderIndex: number;
  }[];
  goals: {
    id: string; title: string; description: string; groupKey: "career" | "health" | "personal";
    status: "planned" | "active" | "done" | "paused" | "later" | "archived";
    progressMode: "manual" | "keyResults"; manualProgress: number; targetDate?: string; planId?: string;
  }[];
  keyResults: {
    id: string; goalId: string; title: string; unit: string;
    currentValue: number; targetValue: number; done: boolean; orderIndex: number;
  }[];
  tasks: {
    id: string; title: string; description?: string; date?: string; done: boolean;
    planId?: string; goalId?: string; groupKey?: string; priority?: number; orderIndex: number;
  }[];
  trackers: {
    id: string; name: string; type: "number" | "duration" | "rating" | "checklist" | "text";
    direction: "up" | "down" | "none"; unit: string; target?: number; templateKey?: string; configJson?: string;
    createdAt: number; updatedAt?: number;
  }[];
  trackerEntries: {
    id: string; trackerId: string; date: string; value: string; note?: string; dataJson?: string; createdAt: number; updatedAt?: number;
  }[];
  /** findings packs → bounty reports (deduped later on platform+reportRef) */
  bountyReports: NormalizedReport[];
  warnings: string[];
}

const HABIT_COLORS: Record<string, string> = {
  bscp: "blue", csapp: "purple", ai: "pink", health: "green",
  emapt: "amber", cve: "slate", alert: "orange", android: "slate",
  // web-native keys pass through
  slate: "slate", green: "green", blue: "blue", purple: "purple",
  amber: "amber", pink: "pink", orange: "orange",
};

const WEB_STATUS = new Set(["active", "upcoming", "completed", "archived"]);
const GOAL_GROUPS = new Set(["career", "health", "personal"]);

function str(row: PackRow, key: string): string | undefined {
  const v = row[key];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function num(row: PackRow, key: string, fallback: number): number {
  const v = row[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function bool(row: PackRow, key: string, fallback = false): boolean {
  const v = row[key];
  return typeof v === "boolean" ? v : fallback;
}

function jsonStr(row: PackRow, key: string): string | undefined {
  const value = str(row, key);
  if (!value) return undefined;
  try { JSON.parse(value); return value; } catch { return undefined; }
}

/** Android habit schedule JSON-string → web Schedule JSON-string. */
export function mapSchedule(raw: string | undefined): string {
  if (!raw) return "daily";
  try {
    const s = JSON.parse(raw) as { type?: string; days?: number[]; n?: number; anchor?: string };
    if (s.type === "daily") return "daily";
    if (s.type === "weekdays" && Array.isArray(s.days) && s.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) {
      return JSON.stringify({ weekdays: [...new Set(s.days)] });
    }
    if (s.type === "every_n_days" && Number.isInteger(s.n) && s.n! >= 1 && s.n! <= 400 &&
        (!s.anchor || /^\d{4}-\d{2}-\d{2}$/.test(s.anchor))) {
      return JSON.stringify({ everyN: s.n, anchor: typeof s.anchor === "string" ? s.anchor : localDateKey(new Date()) });
    }
    return JSON.stringify({ weekdays: [] });
  } catch {
    return JSON.stringify({ weekdays: [] });
  }
}

/** Extract a pack from pasted AI output: fenced ```json blocks or raw JSON. */
export function extractPack(text: string): RawPack | null {
  const candidates: string[] = [text.trim()];
  const fences = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]!.trim());
  candidates.push(...fences);
  for (const c of candidates) {
    const start = c.indexOf("{");
    const end = c.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      const parsed = JSON.parse(c.slice(start, end + 1)) as RawPack;
      const supportedTypes: PackType[] = ["plan", "goals", "tasks", "habits", "blocks", "findings", "trackers"];
      if (parsed && typeof parsed === "object" && supportedTypes.includes(parsed.packType) && parsed.schemaVersion === 1) {
        return parsed;
      }
    } catch {
      /* try next candidate */
    }
  }
  return null;
}

export function normalizePack(pack: RawPack): NormalizedPack {
  const warnings: string[] = [];
  const out: NormalizedPack = {
    packType: pack.packType,
    name: pack.name ?? `${pack.packType} pack`,
    plans: [], milestones: [], phases: [], topics: [], labs: [], blocks: [],
    planTracks: [], habits: [], goals: [], keyResults: [], tasks: [], trackers: [], trackerEntries: [], bountyReports: [], warnings,
  };

  const firstPlanId = pack.plans?.[0] ? str(pack.plans[0], "id") : undefined;

  const trackNames = new Map<string, string>();
  for (const t of pack.tracks ?? []) {
    const id = str(t, "id");
    const name = str(t, "name");
    if (!id || !name) { warnings.push("track row missing id/name — skipped."); continue; }
    trackNames.set(id, name);
    out.planTracks.push({
      id, name, planId: str(t, "planId") ?? firstPlanId, colorKey: str(t, "colorKey"),
      description: str(t, "description"), orderIndex: num(t, "orderIndex", out.planTracks.length),
    });
  }

  // plans
  for (const p of pack.plans ?? []) {
    const id = str(p, "id");
    const name = str(p, "name");
    if (!id || !name) { warnings.push("plan row missing id/name — skipped."); continue; }
    const status = str(p, "status") ?? "active";
    out.plans.push({
      id,
      name,
      mission: str(p, "mission") ?? "",
      startDate: str(p, "startDate"),
      endDate: str(p, "endDate"),
      status: (WEB_STATUS.has(status) ? status : "active") as NormalizedPack["plans"][number]["status"],
      locked: bool(p, "locked", false),
    });
  }
  const normalizedPlanId = out.plans[0]?.id ?? firstPlanId;

  // milestones (label → title; uncertain dates keep whenLabel in the title)
  for (const m of pack.milestones ?? []) {
    const id = str(m, "id");
    const label = str(m, "label") ?? str(m, "title");
    if (!id || !label) { warnings.push("milestone row missing id/label — skipped."); continue; }
    const whenLabel = str(m, "whenLabel");
    const date = str(m, "date");
    const note = str(m, "note");
    let title = label;
    if (!date && whenLabel) title = `${label} (${whenLabel})`;
    if (note) title = `${title} — ${note}`;
    out.milestones.push({
      id, title, date,
      planId: str(m, "planId") ?? normalizedPlanId,
      done: bool(m, "done", false),
      orderIndex: num(m, "orderIndex", out.milestones.length),
    });
  }

  // Preserve phase records separately so dates, track metadata and descriptions survive import.
  for (const ph of pack.phases ?? []) {
    const id = str(ph, "id");
    const title = str(ph, "title");
    if (!id || !title) { warnings.push("phase row missing id/title — skipped."); continue; }
    out.phases.push({
      id, title,
      planId: str(ph, "planId") ?? normalizedPlanId ?? "",
      description: str(ph, "description"),
      startDate: str(ph, "startDate"),
      endDate: str(ph, "endDate"),
      trackId: str(ph, "trackId"),
      tag: str(ph, "tag") ?? str(ph, "whenLabel"),
      orderIndex: num(ph, "orderIndex", out.phases.length),
    });
  }
  for (const e of pack.planEntries ?? []) {
    const id = str(e, "id");
    const title = str(e, "title");
    if (!id || !title) { warnings.push("planEntry row missing id/title — skipped."); continue; }
    const kind = str(e, "kind") ?? "fact";
    const planId = str(e, "planId") ?? normalizedPlanId;
    if (kind === "vision" || kind === "priority" || kind === "fact" || kind === "rule" || kind === "mantra" || kind === "weekly_hour" || kind === "nutrition" || kind === "run" || kind === "cve_finding" || kind === "month_row" || kind === "bscp_topic") {
      let full = title;
      if (kind === "priority") {
        const rank = num(e, "num1", 0);
        const subtitle = str(e, "subtitle");
        full = `#${rank} ${title}${subtitle ? ` — ${subtitle}` : ""}`;
      } else if (kind !== "vision") full = title;
      if (kind === "vision") {
        out.labs.push({ id, title: full, planId, done: bool(e, "boolFlag", false), orderIndex: num(e, "orderIndex", out.labs.length), description: str(e, "body") ?? str(e, "subtitle"), kind });
      } else if (kind === "month_row" || kind === "bscp_topic") {
        const month = str(e, "groupKey");
        out.topics.push({ id, title: month ? `${title} (${month})` : full, planId, orderIndex: num(e, "orderIndex", out.topics.length), current: false });
      } else {
        out.labs.push({ id, title: full, planId, done: false, orderIndex: num(e, "orderIndex", out.labs.length), description: [str(e, "subtitle"), str(e, "body")].filter(Boolean).join(" — ") || undefined, kind });
      }
    } else {
      warnings.push(`planEntry kind "${kind}" not mapped — skipped.`);
    }
  }

  // dayTemplates + templateBlocks → daily template blocks
  const templates = new Map<string, PackRow>();
  for (const t of pack.dayTemplates ?? []) {
    const id = str(t, "id");
    if (id) templates.set(id, t);
  }
  const byTemplate = new Map<string, PackRow[]>();
  for (const b of pack.templateBlocks ?? []) {
    const tid = str(b, "templateId");
    if (!tid) { warnings.push("templateBlock missing templateId — skipped."); continue; }
    const list = byTemplate.get(tid) ?? [];
    list.push(b);
    byTemplate.set(tid, list);
  }
  let missingBlockDurations = false;
  for (const [tid, blocks] of byTemplate) {
    const template = templates.get(tid);
    const shortName = (template && (str(template, "shortName") ?? str(template, "name"))) ?? "";
    const rule = template ? str(template, "rule") : undefined;
    let scheduleJson: string | undefined;
    if (rule) {
      try {
        const parsed = JSON.parse(rule) as { type?: string; days?: unknown; n?: unknown; anchor?: unknown };
        if (parsed.type === "daily") scheduleJson = "daily";
        else if (parsed.type === "weekdays" && Array.isArray(parsed.days) && parsed.days.every((d) => Number.isInteger(d) && Number(d) >= 1 && Number(d) <= 7)) {
          scheduleJson = JSON.stringify({ weekdays: parsed.days });
        } else if (parsed.type === "every_n_days" && typeof parsed.n === "number" && Number.isInteger(parsed.n) && parsed.n > 0 && typeof parsed.anchor === "string") {
          scheduleJson = JSON.stringify({ everyN: parsed.n, anchor: parsed.anchor });
        } else {
          warnings.push(`Template "${shortName || tid}" has an unsupported day rule; its blocks were imported without a recurrence rule.`);
        }
      } catch {
        warnings.push(`Template "${shortName || tid}" has an invalid day rule; its blocks were imported without a recurrence rule.`);
      }
    }
    const sorted = [...blocks].sort((a, b) => num(a, "orderIndex", 0) - num(b, "orderIndex", 0));
    sorted.forEach((b, i) => {
      const id = str(b, "id") ?? `${tid}:${i}`;
      const title = str(b, "title");
      const startMinutes = num(b, "startMinutes", i * 60);
      const trackId = str(b, "trackId");
      const trackName = trackId ? trackNames.get(trackId) : undefined;
      if (!title) { warnings.push(`templateBlock ${id} missing title — skipped.`); return; }
      const suppliedDuration = b["durationMinutes"];
      const nextStart = i < sorted.length - 1 ? num(sorted[i + 1]!, "startMinutes", startMinutes + 60) : undefined;
      const inferredDuration = nextStart !== undefined && nextStart > startMinutes ? nextStart - startMinutes : undefined;
      const duration = typeof suppliedDuration === "number" && Number.isFinite(suppliedDuration) && suppliedDuration > 0
        ? Math.min(240, Math.max(15, suppliedDuration))
        : inferredDuration ? Math.min(240, Math.max(15, inferredDuration)) : 60;
      if (!(typeof suppliedDuration === "number" && Number.isFinite(suppliedDuration) && suppliedDuration > 0) && !inferredDuration) {
        missingBlockDurations = true;
      }
      out.blocks.push({
        id,
        planId: (template ? str(template, "planId") : undefined) ?? normalizedPlanId,
        title: `${trackName ? `[${trackName}] ` : ""}${shortName ? `${shortName} · ` : ""}${title}`,
        startMinutes,
        durationMinutes: duration,
        kind: str(b, "kind") ?? "block",
        scheduleJson,
        description: str(b, "description"),
        done: false,
        minimal: false,
      });
    });
  }
  if (missingBlockDurations) warnings.push("Template blocks without a supplied duration default to 60 minutes; adjust these estimates to fit your routine.");

  // habits
  for (const h of pack.habits ?? []) {
    const id = str(h, "id");
    const name = str(h, "name");
    if (!id || !name) { warnings.push("habit row missing id/name — skipped."); continue; }
    const rawColor = str(h, "colorKey");
    const archived = bool(h, "archived", false);
    out.habits.push({
      id,
      name,
      description: str(h, "description") ?? "",
      colorKey: (rawColor && HABIT_COLORS[rawColor]) || "green",
      scheduleJson: mapSchedule(str(h, "schedule")),
      allowMinimal: bool(h, "allowMinimal", true),
      paused: archived || bool(h, "paused", false),
      orderIndex: num(h, "orderIndex", out.habits.length),
    });
  }

  // goals
  for (const g of pack.goals ?? []) {
    const id = str(g, "id");
    const title = str(g, "title");
    if (!id || !title) { warnings.push("goal row missing id/title — skipped."); continue; }
    const groupKey = str(g, "groupKey") ?? "personal";
    const status = str(g, "status") ?? "planned";
    const progressMode = str(g, "progressMode") ?? "manual";
    out.goals.push({
      id,
      title,
      description: str(g, "description") ?? "",
      groupKey: (GOAL_GROUPS.has(groupKey) ? groupKey : "personal") as NormalizedPack["goals"][number]["groupKey"],
      status: (["planned", "active", "done", "paused", "later", "archived"].includes(status) ? status : "planned") as NormalizedPack["goals"][number]["status"],
      progressMode: progressMode === "keyResults" ? "keyResults" : "manual",
      manualProgress: num(g, "manualProgress", 0),
      targetDate: str(g, "targetDate"),
      planId: str(g, "planId"),
    });
  }

  // key results
  for (const kr of pack.keyResults ?? []) {
    const id = str(kr, "id");
    const goalId = str(kr, "goalId");
    const title = str(kr, "title");
    if (!id || !goalId || !title) { warnings.push("keyResult row missing id/goalId/title — skipped."); continue; }
    out.keyResults.push({
      id, goalId, title,
      unit: str(kr, "unit") ?? "",
      currentValue: num(kr, "currentValue", 0),
      targetValue: num(kr, "targetValue", 1),
      done: bool(kr, "done", false),
      orderIndex: num(kr, "orderIndex", out.keyResults.length),
    });
  }

  // User-defined metric trackers and their explicitly supplied observations.
  const trackerTypes = new Set(["number", "duration", "rating", "checklist", "text"]);
  const trackerDirections = new Set(["up", "down", "none"]);
  for (const t of pack.trackers ?? []) {
    const id = str(t, "id");
    const name = str(t, "name");
    const rawType = str(t, "type") ?? "number";
    if (!id || !name) { warnings.push("tracker row missing id/name — skipped."); continue; }
    if (!trackerTypes.has(rawType)) { warnings.push(`Tracker "${name}" has unsupported type "${rawType}" — skipped.`); continue; }
    const rawDirection = str(t, "direction") ?? "none";
    out.trackers.push({
      id, name, type: rawType as NormalizedPack["trackers"][number]["type"],
      direction: (trackerDirections.has(rawDirection) ? rawDirection : "none") as NormalizedPack["trackers"][number]["direction"],
      unit: str(t, "unit") ?? "", target: typeof t.target === "number" && Number.isFinite(t.target) ? t.target : undefined,
      templateKey: str(t, "templateKey"), configJson: jsonStr(t, "configJson"),
      createdAt: num(t, "createdAt", 0), updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : undefined,
    });
  }
  for (const e of pack.trackerEntries ?? []) {
    const id = str(e, "id");
    const trackerId = str(e, "trackerId");
    const date = str(e, "date");
    const rawValue = e.value;
    const value = typeof rawValue === "string" || typeof rawValue === "number" || typeof rawValue === "boolean"
      ? String(rawValue) : undefined;
    const parsedDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    const validDate = !!parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
    if (!id || !trackerId || !validDate || !value) {
      warnings.push("tracker entry missing a stable id, trackerId, ISO date, or value — skipped.");
      continue;
    }
    out.trackerEntries.push({
      id, trackerId, date, value, note: str(e, "note"),
      dataJson: jsonStr(e, "dataJson"),
      createdAt: num(e, "createdAt", 0), updatedAt: typeof e.updatedAt === "number" ? e.updatedAt : undefined,
    });
  }

  // findings packs → bounty reports. The notes field carries the FULL report
  // (summary, steps, impact, remediation, PoC, timeline, triager comments)
  // so the user can read everything in-app without visiting the platform.
  for (const f of pack.findings ?? []) {
    const ref = str(f, "reportRef") ?? str(f, "id") ?? str(f, "report_id");
    const title = str(f, "title") ?? str(f, "summary");
    if (!ref || !title) { warnings.push("finding row missing reportRef/title — skipped."); continue; }
    const rawPlatform = (str(f, "platform") ?? "").toLowerCase();
    const platform = (["hackerone","bugcrowd","yeswehack","intigriti","buck4bug","ghsa","custom"].includes(rawPlatform)
      ? rawPlatform : "custom") as NormalizedReport["platform"];

    // Bounty: accept numbers, numeric strings, and platform "None"/"No bounty" markers.
    const rawBounty = f.bountyAmount ?? f.bounty ?? f.totalReward;
    let bountyAmount: number | undefined;
    if (typeof rawBounty === "number" && Number.isFinite(rawBounty)) bountyAmount = rawBounty;
    else if (typeof rawBounty === "string" && /^\d+(\.\d+)?$/.test(rawBounty.trim())) bountyAmount = Number(rawBounty.trim());

    // Severity: "Medium (5.3)" → medium, keep the full string as rawSeverity.
    const severityRaw = str(f, "severity") ?? str(f, "severityRating");
    const severity = normalizeSeverity(severityRaw?.split(/[ (]/)[0]);
    const cvss = severityRaw?.match(/\(([0-9.]+)\)/)?.[1];

    // Status: "Duplicate (Closed)" → duplicate.
    const statusRaw = str(f, "status") ?? str(f, "state");
    const status = normalizeStatus(statusRaw?.split("(")[0]?.trim());

    // Tags: array or CSV, plus weakness/CWE/VRT classifications.
    const tagParts: string[] = [];
    const pushTags = (v: unknown) => {
      if (typeof v === "string" && v.trim()) tagParts.push(...v.split(",").map((x) => x.trim()).filter(Boolean));
      else if (Array.isArray(v)) for (const x of v) if (typeof x === "string" && x.trim()) tagParts.push(x.trim());
    };
    pushTags(f.tags);
    pushTags(f.tagsCsv);
    const weakness = str(f, "weakness") ?? str(f, "cwe") ?? str(f, "vrt");
    if (weakness) tagParts.push(weakness);

    // Notes assembly: composed notes first, then structured sections,
    // timeline and triager comments as readable markdown.
    const sections: string[] = [];
    const addSection = (header: string | null, body: string | undefined) => {
      if (!body || !body.trim()) return;
      sections.push(header ? `## ${header}

${body.trim()}` : body.trim());
    };
    addSection(null, str(f, "notes") ?? str(f, "notesMd"));
    addSection(null, str(f, "description") ?? str(f, "summary"));
    addSection("Steps to reproduce", str(f, "steps") ?? str(f, "stepsToReproduce"));
    addSection("Impact", str(f, "impact"));
    addSection("Remediation", str(f, "remediation") ?? str(f, "recommendedSolution"));
    addSection("PoC", str(f, "poc"));
    const timeline = Array.isArray(f.timeline) ? f.timeline : [];
    if (timeline.length > 0) {
      const lines = timeline.map((t) => {
        if (typeof t === "string") return `- ${t}`;
        const row = t as PackRow;
        const date = str(row, "date") ?? str(row, "at") ?? "";
        const text = str(row, "text") ?? str(row, "event") ?? "";
        return `- ${date ? `**${date}** — ` : ""}${text}`;
      }).filter(Boolean);
      if (lines.length) sections.push(`## Timeline\n\n${lines.join("\n")}`);
    }
    const comments = Array.isArray(f.comments) ? f.comments : [];
    if (comments.length > 0) {
      const lines = comments.map((cm) => {
        if (typeof cm === "string") return `- ${cm}`;
        const row = cm as PackRow;
        const author = str(row, "author") ?? "triager";
        const date = str(row, "date") ?? "";
        const text = str(row, "text") ?? "";
        return `- **${author}${date ? ` (${date})` : ""}:** ${text}`;
      }).filter(Boolean);
      if (lines.length) sections.push(`## Comments\n\n${lines.join("\n")}`);
    }
    const attachments = Array.isArray(f.attachments) ? f.attachments : [];
    if (attachments.length > 0) {
      const lines = attachments.map((a) => `- ${typeof a === "string" ? a : JSON.stringify(a)}`);
      sections.push(`## Attachments\n\n${lines.join("\n")}`);
    }
    if (cvss) sections.push(`**CVSS score:** ${cvss}`);
    const duplicateOf = str(f, "duplicateOf");
    if (duplicateOf) sections.push(`**Duplicate of:** ${duplicateOf}`);
    const notesMd = sections.length > 0 ? sections.join("\n\n") : undefined;

    const ghsaStatusRaw = str(f, "ghsaStatus");
    out.bountyReports.push({
      platform,
      reportRef: ref,
      url: str(f, "url"),
      title,
      severity,
      rawSeverity: severityRaw,
      status: normalizeStatus(statusRaw?.split("(")[0]?.trim()),
      bountyAmount,
      currency: str(f, "currency") ?? (bountyAmount !== undefined ? "USD" : undefined),
      program: str(f, "program"),
      asset: str(f, "asset"),
      reportedAt: str(f, "reportedAt") ?? str(f, "reported_at"),
      triagedAt: str(f, "triagedAt") ?? str(f, "triaged_at"),
      resolvedAt: str(f, "resolvedAt") ?? str(f, "resolved_at"),
      disclosedAt: str(f, "disclosedAt") ?? str(f, "disclosed_at"),
      lastActivityAt: str(f, "lastActivityAt") ?? str(f, "reportedAt"),
      tagsCsv: tagParts.length > 0 ? [...new Set(tagParts)].join(",") : undefined,
      notesMd,
      cveId: str(f, "cveId") ?? str(f, "cve"),
      ghsaId: str(f, "ghsaId") ?? str(f, "ghsa"),
      ghsaStatus: (["accepted", "closed", "rejected"].includes(ghsaStatusRaw ?? "")
        ? ghsaStatusRaw : undefined) as NormalizedReport["ghsaStatus"],
      source: "import",
    });
  }

  // tasks
  for (const t of pack.tasks ?? []) {
    const id = str(t, "id");
    const title = str(t, "title");
    if (!id || !title) { warnings.push("task row missing id/title — skipped."); continue; }
    out.tasks.push({
      id,
      title,
      description: str(t, "description"),
      date: str(t, "date"),
      done: bool(t, "done", false),
      planId: str(t, "planId") ?? undefined,
      goalId: str(t, "goalId") ?? undefined,
      groupKey: str(t, "groupKey") ?? undefined,
      priority: typeof t.priority === "number" ? t.priority : undefined,
      orderIndex: num(t, "orderIndex", out.tasks.length),
    });
  }

  return out;
}
