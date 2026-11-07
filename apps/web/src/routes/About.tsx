/** S27 — About and privacy. */

import type { JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ShieldCheck, WifiOff } from "lucide-react";
import { Page, PageHeader } from "../ui/misc.js";
import { Card, CardContent } from "../ui/card.js";

export default function About(): JSX.Element {
  const navigate = useNavigate();
  return (
    <Page>
      <PageHeader title="About and privacy" />

      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary font-mono text-xl font-bold text-primary-foreground">N</span>
          <div>
            <p className="font-bold">Ne0</p>
            <p className="font-mono text-xs text-muted-foreground">1.0.0 · package app.ne0</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"><Lock className="size-3" /> No account</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"><WifiOff className="size-3" /> No network permission</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"><ShieldCheck className="size-3" /> Local data only</span>
        </div>

        <Card>
          <CardContent className="space-y-4 p-5 text-sm leading-relaxed text-muted-foreground">
            <div>
              <p className="font-semibold text-foreground">Privacy</p>
              <p className="mt-1">
                Ne0 stores everything in your browser's local storage on this device. There is no
                account, no analytics and no telemetry. The app makes no network requests for your
                data. The only deliberate exceptions, each one opt-in: fetching from a bug-bounty
                platform you connect yourself (via a stateless proxy that stores nothing), and
                encrypted sync if you enable it.
              </p>
            </div>
            <div>
              <p className="font-semibold text-foreground">Permissions</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Notifications — only for reminders you create.</li>
                <li>File access — only for folders you pick; files are indexed in place, never copied or uploaded.</li>
                <li>Screen wake — only while a focus session runs.</li>
              </ul>
            </div>
            <div>
              <p className="font-semibold text-foreground">Licenses</p>
              <p className="mt-1">
                Inter Variable and JetBrains Mono are bundled under the SIL Open Font License. Built
                with React, Dexie, Hono, Tailwind CSS and Workbox under their respective licenses.
              </p>
            </div>
            <div>
              <p className="font-semibold text-foreground">Contact</p>
              <a href="mailto:support@ne0.app" className="font-mono text-xs text-primary underline">support@ne0.app</a>
            </div>
          </CardContent>
        </Card>

        <button type="button" onClick={() => navigate("/settings")} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
          ← Back to settings
        </button>
      </div>
    </Page>
  );
}
