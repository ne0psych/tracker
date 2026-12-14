/** S27 — About and privacy. */

import type { JSX } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, ShieldCheck, WifiOff } from "lucide-react";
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
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-sm text-muted-foreground"><Lock className="size-4" /> Account protected</span>
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-sm text-muted-foreground"><WifiOff className="size-4" /> Offline ready</span>
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-sm text-muted-foreground"><ShieldCheck className="size-4" /> Encrypted sync</span>
        </div>

        <Card>
          <CardContent className="space-y-4 p-5 text-sm leading-relaxed text-muted-foreground">
            <div>
              <p className="font-semibold text-foreground">Privacy</p>
              <p className="mt-1">
                Ne0 stores your app data in this browser by default. When you enable sync, encrypted
                snapshots are stored by the account sync service and shared with your signed-in
                devices; the optional vault passphrase is separate and protects stored credentials.
                The app has no analytics or telemetry. Other network requests are limited to the
                bug-bounty platforms you connect yourself, through a stateless proxy.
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
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to settings
        </button>
      </div>
    </Page>
  );
}
