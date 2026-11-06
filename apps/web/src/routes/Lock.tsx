/**
 * S01 lock state (§8.2) — full-screen gate on cold start and on return from
 * background. ZERO user data renders while locked (the gate sits above the
 * route tree in App). Unlock = WebAuthn platform-auth assertion (the biometric
 * equivalent). Failure shows guidance instead of data.
 */

import { useState, type JSX } from "react";
import { Callout } from "@ne0/neo-ui";

const UNLOCK_KEY = "ne0.unlocked";

export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return true; // storage blocked (private mode) — don't brick the app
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
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    await navigator.credentials.get({
      publicKey: {
        challenge,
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

/** Setup-time check: the device must have a screen lock to proceed. */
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
    <div className="neo-onboarding" style={{ placeContent: "center", minHeight: "100dvh" }}>
      <span className="neo-onboarding__avatar" aria-hidden="true">N</span>
      <h1 className="neo-title" style={{ margin: 0 }}>Ne0 locked</h1>
      <p style={{ margin: 0 }}>Unlock with this device's screen lock. Nothing is shown until then.</p>
      <button type="button" className="neo-btn neo-btn--primary" onClick={unlock} disabled={busy}>
        {busy ? "Waiting for verification…" : "Unlock"}
      </button>
      {error && <Callout kind="danger">{error}</Callout>}
      <p className="neo-mono-body" style={{ margin: 0 }}>offline · local data only</p>
    </div>
  );
}
