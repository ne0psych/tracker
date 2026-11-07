/**
 * Bounty data layer (S28): dedupe/merge on (platform, reportRef), vault-sealed
 * credentials, platform fetch adapters (proxy default / GitHub direct), sync
 * log. Tokens are decrypted in memory for the duration of a fetch only (§12).
 */

import {
  normalizeSeverity,
  normalizeStatus,
  type BountyAdapter,
  type BountyPlatform,
  type NormalizedReport,
} from "@ne0/domain";
import { openText, sealText } from "@ne0/crypto";
import { db, uuid, type BountyAccount, type BountyReport } from "../db/db.js";
import { useVault } from "../state/vault.js";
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

/** Seals a platform token under the vault DEK, bound to the platform via AAD. */
export async function storeCredential(platform: BountyPlatform, token: string): Promise<void> {
  const dek = useVault.getState().dek;
  if (!dek) throw new Error("Unlock the vault first (Settings → Vault & Sync).");
  const sealed = await sealText(dek, token, `bounty:${platform}`);
  const existing = await db.bountyAccounts.get(platform);
  await db.bountyAccounts.put({
    platform,
    handle: existing?.handle,
    credRef: JSON.stringify(sealed),
    fetchMode: existing?.fetchMode ?? "proxy",
    lastSyncAt: existing?.lastSyncAt,
  });
}

export async function clearCredential(platform: BountyPlatform): Promise<void> {
  await db.bountyAccounts.update(platform, { credRef: undefined, lastSyncAt: undefined });
}

/** Decrypts in memory for the duration of the fetch only. */
async function readCredential(platform: BountyPlatform): Promise<string | null> {
  const dek = useVault.getState().dek;
  const acct = await db.bountyAccounts.get(platform);
  if (!dek || !acct?.credRef) return null;
  try {
    return await openText(dek, JSON.parse(acct.credRef) as { iv: string; ct: string }, `bounty:${platform}`);
  } catch {
    return null;
  }
}

/** Platform adapters — the only modules allowed to construct platform URLs (§7.7). */
interface AdapterImpl extends BountyAdapter {
  path: string;
  buildHeaders: (cred: string) => Record<string, string>;
  normalize: (payload: string) => NormalizedReport[];
}

const hackeroneAdapter: AdapterImpl = {
  platform: "hackerone",
  needsProxy: true,
  path: "/v1/hackers/reports",
  // H1 auth = Basic "email:api_token". If the user saved only the token,
  // compose it with the handle (their H1 email) stored on the account row.
  buildHeaders: (cred) => {
    let value = cred;
    if (!value.startsWith("Basic ") && !value.includes(":")) {
      // no email part — the caller should have composed it; still try raw
      value = btoa(value);
    }
    return { Authorization: value.startsWith("Basic ") ? value : `Basic ${value}` };
  },
  normalize: (payload) => {
    const parsed = JSON.parse(payload) as { data?: Record<string, unknown>[] | Record<string, unknown> };
    const rows = Array.isArray(parsed.data) ? parsed.data : parsed.data ? [parsed.data] : [];
    return rows.flatMap((row) => {
      const attrs = (row.attributes ?? {}) as Record<string, unknown>;
      const id = String(row.id ?? "");
      if (!id || !attrs.title) return [];
      const rel = (row.relationships ?? {}) as Record<string, unknown>;
      const bounty = (rel.bounty as { data?: { amount?: number } } | undefined)?.data;
      return [{
        platform: "hackerone" as const,
        reportRef: id,
        url: `https://hackerone.com/reports/${id}`,
        title: String(attrs.title),
        severity: normalizeSeverity(attrs.severity_rating as string | undefined),
        status: normalizeStatus(attrs.state as string | undefined),
        bountyAmount: bounty?.amount,
        currency: bounty?.amount !== undefined ? "USD" : undefined,
        reportedAt: attrs.reported_at as string | undefined,
        lastActivityAt: (attrs.last_activity_at as string | undefined) ?? undefined,
        source: "fetch" as const,
      }];
    });
  },
  testConnection: async (cred) => Boolean(cred),
  fetchReports: async (cred) => {
    const account = await db.bountyAccounts.get("hackerone");
    let header: string = hackeroneAdapter.buildHeaders(cred).Authorization ?? `Basic ${btoa(cred)}`;
    if (!cred.includes(":") && account?.handle) {
      // compose email:token → Basic
      header = `Basic ${btoa(`${account.handle}:${cred}`)}`;
    }
    if (!cred.includes(":") && !account?.handle) {
      throw new Error("HackerOne needs your sign-in email with the token — edit the connection and put your H1 email in the handle field.");
    }
    const res = await fetch(`/v1/bounty/proxy/hackerone${hackeroneAdapter.path}`, { headers: { Authorization: header, Accept: "application/json" } });
    if (res.status === 401) throw new Error("HackerOne rejected the credentials — use your H1 sign-in email + API token as `email:token`.");
    if (!res.ok) throw new Error(`HackerOne fetch failed (${res.status})`);
    return hackeroneAdapter.normalize(await res.text());
  },
};

const ghsaAdapter: AdapterImpl = {
  platform: "ghsa",
  needsProxy: true, // browser-direct is blocked by connect-src 'self' — proxy it
  path: "/user/security-advisories?per_page=100",
  buildHeaders: (cred) => ({ Authorization: `Bearer ${cred}` }),
  normalize: (payload) => {
    const rows = JSON.parse(payload) as Record<string, unknown>[];
    return rows.flatMap((row) => {
      const ghsa = row.ghsa_id as string | undefined;
      const summary = (row.summary ?? row.cve_id) as string | undefined;
      if (!ghsa || !summary) return [];
      return [{
        platform: "ghsa" as const,
        reportRef: ghsa,
        url: (row.html_url as string | undefined) ?? `https://github.com/advisories/${ghsa}`,
        title: String(summary),
        severity: normalizeSeverity(row.severity as string | undefined),
        status: "resolved" as const,
        program: row.cve_id as string | undefined,
        reportedAt: row.published_at as string | undefined,
        lastActivityAt: (row.updated_at as string | undefined) ?? undefined,
        source: "fetch" as const,
      }];
    });
  },
  testConnection: async (cred) => Boolean(cred),
  fetchReports: async (cred) => {
    const res = await fetch(`/v1/bounty/proxy/ghsa${ghsaAdapter.path}`, { headers: { ...ghsaAdapter.buildHeaders(cred), Accept: "application/vnd.github+json" } });
    if (res.status === 401) throw new Error("GitHub rejected the token — use a PAT with security-events or repo scope.");
    if (!res.ok) throw new Error(`GitHub fetch failed (${res.status})`);
    return ghsaAdapter.normalize(await res.text());
  },
};

export const adapters: Record<string, AdapterImpl> = {
  hackerone: hackeroneAdapter,
  ghsa: ghsaAdapter,
};

export async function fetchPlatform(platform: BountyPlatform): Promise<{ added: number; updated: number }> {
  const acct = await db.bountyAccounts.get(platform);
  const adapter = adapters[platform];
  let ok = false;
  let fetched = 0;
  let message: string | undefined;
  let added = 0;
  let updated = 0;
  try {
    if (!adapter) throw new Error(`No adapter for ${platform} — use manual entry or file import.`);
    const cred = await readCredential(platform);
    if (!cred) throw new Error("No credential stored — connect the platform first.");
    const reports = await adapter.fetchReports(cred);
    const res = await upsertReports(reports);
    added = res.added;
    updated = res.updated;
    fetched = reports.length;
    ok = true;
  } catch (e) {
    message = e instanceof Error ? e.message : "Fetch failed";
  }
  await db.bountySyncLog.add({ platform, at: Date.now(), ok, fetched, message });
  if (ok) await db.bountyAccounts.update(platform, { lastSyncAt: Date.now() });
  return { added, updated };
}

export async function accountsSnapshot(): Promise<BountyAccount[]> {
  return db.bountyAccounts.toArray();
}

export async function recentSyncLog(limit = 20) {
  return db.bountySyncLog.orderBy("at").reverse().limit(limit).toArray();
}

export type { BountyReport };
