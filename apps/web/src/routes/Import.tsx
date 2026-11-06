/**
 * S23 — Import (packs): explainer, «Choose JSON file» → parse → preview card
 * (mono counts), info callout «Nothing existing will be changed.», Import /
 * Cancel; errors → danger callout with the parser message; success banner.
 * Add-only: records that already exist (same ids) are skipped (§7.5).
 */

import { useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, TopBar } from "@ne0/neo-ui";
import { countBackup, mergeBackup, type BackupDto, type ImportCounts } from "../data/backup.js";

export default function Import(): JSX.Element {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dto, setDto] = useState<BackupDto | null>(null);
  const [counts, setCounts] = useState<ImportCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setError(null);
    setSuccess(false);
    setDto(null);
    setCounts(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupDto;
      if (!parsed.schemaVersion) throw new Error("This doesn't look like a Ne0 pack or backup (missing schemaVersion).");
      setDto(parsed);
      setCounts(countBackup(parsed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this file.");
    }
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Import" onBack={() => navigate("/more")} />
      <div className="neo-content">
        <div className="neo-card">
          <p style={{ marginTop: 0 }}>
            Import a plan pack or a full Ne0 backup. Plans, goals, tasks, habits, blocks and journal
            history are added to what's already here.
          </p>
          <p style={{ marginBottom: 0 }}>
            Adding only: records that already exist (same ids) are skipped — nothing is overwritten.
          </p>
          <Button variant="secondary" label="AI import prompts ›" onClick={() => navigate("/prompts")} />
        </div>

        <Button icon="upload" label="Choose JSON file" fullWidth onClick={() => fileRef.current?.click()} />
        <input ref={fileRef} type="file" accept=".json,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />

        {error && <Callout kind="danger">{error}</Callout>}
        {success && <Callout kind="info">Import complete — your data was added.</Callout>}

        {dto && counts && (
          <div className="neo-card">
            <span className="neo-mono-body" style={{ display: "block", textAlign: "center", marginBottom: "var(--sp-m)" }}>
              Plans {counts.plans} · Goals {counts.goals} · Tasks {counts.tasks} · Habits {counts.habits} · Blocks {counts.blocks}
            </span>
            <Callout kind="info">Nothing existing will be changed.</Callout>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)", marginTop: "var(--sp-m)" }}>
              <Button label="Import" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  await mergeBackup(dto);
                  setSuccess(true);
                  setDto(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Import failed.");
                } finally {
                  setBusy(false);
                }
              }} />
              <Button variant="secondary" label="Cancel" onClick={() => setDto(null)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
