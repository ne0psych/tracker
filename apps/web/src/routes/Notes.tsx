/** S17/S18 — Notes: search, tag chips, editor sheet with unsaved guard, FTS. */

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { StickyNote, Trash2 } from "lucide-react";
import { db, uuid, type Note } from "../db/db.js";
import { deleteNote, saveNote } from "../data/fts.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input, Textarea } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { Sheet } from "../ui/sheet.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

interface Draft {
  rowid?: number;
  uuid: string;
  title: string;
  body: string;
  tagsCsv: string;
  createdAt: number;
  dirty: boolean;
}

function blankDraft(): Draft {
  return { uuid: uuid(), title: "", body: "", tagsCsv: "", createdAt: Date.now(), dirty: false };
}

export default function Notes(): JSX.Element {
  const [notes, setNotes] = useState<Note[]>([]);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const refresh = useCallback(async () => {
    setNotes(await db.notes.orderBy("updatedAt").reverse().toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) for (const t of n.tagsCsv.split(",").map((s) => s.trim())) if (t) set.add(t);
    return [...set].sort();
  }, [notes]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (tag && !n.tagsCsv.toLowerCase().split(",").map((s) => s.trim()).includes(tag.toLowerCase())) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
    });
  }, [notes, query, tag]);

  async function save() {
    if (!draft) return;
    if (!draft.title.trim() && !draft.body.trim()) return;
    await saveNote({
      rowid: draft.rowid,
      uuid: draft.uuid,
      title: draft.title,
      body: draft.body,
      tagsCsv: draft.tagsCsv,
      createdAt: draft.createdAt,
      updatedAt: Date.now(),
    });
    setDraft(null);
    refresh();
  }

  return (
    <Page>
      <PageHeader
        title="Notes"
        description="Full-text search across everything you write."
        actions={<Button onClick={() => setDraft(blankDraft())}>New note</Button>}
      />

      <Input type="search" placeholder="Search notes…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search notes" className="mb-3" />

      {allTags.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium transition-colors ${tag === t ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={StickyNote} title={query ? "No notes match" : "No notes yet"} description={query ? "Try a different word." : "Capture the first thought."} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((n) => {
            const tags = n.tagsCsv.split(",").map((s) => s.trim()).filter(Boolean);
            return (
              <Card key={n.uuid} className="transition-colors hover:border-primary/40">
                <CardContent className="p-4">
                  <div className="flex min-w-0 items-start gap-2">
                    <button type="button" className="min-w-0 flex-1 rounded-lg py-1 text-left" onClick={() =>
                      setDraft({ rowid: n.rowid, uuid: n.uuid, title: n.title, body: n.body, tagsCsv: n.tagsCsv, createdAt: n.createdAt, dirty: false })
                    }>
                      <h3 className="break-words font-semibold leading-5">{n.title || "Untitled"}</h3>
                      <p className="mt-1 line-clamp-3 break-words text-sm leading-5 text-muted-foreground">{n.body}</p>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${n.title || "note"}`}
                      onClick={async () => { await deleteNote(n); refresh(); }}
                    >
                      <Trash2 className="text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {tags.map((t) => <Badge key={t} variant="outline" className="font-mono text-[10px]">{t}</Badge>)}
                    <span className="ml-auto text-xs text-muted-foreground">{new Date(n.updatedAt).toLocaleDateString()}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Sheet
        open={draft !== null}
        title="Note"
        onClose={() => {
          if (draft?.dirty && (draft.title.trim() || draft.body.trim())) setConfirmDiscard(true);
          else setDraft(null);
        }}
      >
        {draft && (
          <>
            <Field label="Title"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value, dirty: true })} /></Field>
            <Field label="Note"><Textarea rows={9} className="min-h-[220px]" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value, dirty: true })} /></Field>
            <Field label="Tags (comma-separated)"><Input value={draft.tagsCsv} onChange={(e) => setDraft({ ...draft, tagsCsv: e.target.value, dirty: true })} /></Field>
            <div className="flex flex-wrap gap-1.5">
              {draft.tagsCsv.split(",").map((s) => s.trim()).filter(Boolean).map((t) => (
                <Badge key={t} variant="outline" className="font-mono text-[10px]">{t}</Badge>
              ))}
            </div>
            <Button className="w-full" disabled={!draft.title.trim() && !draft.body.trim()} onClick={save}>Save note</Button>
          </>
        )}
      </Sheet>

      <Sheet open={confirmDiscard} title="Discard changes?" onClose={() => setConfirmDiscard(false)}>
        <Callout tone="warning">This note has unsaved changes.</Callout>
        <Button variant="destructive" className="w-full" onClick={() => { setConfirmDiscard(false); setDraft(null); }}>Discard</Button>
        <Button variant="secondary" className="w-full" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
      </Sheet>
    </Page>
  );
}
