/**
 * Bounty data layer (S28): dedupe/merge on (platform, reportRef), vault-sealed
 * credentials, platform fetch adapters (proxy default / GitHub direct), sync
 * log. Tokens are decrypted in memory for the duration of a fetch only (§12).
 */

import { normalizeSeverity, normalizeStatus, type BountyPlatform, type NormalizedReport } from "@ne0/domain";
import { db, uuid, type BountyReport } from "../db/db.js";
import { parseBountyFile } from "@ne0/domain";

export const PLATFORMS: { key: BountyPlatform; label: string; needsProxy: boolean }[] = [
  { key: "hackerone", label: "HackerOne", needsProxy: true },
  { key: "bugcrowd", label: "Bugcrowd", needsProxy: true },
  { key: "yeswehack", label: "YesWeHack", needsProxy: true },
  { key: "intigriti", label: "Intigriti", needsProxy: true },
  { key: "buck4bug", label: "Buck4Bug", needsProxy: true },
  { key: "ghsa", label: "GitHub (GHSA)", needsProxy: true },
];

export function platformLabel(p: BountyPlatform): string {
  return PLATFORMS.find((x) => x.key === p)?.label ?? "Custom";
}

/** Re-import updates in place, never duplicates (§7.7 dedupe key). */
export async function upsertReports(reports: NormalizedReport[]): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  for (const r of reports) {
    const existing = await db.bountyReports.where("[platform+reportRef]").equals([r.platform, r.reportRef]).first();
    if (existing) {
      await db.bountyReports.update(existing.id, {
        title: r.title,
        url: r.url ?? existing.url,
        severity: r.severity,
        rawSeverity: r.rawSeverity ?? existing.rawSeverity,
        status: r.status,
        statusRaw: r.statusRaw ?? existing.statusRaw,
        bountyAmount: r.bountyAmount ?? existing.bountyAmount,
        currency: r.currency ?? existing.currency,
        program: r.program ?? existing.program,
        asset: r.asset ?? existing.asset,
        reportedAt: r.reportedAt ?? existing.reportedAt,
        triagedAt: r.triagedAt ?? existing.triagedAt,
        resolvedAt: r.resolvedAt ?? existing.resolvedAt,
        disclosedAt: r.disclosedAt ?? existing.disclosedAt,
        lastActivityAt: r.lastActivityAt ?? existing.lastActivityAt,
        source: r.source,
        updatedAt: Date.now(),
      });
      updated += 1;
    } else {
      await db.bountyReports.add({
        id: uuid(),
        platform: r.platform,
        reportRef: r.reportRef,
        url: r.url,
        title: r.title,
        severity: r.severity,
        rawSeverity: r.rawSeverity,
        status: r.status,
        statusRaw: r.statusRaw,
        bountyAmount: r.bountyAmount,
        currency: r.currency,
        program: r.program,
        asset: r.asset,
        reportedAt: r.reportedAt,
        triagedAt: r.triagedAt,
        resolvedAt: r.resolvedAt,
        disclosedAt: r.disclosedAt,
        lastActivityAt: r.lastActivityAt ?? new Date().toISOString(),
        tagsCsv: r.tagsCsv,
        notesMd: r.notesMd,
        source: r.source,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      added += 1;
    }
  }
  return { added, updated };
}

export async function importBountyFile(text: string): Promise<{ added: number; updated: number; warnings: string[] }> {
  const { reports, warnings } = parseBountyFile(text);
  const { added, updated } = await upsertReports(reports);
  return { added, updated, warnings };
}

export type { BountyReport };
