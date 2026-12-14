/** Per-user encrypted snapshot sync with record-level conflict resolution. */

import { db } from "../db/db.js";
import { exportBackup, type BackupDto } from "./backup.js";
import { DEFAULT_KDF_PARAMS, deriveKek, fromB64, openBytes, sealBytes, toB64 } from "@ne0/crypto";

const API = "/v1/sync";
const TOKEN_KEY = "ne0.syncToken";
const SYNC_KEY_STR = "ne0.syncKey";
const DEVICE_KEY = "ne0.deviceId";
const BASELINE_KEY = "syncBaseline";
const DISABLED_KEY = "ne0.syncDisabled";
const SYNC_KEY_AAD = "ne0-sync-key-v1";

interface SyncKeyEnvelope {
  saltB64: string;
  kdf: { algo: "argon2id"; m: number; t: number; p: number };
  wrapped: { iv: string; ct: string };
}

const SYNC_TABLES = [
  "plans", "planBlocks", "planBlockLogs", "planLabs", "planMilestones", "planTopics", "planPhases", "planTracks", "planRuns",
  "goals", "keyResults", "habits", "habitLogs", "tasks", "journalEntries", "notes", "trackers",
  "trackerEntries", "pages", "pageWidgets", "parkedIdeas", "reminders", "focusSessions", "streakDays",
  "streakSettings", "reviews", "settings", "practiceProfiles", "practiceLogs", "readingList", "bountyReports",
] as const;

type SyncTableName = (typeof SYNC_TABLES)[number];
type Stamp = { at: number; device: string };
interface SyncState {
  v: 3;
  snapshot: BackupDto;
  versions: Record<string, Stamp>;
  tombstones: Record<string, Stamp>;
  updatedAt: number;
  deviceId: string;
}

export interface SyncDevice {
  device_id: string;
  updated_at: number;
  size: number;
}

export type SyncStatus = "off" | "idle" | "syncing" | "error";
export interface SyncUiState {
  status: SyncStatus;
  lastSyncedAt?: number;
  error?: string;
}

let uiState: SyncUiState = { status: "off" };
const listeners = new Set<(state: SyncUiState) => void>();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let periodicTimer: ReturnType<typeof setInterval> | null = null;
let activeSync: Promise<{ pulled: number; pushed: boolean }> | null = null;
let rerunAfterActiveSync = false;
let localMutationVersion = 0;
let hooksInstalled = false;
let applyingRemote = false;

function publish(next: SyncUiState): void {
  uiState = next;
  for (const listener of listeners) listener(uiState);
}

export function getSyncState(): SyncUiState {
  return uiState;
}

export function subscribeSync(listener: (state: SyncUiState) => void): () => void {
  listeners.add(listener);
  listener(uiState);
  return () => listeners.delete(listener);
}

export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function credentials(): { token: string; syncKey: string } | null {
  const token = localStorage.getItem(TOKEN_KEY);
  const syncKey = localStorage.getItem(SYNC_KEY_STR);
  return token && syncKey ? { token, syncKey } : null;
}

function clearCredentials(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SYNC_KEY_STR);
}

export function isEnrolled(): boolean {
  return localStorage.getItem(DISABLED_KEY) !== "1" && credentials() !== null;
}

/** Each device receives the same per-user sync key and its own revocable token. */
export async function enroll(): Promise<boolean> {
  if (localStorage.getItem(DISABLED_KEY) === "1") return false;
  if (localStorage.getItem(TOKEN_KEY)) return true;
  try {
    const res = await fetch(`${API}/register`, { method: "POST", cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json() as { token?: string };
    if (!data.token || !/^[0-9a-f]{64}$/i.test(data.token)) return false;
    localStorage.setItem(TOKEN_KEY, data.token);
    return true;
  } catch {
    return false;
  }
}

function hexBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("This device has invalid sync credentials.");
  return new Uint8Array(hex.match(/.{2}/g)!.map((part) => Number.parseInt(part, 16)));
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function wrapSyncKey(rawKey: Uint8Array, passphrase: string): Promise<SyncKeyEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kdf = DEFAULT_KDF_PARAMS;
  const kek = await deriveKek(passphrase, salt, kdf);
  const wrapped = await sealBytes(kek, rawKey, SYNC_KEY_AAD);
  return { saltB64: toB64(salt), kdf, wrapped };
}

async function unwrapSyncKey(envelope: SyncKeyEnvelope, passphrase: string): Promise<string> {
  if (envelope.kdf?.algo !== "argon2id" || envelope.kdf.m !== 65536 || envelope.kdf.t !== 3 || envelope.kdf.p !== 1) {
    throw new Error("Unsupported sync key envelope. Update Ne0 on this device.");
  }
  const kek = await deriveKek(passphrase, fromB64(envelope.saltB64), envelope.kdf);
  const raw = await openBytes(kek, envelope.wrapped, SYNC_KEY_AAD);
  if (raw.length !== 32) throw new Error("The sync key envelope is invalid.");
  return toHex(raw);
}

/** Connects or unlocks this device without exposing the shared key to the server. */
export async function connectSync(passphrase: string): Promise<void> {
  if (passphrase.length < 8) throw new Error("Use the same sync passphrase on each device (at least 8 characters).");
  localStorage.removeItem(DISABLED_KEY);
  if (!(await enroll())) throw new Error("Sign in again before connecting sync.");

  const keyRes = await authedFetch("/key");
  if (!keyRes.ok) throw new Error(`Could not load the sync key envelope (${keyRes.status}).`);
  const state = await keyRes.json() as { envelope?: SyncKeyEnvelope | null; legacyKeyExists?: boolean; legacyKey?: string | null };
  const localKey = localStorage.getItem(SYNC_KEY_STR);
  let keyHex: string;

  if (state.envelope) {
    keyHex = await unwrapSyncKey(state.envelope, passphrase);
    if (localKey && localKey.toLowerCase() !== keyHex.toLowerCase()) {
      throw new Error("This device has a different sync key. Keep its current data safe before reconnecting.");
    }
  } else {
    const candidateKey = localKey ?? (state.legacyKey && /^[0-9a-f]{64}$/i.test(state.legacyKey) ? state.legacyKey : null) ??
      (state.legacyKeyExists ? null : toHex(crypto.getRandomValues(new Uint8Array(32))));
    if (!candidateKey) throw new Error("The old sync key could not be recovered. Keep another synced device connected and contact support before clearing its data.");
    keyHex = candidateKey;
    const envelope = await wrapSyncKey(hexBytes(keyHex), passphrase);
    const saveRes = await authedFetch("/key", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
    });
    if (!saveRes.ok) {
      if (saveRes.status !== 409) throw new Error(`Could not protect the sync key (${saveRes.status}).`);
      const winnerRes = await authedFetch("/key");
      if (!winnerRes.ok) throw new Error(`Could not read the configured sync key (${winnerRes.status}).`);
      const winner = await winnerRes.json() as { envelope?: SyncKeyEnvelope | null };
      if (!winner.envelope) throw new Error("Another device is configuring sync. Try again in a moment.");
      keyHex = await unwrapSyncKey(winner.envelope, passphrase);
      if (localKey && localKey.toLowerCase() !== keyHex.toLowerCase()) {
        throw new Error("This device has a different sync key. Keep its current data safe before reconnecting.");
      }
    }
  }

  localStorage.setItem(SYNC_KEY_STR, keyHex);
  await syncNow();
}

export async function syncEncryptionState(): Promise<{ protected: boolean; legacy: boolean }> {
  if (!localStorage.getItem(TOKEN_KEY)) return { protected: false, legacy: false };
  const res = await authedFetch("/key");
  if (!res.ok) throw new Error(`Could not check sync encryption (${res.status}).`);
  const state = await res.json() as { envelope?: SyncKeyEnvelope | null; legacyKeyExists?: boolean };
  return { protected: !!state.envelope, legacy: !!state.legacyKeyExists };
}

async function importKey(hex: string): Promise<CryptoKey> {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("This device has invalid sync credentials. Reconnect sync in Settings.");
  const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token && !(await enroll())) throw new Error("Sign in again to connect this device to sync.");
  token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Could not connect this device to sync.");

  const request = (token: string) => fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` },
  });
  let res = await request(token);
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    if (!(await enroll())) throw new Error("Sync authorization expired. Sign in again and retry.");
    token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error("Could not reconnect sync.");
    res = await request(token);
  }
  return res;
}

function b64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function unb64(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function seal(key: CryptoKey, text: string): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return { iv: b64(iv), ciphertext: b64(new Uint8Array(encrypted)) };
}

async function open(key: CryptoKey, blob: { iv: string; ciphertext: string }): Promise<string> {
  const iv = unb64(blob.iv);
  const ciphertext = unb64(blob.ciphertext);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv.buffer as ArrayBuffer }, key, ciphertext.buffer as ArrayBuffer);
  return new TextDecoder().decode(plaintext);
}

function rowKey(table: SyncTableName, row: Record<string, unknown>): string {
  const primaryKey = table === "notes" ? row.uuid : row[db.table(table).schema.primKey.name];
  if (primaryKey === undefined || primaryKey === null) throw new Error(`Cannot sync ${table} record without a primary key.`);
  return `${table}:${JSON.stringify(primaryKey)}`;
}

function rowsOf(dto: BackupDto, table: SyncTableName): Record<string, unknown>[] {
  return ((dto as unknown as Record<string, unknown[]>)[table] ?? []) as Record<string, unknown>[];
}

function normalizeRow(table: SyncTableName, input: Record<string, unknown>): Record<string, unknown> {
  if (table !== "notes") return input;
  const { rowid: _rowid, ...stable } = input;
  return stable;
}

function comparable(table: SyncTableName, row: Record<string, unknown>): string {
  const stable = normalizeRow(table, row);
  return JSON.stringify(Object.fromEntries(Object.entries(stable).sort(([a], [b]) => a.localeCompare(b))));
}

function stampFromRow(row: Record<string, unknown>, fallback: Stamp): Stamp {
  const at = [row.updatedAt, row.createdAt, row.doneAt, row.completedAt]
    .find((value): value is number => typeof value === "number" && Number.isFinite(value));
  return at === undefined ? fallback : { at, device: fallback.device };
}

function compareStamp(a: Stamp, b: Stamp): number {
  return a.at - b.at || a.device.localeCompare(b.device);
}

function sameStamp(a: Stamp | undefined, b: Stamp | undefined): boolean {
  return !!a && !!b && a.at === b.at && a.device === b.device;
}

function createLocalState(snapshot: BackupDto, base: SyncState | null, id: string): SyncState {
  const now = Date.now();
  const fallback = { at: now, device: id };
  const versions: Record<string, Stamp> = { ...(base?.versions ?? {}) };
  const tombstones: Record<string, Stamp> = { ...(base?.tombstones ?? {}) };

  for (const table of SYNC_TABLES) {
    const before = new Map((base ? rowsOf(base.snapshot, table) : []).map((row) => [rowKey(table, row), row]));
    const current = new Map(rowsOf(snapshot, table).map((row) => [rowKey(table, row), row]));
    for (const [key, row] of current) {
      const previous = before.get(key);
      if ((previous && comparable(table, previous) !== comparable(table, row)) || (!previous && base)) {
        versions[key] = fallback;
        delete tombstones[key];
      } else if (!versions[key]) {
        versions[key] = stampFromRow(row, base ? { at: base.updatedAt, device: base.deviceId } : fallback);
      }
    }
    for (const key of before.keys()) {
      if (!current.has(key)) {
        tombstones[key] = fallback;
        delete versions[key];
      }
    }
  }

  return { v: 3, snapshot, versions, tombstones, updatedAt: now, deviceId: id };
}

function asSyncState(raw: unknown, fallback: { deviceId: string; updatedAt: number }): SyncState {
  if (raw && typeof raw === "object" && (raw as { v?: unknown }).v === 3) {
    const state = raw as SyncState;
    if (state.snapshot && state.versions && state.tombstones) return state;
  }
  // Upgrade older per-device backup snapshots without losing their contents.
  const snapshot = raw as BackupDto;
  if (!snapshot || !Array.isArray(snapshot.plans)) throw new Error("A synced device sent an unsupported snapshot.");
  const versions: Record<string, Stamp> = {};
  const fallbackStamp = { at: fallback.updatedAt, device: fallback.deviceId };
  for (const table of SYNC_TABLES) {
    for (const row of rowsOf(snapshot, table)) versions[rowKey(table, row)] = stampFromRow(row, fallbackStamp);
  }
  return { v: 3, snapshot, versions, tombstones: {}, updatedAt: fallback.updatedAt, deviceId: fallback.deviceId };
}

function mergeStates(states: SyncState[]): SyncState {
  const latestRows = new Map<string, { table: SyncTableName; row: Record<string, unknown>; stamp: Stamp }>();
  const tombstones: Record<string, Stamp> = {};

  for (const state of states) {
    for (const [key, stamp] of Object.entries(state.tombstones)) {
      if (!tombstones[key] || compareStamp(stamp, tombstones[key]!) > 0) tombstones[key] = stamp;
    }
    for (const table of SYNC_TABLES) {
      for (const row of rowsOf(state.snapshot, table)) {
        const key = rowKey(table, row);
        const stamp = state.versions[key] ?? stampFromRow(row, { at: state.updatedAt, device: state.deviceId });
        const current = latestRows.get(key);
        if (!current || compareStamp(stamp, current.stamp) > 0) latestRows.set(key, { table, row: normalizeRow(table, row), stamp });
      }
    }
  }

  // Keep deletion markers only until every known snapshot has either observed
  // the deletion or has never contained that record. This bounds old tombstones
  // without letting a stale, still-listed device resurrect deleted rows.
  for (const [key, deletedAt] of Object.entries(tombstones)) {
    const acknowledged = states.every((state) => {
      const rowVersion = state.versions[key];
      const rowDeletion = state.tombstones[key];
      const hasRow = SYNC_TABLES.some((table) => rowsOf(state.snapshot, table).some((row) => rowKey(table, row) === key));
      return (!!rowDeletion && compareStamp(rowDeletion, deletedAt) >= 0) ||
        (rowVersion ? compareStamp(rowVersion, deletedAt) > 0 : !hasRow);
    });
    if (acknowledged) delete tombstones[key];
  }

  const snapshot = { ...states[0]!.snapshot } as BackupDto;
  const versions: Record<string, Stamp> = {};
  for (const table of SYNC_TABLES) {
    const rows: Record<string, unknown>[] = [];
    for (const [key, entry] of latestRows) {
      if (entry.table !== table) continue;
      const deletedAt = tombstones[key];
      if (deletedAt && compareStamp(entry.stamp, deletedAt) <= 0) continue;
      rows.push(entry.row);
      versions[key] = entry.stamp;
    }
    (snapshot as unknown as Record<string, unknown[]>)[table] = rows;
  }
  return { v: 3, snapshot, versions, tombstones, updatedAt: Date.now(), deviceId: "merged" };
}

function noteTokens(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 2))];
}

async function applySnapshot(snapshot: BackupDto): Promise<void> {
  applyingRemote = true;
  try {
    const tables = [...SYNC_TABLES.map((name) => db.table(name)), db.noteFts];
    await db.transaction("rw", tables, async () => {
      for (const name of SYNC_TABLES) {
        const table = db.table(name);
        const rows = rowsOf(snapshot, name).map((row) => normalizeRow(name, row));
        await table.clear();
        if (name === "notes") {
          await table.bulkAdd(rows);
        } else {
          await table.bulkPut(rows);
        }
      }
      await db.noteFts.clear();
      for (const note of rowsOf(snapshot, "notes")) {
        const body = `${String(note.title ?? "")} ${String(note.body ?? "")}`;
        const tokens = noteTokens(body);
        if (tokens.length) await db.noteFts.bulkAdd(tokens.map((token) => ({ noteId: String(note.uuid), token })));
      }
    });
  } finally {
    applyingRemote = false;
  }
}

async function readBaseline(): Promise<SyncState | null> {
  const row = await db.meta.get(BASELINE_KEY);
  if (!row) return null;
  try {
    const state = JSON.parse(row.value) as SyncState;
    return state.v === 3 ? state : null;
  } catch {
    return null;
  }
}

async function writeBaseline(state: SyncState): Promise<void> {
  await db.meta.put({ key: BASELINE_KEY, value: JSON.stringify(state) });
}

export async function syncNow(): Promise<{ pulled: number; pushed: boolean }> {
  if (activeSync) {
    rerunAfterActiveSync = true;
    return activeSync;
  }

  const run = (async () => {
    let result = { pulled: 0, pushed: false };
    do {
      rerunAfterActiveSync = false;
      const versionAtStart = localMutationVersion;
      result = await performSync();
      if (localMutationVersion !== versionAtStart) rerunAfterActiveSync = true;
    } while (rerunAfterActiveSync);
    return result;
  })();
  activeSync = run;
  try {
    return await run;
  } finally {
    if (activeSync === run) activeSync = null;
    // A request can arrive after the loop's final check but before the shared
    // promise settles. Preserve it as a fresh pass instead of losing the write.
    if (rerunAfterActiveSync) {
      rerunAfterActiveSync = false;
      queueMicrotask(() => { void syncNow().catch(() => {}); });
    }
  }
}

async function performSync(): Promise<{ pulled: number; pushed: boolean }> {
  publish({ ...uiState, status: "syncing", error: undefined });
  try {
    let creds = credentials();
    if (!creds && !(await enroll())) throw new Error("Sign in again to connect this device to sync.");
    creds = credentials();
    if (!creds) throw new Error("Could not connect this device to sync.");
    const key = await importKey(creds.syncKey);
    const localDevice = deviceId();
    const manifestRes = await authedFetch("/manifest");
    if (!manifestRes.ok) throw new Error(`Could not read the sync device list (${manifestRes.status}).`);
    const manifest = await manifestRes.json() as { devices?: SyncDevice[] };
    if (!Array.isArray(manifest.devices)) throw new Error("The sync device list had an invalid response.");

    const remoteStates: SyncState[] = [];
    for (const device of manifest.devices.filter((entry) => entry.device_id !== localDevice)) {
      const res = await authedFetch(`/pull/${encodeURIComponent(device.device_id)}`);
      if (!res.ok) throw new Error(`Could not download sync data from device ${device.device_id} (${res.status}).`);
      const encrypted = await res.json() as { iv?: unknown; ciphertext?: unknown; ct?: unknown };
      const ciphertext = typeof encrypted.ciphertext === "string" ? encrypted.ciphertext : encrypted.ct;
      if (typeof encrypted.iv !== "string" || typeof ciphertext !== "string") {
        throw new Error(`Sync data from device ${device.device_id} is incomplete.`);
      }
      const plaintext = await open(key, { iv: encrypted.iv, ciphertext });
      remoteStates.push(asSyncState(JSON.parse(plaintext), { deviceId: device.device_id, updatedAt: device.updated_at }));
    }

    // Refresh after network reads so local edits made during the pull are included.
    const current = await exportBackup();
    const base = await readBaseline();
    const local = createLocalState(current, base, localDevice);
    const merged = mergeStates([local, ...remoteStates]);
    await applySnapshot(merged.snapshot);

    const finalSnapshot = await exportBackup();
    const outgoing: SyncState = { ...merged, snapshot: finalSnapshot, updatedAt: Date.now(), deviceId: localDevice };
    const sealed = await seal(key, JSON.stringify(outgoing));
    const pushRes = await authedFetch(`/push/${encodeURIComponent(localDevice)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ v: 3, deviceId: localDevice, sealedAt: new Date(outgoing.updatedAt).toISOString(), ...sealed }),
    });
    if (!pushRes.ok) throw new Error(`Could not upload this device snapshot (${pushRes.status}).`);
    await writeBaseline(outgoing);
    const at = Date.now();
    publish({ status: "idle", lastSyncedAt: at });
    return { pulled: remoteStates.length, pushed: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    publish({ ...uiState, status: "error", error: message });
    throw error;
  }
}

export async function manifest(): Promise<SyncDevice[]> {
  const res = await authedFetch("/manifest");
  if (!res.ok) throw new Error(`Sync device list failed (${res.status}).`);
  const { devices } = await res.json() as { devices: SyncDevice[] };
  return devices;
}

/** Disable sync on this device only; other devices remain connected. */
export async function disableSync(): Promise<void> {
  localStorage.setItem(DISABLED_KEY, "1");
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      await fetch(`${API}/token`, {
        method: "DELETE",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Clear local credentials even when the device is offline.
    }
  }
  clearCredentials();
  publish({ status: "off" });
}

/** Called directly for relevant writes; DB hooks also cover mutations in older screens. */
export function touchSync(): void {
  if (applyingRemote) return;
  localMutationVersion += 1;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => void runAutoSync(), 2000);
}

async function runAutoSync(): Promise<void> {
  if (localStorage.getItem(DISABLED_KEY) === "1" || !credentials()) return;
  try {
    await syncNow();
  } catch {
    // Sync errors remain visible in Settings and retry on the next mutation or wake.
  }
}

function watchDatabaseWrites(): void {
  if (hooksInstalled) return;
  hooksInstalled = true;
  for (const table of db.tables) {
    if (table.name === "meta" || table.name === "noteFts") continue;
    table.hook("creating").subscribe(() => { if (!applyingRemote) touchSync(); });
    table.hook("updating").subscribe(() => { if (!applyingRemote) touchSync(); });
    table.hook("deleting").subscribe(() => { if (!applyingRemote) touchSync(); });
  }
}

export function initAutoSync(): void {
  watchDatabaseWrites();
  publish({ status: isEnrolled() ? "idle" : "off", lastSyncedAt: uiState.lastSyncedAt });
  if (isEnrolled()) setTimeout(() => void runAutoSync(), 1500);
  periodicTimer = setInterval(() => void runAutoSync(), 180_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void runAutoSync();
  });
  window.addEventListener("pagehide", () => {
    if (isEnrolled()) void syncNow().catch(() => {});
  });
}

export { deviceId as syncDeviceId };
