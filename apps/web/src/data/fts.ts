/** Notes FTS (§6.3): token side-table rebuilt on write inside the same transaction. */

import { db, type Note } from "../db/db.js";
import { touchSync } from "./sync.js";

export function tokenize(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  return [...new Set(tokens)];
}

/** Writes a note and rebuilds its FTS tokens atomically. */
export async function saveNote(note: Note): Promise<number> {
  return db.transaction("rw", [db.notes, db.noteFts], async () => {
    const rowid = (await db.notes.put(note)) as number;
    await db.noteFts.where("noteId").equals(note.uuid).delete();
    const tokens = tokenize(`${note.title} ${note.body}`);
    await db.noteFts.bulkAdd(tokens.map((token) => ({ noteId: note.uuid, token })));
    touchSync();
    return rowid;
  });
}

export async function deleteNote(note: Note): Promise<void> {
  await db.transaction("rw", [db.notes, db.noteFts], async () => {
    await db.notes.delete(note.rowid!);
    await db.noteFts.where("noteId").equals(note.uuid).delete();
  });
}

export async function searchNotes(query: string): Promise<Note[]> {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const matches = await Promise.all(tokens.map((t) => db.noteFts.where("token").equals(t).toArray()));
  // Intersect note ids across tokens (§6.3).
  const counts = new Map<string, number>();
  for (const rows of matches) {
    for (const r of rows) counts.set(r.noteId, (counts.get(r.noteId) ?? 0) + 1);
  }
  const hitIds = [...counts.entries()].filter(([, n]) => n === tokens.length).map(([id]) => id);
  const notes = await db.notes.toArray();
  return notes.filter((n) => hitIds.includes(n.uuid));
}
