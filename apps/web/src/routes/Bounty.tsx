/**
 * S28 — Bounty dashboard: stat tiles, bounties earned, severity spread,
 * search + filters, fetch buttons, file import, manual entry, list.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Bug, ChevronRight, Plus, Upload } from "lucide-react";
import { db, type BountyPlatform, type BountyReport, type BountyStatus } from "../db/db.js";
import { importBountyFile, PLATFORMS, upsertReports } from "../data/bounty.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const STATUSES: BountyStatus[] = [
  "pending_triage", "info_required", "triaged", "in_progress", "accepted",
  "resolved", "rejected", "duplicate", "informative", "not_applicable", "spam", "new",
];
const SEV_COLORS: Record<string, string> = {
  critical: "text-red-500 border-red-500/25 bg-red-500/15",
  high: "text-orange-500 border-orange-500/25 bg-orange-500/15",
  medium: "text-amber-500 border-amber-500/25 bg-amber-500/15",
  low: "text-sky-500 border-sky-500/25 bg-sky-500/15",
  info: "text-slate-400 border-slate-400/25 bg-slate-400/15",
};
const SEV_BARS = ["critical", "high", "medium", "low", "info"] as const;

function platformLetter(p: BountyPlatform): string {
  switch (p) {
    case "hackerone": return "H1";
    case "bugcrowd": return "BC";
    case "yeswehack": return "YWH";
    case "intigriti": return "INT";
    case "buck4bug": return "B4B";
    case "ghsa": return "GH";
    default: return "C";
  }
}

export default function Bounty(): JSX.Element {
  const navigate = useNavigate();
  const [reports, setReports] = useState<BountyReport[]>([]);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<BountyPlatform | null>(null);
  const [status, setStatus] = useState<BountyStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [manual, setManual] = useState<Partial<BountyReport> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setReports(await db.bountyReports.toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports
      .filter((r) => (!platform || r.platform === platform) && (!status || r.status === status))
      .filter((r) => !q || `${r.title} ${r.asset ?? ""} ${r.program ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""));
  }, [reports, query, platform, status]);

  const stats = useMemo(() => {
    const sum = new Map<string, number>();
    for (const r of reports) {
      if (r.bountyAmount && r.currency) sum.set(r.currency, (sum.get(r.currency) ?? 0) + r.bountyAmount);
    }
    return {
      total: reports.length,
      triaged: reports.filter((r) => r.status === "triaged" || r.status === "in_progress").length,
      resolved: reports.filter((r) => r.status === "resolved").length,
      dupes: reports.filter((r) => r.status === "duplicate").length,
      bounties: [...sum.entries()].map(([c, v]) => `${v.toLocaleString()} ${c}`).join(" + ") || "0",
      cves: reports.filter((r) => r.cveId).length,
      ghsa: reports.filter((r) => r.ghsaId).length,
      ghsaAccepted: reports.filter((r) => r.ghsaId && r.ghsaStatus === "accepted").length,
    };
  }, [reports]);

  async function onFile(file: File) {
    const res = await importBountyFile(await file.text());
    setNote(
      res.warnings.length > 0
        ? `Imported ${res.added} new, updated ${res.updated}. Warnings: ${res.warnings.join(" ")}`
        : `Imported ${res.added} new, updated ${res.updated} — deduped on (platform, ref).`,
    );
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Bounty tracker"
        description="Every finding, submission and payout across platforms."
        actions={
          <Button onClick={() => setManual({ platform: "custom", reportRef: "", title: "", severity: "medium", status: "new", source: "manual" })}>
            <Plus /> Add report
          </Button>
        }
      />

      <div className="space-y-4">
        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatBox label="Total" value={String(stats.total)} />
          <StatBox label="Triaged" value={String(stats.triaged)} />
          <StatBox label="Resolved" value={String(stats.resolved)} />
          <StatBox label="Duplicates" value={String(stats.dupes)} />
          <StatBox label="CVE IDs" value={String(stats.cves)} />
          <StatBox label="GHSA" value={String(stats.ghsa)} hint={stats.ghsaAccepted > 0 ? `${stats.ghsaAccepted} accepted` : undefined} />
        </div>

        <Card className="border-primary/25">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Bounties earned</p>
              <p className="font-mono text-2xl font-bold text-primary">{stats.bounties}</p>
            </div>
            {reports.length === 0 ? (
              <p className="max-w-40 text-right text-xs leading-4 text-muted-foreground">Severity chart appears after your first report.</p>
            ) : (
              <div className="flex h-12 shrink-0 items-end gap-1.5" role="img" aria-label="Reports by severity">
                {SEV_BARS.map((k) => {
                  const n = reports.filter((r) => r.severity === k).length;
                  const max = Math.max(...reports.map((r) => reports.filter((x) => x.severity === r.severity).length), 1);
                  return (
                    <div key={k} className="flex flex-col items-center gap-1">
                      <div className={cn("w-6 rounded-t", SEV_COLORS[k]?.split(" ")[0]?.replace("text-", "bg-") ?? "bg-muted")} style={{ height: `${Math.max(3, (n / max) * 44)}px` }} title={`${k}: ${n}`} />
                      <span className="font-mono text-[9px] uppercase text-muted-foreground">{k[0]}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {note && <Callout tone="info">{note}</Callout>}

        {/* Toolbar */}
        <div className="space-y-2">
          <Input type="search" placeholder="Search title, asset, program…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search findings" />
          <div className="flex flex-wrap gap-1.5">
            <FilterChip label="All platforms" active={platform === null} onClick={() => setPlatform(null)} />
            {PLATFORMS.map((p) => (
              <FilterChip key={p.key} label={p.label} active={platform === p.key} onClick={() => setPlatform(platform === p.key ? null : p.key)} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <FilterChip label="All statuses" active={status === null} onClick={() => setStatus(null)} />
            {STATUSES.map((s) => (
              <FilterChip key={s} label={s.replace("_", " ")} active={status === s} onClick={() => setStatus(status === s ? null : s)} />
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload /> Import file
            </Button>
            <input ref={fileRef} type="file" accept=".json,.md,.txt,.csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
        </div>

        {/* List */}
        {filtered.length === 0 ? (
          <EmptyState icon={Bug} title="No findings yet" description="Import a report file, connect a platform, or add one manually." />
        ) : (
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {filtered.map((r) => (
                  <button key={r.id} type="button" className="flex w-full items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => navigate(`/bounty/${r.id}`)}>
                    <span className="w-9 shrink-0 rounded-md bg-muted py-1.5 text-center font-mono text-[10px] font-bold">{platformLetter(r.platform)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-5">{r.title}</p>
                      <p className="break-words font-mono text-xs leading-4 text-muted-foreground">
                        {r.severity} · {r.status.replace("_", " ")}{r.bountyAmount ? ` · ${r.bountyAmount.toLocaleString()} ${r.currency ?? ""}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline" className={cn("shrink-0 border", SEV_COLORS[r.severity])}>{r.severity}</Badge>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Manual entry */}
      <Sheet open={manual !== null} title="Add report" onClose={() => setManual(null)}>
        {manual && (
          <>
            <Field label="Platform">
              <div className="flex flex-wrap gap-1.5">
                {PLATFORMS.map((p) => (
                  <FilterChip key={p.key} label={p.label} active={manual.platform === p.key} onClick={() => setManual({ ...manual, platform: p.key })} />
                ))}
              </div>
            </Field>
            <Field label="Report ref (platform-native id)"><Input value={manual.reportRef ?? ""} onChange={(e) => setManual({ ...manual, reportRef: e.target.value })} /></Field>
            <Field label="Title"><Input value={manual.title ?? ""} onChange={(e) => setManual({ ...manual, title: e.target.value })} /></Field>
            <Field label="URL"><Input value={manual.url ?? ""} onChange={(e) => setManual({ ...manual, url: e.target.value || undefined })} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Bounty"><Input type="number" value={manual.bountyAmount ?? ""} onChange={(e) => setManual({ ...manual, bountyAmount: e.target.value ? Number(e.target.value) : undefined })} /></Field>
              <Field label="Currency"><Input value={manual.currency ?? ""} onChange={(e) => setManual({ ...manual, currency: e.target.value || undefined })} /></Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Program"><Input value={manual.program ?? ""} onChange={(e) => setManual({ ...manual, program: e.target.value || undefined })} /></Field>
              <Field label="Asset"><Input value={manual.asset ?? ""} onChange={(e) => setManual({ ...manual, asset: e.target.value || undefined })} /></Field>
            </div>
            <Field label="Severity">
              <div className="flex flex-wrap gap-1.5">
                {SEV_BARS.map((s) => (
                  <FilterChip key={s} label={s} active={manual.severity === s} onClick={() => setManual({ ...manual, severity: s })} />
                ))}
              </div>
            </Field>
            <Field label="Status">
              <div className="flex flex-wrap gap-1.5">
                {STATUSES.map((s) => (
                  <FilterChip key={s} label={s.replace("_", " ")} active={manual.status === s} onClick={() => setManual({ ...manual, status: s })} />
                ))}
              </div>
            </Field>
            <Button
              className="w-full"
              disabled={!manual.reportRef?.trim() || !manual.title?.trim()}
              onClick={async () => {
                await upsertReports([{
                  platform: manual.platform ?? "custom",
                  reportRef: manual.reportRef!.trim(),
                  title: manual.title!.trim(),
                  url: manual.url,
                  severity: manual.severity ?? "medium",
                  status: manual.status ?? "new",
                  bountyAmount: manual.bountyAmount,
                  currency: manual.currency,
                  program: manual.program,
                  asset: manual.asset,
                  notesMd: manual.notesMd,
                  source: "manual",
                  lastActivityAt: new Date().toISOString(),
                }]);
                setManual(null);
                refresh();
              }}
            >
              Save report
            </Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}

function StatBox({ label, value, hint }: { label: string; value: string; hint?: string }): JSX.Element {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors",
        active ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}
