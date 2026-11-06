/**
 * S17 — Notes list (search, tag filter chips, rows with 2-line preview and
 * mono tag chips, delete) + S18 editor sheet: Title, Note, comma-separated
 * tags with live chip preview, sticky Save (enabled when title or body
 * non-blank), unsaved-changes confirm. FTS via noteFts (§6.3).
 */

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, Chip, Fab, SearchField, TextField, TopBar } from "@ne0/neo-ui";
import { db, uuid, type Note } from "../db/db.js";
import { deleteNote, saveNote } from "../data/fts.js";
import { Sheet } from "../components/bits.js";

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
  const navigate = useNavigate();
  const [notes, setNotes] = useState<Note[]>([]);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const refresh = useCallback(async () => {
    setNotes(await db.notes.orderBy("updatedAt").reverse().toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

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
    <div className="neo-screen">
      <TopBar variant="sub" title="Notes" onBack={() => navigate("/")} />
      <div className="neo-content">
        <SearchField value={query} onChange={setQuery} placeholder="Search notes" />
        {allTags.length > 0 && (
          <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
            {allTags.map((t) => (
              <Chip key={t} label={t} selected={tag === t} onClick={() => setTag(tag === t ? null : t)} />
            ))}
          </div>
        )}

        {visible.length === 0 ? (
          <Callout kind="neutral">{query ? "No notes match." : "No notes yet — capture the first thought."}</Callout>
        ) : (
          visible.map((n) => {
            const tags = n.tagsCsv.split(",").map((s) => s.trim()).filter(Boolean);
            return (
              <div key={n.uuid} className="neo-card">
                <button
                  type="button"
                  style={{ background: "none", border: 0, padding: 0, textAlign: "start", width: "100%", cursor: "pointer", color: "inherit" }}
                  onClick={() =>
                    setDraft({
                      rowid: n.rowid, uuid: n.uuid, title: n.title, body: n.body,
                      tagsCsv: n.tagsCsv, createdAt: n.createdAt, dirty: false,
                    })
                  }
                >
                  <span className="neo-card-title" style={{ display: "block" }}>{n.title || "Untitled"}</span>
                  <span className="neo-list-row__subtitle" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {n.body}
                  </span>
                  <div style={{ display: "flex", gap: "var(--sp-xs)", flexWrap: "wrap", marginTop: "var(--sp-s)" }}>
                    {tags.map((t) => <span key={t} className="neo-mono-label">{t}</span>)}
                  </div>
                </button>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--sp-s)" }}>
                  <span className="neo-mono-body">{new Date(n.updatedAt).toLocaleDateString()}</span>
                  <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Delete ${n.title || "note"}`} onClick={async () => { await deleteNote(n); refresh(); }}>
                    ✕
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Fab icon="plus" label="New note" onClick={() => setDraft(blankDraft())} />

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
            <TextField label="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value, dirty: true })} />
            <div className="neo-field">
              <label className="neo-field__label" htmlFor="note-body">Note</label>
              <textarea
                id="note-body"
                className="neo-field__input"
                style={{ minHeight: 280 }}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value, dirty: true })}
              />
            </div>
            <TextField
              label="Tags (comma-separated)"
              value={draft.tagsCsv}
              onChange={(e) => setDraft({ ...draft, tagsCsv: e.target.value, dirty: true })}
            />
            <div style={{ display: "flex", gap: "var(--sp-xs)", flexWrap: "wrap" }}>
              {draft.tagsCsv.split(",").map((s) => s.trim()).filter(Boolean).map((t) => (
                <span key={t} className="neo-mono-label">{t}</span>
              ))}
            </div>
            <Button
              label="Save"
              fullWidth
              disabled={!draft.title.trim() && !draft.body.trim()}
              onClick={save}
            />
          </>
        )}
      </Sheet>

      <Sheet open={confirmDiscard} title="Discard changes?" onClose={() => setConfirmDiscard(false)}>
        <Callout kind="warning">This note has unsaved changes.</Callout>
        <Button variant="danger" label="Discard" fullWidth onClick={() => { setConfirmDiscard(false); setDraft(null); }} />
        <Button variant="secondary" label="Keep editing" fullWidth onClick={() => setConfirmDiscard(false)} />
      </Sheet>
    </div>
  );
}
