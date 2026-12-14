/**
 * Local vault state (§8.1). The DEK lives only in memory; the wrapped blob
 * persists in Dexie meta. Lock = drop the DEK. Auto-lock after 5 minutes in
 * background. Used for bounty platform tokens (S28) and sync credentials.
 */

import { create } from "zustand";
import { createVaultBlob, MIN_PASSPHRASE_LENGTH, openText, sealText, testKdf, unlockVaultBlob, type WrappedDek } from "@ne0/crypto";
import { db } from "../db/db.js";

interface VaultState {
  dek: CryptoKey | null;
  hasBlob: boolean;
  ready: boolean;
  /** Seconds of background time before auto-lock. */
  autoLockAfter: number;
  init: () => Promise<void>;
  setup: (passphrase: string) => Promise<void>;
  unlock: (passphrase: string) => Promise<boolean>;
  lock: () => void;
  changePassphrase: (old: string, next: string) => Promise<boolean>;
}

let autoLockTimer: ReturnType<typeof setTimeout> | null = null;

export const useVault = create<VaultState>((set, get) => ({
  dek: null,
  hasBlob: false,
  ready: false,
  autoLockAfter: 300,
  init: async () => {
    if (get().ready) return;
    const row = await db.meta.get("vaultBlob");
    if (get().ready) return;
    set({ hasBlob: row !== undefined, ready: true });
  },
  setup: async (passphrase) => {
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error("Passphrase too short");
    const { blob } = await createVaultBlob(passphrase, testKdf());
    await db.meta.put({ key: "vaultBlob", value: JSON.stringify(blob) });
    const dek = await unlockVaultBlob(blob, passphrase);
    set({ dek, hasBlob: true });
  },
  unlock: async (passphrase) => {
    const row = await db.meta.get("vaultBlob");
    if (!row) return false;
    try {
      const blob = JSON.parse(row.value) as WrappedDek;
      const dek = await unlockVaultBlob(blob, passphrase);
      set({ dek });
      return true;
    } catch {
      return false;
    }
  },
  lock: () => {
    if (autoLockTimer !== null) clearTimeout(autoLockTimer);
    set({ dek: null });
  },
  changePassphrase: async (old, next) => {
    const ok = await get().unlock(old);
    if (!ok) return false;
    const oldDek = get().dek!;
    // Re-seal every vault-encrypted credential under the new passphrase's DEK.
    const accounts = await db.bountyAccounts.toArray();
    const plaintexts: { platform: string; plain: string | null }[] = [];
    for (const a of accounts) {
      if (!a.credRef) continue;
      try {
        const plain = await openText(oldDek, JSON.parse(a.credRef) as { iv: string; ct: string }, `bounty:${a.platform}`);
        plaintexts.push({ platform: a.platform, plain });
      } catch {
        plaintexts.push({ platform: a.platform, plain: null });
      }
    }
    const { blob: newBlob } = await createVaultBlob(next, testKdf());
    await db.meta.put({ key: "vaultBlob", value: JSON.stringify(newBlob) });
    const newDek = await unlockVaultBlob(newBlob, next);
    for (const { platform, plain } of plaintexts) {
      if (plain === null) continue;
      const sealed = await sealText(newDek, plain, `bounty:${platform}`);
      await db.bountyAccounts.update(platform, { credRef: JSON.stringify(sealed) });
    }
    set({ dek: newDek });
    return true;
  },
}));

/** Auto-lock on background after autoLockAfter seconds; re-arm on visible. */
export function initAutoLock(): void {
  let hiddenAt: number | null = null;
  document.addEventListener("visibilitychange", () => {
    const state = useVault.getState();
    if (document.visibilityState === "hidden" && state.dek !== null) {
      hiddenAt = Date.now();
      if (autoLockTimer !== null) clearTimeout(autoLockTimer);
      autoLockTimer = setTimeout(() => {
        useVault.getState().lock();
      }, state.autoLockAfter * 1000);
    } else if (document.visibilityState === "visible") {
      hiddenAt = null;
      if (autoLockTimer !== null) clearTimeout(autoLockTimer);
    }
  });
  void hiddenAt;
}
