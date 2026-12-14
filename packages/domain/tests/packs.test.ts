import { describe, expect, it } from "vitest";
import { extractPack, mapSchedule, normalizePack, type RawPack } from "../src/index.js";

const PLAN_PACK: RawPack = {
  packType: "plan",
  schemaVersion: 1,
  name: "OSCP sprint",
  plans: [{
    id: "oscp-plan", name: "OSCP sprint", mission: "Cert by January.",
    startDate: "2026-11-07", endDate: "2027-01-31", status: "active", locked: false,
  }],
  tracks: [{ id: "bscp", name: "BSCP", colorKey: "bscp", orderIndex: 0 }],
  milestones: [
    { id: "ms-1", planId: "oscp-plan", label: "Finish labs", date: "2026-12-20", done: false, orderIndex: 0 },
    { id: "ms-2", planId: "oscp-plan", label: "Exam attempt", date: null, whenLabel: "Jan 2027", done: false, orderIndex: 1 },
  ],
  phases: [{ id: "phase-1", planId: "oscp-plan", tag: "Stage 1", title: "Enumeration", whenLabel: "Nov", orderIndex: 0, done: false }],
  planEntries: [
    { id: "pe-vision-1", planId: "oscp-plan", kind: "vision", groupKey: "vision", orderIndex: 0, title: "Certified by Jan", boolFlag: false },
    { id: "pe-pri-1", planId: "oscp-plan", kind: "priority", groupKey: "priorities", orderIndex: 0, title: "Labs over videos", subtitle: "Highest", num1: 1 },
    { id: "pe-month-1", planId: "oscp-plan", kind: "month_row", groupKey: "Nov 7–30", orderIndex: 0, title: "Enumeration grind", meta: null },
  ],
  dayTemplates: [{
    id: "office-day", planId: "oscp-plan", name: "Office day", shortName: "Office",
    meta: "Mon / Thu", rule: "{\"type\":\"weekdays\",\"days\":[1,4,5]}", orderIndex: 0,
  }],
  templateBlocks: [
    { id: "office-day:0", templateId: "office-day", startMinutes: 300, timeLabel: "05:00", kind: "fit", trackId: null, title: "Gym", description: "", orderIndex: 0 },
    { id: "office-day:1", templateId: "office-day", startMinutes: 390, timeLabel: "06:30", kind: "bscp", trackId: "bscp", title: "Labs", description: "", orderIndex: 1 },
  ],
  habits: [{
    id: "habit-wake", name: "Wake at 5", description: "5 AM", trackId: null,
    schedule: "{\"type\":\"daily\"}", colorKey: "alert", allowMinimal: true, paused: false, archived: false, orderIndex: 0,
  }],
  goals: [{
    id: "goal-oscp", title: "OSCP certified", description: "Pass the exam", planId: "oscp-plan",
    groupKey: "career", targetDate: null, status: "active", progressMode: "manual", manualProgress: 0, orderIndex: 0,
  }],
  keyResults: [],
  tasks: [{
    id: "task-scan", title: "Finish lab machines", description: "Pages 12-40", date: null, done: false,
    planId: "oscp-plan", trackId: null, goalId: "goal-oscp", groupKey: "Labs", priority: 0, orderIndex: 0,
  }],
};

describe("pack extraction (S24 paste flow)", () => {
  it("parses raw JSON", () => {
    expect(extractPack(JSON.stringify(PLAN_PACK))?.packType).toBe("plan");
  });

  it("parses a fenced ```json block surrounded by chatter", () => {
    const text = `Here's your pack!\n\n\`\`\`json\n${JSON.stringify(PLAN_PACK)}\n\`\`\`\n\nLet me know if you want changes.`;
    expect(extractPack(text)?.name).toBe("OSCP sprint");
  });

  it("returns null for non-pack JSON", () => {
    expect(extractPack(JSON.stringify({ foo: 1 }))).toBeNull();
    expect(extractPack("not json at all")).toBeNull();
  });
});

describe("schedule mapping", () => {
  it("maps every Android schedule shape to the web vocabulary", () => {
    expect(mapSchedule("{\"type\":\"daily\"}")).toBe("daily");
    expect(mapSchedule("{\"type\":\"weekdays\",\"days\":[1,4,5]}")).toBe(JSON.stringify({ weekdays: [1, 4, 5] }));
    const everyN = JSON.parse(mapSchedule("{\"type\":\"every_n_days\",\"n\":3,\"anchor\":\"2026-11-07\"}")) as { everyN: number; anchor: string };
    expect(everyN.everyN).toBe(3);
    expect(everyN.anchor).toBe("2026-11-07");
    expect(mapSchedule(undefined)).toBe("daily");
    expect(mapSchedule("garbage")).toBe(JSON.stringify({ weekdays: [] }));
  });
});

describe("pack normalization", () => {
  const normalized = normalizePack(PLAN_PACK);

  it("maps the plan with dates and status", () => {
    expect(normalized.plans).toHaveLength(1);
    const p = normalized.plans[0]!;
    expect(p.id).toBe("oscp-plan");
    expect(p.status).toBe("active");
    expect(p.mission).toBe("Cert by January.");
  });

  it("keeps uncertain dates in milestone titles (never invents dates)", () => {
    expect(normalized.milestones[0]!.title).toBe("Finish labs");
    expect(normalized.milestones[0]!.date).toBe("2026-12-20");
    expect(normalized.milestones[1]!.title).toBe("Exam attempt (Jan 2027)");
    expect(normalized.milestones[1]!.date).toBeUndefined();
  });

  it("maps phases and roadmap-ish entries into topics", () => {
    expect(normalized.phases[0]).toMatchObject({ title: "Enumeration", tag: "Stage 1", planId: "oscp-plan" });
    const titles = normalized.topics.map((t) => t.title);
    expect(titles).toContain("Enumeration grind (Nov 7–30)");
  });

  it("maps vision + priority entries into checklist items", () => {
    expect(normalized.labs.map((l) => l.title)).toContain("Certified by Jan");
    expect(normalized.labs.map((l) => l.title)).toContain("#1 Labs over videos — Highest");
  });

  it("derives block durations from the next block and prefixes track/template", () => {
    expect(normalized.blocks).toHaveLength(2);
    const gym = normalized.blocks.find((b) => b.id === "office-day:0")!;
    expect(gym.startMinutes).toBe(300);
    expect(gym.durationMinutes).toBe(90); // 05:00 → 06:30
    expect(gym.title).toBe("Office · Gym");
    const labs = normalized.blocks.find((b) => b.id === "office-day:1")!;
    expect(labs.durationMinutes).toBe(60); // last block
    expect(labs.title).toBe("[BSCP] Office · Labs");
  });

  it("preserves weekday template rules and track names on imported blocks", () => {
    expect(normalized.blocks[0]!.scheduleJson).toBe(JSON.stringify({ weekdays: [1, 4, 5] }));
    expect(normalized.blocks[1]!.title).toBe("[BSCP] Office · Labs");
  });

  it("maps Android habit colors + schedules", () => {
    expect(normalized.habits[0]!.colorKey).toBe("orange"); // "alert"
    expect(normalized.habits[0]!.scheduleJson).toBe("daily");
  });

  it("preserves stable ids so re-import updates in place", () => {
    const again = normalizePack(PLAN_PACK);
    expect(again.tasks[0]!.id).toBe(normalized.tasks[0]!.id);
    expect(normalized.tasks[0]!.goalId).toBe("goal-oscp");
    expect(normalized.goals[0]!.planId).toBe("oscp-plan");
  });

  it("normalizes every pack type without lists cleanly", () => {
    const empty = normalizePack({ packType: "tasks", schemaVersion: 1, tasks: [] });
    expect(empty.tasks).toHaveLength(0);
    expect(empty.warnings).toHaveLength(0);
  });
});

const FINDINGS_PACK: RawPack = {
  packType: "findings",
  schemaVersion: 1,
  name: "Q4 findings",
  findings: [
    {
      id: "h1-987654", platform: "hackerone", title: "SQLi in search",
      severity: "critical", status: "accepted", bountyAmount: 750, currency: "USD",
      program: "Acme", asset: "acme.com", reportedAt: "2026-11-01",
      triagedAt: "2026-11-03", resolvedAt: "2026-11-20", tags: ["sqli", "critical"],
    },
    {
      id: "ghsa-1", platform: "ghsa", title: "RCE in widget", severity: "critical",
      status: "resolved", cveId: "CVE-2026-9999", ghsaId: "GHSA-xxxx-yyyy-zzzz",
      ghsaStatus: "accepted", url: "https://github.com/o/r/security/advisories/GHSA-xxxx-yyyy-zzzz",
    },
    {
      id: "h1-info-1", platform: "hackerone", title: "Header misconfig",
      severity: "low", status: "info_required",
    },
    {
      id: "bc-1", platform: "bugcrowd", title: "IDOR chain", severity: "high",
      status: "pending for triage",
    },
  ],
};

describe("findings pack (AI-standardized reports)", () => {
  it("maps every lifecycle field into bounty reports", () => {
    const { bountyReports, warnings } = normalizePack(FINDINGS_PACK);
    expect(warnings).toHaveLength(0);
    expect(bountyReports).toHaveLength(4);
    const acc = bountyReports[0]!;
    expect(acc.platform).toBe("hackerone");
    expect(acc.status).toBe("accepted");
    expect(acc.bountyAmount).toBe(750);
    expect(acc.currency).toBe("USD");
    expect(acc.tagsCsv).toBe("sqli,critical");
    const ghsa = bountyReports[1]!;
    expect(ghsa.cveId).toBe("CVE-2026-9999");
    expect(ghsa.ghsaId).toBe("GHSA-xxxx-yyyy-zzzz");
    expect(ghsa.ghsaStatus).toBe("accepted");
  });

  it("maps the user's lifecycle vocabulary", () => {
    const reports = normalizePack(FINDINGS_PACK).bountyReports;
    expect(reports[2]!.status).toBe("info_required");
    expect(reports[3]!.status).toBe("pending_triage");
  });

  it("omits bounty when none (renders as — in UI)", () => {
    const reports = normalizePack(FINDINGS_PACK).bountyReports;
    expect(reports[2]!.bountyAmount).toBeUndefined();
  });

  it("falls back to custom platform for unknown values", () => {
    const r = normalizePack({ packType: "findings", schemaVersion: 1, findings: [{ id: "x", title: "T", platform: "unknown-platform" }] }).bountyReports[0]!;
    expect(r.platform).toBe("custom");
  });
});

describe("real platform report shapes (user samples)", () => {
  it("parses an H1 duplicate report: severity with score, status parens, bounty None, timeline + comments", () => {
    const r = normalizePack({
      packType: "findings",
      schemaVersion: 1,
      findings: [{
        id: "hackerone-3899810",
        platform: "hackerone",
        reportRef: "3899810",
        title: "Missing Authorization in updateEmailPrefsRequest GraphQL Mutation",
        severity: "Medium (5.3)",
        status: "Duplicate (Closed)",
        bounty: "None",
        weakness: "Missing Authorization",
        asset: "abercrombie.com",
        program: "Abercrombie & Fitch Bug Bounty",
        reportedAt: "2026-07-29",
        duplicateOf: "#2552704 (duplicate severity Low 3.7)",
        timeline: [
          { date: "2026-07-29", text: "ne0psych submitted a report to Abercrombie & Fitch Bug Bounty" },
          { date: "2026-07-30", text: "h1_analyst_geralt closed the report as Duplicate (#3888906)" },
          { date: "2026-07-31", text: "h1_analyst_minnie reopened, then closed as Duplicate (#2552704)" },
          { date: "2026-08-08", text: "ne0psych posted cross-brand impact follow-up" },
        ],
        comments: [
          { author: "h1_analyst_geralt", date: "2026-07-30", text: "Previously reported in #3888906. Only the first report is eligible for reward." },
        ],
        notes: "Summary: missing server-side authorization check in updateEmailPrefsRequest.",
      }],
    }).bountyReports[0]!;

    expect(r.severity).toBe("medium");
    expect(r.rawSeverity).toBe("Medium (5.3)");
    expect(r.status).toBe("duplicate");
    expect(r.bountyAmount).toBeUndefined(); // "None" string → no bounty
    expect(r.notesMd).toContain("## Timeline");
    expect(r.notesMd).toContain("## Comments");
    expect(r.notesMd).toContain("h1_analyst_geralt");
    expect(r.notesMd).toContain("**Duplicate of:** #2552704");
    expect(r.notesMd).toContain("missing server-side authorization check");
    expect(r.tagsCsv).toContain("Missing Authorization");
  });

  it("parses a Bugcrowd N/A submission with VRT classification", () => {
    const r = normalizePack({
      packType: "findings",
      schemaVersion: 1,
      findings: [{
        id: "bugcrowd-5dd693d8",
        platform: "bugcrowd",
        reportRef: "5dd693d8-28e2-4ac7-9479-4a4d8b267a6c",
        title: "Silent attachment loss in multi-editor page",
        severity: "low",
        status: "not_applicable",
        vrt: "Broken Access Control (BAC)",
        asset: "zendesk/help-center-wysiwyg",
        bounty: "No bounty",
        program: "Zendesk Managed Bug Bounty Engagement",
      }],
    }).bountyReports[0]!;
    expect(r.status).toBe("not_applicable");
    expect(r.bountyAmount).toBeUndefined(); // "No bounty" → none
    expect(r.tagsCsv).toContain("Broken Access Control (BAC)");
  });

  it("parses a GHSA that was accepted with CVE + package info", () => {
    const r = normalizePack({
      packType: "findings",
      schemaVersion: 1,
      findings: [{
        id: "ghsa-7f76",
        platform: "ghsa",
        reportRef: "GHSA-7f76-4vg9-4rcr",
        title: "Quadratic template parsing and stack exhaustion in Curlybars",
        severity: "Moderate (5.3)",
        status: "Published",
        cveId: "CVE-2026-31405",
        ghsaId: "GHSA-7f76-4vg9-4rcr",
        ghsaStatus: "accepted",
        asset: "curlybars (RubyGems)",
      }],
    }).bountyReports[0]!;
    expect(r.severity).toBe("medium");
    expect(r.status).toBe("resolved"); // "Published" → resolved
    expect(r.cveId).toBe("CVE-2026-31405");
    expect(r.ghsaStatus).toBe("accepted");
  });

  it("parses a Buck4Bug in-review report", () => {
    const r = normalizePack({
      packType: "findings",
      schemaVersion: 1,
      findings: [{
        id: "b4b-eldorado-20",
        platform: "buck4bug",
        reportRef: "20",
        title: "Cloudflare Managed Challenge bypass via CloudFront pinning",
        severity: "Medium",
        status: "In review",
        asset: "https://www.eldorado.gg/",
        program: "Eldorado bug bounty",
      }],
    }).bountyReports[0]!;
    expect(r.status).toBe("in_progress"); // "In review" → in_progress
  });
});
