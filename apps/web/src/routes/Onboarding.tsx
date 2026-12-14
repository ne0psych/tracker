/**
 * S01 — Onboarding (first run): a real setup wizard.
 * Step 1 Welcome (name comes from your access identity) · Step 2 Workspace
 * (start empty, pick theme) · Step 3 Protect (optional vault passphrase).
 */

import { useEffect, useState, type JSX } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Lock, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { db } from "../db/db.js";
import { useVault } from "../state/vault.js";
import { useIdentity } from "../state/identity.js";
import { useTheme, type ThemeMode } from "../state/theme.js";
import { cn } from "../lib/utils.js";

const THEMES: { key: ThemeMode; label: string; preview: string }[] = [
  { key: "auto", label: "System", preview: "linear-gradient(90deg,#ffffff 50%,#0a0a0a 50%)" },
  { key: "dark", label: "Dark", preview: "#0a0a0a" },
  { key: "light", label: "Light", preview: "#ffffff" },
  { key: "oled", label: "OLED", preview: "#000000" },
];

export default function Onboarding({ onDone }: { onDone: () => void }): JSX.Element {
  const navigate = useNavigate();
  const vault = useVault();
  const identity = useIdentity();
  const theme = useTheme();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [vaultPass, setVaultPass] = useState("");
  const [vaultConfirm, setVaultConfirm] = useState("");
  const [vaultError, setVaultError] = useState<string | null>(null);

  useEffect(() => {
    identity.refresh();
    vault.init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function finish() {
    setBusy(true);
    const completedAt = new Date().toISOString();
    await Promise.all([
      db.settings.put({ key: "onboardingDone", value: completedAt }),
      db.meta.put({ key: "onboardingDone", value: completedAt }),
    ]);
    onDone();
    navigate("/", { replace: true });
  }

  const name = identity.name ?? "there";
  const steps = ["Welcome", "Workspace", "Protect"];

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 py-10">
      <div className="w-full max-w-md animate-[wm-fade-in_0.25s_ease-out]">
        {/* Progress */}
        <div className="mb-8 flex items-center justify-center gap-2">
          {steps.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full text-[11px] font-bold",
                  i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary text-primary" : "border border-border text-muted-foreground",
                )}
              >
                {i < step ? <Check className="size-3" /> : i + 1}
              </span>
              <span className={cn("text-xs font-medium", i === step ? "text-foreground" : "text-muted-foreground")}>{s}</span>
              {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-border" />}
            </div>
          ))}
        </div>

        {step === 0 && (
          <div className="flex flex-col items-center text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-primary font-mono text-2xl font-bold text-primary-foreground">N</span>
            <h1 className="mt-5 text-3xl font-bold tracking-tight">Welcome, {name}</h1>
            <p className="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground">Your personal operating system — plans, routines, habits, focus, notes and reviews.</p>
            <Card className="mt-5 w-full border-primary/30 bg-primary/5 text-left">
              <CardContent className="p-4">
                <p className="font-medium">Already have a Ne0 workspace?</p>
                <p className="mt-1 text-sm text-muted-foreground">This device has no local workspace data yet. Restore your existing workspace from Sync before creating a new one.</p>
                <Link className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-colors hover:bg-secondary/80" to="/settings">Go to Sync settings</Link>
              </CardContent>
            </Card>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1"><Lock className="size-3" /> Account protected</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1"><WifiOff className="size-3" /> Offline ready · syncs when connected</span>
            </div>
            <Button size="lg" className="mt-3 w-full" onClick={() => setStep(1)}>
              This is a new workspace <ArrowRight className="size-4" />
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-bold">Workspace</h1>
              <p className="mt-1 text-sm text-muted-foreground">You can import a plan pack later from AI prompts or Import — nothing is lost by starting fresh.</p>
            </div>
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="flex items-center gap-3 p-4">
                <ShieldCheck className="size-5 text-primary" />
                <p className="text-sm">Start with an empty workspace — clean slate, add as you go.</p>
              </CardContent>
            </Card>
            <div>
              <p className="mb-2 text-sm font-semibold">Theme</p>
              <div className="grid grid-cols-4 gap-2">
                {THEMES.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={theme.themeMode === t.key}
                    onClick={() => theme.setThemeMode(t.key)}
                    className={cn(
                      "flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-medium",
                      theme.themeMode === t.key ? "border-primary" : "border-border hover:border-primary/40",
                    )}
                    style={{ background: t.preview, color: t.key === "light" ? "#0a0a0a" : "#fafafa" }}
                  >
                    {theme.themeMode === t.key && <Check className="size-3" />}
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => setStep(0)}>Back</Button>
              <Button className="flex-1" onClick={() => setStep(2)}>Continue <ArrowRight className="size-4" /></Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-bold">Protect your data</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Optional vault: protect supported integration credentials with a passphrase.
                Workspace sync uses your account's separate encryption key. You can create a vault later in Settings.
              </p>
            </div>
            {!vault.hasBlob ? (
              <>
                <Field label="Vault passphrase (8+ chars) — optional">
                  <Input type="password" value={vaultPass} onChange={(e) => setVaultPass(e.target.value)} />
                </Field>
                <Field label="Confirm">
                  <Input type="password" value={vaultConfirm} onChange={(e) => setVaultConfirm(e.target.value)} />
                </Field>
                {vaultError && <Callout tone="destructive">{vaultError}</Callout>}
              </>
            ) : (
              <Callout tone="info">Vault already set up on this device.</Callout>
            )}
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>Back</Button>
              {!vault.hasBlob && vaultPass.length >= 8 ? (
                <Button
                  className="flex-1"
                  disabled={busy || vaultPass !== vaultConfirm}
                  onClick={async () => {
                    setBusy(true);
                    setVaultError(null);
                    try {
                      await vault.setup(vaultPass);
                      await finish();
                    } catch (e) {
                      setVaultError(e instanceof Error ? e.message : "Could not create the vault.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Create vault & finish
                </Button>
              ) : (
                <Button className="flex-1" disabled={busy} onClick={finish}>
                  <Check className="size-4" /> Finish setup
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Skip is fine — device-level protection otherwise, vault can be added anytime.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
