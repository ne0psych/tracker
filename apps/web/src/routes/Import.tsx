/** S23 — Import (packs): parse → preview counts → add-only merge. */

import { useRef, useState, type JSX } from "react";
import { Upload } from "lucide-react";
import { countBackup, mergeBackup, type BackupDto, type ImportCounts } from "../data/backup.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Callout } from "../ui/misc.js";

export default function Import(): JSX.Element {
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
      const parsed = JSON.parse(await file.text()) as BackupDto;
      if (!parsed.schemaVersion) throw new Error("This doesn't look like a Ne0 pack or backup (missing schemaVersion).");
      setDto(parsed);
      setCounts(countBackup(parsed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this file.");
    }
  }

  return (
    <Page>
      <PageHeader title="Import" description="Add a plan pack or full backup. Records that already exist (same ids) are skipped." />

      <div className="space-y-4">
        <Card>
          <CardContent className="p-5 text-sm leading-relaxed text-muted-foreground">
            Import a plan pack or a full Ne0 backup. Plans, goals, tasks, habits, blocks and
            journal history are <span className="font-medium text-foreground">added</span> to what's already here — nothing is overwritten.
          </CardContent>
        </Card>

        <Button className="w-full" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Choose JSON file
        </Button>
        <input ref={fileRef} type="file" accept=".json,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />

        {error && <Callout tone="destructive">{error}</Callout>}
        {success && <Callout tone="info">Import complete — your data was added.</Callout>}

        {dto && counts && (
          <Card className="border-primary/30">
            <CardContent className="grid gap-3 p-4">
              <p className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
                Plans {counts.plans} · Goals {counts.goals} · Tasks {counts.tasks} · Habits {counts.habits} · Blocks {counts.blocks}
              </p>
              <Callout tone="info">Nothing existing will be changed.</Callout>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  disabled={busy}
                  onClick={async () => {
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
