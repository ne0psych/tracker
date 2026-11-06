/**
 * S25 — Backup and export. Hero (only accent-filled card) + action rows:
 * Export backup (JSON) / Export encrypted backup / Import backup (auto-detects
 * encrypted). Encrypted dialog: passphrase + confirm (show/hide), mismatch
 * error, mono strength hint, gated 8+ chars + match. CSV exports (Tasks /
 * Habit logs / Focus sessions). Import preview sheet: Replace (danger, writes
 * safety snapshot first) / Merge / Cancel.
 */

import { useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, Icon, TextField, TopBar } from "@ne0/neo-ui";
import { db } from "../db/db.js";
import {
  countBackup, decryptBackup, downloadCsv, downloadJson, exportBackup,
  exportEncryptedBackup, isEncryptedBackup, mergeBackup, replaceBackup,
  type BackupDto, type EncryptedBackup,
} from "../data/backup.js";
import { Sheet } from "../components/bits.js";

function strength(p: string): string {
  let score = 0;
  if (p.length >= 8) score += 1;
  if (p.length >= 14) score += 1;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
  if (/\d/.test(p)) score += 1;
  if (/[^A-Za-z0-9]/.test(p)) score += 1;
  return ["too short", "weak", "okay", "good", "strong", "excellent"][score] ?? "weak";
}

export default function Backup(): JSX.Element {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [encOpen, setEncOpen] = useState(false);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [preview, setPreview] = useState<{ dto: BackupDto } | null>(null);
  const [encFile, setEncFile] = useState<EncryptedBackup | null>(null);
  const [encPass, setEncPass] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function doExport() {
    downloadJson(`ne0-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportBackup());
  }

  async function doExportEncrypted() {
    const enc = await exportEncryptedBackup(pass);
    downloadJson(`ne0-backup-encrypted-${new Date().toISOString().slice(0, 10)}.json`, enc);
    setEncOpen(false);
    setPass("");
    setConfirm("");
  }

  async function onFile(file: File) {
    setError(null);
    const text = await file.text();
    try {
      if (isEncryptedBackup(text)) {
        setEncFile(JSON.parse(text) as EncryptedBackup);
      } else {
        const dto = JSON.parse(text) as BackupDto;
        if (!dto.schemaVersion) throw new Error("Not a Ne0 backup file.");
        setPreview({ dto });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this file.");
    }
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Backup and export" onBack={() => navigate("/settings")} />
      <div className="neo-content">
        {/* Hero — the only accent-filled card (§5 S25) */}
        <div style={{ background: "var(--accent)", color: "var(--on-accent)", borderRadius: "var(--radius-lg)", padding: "var(--sp-xl)", display: "flex", gap: "var(--sp-m)", alignItems: "center" }}>
          <span style={{ width: 48, height: 48, borderRadius: "var(--radius-md)", background: "rgba(255,255,255,.15)", display: "grid", placeItems: "center" }}>
            <Icon name="download" size={24} />
          </span>
          <div>
            <span className="neo-card-title">Full backup</span>
            <p style={{ margin: 0, opacity: 0.9, fontSize: "var(--type-body-small-size)" }}>
              Versioned JSON archive of everything Ne0 owns.
            </p>
          </div>
        </div>

        <div className="neo-card" style={{ padding: 0 }}>
          <button type="button" className="neo-list-row" style={{ width: "100%" }} onClick={doExport}>
            <span className="neo-list-row__tile"><Icon name="download" size={18} /></span>
            <div className="neo-list-row__body">
              <span className="neo-list-row__title">Export backup (JSON)</span>
            </div>
            <Icon name="chevron-right" size={18} />
          </button>
          <button type="button" className="neo-list-row" style={{ width: "100%" }} onClick={() => setEncOpen(true)}>
            <span className="neo-list-row__tile"><Icon name="lock" size={18} /></span>
            <div className="neo-list-row__body">
              <span className="neo-list-row__title">Export encrypted backup</span>
            </div>
            <Icon name="chevron-right" size={18} />
          </button>
          <button type="button" className="neo-list-row" style={{ width: "100%" }} onClick={() => fileRef.current?.click()}>
            <span className="neo-list-row__tile"><Icon name="upload" size={18} /></span>
            <div className="neo-list-row__body">
              <span className="neo-list-row__title">Import backup</span>
              <span className="neo-list-row__subtitle">Auto-detects encrypted files.</span>
            </div>
            <Icon name="chevron-right" size={18} />
          </button>
          <input ref={fileRef} type="file" accept=".json,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </div>

        {error && <Callout kind="danger">{error}</Callout>}

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>CSV EXPORTS</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "var(--sp-m)" }}>
          <Button variant="secondary" icon="download" label="Tasks" compact onClick={async () => downloadCsv("ne0-tasks.csv", await db.tasks.toArray() as unknown as Record<string, unknown>[])} />
          <Button variant="secondary" icon="download" label="Habit logs" compact onClick={async () => downloadCsv("ne0-habit-logs.csv", await db.habitLogs.toArray() as unknown as Record<string, unknown>[])} />
          <Button variant="secondary" icon="download" label="Focus" compact onClick={async () => downloadCsv("ne0-focus-sessions.csv", await db.focusSessions.toArray() as unknown as Record<string, unknown>[])} />
        </div>
      </div>

      {/* Encrypted export dialog */}
      <Sheet open={encOpen} title="Encrypted export" onClose={() => setEncOpen(false)}>
        <Callout kind="warning">
          Lose this passphrase and the backup cannot be opened — there is no recovery. The file is
          encrypted with AES-256-GCM under an Argon2id-derived key.
        </Callout>
        <div style={{ display: "grid", gap: "var(--sp-m)" }}>
          <div style={{ position: "relative" }}>
            <TextField label="Passphrase" password={!show} value={pass} onChange={(e) => setPass(e.target.value)} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide passphrase" : "Show passphrase"}
              style={{ position: "absolute", insetInlineEnd: 12, top: 34, background: "none", border: 0, cursor: "pointer", color: "var(--text-tertiary)" }}>
              <Icon name="lock" size={16} />
            </button>
          </div>
          <span className="neo-mono-body">strength: {strength(pass)}</span>
          <TextField label="Confirm passphrase" password={!show} value={confirm} onChange={(e) => setConfirm(e.target.value)} error={confirm !== "" && confirm !== pass ? "Passphrases don't match" : undefined} />
          <Button label="Continue" fullWidth disabled={pass.length < 8 || pass !== confirm} onClick={doExportEncrypted} />
        </div>
      </Sheet>

      {/* Encrypted import: passphrase prompt */}
      <Sheet open={encFile !== null} title="Encrypted backup" onClose={() => { setEncFile(null); setEncPass(""); }}>
        {encFile && (
          <>
            <Callout kind="info">This file is encrypted. Enter its passphrase to preview.</Callout>
            <TextField label="Passphrase" password value={encPass} onChange={(e) => setEncPass(e.target.value)} />
            {error && <Callout kind="danger">{error}</Callout>}
            <Button label="Unlock preview" fullWidth onClick={async () => {
              try {
                const dto = await decryptBackup(encFile, encPass);
                setEncFile(null);
                setEncPass("");
                setPreview({ dto });
              } catch {
                setError("Wrong passphrase or corrupted file.");
              }
            }} />
          </>
        )}
      </Sheet>

      {/* Import preview: Replace / Merge / Cancel */}
      <Sheet open={preview !== null} title="Import preview" onClose={() => setPreview(null)}>
        {preview && (
          <>
            <div className="neo-card">
              <span className="neo-mono-body" style={{ display: "block" }}>
                Plans {countBackup(preview.dto).plans} · Goals {countBackup(preview.dto).goals} · Tasks {countBackup(preview.dto).tasks} ·
                Habits {countBackup(preview.dto).habits} · Blocks {countBackup(preview.dto).blocks} ·
                Journal {countBackup(preview.dto).journal} · Notes {countBackup(preview.dto).notes} ·
                Trackers {countBackup(preview.dto).trackers}
              </span>
            </div>
            <Callout kind="info">Nothing existing will be changed by Merge. Replace wipes and restores — a safety snapshot is written first.</Callout>
            <Button variant="danger" label="Replace (safety snapshot first)" fullWidth onClick={async () => {
              const safety = await replaceBackup(preview.dto);
              downloadJson(`ne0-safety-${new Date().toISOString().slice(0, 10)}.json`, safety);
              setPreview(null);
            }} />
            <Button label="Merge (add-only)" fullWidth onClick={async () => { await mergeBackup(preview.dto); setPreview(null); }} />
            <Button variant="secondary" label="Cancel" fullWidth onClick={() => setPreview(null)} />
          </>
        )}
      </Sheet>
    </div>
  );
}
