/**
 * Owner identity — name + device sessions from the access gate (/__gate/me).
 * The name personalizes greetings and the avatar; sessions are managed in
 * Settings → Access & sessions.
 */

import { create } from "zustand";
import { disableSync } from "../data/sync.js";

export interface DeviceSession {
  id: string;
  device: string;
  created_at: number;
  last_seen: number;
  expires_at: number;
  current: boolean;
}

interface IdentityState {
  name: string | null;
  role: "owner" | "member" | null;
  userId: string | null;
  sessions: DeviceSession[] | null;
  loaded: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  revoke: (id: string) => Promise<void>;
  changePassphrase: (passphrase: string, confirm: string) => Promise<{ ok: boolean; error?: string }>;
}

export const useIdentity = create<IdentityState>((set) => ({
  name: null,
  role: null,
  userId: null,
  sessions: null,
  loaded: false,
  refresh: async () => {
    try {
      const res = await fetch("/__gate/me", { headers: { Accept: "application/json" } });
      if (!res.ok) {
        set({ loaded: true, name: null, role: null, userId: null, sessions: null });
        return;
      }
      const data = await res.json() as { name: string; role: "owner" | "member"; userId: string; sessions: DeviceSession[] };
      set({ name: data.name, role: data.role, userId: data.userId, sessions: data.sessions, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  logout: async () => {
    await disableSync().catch(() => {});
    await fetch("/__gate/logout", { method: "POST" }).catch(() => {});
    set({ name: null, role: null, userId: null, sessions: null });
    window.location.href = "/__gate";
  },
  revoke: async (id) => {
    await fetch("/__gate/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
    const { refresh } = useIdentity.getState();
    await refresh();
  },
  changePassphrase: async (passphrase, confirm) => {
    try {
      const res = await fetch("/__gate/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase, confirm }),
      });
      if (res.ok) return { ok: true };
      const data = await res.json() as { error?: string };
      return { ok: false, error: data.error ?? `failed (${res.status})` };
    } catch {
      return { ok: false, error: "network error" };
    }
  },
}));
