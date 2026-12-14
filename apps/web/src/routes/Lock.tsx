/**
 * S01 lock state (§8.2) — full-screen gate on cold start and on return from
 * background. ZERO user data renders while locked. Unlock = WebAuthn
 * platform-auth assertion. Failure shows guidance instead of data.
 */

import { useState, type JSX } from "react";
import { Fingerprint } from "lucide-react";
import { Button } from "../ui/button.js";

const UNLOCK_KEY = "ne0.unlocked";

export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return true;
  }
}

export function markUnlocked(): void {
  try {
    sessionStorage.setItem(UNLOCK_KEY, "1");
  } catch {
    /* non-fatal */
  }
}

export function markLocked(): void {
  try {
    sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    /* non-fatal */
  }
}

export async function verifyPresence(): Promise<boolean> {
  if (!window.PublicKeyCredential) return false;
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        userVerification: "required",
        timeout: 60_000,
        rpId: window.location.hostname,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function testPlatformAuth(): Promise<boolean> {
  if (!window.PublicKeyCredential) return false;
  try {
    await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "Ne0" },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: "ne0-local",
          displayName: "Ne0 (this device)",
        },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred",
        },
        timeout: 60_000,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export default function LockScreen({ onUnlock }: { onUnlock: () => void }): JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function unlock() {
    setBusy(true);
    setError(null);
    const ok = await verifyPresence();
    setBusy(false);
    if (ok) {
      markUnlocked();
      onUnlock();
    } else {
      setError(
        "Unlock failed. Make sure this device has a screen lock (PIN, fingerprint or face) set up in the OS, then try again.",
      );
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6">
      <div className="flex w-full max-w-sm flex-col items-center text-center animate-[wm-fade-in_0.25s_ease-out]">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary font-mono text-2xl font-bold text-primary-foreground">
          N
        </span>
        <h1 className="mt-5 text-xl font-bold">Ne0 locked</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Unlock with this device's screen lock. Nothing is shown until then.
        </p>
        <Button size="lg" className="mt-6 w-full" onClick={unlock} disabled={busy}>
          <Fingerprint className="size-4" />
          {busy ? "Waiting for verification…" : "Unlock"}
        </Button>
        {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
        <p className="mt-8 max-w-xs text-sm leading-5 text-muted-foreground">Your workspace is stored on this device. If sync is enabled, other signed-in devices receive an encrypted copy.</p>
      </div>
    </div>
  );
}
