/**
 * Automatic cross-device sync (guide §8.3, simplified for a personal deployment).
 *
 * Zero-config: when you're signed in, the device auto-enrolls (registers a
 * sync token with the server), pulls other devices' snapshots, merges them
 * in, and pushes its own state — after mutations (debounced), on load, and
 * when you return to the tab. No buttons required.
 *
 * Encryption: every device of a user shares a per-user sync key issued by
 * the server at registration; blobs are AES-256-GCM encrypted with it before
 * upload. The server stores ciphertext and the key in its own D1 — this is
 * encrypted-at-rest sync on your own infrastructure, not E2EE (explicit
 * product decision: the priority is "just works on mobile").
 *
 * Merge semantics: add-only with stable ids — re-importing updates in place,
 * never duplicates. Deletions don't propagate yet (known limitation).
 */

import { openText, sealText } from "@ne0/crypto";
import { db } from "../db/db.js";
import { exportBackup, mergeBackup, type BackupDto } from "./backup.js";

const API = "/v1/sync";
const TOKEN_KEY = "ne0.syncToken";
const SYNC_KEY_STR = "ne0.syncKey";
const DEVICE_KEY = "ne0.deviceId";

export interface SyncDevice {
  device_id: string;
  updated_at: number;
  size: number;
}

export type SyncStatus = "off" | "idle" | "syncing" | "error";

function deviceId(): string {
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

export function isEnrolled(): boolean {
  return credentials() !== null;
}

/** Auto-enroll: registers this device with the server (requires a gate session). */
export async function enroll(): Promise<boolean> {
  try {
    const res = await fetch(`${API}/register`, { method: "POST" });
    if (!res.ok) return false;
    const data = await res.json() as { token: string; syncKey: string };
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(SYNC_KEY_STR, data.syncKey);
    return true;
  } catch {
    return false;
  }
}

function importKey(hex: string): Promise<CryptoKey> {
  const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

/** Pull other devices' snapshots, merge add-only, then push merged state. */
export async function syncNow(): Promise<{ pulled: number; pushed: boolean }> {
  const creds = credentials();
  if (!creds) throw new Error("not enrolled");
  const key = await importKey(creds.syncKey);
  const headers = authHeaders(creds.token);

  // 1. pull + merge other devices
  let pulled = 0;
  const manifestRes = await fetch(`${API}/manifest`, { headers });
  if (manifestRes.ok) {
    const { devices } = await manifestRes.json() as { devices: SyncDevice[] };
    for (const d of devices.filter((x) => x.device_id !== deviceId())) {
      try {
        const res = await fetch(`${API}/pull/${d.device_id}`, { headers });
        if (!res.ok) continue;
        const blob = await res.json() as { ciphertext: string; iv: string };
        const pt = await openBlob(key, blob);
        await mergeBackup(JSON.parse(pt) as BackupDto);
        pulled += 1;
      } catch { /* skip malformed/undecryptable blob */ }
    }
  }

  // 2. push merged local state
  const dto = await exportBackup();
  const sealed = await sealBlob(key, JSON.stringify(dto));
  const pushRes = await fetch(`${API}/push/${deviceId()}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ v: 2, deviceId: deviceId(), sealedAt: new Date().toISOString(), ...sealed }),
  });
  if (!pushRes.ok) throw new Error(`push failed (${pushRes.status})`);
  return { pulled, pushed: true };
}

async function sealBlob(key: CryptoKey, text: string): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  // chunk-safe base64 — spread on large arrays overflows the stack
  const b64 = (b: Uint8Array) => {
    let bin = "";
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

async function openBlob(key: CryptoKey, blob: { iv: string; ciphertext: string }): Promise<string> {
  const b64ToBytes = (s: string) => {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(blob.iv) }, key, b64ToBytes(blob.ciphertext));
  return new TextDecoder().decode(pt);
}

export async function manifest(): Promise<SyncDevice[]> {
  const creds = credentials();
  if (!creds) throw new Error("not enrolled");
  const res = await fetch(`${API}/manifest`, { headers: authHeaders(creds.token) });
  if (!res.ok) throw new Error(`manifest failed (${res.status})`);
  const { devices } = await res.json() as { devices: SyncDevice[] };
  return devices;
}

export async function disableSync(): Promise<void> {
  const creds = credentials();
  if (creds) {
    try {
      await fetch(`${API}/tokens`, { method: "DELETE", headers: authHeaders(creds.token) });
    } catch { /* already gone */ }
  }
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SYNC_KEY_STR);
}

/* ── Automatic sync ───────────────────────────────────────────────────── */

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let periodicTimer: ReturnType<typeof setInterval> | null = null;
let syncing = false;

/** Called after mutations — debounced sync ~4s later. */
export function touchSync(): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => void runAutoSync(), 4000);
}

async function runAutoSync(): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    // zero-config: auto-enroll this device whenever a gate session exists
    if (!isEnrolled()) {
      const ok = await enroll();
      if (!ok) return;
    }
    await syncNow();
  } catch { /* offline / not signed in — retried on next trigger */ }
  finally { syncing = false; }
}

/** Boot: pull+merge+push, then keep a periodic loop and visibility hooks. */
export function initAutoSync(): void {
  // initial sync shortly after boot
  setTimeout(() => void runAutoSync(), 1500);
  // periodic loop every 3 minutes
  periodicTimer = setInterval(() => void runAutoSync(), 180_000);
  // sync when returning to the tab (phone office use!)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void runAutoSync();
  });
  // push on page hide — capture work before closing the tab/app
  window.addEventListener("pagehide", () => {
    if (isEnrolled()) void syncNow().catch(() => {});
  });
}

export { runAutoSync, deviceId as syncDeviceId };
