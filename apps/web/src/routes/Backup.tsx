/**
 * S25 — Backup and export: JSON + encrypted export, import with
 * Replace/Merge, CSV exports.
 */

import { useRef, useState, type JSX } from "react";
import { Download, FileJson, KeyRound, Upload } from "lucide-react";
import { localDateKey } from "@ne0/domain";
import { db } from "../db/db.js";
import {
  countBackup, decryptBackup, downloadCsv, downloadJson, exportBackup,
  exportEncryptedBackup, isEncryptedBackup, mergeBackup, replaceBackup,
  type BackupDto, type EncryptedBackup, validateBackupDto,
} from "../data/backup.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { Sheet } from "../ui/sheet.js";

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
  const fileRef = useRef<HTMLInputElement>(null);
  const [encOpen, setEncOpen] = useState(false);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [preview, setPreview] = useState<{ dto: BackupDto } | null>(null);
  const [encFile, setEncFile] = useState<EncryptedBackup | null>(null);
  const [encPass, setEncPass] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File) {
    setError(null);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Backup file is too large (50 MB maximum).");
      const text = await file.text();
      if (isEncryptedBackup(text)) {
        setEncFile(JSON.parse(text) as EncryptedBackup);
      } else {
        const dto: unknown = JSON.parse(text);
        validateBackupDto(dto);
        setPreview({ dto });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this file.");
    }
  }

  return (
    <Page>
      <PageHeader title="Backup and export" description="A versioned JSON archive of everything Ne0 owns." />

      <div className="space-y-4">
        <Card className="border-primary/30 bg-gradient-to-br from-primary/15 to-transparent">
          <CardContent className="flex items-center gap-4 p-5">
            <span className="flex size-12 items-center justify-center rounded-xl bg-primary/20 text-primary">
              <Download className="size-6" />
            </span>
            <div>
              <p className="font-semibold">Full backup</p>
              <p className="text-sm text-muted-foreground">Everything Ne0 owns, in one file.</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              <button type="button" className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent/50" onClick={doExport}>
                <FileJson className="size-4 text-muted-foreground" />
                <span className="flex-1 text-sm font-medium">Export backup (JSON)</span>
              </button>
              <button type="button" className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => setEncOpen(true)}>
                <KeyRound className="size-4 text-muted-foreground" />
                <span className="flex-1 text-sm font-medium">Export encrypted backup</span>
                <Badge variant="outline">AES-256-GCM</Badge>
              </button>
              <button type="button" className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => fileRef.current?.click()}>
                <Upload className="size-4 text-muted-foreground" />
                <span className="flex-1 text-sm font-medium">Import backup</span>
                <span className="text-xs text-muted-foreground">auto-detects encrypted</span>
              </button>
              <input ref={fileRef} type="file" accept=".json,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            </div>
          </CardContent>
        </Card>

        {error && <Callout tone="destructive">{error}</Callout>}

        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">CSV EXPORTS</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            <Button variant="secondary" onClick={async () => downloadCsv("ne0-tasks.csv", await db.tasks.toArray() as unknown as Record<string, unknown>[])}>Tasks</Button>
            <Button variant="secondary" onClick={async () => downloadCsv("ne0-habit-logs.csv", await db.habitLogs.toArray() as unknown as Record<string, unknown>[])}>Habit logs</Button>
            <Button variant="secondary" onClick={async () => downloadCsv("ne0-focus-sessions.csv", await db.focusSessions.toArray() as unknown as Record<string, unknown>[])}>Focus</Button>
          </div>
        </section>
      </div>

      <Sheet open={encOpen} title="Encrypted export" onClose={() => setEncOpen(false)}>
        <Callout tone="warning">
          Lose this passphrase and the backup cannot be opened — there is no recovery. AES-256-GCM under an Argon2id-derived key.
        </Callout>
        <Field label="Passphrase"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <p className="font-mono text-xs text-muted-foreground">strength: {strength(pass)}</p>
        <Field label="Confirm passphrase">
          <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {confirm !== "" && confirm !== pass && <p className="text-xs text-destructive">Passphrases don't match</p>}
        <Button className="w-full" disabled={pass.length < 8 || pass !== confirm} onClick={async () => {
          const enc = await exportEncryptedBackup(pass);
          downloadJson(`ne0-backup-encrypted-${localDateKey(new Date())}.json`, enc);
          setEncOpen(false);
          setPass("");
          setConfirm("");
        }}>
          Continue
        </Button>
      </Sheet>

      <Sheet open={encFile !== null} title="Encrypted backup" onClose={() => { setEncFile(null); setEncPass(""); }}>
        {encFile && (
          <>
            <Callout tone="info">This file is encrypted. Enter its passphrase to preview.</Callout>
            <Field label="Passphrase"><Input type="password" value={encPass} onChange={(e) => setEncPass(e.target.value)} /></Field>
            {error && <Callout tone="destructive">{error}</Callout>}
            <Button className="w-full" onClick={async () => {
              try {
                const dto = await decryptBackup(encFile, encPass);
                setEncFile(null);
                setEncPass("");
                setPreview({ dto });
              } catch (e) {
                setError(e instanceof Error ? e.message : "Wrong passphrase or corrupted file.");
              }
            }}>
              Unlock preview
            </Button>
          </>
        )}
      </Sheet>

      <Sheet open={preview !== null} title="Import preview" onClose={() => setPreview(null)}>
        {preview && (
          <>
            <div className="rounded-xl bg-muted/60 p-4 text-center font-mono text-xs leading-relaxed">
              Plans {countBackup(preview.dto).plans} · Goals {countBackup(preview.dto).goals} · Tasks {countBackup(preview.dto).tasks} · Habits {countBackup(preview.dto).habits} · Blocks {countBackup(preview.dto).blocks} · Journal {countBackup(preview.dto).journal} · Notes {countBackup(preview.dto).notes} · Trackers {countBackup(preview.dto).trackers} · Findings {countBackup(preview.dto).findings}
            </div>
            <Callout tone="info">Merge adds only. Replace restores this archive after downloading a safety snapshot.</Callout>
            <Button variant="destructive" className="w-full" onClick={async () => {
              try {
                const safety = await exportBackup();
                downloadJson(`ne0-safety-${localDateKey(new Date())}.json`, safety);
                await replaceBackup(preview.dto);
                setPreview(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Could not replace the workspace.");
              }
            }}>
              Replace (safety snapshot first)
            </Button>
            <Button className="w-full" onClick={async () => { await mergeBackup(preview.dto); setPreview(null); }}>Merge (add-only)</Button>
            <Button variant="secondary" className="w-full" onClick={() => setPreview(null)}>Cancel</Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}

async function doExport(): Promise<void> {
  downloadJson(`ne0-backup-${localDateKey(new Date())}.json`, await exportBackup());
}
