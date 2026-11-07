/** S01 — Onboarding (first run only). Copy verbatim per Appendix A. */

import { useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "../ui/button.js";
import { db } from "../db/db.js";

export default function Onboarding({ onDone }: { onDone: () => void }): JSX.Element {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    await db.meta.put({ key: "onboardingDone", value: new Date().toISOString() });
    onDone();
    navigate("/", { replace: true });
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6">
      <div className="w-full max-w-md animate-[wm-fade-in_0.25s_ease-out]">
        <div className="flex flex-col items-center text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary font-mono text-2xl font-bold text-primary-foreground">
            N
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight">Ne0</h1>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground">
            Your personal operating system — plans, routines, habits, focus, notes and
            reviews. Everything stays on this device. No account.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
              <Lock className="size-3" /> No account
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
              <WifiOff className="size-3" /> offline · local data only
            </span>
          </div>
        </div>

        <div className="mt-8 space-y-3">
          <Button size="lg" className="w-full" onClick={start} disabled={busy}>
            Start empty
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Import a plan pack later from <span className="font-medium text-foreground">Import</span> —
            nothing is lost by starting fresh.
          </p>
        </div>

        <div className="mt-10 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <ShieldCheck className="size-4 text-primary" />
            What Ne0 stores
          </div>
          <p className="mt-1.5">
            Plans, tasks, habits and notes — all in your browser's local storage. No network
            requests for your data. The only opt-in exceptions: bounty platform fetches you
            trigger, and encrypted sync if you enable it.
          </p>
        </div>
      </div>
    </div>
  );
}
