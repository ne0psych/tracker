/**
 * S24 — AI import prompts, driven by the bundled seed (ai-prompts.seed.json,
 * verbatim runtime strings from the Android app). Copy a prompt → paste into
 * any AI chat → paste the returned JSON block back here → preview → import.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { Check, ClipboardPaste, Copy, Sparkles } from "lucide-react";
import seedJson from "../data/seed/ai-prompts.seed.json";
import { parsePack, importPack, type PackPreview } from "../data/packs.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Textarea } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";

interface PromptTab {
  id: string;
  label: string;
  prompt: string;
}

const SEED = seedJson as unknown as { version: number; tabs: PromptTab[] };

export default function Prompts(): JSX.Element {
  const [tabIndex, setTabIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<PackPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const tab = SEED.tabs[tabIndex]!;

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(tab.prompt);
    navigator.vibrate?.(30);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [tab.prompt]);

  async function parse() {
    setError(null);
    setPreview(null);
    setResult(null);
    const parsed = parsePack(pasted);
    if (!parsed) {
      setError("No import pack found. Paste the JSON block the AI returned — it should contain \"packType\" and \"schemaVersion\".");
      return;
    }
    setPreview(parsed.preview);
  }

  async function runImport() {
    const parsed = parsePack(pasted);
    if (!parsed) return;
    setBusy(true);
    try {
      const r = await importPack(parsed.pack);
      setResult(
        `Imported ${r.added} new, updated ${r.updated} — stable ids, so re-running the same pack never duplicates.`
        + (r.warnings.length ? ` Warnings: ${r.warnings.join(" ")}` : ""),
      );
      setPasted("");
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="AI import prompts"
        description={`Pack schema v${SEED.version} · app-ready prompts for creating and updating plans, trackers, and other records.`}
      />

      <div className="space-y-4">
        {/* Steps */}
        <Card>
          <CardContent className="grid gap-2 p-4 sm:grid-cols-4">
            {[
              ["1", "Copy a prompt below"],
              ["2", "Paste it into any AI chat and answer its questions"],
              ["3", "Copy the JSON block it returns"],
              ["4", "Paste it back here and import"],
            ].map(([n, text]) => (
              <div key={n} className="flex items-start gap-2 text-sm">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-bold text-primary">{n}</span>
                <span className="text-muted-foreground">{text}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {SEED.tabs.map((t, i) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={i === tabIndex}
              onClick={() => setTabIndex(i)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                i === tabIndex ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Prompt viewer */}
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Badge variant="outline" className="font-mono text-[10px]">{tab.id}</Badge>
              <Badge variant="outline" className="font-mono text-[10px]">{tab.prompt.length.toLocaleString()} chars · verbatim</Badge>
            </div>
            <pre className="max-h-[26rem] overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed [mask-image:linear-gradient(to_bottom,black_92%,transparent)]">
              {tab.prompt}
            </pre>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button className="flex-1 sm:flex-none" onClick={copy}>
                {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} {copied ? "Copied" : `Copy ${tab.label} prompt`}
              </Button>
              <Button variant="secondary" onClick={() => { setPasteOpen(true); setError(null); setPreview(null); setResult(null); }}>
                <ClipboardPaste /> Paste AI response
              </Button>
            </div>
          </CardContent>
        </Card>

        <Callout tone="primary" icon={Sparkles}>
          The AI interviews you first — answer its questions in the chat. It only outputs the JSON
          pack once you confirm. Ids are stable, so re-importing an updated pack refreshes in place
          without duplicates.
        </Callout>

        {result && <Callout tone="info">{result}</Callout>}
      </div>

      {/* Paste-import sheet */}
      <Sheet
        open={pasteOpen}
        title="Paste AI response"
        description="The JSON block the AI returned — fences and surrounding text are fine."
        onClose={() => setPasteOpen(false)}
        wide
      >
        <Textarea
          rows={10}
          className="font-mono text-xs"
          placeholder={'```json\n{\n  "packType": "plan",\n  "schemaVersion": 1,\n  ...\n}\n```'}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          aria-label="Pasted AI response"
        />
        {error && <Callout tone="destructive">{error}</Callout>}

        {preview && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Badge>{preview.packType} pack</Badge>
              {preview.name && <span className="text-sm font-semibold">{preview.name}</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {preview.counts.map((c) => (
                <Badge key={c.label} variant="outline">{c.label}: {c.n}</Badge>
              ))}
            </div>
            {preview.warnings.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                {preview.warnings.map((w, i) => <li key={i}>· {w}</li>)}
              </ul>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => setPasteOpen(false)}>Cancel</Button>
          <Button onClick={parse} disabled={!pasted.trim()}>Parse</Button>
        </div>
        {preview && (
          <Button className="w-full" disabled={busy} onClick={runImport}>
            {busy ? "Importing…" : `Import ${preview.counts.reduce((n, c) => n + c.n, 0)} items (add-only)`}
          </Button>
        )}
      </Sheet>
    </Page>
  );
}
