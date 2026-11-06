/**
 * S21 — Search. Auto-focused field; neutral Lock callout («Everything searched
 * stays on this device…»); results grouped by uppercase mono labels (PLANS /
 * TASKS / NOTES / HABITS / TRACKERS / JOURNAL) with matched substring
 * highlighted (accentSoft background, weight 700); FILES group omitted (§5).
 */

import { useEffect, useMemo, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Callout, Icon, TopBar } from "@ne0/neo-ui";
import { db } from "../db/db.js";
import { searchNotes } from "../data/fts.js";

function Highlight({ text, q }: { text: string; q: string }): JSX.Element {
  const idx = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (idx < 0 || !q) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark style={{ background: "var(--accent-soft)", color: "inherit", fontWeight: 700, borderRadius: 3 }}>
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

interface Group {
  label: string;
  rows: { key: string; title: string; subtitle?: string }[];
}

export default function Search(): JSX.Element {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);

  useEffect(() => {
    const query = q.trim().toLowerCase();
    if (!query) {
      setGroups([]);
      return;
    }
    (async () => {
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
    })().catch(() => {});
  }, [q]);

  const empty = q.trim() !== "" && groups.length === 0;

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Search" onBack={() => navigate("/")} />
      <div className="neo-content">
        <div className="neo-field">
          <input
            className="neo-field__input"
            autoFocus
            type="search"
            placeholder="Search"
            aria-label="Search everything"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          />
        </div>

        <Callout kind="neutral">
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Icon name="lock" size={14} />
            Everything searched stays on this device. Journal and note contents are never logged.
          </span>
        </Callout>

        {empty && (
          <div className="neo-empty">
            <span className="neo-empty__icon"><Icon name="search" size={40} /></span>
            <span className="neo-empty__title">No results</span>
            <span>Try a different word.</span>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.label}>
            <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>{g.label}</h2>
            <div className="neo-card" style={{ padding: 0 }}>
              {g.rows.map((r) => (
                <div key={`${g.label}-${r.key}`} className="neo-list-row" style={{ cursor: "default" }}>
                  <div className="neo-list-row__body">
                    <span className="neo-list-row__title"><Highlight text={r.title} q={q.trim()} /></span>
                    {r.subtitle && <span className="neo-list-row__subtitle"><Highlight text={r.subtitle} q={q.trim()} /></span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
