import { describe, expect, it } from "vitest";
import {
  parseBountyFile,
  parseFrontMatter,
  parseGhsaJson,
  parseGenericJson,
  parseHackerOneJson,
  parseMarkdownReport,
} from "../src/index.js";

const H1_SINGLE = JSON.stringify({
  data: {
    id: "1234567",
    attributes: { title: "SQLi in search", state: "triaged", severity_rating: "high", reported_at: "2026-09-01T10:00:00Z", last_activity_at: "2026-09-02T10:00:00Z" },
    relationships: { bounty: { data: { amount: 750 } } },
  },
});

const H1_MANY = JSON.stringify({
  data: [
    { id: "111", attributes: { title: "XSS a", state: "resolved", severity_rating: "medium" }, relationships: { bounty: { data: { amount: 100 } } } },
    { id: "222", attributes: { title: "IDOR b", state: "duplicate", severity_rating: "low" } },
  ],
});

describe("HackerOne JSON parser (S28)", () => {
  it("maps a single report object", () => {
    const { reports, warnings } = parseHackerOneJson(H1_SINGLE);
    expect(warnings).toHaveLength(0);
    expect(reports).toHaveLength(1);
    const r = reports[0]!;
    expect(r.platform).toBe("hackerone");
    expect(r.reportRef).toBe("1234567");
    expect(r.url).toBe("https://hackerone.com/reports/1234567");
    expect(r.severity).toBe("high");
    expect(r.status).toBe("triaged");
    expect(r.bountyAmount).toBe(750);
  });

  it("maps report arrays", () => {
    const { reports } = parseHackerOneJson(H1_MANY);
    expect(reports).toHaveLength(2);
    expect(reports[1]!.status).toBe("duplicate");
    expect(reports[1]!.bountyAmount).toBeUndefined();
  });
});

describe("GHSA parser", () => {
  it("maps advisories", () => {
    const { reports } = parseGhsaJson(
      JSON.stringify({ ghsa_id: "GHSA-xxxx-yyyy-zzzz", summary: "RCE in widget", severity: "critical", cve_id: "CVE-2026-1234", html_url: "https://github.com/o/r/security/advisories/GHSA-xxxx-yyyy-zzzz", published_at: "2026-10-01T00:00:00Z" }),
    );
    const r = reports[0]!;
    expect(r.platform).toBe("ghsa");
    expect(r.severity).toBe("critical");
    expect(r.url).toContain("github.com");
    expect(r.reportedAt).toBe("2026-10-01T00:00:00Z");
  });
});

describe("generic JSON key-sniffer", () => {
  it("auto-detects keys per the S28 table", () => {
    const { reports } = parseGenericJson(
      JSON.stringify([
        { reference: "BC-1", summary: "SSRF", severity: "high", state: "being-fixed", reward: "500", link: "https://bugcrowd.com/x", program: "Acme", asset: "acme.com", created_at: "2026-08-01" },
      ]),
    );
    const r = reports[0]!;
    expect(r.reportRef).toBe("BC-1");
    expect(r.title).toBe("SSRF");
    expect(r.severity).toBe("high");
    expect(r.status).toBe("in_progress");
    expect(r.bountyAmount).toBe(500);
    expect(r.platform).toBe("bugcrowd");
  });

  it("warns on undetectable rows", () => {
    const { reports, warnings } = parseGenericJson(JSON.stringify([{ foo: 1 }]));
    expect(reports).toHaveLength(0);
    expect(warnings).toHaveLength(1);
  });
});

describe("Markdown + YAML front matter (first-class)", () => {
  it("maps every documented key and body → notes", () => {
    const md = `---
platform: hackerone
ref: 987654
title: Stored XSS in bio
severity: high
status: resolved
bounty: 1200
url: https://hackerone.com/reports/987654
program: Acme
asset: acme.com
reported_at: 2026-07-01
triaged_at: 2026-07-03
resolved_at: 2026-07-10
tags: xss,stored
---

## Steps
1. Edit bio
2. Inject payload
`;
    const { reports, warnings } = parseMarkdownReport(md);
    expect(warnings).toHaveLength(0);
    const r = reports[0]!;
    expect(r.reportRef).toBe("987654");
    expect(r.severity).toBe("high");
    expect(r.status).toBe("resolved");
    expect(r.bountyAmount).toBe(1200);
    expect(r.tagsCsv).toBe("xss,stored");
    expect(r.notesMd).toContain("Inject payload");
    expect(r.triagedAt).toBe("2026-07-03");
  });

  it("falls back to heading = title and guesses platform from URL", () => {
    const { reports } = parseMarkdownReport("# CSRF on login\n\nSee https://hackerone.com/reports/42\n");
    const r = reports[0]!;
    expect(r.title).toBe("CSRF on login");
    expect(r.platform).toBe("hackerone");
    expect(r.reportRef).toBe("CSRF on login");
  });

  it("front-matter reader parses keys", () => {
    const { meta, body } = parseFrontMatter("---\ntitle: Hi\nseverity: low\n---\nBody")!;
    expect(meta.title).toBe("Hi");
    expect(body).toBe("Body");
  });
});

describe("parseBountyFile dispatch", () => {
  it("detects H1 data envelope", () => {
    const { reports } = parseBountyFile(H1_SINGLE);
    expect(reports[0]!.platform).toBe("hackerone");
  });

  it("detects GHSA objects", () => {
    const { reports } = parseBountyFile(
      JSON.stringify([{ ghsa_id: "GHSA-a-b-c", summary: "s", severity: "low" }]),
    );
    expect(reports[0]!.platform).toBe("ghsa");
  });

  it("routes front matter before JSON sniffing", () => {
    const { reports } = parseBountyFile("---\nplatform: intigriti\nref: INT-9\ntitle: T\n---\nbody");
    expect(reports[0]!.platform).toBe("intigriti");
  });
});
