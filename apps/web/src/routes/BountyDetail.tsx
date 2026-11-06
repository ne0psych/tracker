/**
 * S28b — Finding detail: platform tile + reportRef, report URL as an external
 * link (rel=noopener), editable severity/status chips, bounty + currency,
 * program, asset, timeline Reported → Triaged → Resolved → Disclosed, tags,
 * markdown notes rendered as sanitized plain text (no raw HTML, ever — §12),
 * provenance. Edit sheet = manual-entry fields; Delete confirms.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Callout, Chip, EmptyState, Icon, TextField, TopBar } from "@ne0/neo-ui";
import { db, type BountyReport } from "../db/db.js";
import { platformLabel } from "../data/bounty.js";
import { platformLetter } from "./Bounty.js";
import { Sheet } from "../components/bits.js";

const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
const STATUSES = ["new", "triaged", "in_progress", "resolved", "duplicate", "informative", "not_applicable", "spam"] as const;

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
    refresh().catch(() => {});
  }, [refresh]);

  if (!report) {
    return (
      <div className="neo-screen">
        <TopBar variant="sub" title="Finding" onBack={() => navigate("/bounty")} />
        <EmptyState icon="bug" title="Finding not found" />
      </div>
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
    <div className="neo-screen">
      <TopBar
        variant="sub"
        title={report.title}
        onBack={() => navigate("/bounty")}
        actions={
          <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label="Edit finding" onClick={() => setEditing(report)}>
            <Icon name="edit" size={18} />
          </button>
        }
      />
      <div className="neo-content">
        <div className="neo-card" style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center" }}>
          <span className="neo-list-row__tile" style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
            {platformLetter(report.platform)}
          </span>
          <div className="neo-list-row__body">
            <span className="neo-list-row__title">{platformLabel(report.platform)}</span>
            <span className="neo-mono-body">{report.reportRef}</span>
          </div>
          {report.url && (
            <a href={report.url} target="_blank" rel="noopener noreferrer" className="neo-btn neo-btn--tonal neo-btn--compact" style={{ textDecoration: "none" }}>
              Open <Icon name="chevron-right" size={14} />
            </a>
          )}
        </div>

        <div className="neo-card" style={{ display: "grid", gap: "var(--sp-m)" }}>
          <div>
            <span className="neo-field__label">Severity</span>
            <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
              {SEVERITIES.map((s) => (
                <Chip key={s} label={s} selected={report.severity === s} onClick={() => patch({ severity: s })} />
              ))}
            </div>
          </div>
          <div>
            <span className="neo-field__label">Status</span>
            <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
              {STATUSES.map((s) => (
                <Chip key={s} label={s.replace("_", " ")} selected={report.status === s} onClick={() => patch({ status: s })} />
              ))}
            </div>
          </div>
        </div>

        <div className="neo-card" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
          <Stat label="BOUNTY" value={report.bountyAmount ? `${report.bountyAmount.toLocaleString()} ${report.currency ?? ""}` : "—"} />
          <Stat label="PROGRAM" value={report.program ?? "—"} />
          <Stat label="ASSET" value={report.asset ?? "—"} />
          <Stat label="SOURCE" value={report.source} />
        </div>

        <div className="neo-card">
          <span className="neo-mono-label">TIMELINE</span>
          <div style={{ display: "grid", gap: "var(--sp-s)", marginTop: "var(--sp-m)" }}>
            {timeline.map(([label, at]) => (
              <div key={label} style={{ display: "flex", gap: "var(--sp-m)", alignItems: "center" }}>
                <span style={{
                  width: 10, height: 10, borderRadius: "50%", flexShrink: 0,
                  background: at ? "var(--accent)" : "var(--outline)",
                }} />
                <span style={{ fontWeight: 600, fontSize: "var(--type-body-small-size)" }}>{label}</span>
                <span className="neo-mono-body">{at ? new Date(at).toLocaleDateString() : "—"}</span>
              </div>
            ))}
          </div>
        </div>

        {report.tagsCsv && (
          <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
            {report.tagsCsv.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (
              <span key={t} className="neo-mono-label">{t}</span>
            ))}
          </div>
        )}

        {report.notesMd && (
          <div className="neo-card">
            <span className="neo-mono-label">NOTES</span>
            {/* Sanitized render: text only, no innerHTML — imported markdown can never run. */}
            <div style={{ whiteSpace: "pre-wrap", marginTop: "var(--sp-m)" }}>{report.notesMd}</div>
          </div>
        )}

        <Callout kind="neutral">
          {report.source === "fetch" ? "Fetched from the platform" : report.source === "import" ? "Imported from a file" : "Added manually"}
          {" · "}
          updated {new Date(report.updatedAt).toLocaleString()}
        </Callout>

        <Button variant="danger" label="Delete finding" fullWidth onClick={() => setConfirmDelete(true)} />
      </div>

      <Sheet open={editing !== null} title="Edit finding" onClose={() => setEditing(null)}>
        {editing && (
          <>
            <TextField label="Title" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <TextField label="Report URL" value={editing.url ?? ""} onChange={(e) => setEditing({ ...editing, url: e.target.value || undefined })} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <TextField label="Bounty" type="number" value={editing.bountyAmount !== undefined ? String(editing.bountyAmount) : ""} onChange={(e) => setEditing({ ...editing, bountyAmount: e.target.value ? Number(e.target.value) : undefined })} />
              <TextField label="Currency" value={editing.currency ?? ""} onChange={(e) => setEditing({ ...editing, currency: e.target.value || undefined })} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <TextField label="Program" value={editing.program ?? ""} onChange={(e) => setEditing({ ...editing, program: e.target.value || undefined })} />
              <TextField label="Asset" value={editing.asset ?? ""} onChange={(e) => setEditing({ ...editing, asset: e.target.value || undefined })} />
            </div>
            <TextField label="Tags (comma-separated)" value={editing.tagsCsv ?? ""} onChange={(e) => setEditing({ ...editing, tagsCsv: e.target.value || undefined })} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <TextField label="Reported at" type="date" value={editing.reportedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, reportedAt: e.target.value || undefined })} />
              <TextField label="Triaged at" type="date" value={editing.triagedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, triagedAt: e.target.value || undefined })} />
              <TextField label="Resolved at" type="date" value={editing.resolvedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, resolvedAt: e.target.value || undefined })} />
              <TextField label="Disclosed at" type="date" value={editing.disclosedAt?.slice(0, 10) ?? ""} onChange={(e) => setEditing({ ...editing, disclosedAt: e.target.value || undefined })} />
            </div>
            <div className="neo-field">
              <label className="neo-field__label" htmlFor="bounty-notes">Notes (markdown, rendered as text)</label>
              <textarea id="bounty-notes" className="neo-field__input" rows={5} value={editing.notesMd ?? ""} onChange={(e) => setEditing({ ...editing, notesMd: e.target.value || undefined })} />
            </div>
            <Button label="Save" fullWidth onClick={async () => {
              await patch(editing);
              setEditing(null);
            }} />
          </>
        )}
      </Sheet>

      <Sheet open={confirmDelete} title="Delete finding?" onClose={() => setConfirmDelete(false)}>
        <Callout kind="danger">“{report.title}” will be removed from your tracker.</Callout>
        <Button variant="danger" label="Delete" fullWidth onClick={async () => {
          await db.bountyReports.delete(report.id);
          navigate("/bounty");
        }} />
        <Button variant="secondary" label="Cancel" fullWidth onClick={() => setConfirmDelete(false)} />
      </Sheet>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div style={{ background: "var(--surface-alt)", borderRadius: "var(--radius-md)", padding: "var(--sp-m)" }}>
      <span className="neo-mono-label">{label}</span>
      <div className="neo-mono-body" style={{ fontSize: "var(--type-body-size)", overflowWrap: "anywhere" }}>{value}</div>
    </div>
  );
}
