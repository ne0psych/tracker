/** S28b — Finding detail: header, editable chips, timeline, notes (text-only). */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { db, type BountyReport } from "../db/db.js";
import { platformLabel } from "../data/bounty.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
const STATUSES = [
  "pending_triage", "info_required", "triaged", "in_progress", "accepted",
  "resolved", "rejected", "duplicate", "informative", "not_applicable", "spam", "new",
] as const;
const SEV_CLASS: Record<string, string> = {
  critical: "border-red-500/40 bg-red-500/15 text-red-500",
  high: "border-orange-500/40 bg-orange-500/15 text-orange-500",
  medium: "border-amber-500/40 bg-amber-500/15 text-amber-500",
  low: "border-sky-500/40 bg-sky-500/15 text-sky-500",
  info: "border-slate-400/40 bg-slate-400/15 text-slate-400",
};

export default function BountyDetail(): JSX.Element {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const [report, setReport] = useState<BountyReport | null>(null);
  const [editing, setEditing] = useState<BountyReport | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = useCallback(async () => {
    if (!reportId) return;
    setReport((await db.bountyReports.get(reportId)) ?? null);
  }, [reportId]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  if (!report) {
    return (
      <Page>
        <p className="py-10 text-center text-sm text-muted-foreground">Finding not found.</p>
      </Page>
    );
  }

  async function patch(fields: Partial<BountyReport>) {
    await db.bountyReports.update(report!.id, { ...fields, updatedAt: Date.now() });
    refresh();
  }

  const timeline: [string, string | undefined][] = [
    ["Reported", report.reportedAt],
    ["Triaged", report.triagedAt],
    ["Resolved", report.resolvedAt],
    ["Disclosed", report.disclosedAt],
  ];

  return (
    <Page>
      <button type="button" onClick={() => navigate("/bounty")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft className="size-4" /> Bounty tracker
      </button>
      <PageHeader
        title={report.title}
        actions={
          <>
            {report.url && (
              <a href={report.url} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary"><ExternalLink className="size-4" /> Open</Button>
              </a>
            )}
            <Button variant="outline" size="icon" aria-label="Edit finding" onClick={() => setEditing(report)}>
              <Pencil />
            </Button>
          </>
        }
      />

      <div className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            <Badge variant="outline" className="font-mono">{platformLabel(report.platform)}</Badge>
            <span className="font-mono text-xs text-muted-foreground">{report.reportRef}</span>
            <div className="ml-auto flex flex-wrap gap-1.5">
              {SEVERITIES.map((s) => (
                <button key={s} type="button" aria-pressed={report.severity === s} onClick={() => patch({ severity: s })}
                  className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize transition-opacity", report.severity === s ? SEV_CLASS[s] : "border-border text-muted-foreground opacity-60 hover:opacity-100")}>
                  {s}
                </button>
              ))}
            </div>
            <div className="flex w-full flex-wrap gap-1.5">
              {STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={report.status === s} onClick={() => patch({ status: s })}
                  className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", report.status === s ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>
                  {s.replace("_", " ")}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Bounty" value={report.bountyAmount ? `${report.bountyAmount.toLocaleString()} ${report.currency ?? ""}` : "none"} />
          <Stat label="CVE" value={report.cveId ?? "none"} />
          <Stat label="GHSA" value={report.ghsaId ? `${report.ghsaId} (${report.ghsaStatus ?? "—"})` : "none"} />
          <Stat label="Program" value={report.program ?? "—"} />
        </div>

        <Card>
          <CardContent className="p-5">
            <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</p>
            <div className="space-y-3">
              {timeline.map(([label, at]) => (
                <div key={label} className="flex items-center gap-3">
                  <span className={cn("size-2.5 shrink-0 rounded-full", at ? "bg-primary" : "bg-border")} />
                  <span className="w-20 text-sm font-medium">{label}</span>
                  <span className="font-mono text-xs text-muted-foreground">{at ? new Date(at).toLocaleDateString() : "—"}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {report.tagsCsv && (
          <div className="flex flex-wrap gap-1.5">
            {report.tagsCsv.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (
              <Badge key={t} variant="outline" className="font-mono text-[10px]">{t}</Badge>
            ))}
          </div>
        )}

        {report.notesMd && (
          <Card>
            <CardContent className="p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notes</p>
              {/* Sanitized render: text only, never innerHTML — imported markdown can't run. */}
              <div className="whitespace-pre-wrap text-sm leading-relaxed">{report.notesMd}</div>
            </CardContent>
          </Card>
        )}

        <Callout tone="info">
          {report.source === "fetch" ? "Fetched from the platform" : report.source === "import" ? "Imported from a file" : "Added manually"}
          {" · updated "}
          {new Date(report.updatedAt).toLocaleString()}
        </Callout>

        <Button variant="destructive" className="w-full" onClick={() => setConfirmDelete(true)}>
          <Trash2 className="size-4" /> Delete finding
        </Button>
      </div>

      <Sheet open={editing !== null} title="Edit finding" onClose={() => setEditing(null)}>
        {editing && (
          <>
            <Field label="Title"><Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="Report URL"><Input value={editing.url ?? ""} onChange={(e) => setEditing({ ...editing, url: e.target.value || undefined })} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Bounty"><Input type="number" value={editing.bountyAmount !== undefined ? String(editing.bountyAmount) : ""} onChange={(e) => setEditing({ ...editing, bountyAmount: e.target.value ? Number(e.target.value) : undefined })} /></Field>
              <Field label="Currency"><Input value={editing.currency ?? ""} onChange={(e) => setEditing({ ...editing, currency: e.target.value || undefined })} /></Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Program"><Input value={editing.program ?? ""} onChange={(e) => setEditing({ ...editing, program: e.target.value || undefined })} /></Field>
              <Field label="Asset"><Input value={editing.asset ?? ""} onChange={(e) => setEditing({ ...editing, asset: e.target.value || undefined })} /></Field>
            </div>
            <Field label="CVE ID (or empty)"><Input value={editing.cveId ?? ""} onChange={(e) => setEditing({ ...editing, cveId: e.target.value || undefined })} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="GHSA ID"><Input value={editing.ghsaId ?? ""} onChange={(e) => setEditing({ ...editing, ghsaId: e.target.value || undefined })} /></Field>
              <Field label="GHSA status">
                <select
                  className="flex h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm"
                  value={editing.ghsaStatus ?? ""}
                  onChange={(e) => setEditing({ ...editing, ghsaStatus: (e.target.value || undefined) as BountyReport["ghsaStatus"] })}
                >
                  <option value="">—</option>
                  <option value="accepted">accepted</option>
                  <option value="closed">closed</option>
                  <option value="rejected">rejected</option>
                </select>
              </Field>
            </div>
            <Field label="Tags (comma-separated)"><Input value={editing.tagsCsv ?? ""} onChange={(e) => setEditing({ ...editing, tagsCsv: e.target.value || undefined })} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Reported"><Input type="date" value={editing.reportedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, reportedAt: e.target.value || undefined })} /></Field>
              <Field label="Triaged"><Input type="date" value={editing.triagedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, triagedAt: e.target.value || undefined })} /></Field>
              <Field label="Resolved"><Input type="date" value={editing.resolvedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, resolvedAt: e.target.value || undefined })} /></Field>
              <Field label="Disclosed"><Input type="date" value={editing.disclosedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, disclosedAt: e.target.value || undefined })} /></Field>
            </div>
            <Field label="Note (one line)"><Input value={editing.notesMd ?? ""} onChange={(e) => setEditing({ ...editing, notesMd: e.target.value || undefined })} /></Field>
            <Button className="w-full" onClick={async () => { await patch(editing); setEditing(null); }}>Save changes</Button>
          </>
        )}
      </Sheet>

      <Sheet open={confirmDelete} title="Delete finding?" onClose={() => setConfirmDelete(false)}>
        <Callout tone="destructive">“{report.title}” will be removed from your tracker.</Callout>
        <Button variant="destructive" className="w-full" onClick={async () => { await db.bountyReports.delete(report.id); navigate("/bounty"); }}>Delete</Button>
        <Button variant="secondary" className="w-full" onClick={() => setConfirmDelete(false)}>Cancel</Button>
      </Sheet>
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 break-words font-mono text-sm font-semibold">{value}</p>
    </div>
  );
}
