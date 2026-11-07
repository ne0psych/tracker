/**
 * Bounty tracker domain — PWA_MIGRATION_GUIDE.md §5 S28 + §7.7.
 * Types, normalization enums, dedupe key and the adapter contract.
 * Platform-specific parsers/adapters live with the app and are the only
 * modules allowed to construct platform URLs.
 */

export type BountyPlatform =
  | "hackerone"
  | "bugcrowd"
  | "yeswehack"
  | "intigriti"
  | "buck4bug"
  | "ghsa"
  | "custom";

export type BountySeverity = "critical" | "high" | "medium" | "low" | "info";

export type BountyStatus =
  | "new"
  | "triaged"
  | "in_progress"
  | "resolved"
  | "duplicate"
  | "informative"
  | "not_applicable"
  | "spam"
  | "accepted"
  | "rejected"
  | "info_required"
  | "pending_triage";

export type GhsaStatus = "accepted" | "closed" | "rejected";

export type BountySource = "fetch" | "import" | "manual";

export interface NormalizedReport {
  platform: BountyPlatform;
  /** Platform-native identifier — dedupe key is (platform, reportRef). */
  reportRef: string;
  url?: string;
  title: string;
  severity: BountySeverity;
  rawSeverity?: string;
  status: BountyStatus;
  statusRaw?: string;
  bountyAmount?: number;
  currency?: string;
  program?: string;
  asset?: string;
  reportedAt?: string;
  triagedAt?: string;
  resolvedAt?: string;
  disclosedAt?: string;
  lastActivityAt?: string;
  tagsCsv?: string;
  notesMd?: string;
  cveId?: string;
  ghsaId?: string;
  ghsaStatus?: GhsaStatus;
  source: BountySource;
}

/** Unique across fetches and imports — re-import updates in place, never duplicates. */
export function dedupeKey(r: Pick<NormalizedReport, "platform" | "reportRef">): string {
  return `${r.platform}:${r.reportRef}`;
}

/**
 * Fetch adapter contract (§7.7). One module per platform; `needsProxy` is true
 * when the platform API sends no CORS headers to browsers (all but GitHub).
 * The credential is decrypted in memory for the duration of a fetch only.
 */
export interface BountyAdapter {
  platform: BountyPlatform;
  needsProxy: boolean;
  testConnection(cred: string): Promise<boolean>;
  fetchReports(cred: string, since?: string): Promise<NormalizedReport[]>;
}

const SEVERITIES: readonly BountySeverity[] = ["critical", "high", "medium", "low", "info"];
const STATUSES: readonly BountyStatus[] = [
  "new",
  "triaged",
  "in_progress",
  "resolved",
  "duplicate",
  "informative",
  "not_applicable",
  "spam",
];

export function normalizeSeverity(raw: string | undefined): BountySeverity {
  // "Medium (5.3)" → "medium" — platforms append CVSS scores in parens.
  const v = (raw ?? "").trim().toLowerCase().split(/[\s(]/)[0] ?? "";
  if (SEVERITIES.includes(v as BountySeverity)) return v as BountySeverity;
  switch (v) {
    case "crit":
    case "severity:critical":
      return "critical";
    case "moderate":
      return "medium";
    case "none":
    case "n/a":
    case "not_applicable":
      return "info";
    default:
      return "info";
  }
}

/** HackerOne report states map 1:1 onto the unified status enum. */
export function mapHackerOneState(state: string | undefined): BountyStatus {
  const v = (state ?? "").trim().toLowerCase();
  return STATUSES.includes(v as BountyStatus) ? (v as BountyStatus) : "new";
}

/** Generic free-text status mapping for Bugcrowd/Intigriti/YWH equivalents. */
export function normalizeStatus(raw: string | undefined): BountyStatus {
  // "Duplicate (Closed)" → "duplicate" — platforms append closure info in parens.
  const cleaned = (raw ?? "").trim().toLowerCase().split("(")[0] ?? "";
  const v = cleaned.replace(/[\s-]+/g, "_");
  if (STATUSES.includes(v as BountyStatus)) return v as BountyStatus;
  switch (v) {
    case "accepted":
    case "bounty_awarded":
      return "accepted";
    case "rejected":
    case "declined":
      return "rejected";
    case "info_required":
    case "needs_more_info":
    case "more_info_required":
    case "awaiting_info":
      return "info_required";
    case "pending_triage":
    case "pending_for_triage":
    case "awaiting_triage":
    case "pending":
      return "pending_triage";
    case "open":
    case "submitted":
    case "unresolved":
    case "pending_review":
      return "new";
    case "triaged":
      return "triaged";
    case "being_fixed":
    case "in_fix":
      return "in_progress";
    case "in_review":
    case "under_review":
    case "being_triaged":
      return "in_progress";
    case "published":
      return "resolved";
    case "closed":
    case "fixed":
    case "complete":
      return "resolved";
    case "out_of_scope":
    case "not_applicable":
    case "na":
      return "not_applicable";
    case "informative":
    case "informational":
      return "informative";
    default:
      return "new";
  }
}
