/**
 * Sync client (§8.3): push/pull E2EE blobs. The DEK encrypts a BackupDto per
 * device; the server stores ciphertext only. Last-writer-wins per record via
 * add-only merge on pull, then a push of local state. Sync tokens are sealed
 * under the vault DEK — never in plaintext storage (§12).
 */

import { openText, sealText, fromB64, toB64 } from "@ne0/crypto";
import { db } from "../db/db.js";
import { exportBackup, mergeBackup, type BackupDto } from "./backup.js";
import { useVault } from "../state/vault.js";

const API = "/v1/sync";

function deviceId(): string {
  let id = localStorage.getItem("ne0.deviceId");
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
    localStorage.setItem("ne0.deviceId", id);
  }
  return id;
}

async function authHeaders(): Promise<HeadersInit> {
  const dek = useVault.getState().dek;
  const row = await db.meta.get("syncTokenSealed");
  if (!dek || !row) throw new Error("Sync is not unlocked");
  const token = await openText(dek, JSON.parse(row.value) as { iv: string; ct: string }, "sync-token");
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export interface SyncDevice {
  device_id: string;
  updated_at: number;
  size: number;
}

export async function isSyncEnabled(): Promise<boolean> {
  return (await db.meta.get("syncTokenSealed")) !== undefined;
}

/** Enables sync: registers a token and seals it under the vault DEK. */
export async function enableSync(): Promise<void> {
  const vault = useVault.getState();
  if (!vault.dek) throw new Error("Unlock the vault first");
  const res = await fetch(`${API}/register`, { method: "POST" });
  if (!res.ok) throw new Error(`Register failed (${res.status})`);
  const { token } = (await res.json()) as { token: string };
  const sealed = await sealText(vault.dek, token, "sync-token");
  await db.meta.put({ key: "syncTokenSealed", value: JSON.stringify(sealed) });
  await push();
}

export async function disableSync(): Promise<void> {
  try {
    const headers = await authHeaders();
    await fetch(`${API}/tokens`, { method: "DELETE", headers });
  } catch {
    /* token already gone */
  }
  await db.meta.delete("syncTokenSealed");
}

export async function manifest(): Promise<SyncDevice[]> {
  const headers = await authHeaders();
  const res = await fetch(`${API}/manifest`, { headers });
  if (!res.ok) throw new Error(`Manifest failed (${res.status})`);
  const { devices } = (await res.json()) as { devices: SyncDevice[] };
  return devices;
}

/** Push local state as an E2EE blob for this device. */
export async function push(): Promise<void> {
  const dek = useVault.getState().dek;
  if (!dek) throw new Error("Vault locked");
  const dto = await exportBackup();
  const sealed = await sealText(dek, JSON.stringify(dto), "sync-blob");
  const body = JSON.stringify({
    v: 1,
    deviceId: deviceId(),
    sealedAt: new Date().toISOString(),
    ciphertext: sealed.ct,
    iv: sealed.iv,
  });
  const headers = await authHeaders();
  const res = await fetch(`${API}/push/${deviceId()}`, { method: "PUT", headers, body });
  if (!res.ok) throw new Error(`Push failed (${res.status})`);
}

/** Pull every other device's blob, decrypt, merge add-only. */
export async function pull(): Promise<{ merged: number }> {
  const dek = useVault.getState().dek;
  if (!dek) throw new Error("Vault locked");
  const headers = await authHeaders();
  const devices = (await manifest()).filter((d) => d.device_id !== deviceId());
  let merged = 0;
  for (const d of devices) {
    const res = await fetch(`${API}/pull/${d.device_id}`, { headers });
    if (!res.ok) continue;
    const blob = (await res.json()) as { ciphertext: string; iv: string };
    const plain = await openText(dek, { ct: blob.ciphertext, iv: blob.iv }, "sync-blob");
    const dto = JSON.parse(plain) as BackupDto;
    await mergeBackup(dto);
    merged += 1;
  }
  return { merged };
}

export { deviceId as syncDeviceId, fromB64, toB64 };
