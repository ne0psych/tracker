/**
 * Backup / import (guide §7.5) — versioned JSON archive of everything Ne0
 * owns, matching the guide's BackupDto shape so files round-trip with the
 * Android app (schema fidelity). Encrypted backups: AES-256-GCM with the
 * vault KDF (Argon2id) — header detection via the `ne0enc` magic.
 */

import { createVaultBlob, fromB64, openBytes, sealBytes, toB64, unlockVaultBlob } from "@ne0/crypto";
import { db } from "../db/db.js";
import type { Table } from "dexie";

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupDto {
  schemaVersion: number;
  exportedAt: string;
  plans: unknown[];
  planBlocks: unknown[];
  planLabs: unknown[];
  planMilestones: unknown[];
  planTopics: unknown[];
  planPhases: unknown[];
  planRuns: unknown[];
  goals: unknown[];
  keyResults: unknown[];
  habits: unknown[];
  habitLogs: unknown[];
  tasks: unknown[];
  journalEntries: unknown[];
  notes: unknown[];
  trackers: unknown[];
  trackerEntries: unknown[];
  pages: unknown[];
  pageWidgets: unknown[];
  parkedIdeas: unknown[];
  reminders: unknown[];
  focusSessions: unknown[];
  streakDays: unknown[];
  streakSettings: unknown[];
  reviews: unknown[];
  settings: unknown[];
  practiceProfiles?: unknown[];
  practiceLogs?: unknown[];
  readingList?: unknown[];
}

export async function exportBackup(): Promise<BackupDto> {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    plans: await db.plans.toArray(),
    planBlocks: await db.planBlocks.toArray(),
    planLabs: await db.planLabs.toArray(),
    planMilestones: await db.planMilestones.toArray(),
    planTopics: await db.planTopics.toArray(),
    planPhases: await db.planPhases.toArray(),
    planRuns: await db.planRuns.toArray(),
    goals: await db.goals.toArray(),
    keyResults: await db.keyResults.toArray(),
    habits: await db.habits.toArray(),
    habitLogs: await db.habitLogs.toArray(),
    tasks: await db.tasks.toArray(),
    journalEntries: await db.journalEntries.toArray(),
    notes: await db.notes.toArray(),
    trackers: await db.trackers.toArray(),
    trackerEntries: await db.trackerEntries.toArray(),
    pages: await db.pages.toArray(),
    pageWidgets: await db.pageWidgets.toArray(),
    parkedIdeas: await db.parkedIdeas.toArray(),
    reminders: await db.reminders.toArray(),
    focusSessions: await db.focusSessions.toArray(),
    streakDays: await db.streakDays.toArray(),
    streakSettings: await db.streakSettings.toArray(),
    reviews: await db.reviews.toArray(),
    settings: await db.settings.toArray(),
    practiceProfiles: await db.practiceProfiles.toArray(),
    practiceLogs: await db.practiceLogs.toArray(),
    readingList: await db.readingList.toArray(),
  } as BackupDto;
}

export interface EncryptedBackup {
  ne0enc: 1;
  kdf: { algo: "argon2id"; m: number; t: number; p: number };
  saltB64: string;
  iv: string;
  ct: string;
}

export async function exportEncryptedBackup(passphrase: string): Promise<EncryptedBackup> {
  const dto = await exportBackup();
  const { blob, dek } = await createVaultBlob(passphrase);
  const plaintext = new TextEncoder().encode(JSON.stringify(dto));
  const sealed = await sealBytes(dek, plaintext, "ne0-backup");
  return {
    ne0enc: 1,
    kdf: blob.kdf,
    saltB64: blob.saltB64,
    iv: sealed.iv,
    ct: sealed.ct,
  };
}

export function isEncryptedBackup(text: string): boolean {
  try {
    return (JSON.parse(text) as Partial<EncryptedBackup>).ne0enc === 1;
  } catch {
    return false;
  }
}

export async function decryptBackup(
  enc: EncryptedBackup,
  passphrase: string,
): Promise<BackupDto> {
  const dek = await unlockVaultBlob({ v: 1, kdf: enc.kdf, saltB64: enc.saltB64, wrapped: { iv: enc.iv, ct: enc.ct } }, passphrase);
  const bytes = await openBytes(dek, { iv: enc.iv, ct: enc.ct }, "ne0-backup");
  return JSON.parse(new TextDecoder().decode(bytes)) as BackupDto;
}

export interface ImportCounts {
  plans: number; goals: number; tasks: number; habits: number; blocks: number; journal: number;
  notes: number; trackers: number; milestones: number; reviews: number;
}

export function countBackup(dto: Partial<BackupDto>): ImportCounts {
  return {
    plans: dto.plans?.length ?? 0,
    goals: dto.goals?.length ?? 0,
    tasks: dto.tasks?.length ?? 0,
    habits: dto.habits?.length ?? 0,
    blocks: dto.planBlocks?.length ?? 0,
    journal: dto.journalEntries?.length ?? 0,
    notes: dto.notes?.length ?? 0,
    trackers: dto.trackers?.length ?? 0,
    milestones: dto.planMilestones?.length ?? 0,
    reviews: dto.reviews?.length ?? 0,
  };
}

/** Merge = add-only: records with the same ids are skipped (S23 semantics). */
export async function mergeBackup(dto: BackupDto): Promise<void> {
  const tables: { table: Table; rows: Record<string, unknown>[] }[] = [
    { table: db.plans, rows: (dto.plans ?? []) as Record<string, unknown>[] },
    { table: db.planBlocks, rows: (dto.planBlocks ?? []) as Record<string, unknown>[] },
    { table: db.planLabs, rows: (dto.planLabs ?? []) as Record<string, unknown>[] },
    { table: db.planMilestones, rows: (dto.planMilestones ?? []) as Record<string, unknown>[] },
    { table: db.planTopics, rows: (dto.planTopics ?? []) as Record<string, unknown>[] },
    { table: db.planPhases, rows: (dto.planPhases ?? []) as Record<string, unknown>[] },
    { table: db.planRuns, rows: (dto.planRuns ?? []) as Record<string, unknown>[] },
    { table: db.goals, rows: (dto.goals ?? []) as Record<string, unknown>[] },
    { table: db.keyResults, rows: (dto.keyResults ?? []) as Record<string, unknown>[] },
    { table: db.habits, rows: (dto.habits ?? []) as Record<string, unknown>[] },
    { table: db.habitLogs, rows: (dto.habitLogs ?? []) as Record<string, unknown>[] },
    { table: db.tasks, rows: (dto.tasks ?? []) as Record<string, unknown>[] },
    { table: db.journalEntries, rows: (dto.journalEntries ?? []) as Record<string, unknown>[] },
    { table: db.notes, rows: (dto.notes ?? []) as Record<string, unknown>[] },
    { table: db.trackers, rows: (dto.trackers ?? []) as Record<string, unknown>[] },
    { table: db.trackerEntries, rows: (dto.trackerEntries ?? []) as Record<string, unknown>[] },
    { table: db.pages, rows: (dto.pages ?? []) as Record<string, unknown>[] },
    { table: db.pageWidgets, rows: (dto.pageWidgets ?? []) as Record<string, unknown>[] },
    { table: db.parkedIdeas, rows: (dto.parkedIdeas ?? []) as Record<string, unknown>[] },
    { table: db.reminders, rows: (dto.reminders ?? []) as Record<string, unknown>[] },
    { table: db.focusSessions, rows: (dto.focusSessions ?? []) as Record<string, unknown>[] },
    { table: db.streakDays, rows: (dto.streakDays ?? []) as Record<string, unknown>[] },
    { table: db.streakSettings, rows: (dto.streakSettings ?? []) as Record<string, unknown>[] },
    { table: db.reviews, rows: (dto.reviews ?? []) as Record<string, unknown>[] },
    { table: db.settings, rows: (dto.settings ?? []) as Record<string, unknown>[] },
    { table: db.practiceProfiles, rows: (dto.practiceProfiles ?? []) as Record<string, unknown>[] },
    { table: db.practiceLogs, rows: (dto.practiceLogs ?? []) as Record<string, unknown>[] },
    { table: db.readingList, rows: (dto.readingList ?? []) as Record<string, unknown>[] },
  ];
  await db.transaction("rw", db.tables, async () => {
    for (const { table, rows } of tables) {
      const keyName = table.schema.primKey.name; // "id" | "date" | "key" | ...
      const existing = new Set((await table.toArray()).map((r) => (r as Record<string, unknown>)[keyName]));
      await table.bulkPut(rows.filter((r) => !existing.has(r[keyName])));
    }
  });
}

/** Replace = wipe + restore, after writing a safety snapshot (S25). */
export async function replaceBackup(dto: BackupDto): Promise<BackupDto> {
  const safety = await exportBackup();
  await db.transaction("rw", db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
    }
  });
  await mergeBackup(dto);
  return safety;
}

/** Safety snapshot object for localStorage-less persistence decisions. */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  triggerDownload(filename, blob);
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  const blob = new Blob([toCsv(rows)], { type: "text/csv" });
  triggerDownload(filename, blob);
}

export function triggerDownload(filename: string, blob: Blob): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// b64 re-exports kept for the encrypted dialog strength meter
export { fromB64, toB64 };
