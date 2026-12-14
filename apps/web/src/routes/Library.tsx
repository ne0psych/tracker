/** S20 — Library: FSA folder indexing (metadata only), filter chips, reader. */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { FolderOpen, RefreshCcw, X } from "lucide-react";
import { db, uuid, type LibraryItem, type LibraryRoot } from "../db/db.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

interface DirHandleLike {
  name: string;
  values: () => AsyncIterableIterator<DirHandleLike & { kind: string; getFile?: () => Promise<File> }>;
}

const FILTERS = ["ALL", "MD", "PDF", "TXT"] as const;

export default function Library(): JSX.Element {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [roots, setRoots] = useState<LibraryRoot[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [query, setQuery] = useState("");
  const [indexing, setIndexing] = useState(false);
  const [reader, setReader] = useState<{ name: string; text: string } | null>(null);
  const pickerRef = useRef<((opts?: unknown) => Promise<DirHandleLike>) | null>(null);

  useEffect(() => {
    const w = window as unknown as { showDirectoryPicker?: (opts?: unknown) => Promise<DirHandleLike> };
    pickerRef.current = w.showDirectoryPicker ?? null;
  }, []);

  const refresh = useCallback(async () => {
    setRoots(await db.libraryRoots.toArray());
    setItems(await db.libraryItems.toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  async function pickAndIndex() {
    if (!pickerRef.current) {
      alert("Your browser doesn't support folder access (File System Access API).");
      return;
    }
    setIndexing(true);
    try {
      const dir = await pickerRef.current!({ mode: "read" });
      const rootId = uuid();
      await db.libraryRoots.add({ id: rootId, handle: null, displayName: dir.name, addedAt: Date.now() });
      const batch: LibraryItem[] = [];
      for await (const entry of dir.values()) {
        if (entry.kind !== "file") continue;
        const file = await entry.getFile!();
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
        if (!["md", "markdown", "pdf", "txt"].includes(ext)) continue;
        batch.push({
          id: uuid(), rootId, relativePath: file.name, name: file.name, ext,
          mime: file.type || "application/octet-stream", sizeBytes: file.size,
          lastModified: file.lastModified, addedAt: Date.now(), missing: false,
        });
      }
      await db.libraryItems.bulkAdd(batch);
      await refresh();
    } finally {
      setIndexing(false);
    }
  }

  async function read(item: LibraryItem) {
    if (!pickerRef.current) return;
    try {
      const dir = await pickerRef.current!({ mode: "read" });
      for await (const entry of dir.values()) {
        if (entry.kind === "file" && entry.name === item.name) {
          const file = await entry.getFile!();
          if (item.ext === "pdf") {
            window.open(URL.createObjectURL(file), "_blank", "noopener");
          } else {
            setReader({ name: item.name, text: await file.text() });
          }
          await db.libraryItems.update(item.id, { lastOpenedAt: Date.now() });
          return;
        }
      }
      alert(`Couldn't find ${item.name} in ${dir.name}.`);
    } catch {
      /* user cancelled */
    }
  }

  const visible = items.filter((i) => {
    if (filter !== "ALL" && i.ext !== filter.toLowerCase()) return false;
    if (query && !i.name.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  return (
    <Page>
      <PageHeader
        title="Library"
        description="Files are only indexed — nothing is copied or uploaded. Re-pick a folder after reloading to grant access again."
        actions={
          <Button onClick={pickAndIndex} disabled={indexing}>
            <FolderOpen className="size-4" /> {indexing ? "Indexing…" : "Add folder"}
          </Button>
        }
      />

        <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="search" placeholder="Search files…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search files" className="max-w-xs" />
        <Button variant="ghost" size="icon" aria-label="Re-index" disabled={indexing} onClick={pickAndIndex}>
          <RefreshCcw className={cn("size-4", indexing && "animate-spin")} />
        </Button>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors",
                filter === f ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {roots.length > 0 && (
        <p className="mb-3 font-mono text-xs text-muted-foreground">
          {roots.map((r) => r.displayName).join(" · ")} · {visible.length} files
        </p>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={FolderOpen} title="No files indexed" description="Pick a folder — markdown, PDF and text files get indexed in place." />
      ) : (
        <Card>
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              {visible.map((i) => (
                <div key={i.id} className="flex items-center gap-3 px-2 py-3">
                  <Badge variant="outline" className="w-12 justify-center font-mono uppercase">{i.ext}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium leading-5">{i.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{(i.sizeBytes / 1024).toFixed(0)} KB · {new Date(i.lastModified).toLocaleDateString()}</p>
                  </div>
                  {i.ext !== "pdf" && <Button variant="secondary" size="sm" onClick={() => read(i)}>Read</Button>}
                  <Button variant="outline" size="sm" onClick={() => read(i)}>Open</Button>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${i.name}`} onClick={async () => { await db.libraryItems.delete(i.id); refresh(); }}>
                    <X />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {reader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]" onClick={(e) => e.target === e.currentTarget && setReader(null)}>
          <div className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 className="font-semibold">{reader.name}</h2>
              <button type="button" aria-label="Close reader" onClick={() => setReader(null)} className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
                <X className="size-4" />
              </button>
            </div>
            <pre className="overflow-y-auto whitespace-pre-wrap p-5 font-sans text-sm leading-relaxed">{reader.text}</pre>
          </div>
        </div>
      )}
    </Page>
  );
}
