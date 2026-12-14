/** S23 — Import (packs): parse → preview counts → merge by stable ID. */

import { useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Upload } from "lucide-react";
import { countBackup, mergeBackup, type BackupDto, type ImportCounts, validateBackupDto } from "../data/backup.js";
import { importPack, parsePack, type PackPreview } from "../data/packs.js";
import type { NormalizedPack } from "@ne0/domain";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Callout } from "../ui/misc.js";

export default function Import(): JSX.Element {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dto, setDto] = useState<BackupDto | null>(null);
  const [counts, setCounts] = useState<ImportCounts | null>(null);
  const [pack, setPack] = useState<PackPreview | null>(null);
  const [packData, setPackData] = useState<NormalizedPack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setError(null);
    setSuccess(null);
    setDto(null);
    setCounts(null);
    setPack(null);
    setPackData(null);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Import file is too large (50 MB maximum).");
      const text = await file.text();
      const packParsed = parsePack(text);
      if (packParsed) {
        setPack(packParsed.preview);
        setPackData(packParsed.pack);
        return;
      }
      const parsed: unknown = JSON.parse(text);
      validateBackupDto(parsed);
      setDto(parsed);
      setCounts(countBackup(parsed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this file.");
    }
  }

  return (
    <Page>
      <PageHeader
        title="Import"
        description="Preview plans, plan tracks, metric trackers, and full backups before importing or updating them."
        actions={<Button variant="secondary" onClick={() => navigate("/prompts")}><Sparkles className="size-4" /> AI prompts</Button>}
      />

      <div className="space-y-4">
        <Card>
          <CardContent className="p-5 text-sm leading-relaxed text-muted-foreground">
            Plan packs update matching stable IDs. Full backup merge skips records already present. Existing data is never silently replaced.
          </CardContent>
        </Card>

        <Button className="w-full" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Choose JSON file
        </Button>
        <input ref={fileRef} type="file" accept=".json,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />

        {error && <Callout tone="destructive">{error}</Callout>}
        {success && <Callout tone="info">{success}</Callout>}

        {pack && (
          <Card className="border-primary/30">
            <CardContent className="grid gap-3 p-4">
              <div className="flex items-center gap-2">
                <Badge variant="default">{pack.packType} pack</Badge>
                {pack.name && <span className="text-sm font-semibold">{pack.name}</span>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pack.counts.map((c) => <Badge key={c.label} variant="outline">{c.label}: {c.n}</Badge>)}
              </div>
              <Callout tone="info">New records are added. If a record has the same stable ID, the imported version updates it.</Callout>
              {pack.warnings.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {pack.warnings.map((w, i) => <li key={i}>· {w}</li>)}
                </ul>
              )}
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (!packData) throw new Error("Pack lost — re-choose the file.");
                    const r = await importPack(packData);
                    setSuccess(`Pack imported: ${r.added} new, ${r.updated} updated.`);
                    setPack(null);
                    setPackData(null);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Import failed.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Import pack
              </Button>
            </CardContent>
          </Card>
        )}

        {dto && counts && (
          <Card className="border-primary/30">
            <CardContent className="grid gap-3 p-4">
              <p className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
              Plans {counts.plans} · Tracks {counts.tracks} · Trackers {counts.trackers} · Findings {counts.findings} · Goals {counts.goals} · Tasks {counts.tasks} · Habits {counts.habits} · Blocks {counts.blocks}
              </p>
              <Callout tone="info">Existing records with the same IDs are skipped.</Callout>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await mergeBackup(dto);
                      setSuccess("Pack imported.");
                      setDto(null);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Import failed.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Import
                </Button>
                <Button variant="secondary" onClick={() => setDto(null)}>Cancel</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!dto && !error && !success && (
          <EmptyState icon={Upload} title="Pick a file to preview" description="The importer shows exact counts before anything is written." />
        )}
      </div>
    </Page>
  );
}
