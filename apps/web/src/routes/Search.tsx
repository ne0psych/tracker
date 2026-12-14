/** S21 — Search: grouped results with highlighted matches. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { Lock, SearchX } from "lucide-react";
import { db } from "../db/db.js";
import { searchNotes } from "../data/fts.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
import { Callout } from "../ui/misc.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

function Highlight({ text, q }: { text: string; q: string }): JSX.Element {
  const idx = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (idx < 0 || !q) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-primary/25 font-semibold text-foreground">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

interface Group {
  label: string;
  rows: { key: string; title: string; subtitle?: string }[];
}

export default function Search(): JSX.Element {
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);

  const refresh = useCallback(async () => {
    const query = q.trim().toLowerCase();
    if (!query) {
      setGroups([]);
      return;
    }
    const [plans, tasks, notes, habits, trackers, journal] = await Promise.all([
      db.plans.toArray(),
      db.tasks.toArray(),
      searchNotes(query),
      db.habits.toArray(),
      db.trackers.toArray(),
      db.journalEntries.toArray(),
    ]);
    const out: Group[] = [];
    const push = (label: string, rows: Group["rows"]) => {
      if (rows.length > 0) out.push({ label, rows });
    };
    push("PLANS", plans.filter((p) => p.name.toLowerCase().includes(query)).map((p) => ({ key: p.id, title: p.name, subtitle: p.status })));
    push("TASKS", tasks.filter((t) => t.title.toLowerCase().includes(query)).map((t) => ({ key: t.id, title: t.title, subtitle: t.date ?? undefined })));
    push("NOTES", notes.map((n) => ({ key: String(n.rowid), title: n.title || "Untitled", subtitle: n.body.slice(0, 60) })));
    push("HABITS", habits.filter((h) => h.name.toLowerCase().includes(query)).map((h) => ({ key: h.id, title: h.name, subtitle: h.description })));
    push("TRACKERS", trackers.filter((t) => t.name.toLowerCase().includes(query)).map((t) => ({ key: t.id, title: t.name, subtitle: t.type })));
    push(
      "JOURNAL",
      journal
        .filter((j) => `${j.completedToday} ${j.learned} ${j.tomorrowStart}`.toLowerCase().includes(query))
        .map((j) => ({ key: j.date, title: (j.completedToday || j.learned || j.tomorrowStart).slice(0, 50), subtitle: j.date })),
    );
    setGroups(out);
  }, [q]);
  useEffect(() => { refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error'))); }, [refresh]);
  useSyncRefresh(refresh);

  const empty = q.trim() !== "" && groups.length === 0;

  return (
    <Page>
      <PageHeader title="Search" description="Everything searched stays on this device. Journal and note contents are never logged." />

      <Input type="search" autoFocus placeholder="Search everything…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search everything" className="mb-4" />

      <Callout tone="primary" icon={Lock}>
        Local-only search — nothing leaves the device.
      </Callout>

      {empty && (
        <div className="mt-8 flex flex-col items-center gap-2 text-center">
          <SearchX className="size-8 text-muted-foreground" />
          <p className="font-semibold">No results</p>
          <p className="text-sm text-muted-foreground">Try a different word.</p>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.label} className="mt-6">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</h2>
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {g.rows.map((r) => (
                  <div key={`${g.label}-${r.key}`} className="px-2 py-2.5">
                    <p className="line-clamp-2 break-words text-sm font-medium leading-5"><Highlight text={r.title} q={q.trim()} /></p>
                    {r.subtitle && <p className="line-clamp-2 break-words text-xs leading-4 text-muted-foreground"><Highlight text={r.subtitle} q={q.trim()} /></p>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>
      ))}
    </Page>
  );
}
