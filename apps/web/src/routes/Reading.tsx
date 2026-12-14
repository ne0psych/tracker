/**
 * Reading list — articles, blogs and links to read, with tracking:
 * added → reading → read, tags, notes, open link. Syncs across devices.
 */

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { Bookmark, Check, ExternalLink, Plus, Trash2 } from "lucide-react";
import { db, uuid, type ReadingItem } from "../db/db.js";
import { Page, PageHeader, EmptyState, StatCard } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input, Textarea } from "../ui/input.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { touchSync } from "../data/sync.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const FILTERS = ["All", "Unread", "Reading", "Read"] as const;

interface Draft {
  id?: string;
  title: string;
  url: string;
  source: string;
  tagsCsv: string;
  notes: string;
}

function blankDraft(): Draft {
  return { title: "", url: "", source: "", tagsCsv: "", notes: "" };
}

export default function Reading(): JSX.Element {
  const [items, setItems] = useState<ReadingItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setItems(await db.readingList.orderBy("addedAt").reverse().toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (filter === "Unread" && i.status !== "unread") return false;
      if (filter === "Reading" && i.status !== "reading") return false;
      if (filter === "Read" && i.status !== "read") return false;
      if (!q) return true;
      return `${i.title} ${i.url} ${i.source ?? ""} ${i.tagsCsv ?? ""}`.toLowerCase().includes(q);
    });
  }, [items, filter, query]);

  async function save() {
    if (!draft) return;
    if (!draft.title.trim() && !draft.url.trim()) return;
    if (!draft.title.trim()) {
      setErr("Title is required (or paste a URL and add a title).");
      return;
    }
    setErr(null);
    await db.readingList.put({
      id: draft.id ?? uuid(),
      title: draft.title.trim(),
      url: draft.url.trim(),
      source: draft.source.trim() || undefined,
      tagsCsv: draft.tagsCsv.trim() || undefined,
      status: draft.id ? (await db.readingList.get(draft.id))?.status ?? "unread" : "unread",
      addedAt: draft.id ? (await db.readingList.get(draft.id))?.addedAt ?? Date.now() : Date.now(),
      notes: draft.notes.trim() || undefined,
    });
    setDraft(null);
    touchSync();
    refresh();
  }

  async function setStatus(item: ReadingItem, status: ReadingItem["status"]) {
    await db.readingList.update(item.id, { status, readAt: status === "read" ? Date.now() : undefined });
    touchSync();
    refresh();
  }

  const unread = items.filter((i) => i.status === "unread").length;
  const reading = items.filter((i) => i.status === "reading").length;
  const readCount = items.filter((i) => i.status === "read").length;

  return (
    <Page>
      <PageHeader
        title="Reading list"
        description="Articles, blogs and links — track everything from saved to read."
        actions={<Button onClick={() => setDraft(blankDraft())}><Plus /> Add link</Button>}
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Unread" value={String(unread)} />
        <StatCard label="Reading" value={String(reading)} />
        <StatCard label="Read" value={String(readCount)} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Input type="search" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search reading list" className="max-w-xs" />
        <Segmented options={FILTERS as unknown as string[]} value={filter} onChange={(v) => setFilter(v as (typeof FILTERS)[number])} />
      </div>

      {visible.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={Bookmark} title={query ? "No matches" : "Nothing saved yet"} description="Add articles, blogs and links — track them from unread to read." />
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {visible.map((i) => (
            <Card key={i.id} className={cn(i.status === "read" && "opacity-60")}>
              <CardContent className="p-4">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={i.url} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words text-sm font-semibold leading-5 hover:text-primary">
                        {i.title}
                      </a>
                      <Badge className="shrink-0" variant={i.status === "read" ? "success" : i.status === "reading" ? "info" : "default"}>
                        {i.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">{i.url}</p>
                    {i.notes && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{i.notes}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {i.source && <Badge variant="outline">{i.source}</Badge>}
                      {(i.tagsCsv ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((t) => (
                        <span key={t} className="font-mono text-[10px] text-muted-foreground">#{t}</span>
                      ))}
                      <span className="ml-auto text-xs text-muted-foreground">
                        added {new Date(i.addedAt).toLocaleDateString()}
                        {i.readAt ? ` · read ${new Date(i.readAt).toLocaleDateString()}` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:shrink-0 sm:flex-col sm:items-stretch">
                    <a href={i.url} target="_blank" rel="noopener noreferrer">
                      <Button variant="secondary" size="sm"><ExternalLink className="size-3.5" /> Open</Button>
                    </a>
                    <div className="flex flex-wrap gap-1.5">
                      {i.status !== "reading" && i.status !== "read" && (
                        <Button variant="outline" size="sm" onClick={() => setStatus(i, "reading")}>Reading</Button>
                      )}
                      {i.status !== "read" && (
                        <Button variant="outline" size="sm" onClick={() => setStatus(i, "read")}><Check className="size-3.5" /> Read</Button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => setDraft({
                    id: i.id, title: i.title, url: i.url, source: i.source ?? "",
                    tagsCsv: i.tagsCsv ?? "", notes: i.notes ?? "",
                  })}>Edit</Button>
                  <Button variant="ghost" size="sm" aria-label={`Delete ${i.title}`} onClick={async () => { await db.readingList.delete(i.id); touchSync(); refresh(); }}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Sheet open={draft !== null} title={draft?.id ? "Edit link" : "Add link"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Field label="URL">
              <Input value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} placeholder="https://blog.example.com/post" />
            </Field>
            <Field label="Title" error={err ?? undefined}>
              <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Source (site/publication)">
                <Input value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} placeholder="blog, newsletter…" />
              </Field>
              <Field label="Tags (comma-separated)">
                <Input value={draft.tagsCsv} onChange={(e) => setDraft({ ...draft, tagsCsv: e.target.value })} placeholder="web, mobile" />
              </Field>
            </div>
            <Field label="Notes (optional)"><Textarea rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button onClick={save} disabled={!draft.title.trim()}>{draft.id ? "Save changes" : "Add to list"}</Button>
            </div>
          </>
        )}
      </Sheet>
    </Page>
  );
}
