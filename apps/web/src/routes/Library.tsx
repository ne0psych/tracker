/**
 * S20 — Library (my files). FAB → File System Access showDirectoryPicker;
 * handle stored in IndexedDB; re-index on grant. Metadata-only: files are
 * indexed in place — nothing is copied or uploaded (P3). Reader caps 640dp.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Chip, EmptyState, Fab, Icon, TopBar } from "@ne0/neo-ui";
import { db, uuid, type LibraryItem, type LibraryRoot } from "../db/db.js";

interface DirHandleLike {
  name: string;
  values: () => AsyncIterableIterator<DirHandleLike & { kind: string; getFile?: () => Promise<File> }>;
}

const FILTERS = ["ALL", "MD", "PDF", "TXT"] as const;

export default function Library(): JSX.Element {
  const navigate = useNavigate();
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
    refresh().catch(() => {});
  }, [refresh]);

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
    // FSA content reads need a live handle; we re-pick and match by name (S20 re-grant flow).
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
    <div className="neo-screen">
      <TopBar variant="sub" title="Library" onBack={() => navigate("/more")} />
      <div className="neo-content">
        <p className="neo-mono-body" style={{ margin: 0 }}>
          Files are only indexed — nothing is copied or uploaded. Re-pick a folder after reloading to grant access again.
        </p>

        <div style={{ display: "flex", gap: "var(--sp-s)", alignItems: "center" }}>
          <input
            className="neo-field__input"
            style={{ flex: 1, minHeight: 48 }}
            placeholder="Search files"
            aria-label="Search files"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button" className="neo-topbar__icon-btn" style={{ width: 48, height: 48 }}
            aria-label={indexing ? "Indexing…" : "Re-index"}
            disabled={indexing}
            onClick={pickAndIndex}
          >
            {indexing ? (
              <span className="neo-mono-label" role="status">…</span>
            ) : (
              <Icon name="refresh" size={20} />
            )}
          </button>
        </div>

        <div style={{ display: "flex", gap: "var(--sp-s)" }}>
          {FILTERS.map((f) => (
            <Chip key={f} label={f} selected={filter === f} onClick={() => setFilter(f)} />
          ))}
        </div>

        {roots.length > 0 && (
          <p className="neo-mono-label" style={{ margin: 0 }}>
            {roots.map((r) => r.displayName).join(" · ")} · {visible.length} files
          </p>
        )}

        {visible.length === 0 ? (
          <EmptyState
            icon="download"
            title="No files indexed"
            body="Files are only indexed — nothing is copied or uploaded."
          />
        ) : (
          <div className="neo-card" style={{ padding: 0 }}>
            {visible.map((i) => (
              <div key={i.id} className="neo-list-row" style={{ cursor: "default" }}>
                <span className="neo-list-row__tile"><Icon name="download" size={18} /></span>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title">{i.name}</span>
                  <span className="neo-mono-body">
                    {i.relativePath} · {(i.sizeBytes / 1024).toFixed(0)} KB · {new Date(i.lastModified).toLocaleDateString()}
                  </span>
                </div>
                {i.ext !== "pdf" && (
                  <Button compact variant="tonal" label="Read" onClick={() => read(i)} />
                )}
                <Button compact variant="secondary" label="Open" onClick={() => read(i)} />
                <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Remove ${i.name} from index`}
                  onClick={async () => { await db.libraryItems.delete(i.id); refresh(); }}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Fab icon="plus" label="Add folder" onClick={pickAndIndex} />

      {reader && (
        <div className="neo-scrim" onClick={(e) => e.target === e.currentTarget && setReader(null)}>
          <div className="neo-sheet" role="dialog" aria-label={reader.name}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 className="neo-section" style={{ margin: 0 }}>{reader.name}</h2>
              <button type="button" className="neo-topbar__icon-btn" aria-label="Close reader" onClick={() => setReader(null)}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <pre style={{ whiteSpace: "pre-wrap", fontFamily: "var(--font-sans)", fontSize: 15, lineHeight: "24px", maxWidth: 640, margin: "0 auto" }}>
              {reader.text}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
