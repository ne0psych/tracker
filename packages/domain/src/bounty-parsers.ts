/**
 * Bounty file parsers (§7.7 / S28) — the same normalizers fed from file
 * content. No new dependencies: the front-matter reader is a tiny key:value
 * parser. Dedupe key is (platform, reportRef) — enforced by the app layer.
 */

import {
  mapHackerOneState,
  normalizeSeverity,
  normalizeStatus,
  type BountyPlatform,
  type NormalizedReport,
} from "./bounty.js";

export interface ParseResult {
  reports: NormalizedReport[];
  warnings: string[];
}

function baseReport(partial: Partial<NormalizedReport> & { platform: BountyPlatform; reportRef: string; title: string }): NormalizedReport {
  return {
    severity: "info",
    status: "new",
    source: "import",
    ...partial,
  } as NormalizedReport;
}

/** HackerOne report object: `data{…}` or `{data:[…]}`. */
export function parseHackerOneJson(text: string): ParseResult {
  const warnings: string[] = [];
  const parsed = JSON.parse(text) as {
    data?: Record<string, unknown> | Record<string, unknown>[];
    [k: string]: unknown;
  };
  const raw = Array.isArray(parsed.data) ? parsed.data : parsed.data ? [parsed.data] : [];
  const reports: NormalizedReport[] = [];
  raw.forEach((row, i) => {
    const attrs = (row.attributes ?? {}) as Record<string, unknown>;
    const rel = (row.relationships ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!id || !attrs.title) {
      warnings.push(`H1 row ${i + 1}: missing id/title — skipped.`);
      return;
    }
    const bountyRel = (rel.bounty as { data?: { amount?: number } } | undefined)?.data;
    reports.push(
      baseReport({
        platform: "hackerone",
        reportRef: id,
        url: `https://hackerone.com/reports/${id}`,
        title: String(attrs.title),
        severity: normalizeSeverity(attrs.severity_rating as string | undefined),
        rawSeverity: attrs.severity_rating as string | undefined,
        status: mapHackerOneState(attrs.state as string | undefined),
        statusRaw: attrs.state as string | undefined,
        bountyAmount: typeof bountyRel?.amount === "number" ? bountyRel.amount : undefined,
        currency: typeof bountyRel?.amount === "number" ? "USD" : undefined,
        reportedAt: attrs.reported_at as string | undefined,
        lastActivityAt: (attrs.last_activity_at as string | undefined) ?? (attrs.reported_at as string | undefined),
      }),
    );
  });
  return { reports, warnings };
}

/** GitHub Security Advisory (single object or array). */
export function parseGhsaJson(text: string): ParseResult {
  const warnings: string[] = [];
  const parsed = JSON.parse(text) as Record<string, unknown> | Record<string, unknown>[];
  const raw = Array.isArray(parsed) ? parsed : [parsed];
  const reports: NormalizedReport[] = [];
  raw.forEach((row, i) => {
    const ghsa = row.ghsa_id as string | undefined;
    const summary = (row.summary ?? row.cve_id) as string | undefined;
    if (!ghsa || !summary) {
      warnings.push(`GHSA row ${i + 1}: missing ghsa_id/summary — skipped.`);
      return;
    }
    reports.push(
      baseReport({
        platform: "ghsa",
        reportRef: ghsa,
        url: (row.html_url as string | undefined) ?? `https://github.com/advisories/${ghsa}`,
        title: String(summary),
        severity: normalizeSeverity(row.severity as string | undefined),
        rawSeverity: row.severity as string | undefined,
        status: "resolved",
        statusRaw: row.severity as string | undefined,
        program: (row.cve_id as string | undefined) ?? undefined,
        reportedAt: (row.published_at as string | undefined) ?? undefined,
        lastActivityAt: (row.updated_at as string | undefined) ?? (row.published_at as string | undefined),
      }),
    );
  });
  return { reports, warnings };
}

/** Generic JSON array with key auto-detection (S28 key-sniffer table). */
export function parseGenericJson(text: string): ParseResult {
  const warnings: string[] = [];
  const parsed = JSON.parse(text) as unknown;
  const raw = Array.isArray(parsed) ? parsed : [parsed];
  const pick = (row: Record<string, unknown>, keys: string[]): string | undefined => {
    for (const k of keys) {
      const v = row[k];
      if (v !== undefined && v !== null && v !== "") return String(v);
    }
    return undefined;
  };
  const reports: NormalizedReport[] = [];
  raw.forEach((rowO, i) => {
    const row = rowO as Record<string, unknown>;
    const ref = pick(row, ["report_id", "reference", "ghsa_id", "id"]);
    const title = pick(row, ["title", "summary"]);
    if (!ref || !title) {
      warnings.push(`Row ${i + 1}: could not detect report id/title — skipped.`);
      return;
    }
    const bountyRaw = pick(row, ["bounty", "reward"]);
    const url = pick(row, ["url", "link"]);
    reports.push(
      baseReport({
        platform: guessPlatform(url) ?? "custom",
        reportRef: ref,
        url,
        title,
        severity: normalizeSeverity(pick(row, ["severity"])),
        status: normalizeStatus(pick(row, ["state", "status"])),
        bountyAmount: bountyRaw !== undefined ? Number(bountyRaw) || undefined : undefined,
        currency: pick(row, ["currency"]),
        program: pick(row, ["program"]),
        asset: pick(row, ["asset", "domain", "host"]),
        reportedAt: pick(row, ["reported_at", "created_at"]),
        lastActivityAt: pick(row, ["updated_at", "reported_at", "created_at"]),
      }),
    );
  });
  return { reports, warnings };
}

function guessPlatform(url: string | undefined): BountyPlatform | undefined {
  if (!url) return undefined;
  if (/hackerone\.com/.test(url)) return "hackerone";
  if (/bugcrowd\.com/.test(url)) return "bugcrowd";
  if (/yeswehack\.(com|do)/.test(url)) return "yeswehack";
  if (/intigriti\.com/.test(url)) return "intigriti";
  if (/buck4bug|buckhack|buck\.io/.test(url)) return "buck4bug";
  if (/github\.com/.test(url)) return "ghsa";
  return undefined;
}

/** Minimal YAML front matter (first-class format): `key: value` lines. */
export function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([a-zA-Z_][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1]!.toLowerCase()] = kv[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return { meta, body: m[2] ?? "" };
}

/** Markdown with YAML front matter; without it, first `# heading` = title. */
export function parseMarkdownReport(text: string): ParseResult {
  const warnings: string[] = [];
  const fm = parseFrontMatter(text);
  if (fm) {
    const meta = fm.meta;
    const ref = meta.ref ?? meta.report_id ?? meta.id;
    const title = meta.title;
    if (!ref || !title) {
      warnings.push("Front matter missing ref/title — fell back to heading detection.");
    } else {
      const bounty = meta.bounty !== undefined ? Number(meta.bounty) || undefined : undefined;
      return {
        reports: [
          baseReport({
            platform: (meta.platform as BountyPlatform) ?? guessPlatform(meta.url) ?? "custom",
            reportRef: ref,
            title,
            url: meta.url,
            severity: normalizeSeverity(meta.severity),
            status: normalizeStatus(meta.status),
            bountyAmount: bounty,
            currency: meta.currency,
            program: meta.program,
            asset: meta.asset,
            reportedAt: meta.reported_at,
            triagedAt: meta.triaged_at,
            resolvedAt: meta.resolved_at,
            disclosedAt: meta.disclosed_at,
            tagsCsv: meta.tags,
            notesMd: fm.body.trim(),
            lastActivityAt: meta.reported_at ?? meta.updated_at,
          }),
        ],
        warnings,
      };
    }
  }
  const heading = /^#\s+(.+)$/m.exec(text);
  if (!heading) {
    return { reports: [], warnings: ["No front matter and no `#` heading found — nothing to import."] };
  }
  const urlMatch = /https?:\/\/\S+/.exec(text);
  return {
    reports: [
      baseReport({
        platform: guessPlatform(urlMatch?.[0]) ?? "custom",
        reportRef: heading[1]!.slice(0, 80),
        title: heading[1]!.trim(),
        url: urlMatch?.[0],
        notesMd: text.replace(/^#\s+.+$/m, "").trim(),
      }),
    ],
    warnings,
  };
}

/** Entry point: pick the parser by content shape. */
export function parseBountyFile(text: string): ParseResult {
  const trimmed = text.trim();
  if (trimmed.startsWith("---") || trimmed.startsWith("#")) {
    return parseMarkdownReport(trimmed);
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const probe = JSON.parse(trimmed) as unknown;
      if (
        (Array.isArray(probe) && probe.length > 0 && (probe[0] as Record<string, unknown>)?.ghsa_id !== undefined) ||
        (!Array.isArray(probe) && (probe as Record<string, unknown>).ghsa_id !== undefined)
      ) {
        return parseGhsaJson(trimmed);
      }
      if (!Array.isArray(probe) && (probe as Record<string, unknown>).data !== undefined) {
        return parseHackerOneJson(trimmed);
      }
      return parseGenericJson(trimmed);
    } catch (e) {
      return { reports: [], warnings: [e instanceof Error ? `JSON parse error: ${e.message}` : "Invalid file."] };
    }
  }
  return parseMarkdownReport(trimmed);
}
