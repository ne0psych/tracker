/**
 * S28 — Bounty tracker dashboard. Stat tiles: Total · Triaged · Resolved/
 * Accepted · Duplicates · Bounties earned (sum). Toolbar: search, platform
 * chips, status chips, Fetch now, Import. List sorted by lastActivityAt with
 * platform letter tiles (no third-party logos — §5.2). FAB «+ Add report».
 * Empty state verbatim. Delete confirms; Undo preferred.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart, Button, Callout, Chip, EmptyState, Fab, Icon, SearchField, TopBar } from "@ne0/neo-ui";
import { db, type BountyPlatform, type BountyReport, type BountyStatus } from "../db/db.js";
import { fetchPlatform, importBountyFile, PLATFORMS, upsertReports } from "../data/bounty.js";
import { normalizeStatus, normalizeSeverity } from "@ne0/domain";
import { Sheet } from "../components/bits.js";

const STATUSES: BountyStatus[] = ["new", "triaged", "in_progress", "resolved", "duplicate", "informative", "not_applicable", "spam"];

const SEV_COLORS: Record<string, string> = {
  critical: "#c22c2c",
  high: "#ea580c",
  medium: "#9a5b00",
  low: "#1e5fbf",
  info: "#475569",
};

export default function Bounty(): JSX.Element {
  const navigate = useNavigate();
  const [reports, setReports] = useState<BountyReport[]>([]);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<BountyPlatform | null>(null);
  const [status, setStatus] = useState<BountyStatus | null>(null);
  const [fetching, setFetching] = useState<BountyPlatform | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [lastDeleted, setLastDeleted] = useState<BountyReport | null>(null);
  const [manual, setManual] = useState<Partial<BountyReport> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setReports(await db.bountyReports.toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports
      .filter((r) => (!platform || r.platform === platform) && (!status || r.status === status))
      .filter((r) => !q || `${r.title} ${r.asset ?? ""} ${r.program ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""));
  }, [reports, query, platform, status]);

  const stats = useMemo(() => {
    const sum = new Map<string, number>();
    let bounties = "0";
    for (const r of reports) {
      if (r.bountyAmount && r.currency) sum.set(r.currency, (sum.get(r.currency) ?? 0) + r.bountyAmount);
    }
    const joined = [...sum.entries()].map(([c, v]) => `${v.toLocaleString()} ${c}`).join(" + ");
    if (joined) bounties = joined;
    return {
      total: reports.length,
      triaged: reports.filter((r) => r.status === "triaged" || r.status === "in_progress").length,
      resolved: reports.filter((r) => r.status === "resolved").length,
      dupes: reports.filter((r) => r.status === "duplicate").length,
      bounties: bounties || "0",
    };
  }, [reports]);

  const severitySpread = useMemo(() => {
    const keys = ["critical", "high", "medium", "low", "info"] as const;
    return keys.map((k) => reports.filter((r) => r.severity === k).length);
  }, [reports]);

  async function onFile(file: File) {
    const text = await file.text();
    const res = await importBountyFile(text);
    setNote(
      res.warnings.length > 0
        ? `Imported ${res.added} new, updated ${res.updated}. Warnings: ${res.warnings.join(" ")}`
        : `Imported ${res.added} new, updated ${res.updated} — deduped on (platform, ref).`,
    );
    refresh();
  }

  async function doFetch(p: BountyPlatform) {
    setFetching(p);
    setNote(null);
    try {
      const r = await fetchPlatform(p);
      setNote(`${p}: fetched — ${r.added} new, ${r.updated} updated.`);
      refresh();
    } catch (e) {
      setNote(`${p}: ${e instanceof Error ? e.message : "fetch failed"}`);
    } finally {
      setFetching(null);
    }
  }

  return (
    <div className="neo-screen">
      <TopBar
        variant="sub"
        title="Bounty tracker"
        onBack={() => navigate("/more")}
        actions={
          <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label="Platform connections" onClick={() => navigate("/bounty/connections")}>
            <Icon name="lock" size={18} />
          </button>
        }
      />
      <div className="neo-content">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "var(--sp-s)" }}>
          <StatTile label="TOTAL" value={String(stats.total)} />
          <StatTile label="TRIAGED" value={String(stats.triaged)} />
          <StatTile label="RESOLVED" value={String(stats.resolved)} />
          <StatTile label="DUPES" value={String(stats.dupes)} />
        </div>
        <div className="neo-card">
          <span className="neo-mono-label">BOUNTIES EARNED</span>
          <div className="neo-mono-body" style={{ fontSize: "var(--type-mono-value-size)" }}>{stats.bounties}</div>
          {reports.length > 0 && (
            <>
              <span className="neo-mono-label" style={{ display: "block", marginTop: "var(--sp-m)" }}>SEVERITY SPREAD</span>
              <BarChart values={severitySpread} labels={["C", "H", "M", "L", "I"]} height={64} />
            </>
          )}
        </div>

        {note && <Callout kind="info">{note}</Callout>}

        <SearchField value={query} onChange={setQuery} placeholder="Search title, asset, program" />

        <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
          <Chip label="All platforms" selected={platform === null} onClick={() => setPlatform(null)} />
          {PLATFORMS.map((p) => (
            <Chip key={p.key} label={p.label} selected={platform === p.key} onClick={() => setPlatform(platform === p.key ? null : p.key)} />
          ))}
        </div>
        <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
          <Chip label="All statuses" selected={status === null} onClick={() => setStatus(null)} />
          {STATUSES.map((s) => (
            <Chip key={s} label={s.replace("_", " ")} selected={status === s} onClick={() => setStatus(status === s ? null : s)} />
          ))}
        </div>

        <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
          {PLATFORMS.filter((p) => p.key !== "buck4bug").map((p) => (
            <Button
              key={p.key}
              compact
              variant="secondary"
              icon="download"
              label={fetching === p.key ? "Fetching…" : `Fetch ${p.label.split(" ")[0]}`}
              disabled={fetching !== null}
              onClick={() => doFetch(p.key)}
            />
          ))}
          <Button compact variant="tonal" icon="upload" label="Import file" onClick={() => fileRef.current?.click()} />
          <input ref={fileRef} type="file" accept=".json,.md,.txt,.csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon="bug"
            title="No findings yet"
            body="Import a report file, connect a platform, or add one manually."
          />
        ) : (
          <div className="neo-card" style={{ padding: 0 }}>
            {filtered.map((r) => (
              <button key={r.id} type="button" className="neo-list-row" style={{ width: "100%" }} onClick={() => navigate(`/bounty/${r.id}`)}>
                <span className="neo-list-row__tile" style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
                  {platformLetter(r.platform)}
                </span>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title">{r.title}</span>
                  <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                    {r.severity} · {r.status.replace("_", " ")}
                    {r.bountyAmount ? ` · ${r.bountyAmount.toLocaleString()} ${r.currency ?? ""}` : ""}
                  </span>
                </div>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: SEV_COLORS[r.severity] ?? "#475569" }} aria-hidden="true" />
                <Icon name="chevron-right" size={18} />
              </button>
            ))}
          </div>
        )}
      </div>

      <Fab icon="plus" label="Add report" onClick={() => setManual({ platform: "custom", reportRef: "", title: "", severity: "medium", status: "new", source: "manual" })} />

      <Sheet open={manual !== null} title="Add report" onClose={() => setManual(null)}>
        {manual && (
          <>
            <div>
              <span className="neo-field__label">Platform</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                {PLATFORMS.map((p) => (
                  <Chip key={p.key} label={p.label} selected={manual.platform === p.key} onClick={() => setManual({ ...manual, platform: p.key })} />
                ))}
              </div>
            </div>
            <input className="neo-field__input" placeholder="Report ref (platform-native id)" aria-label="Report ref" value={manual.reportRef ?? ""} onChange={(e) => setManual({ ...manual, reportRef: e.target.value })} />
            <input className="neo-field__input" placeholder="Title" aria-label="Title" value={manual.title ?? ""} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
            <input className="neo-field__input" placeholder="URL" aria-label="URL" value={manual.url ?? ""} onChange={(e) => setManual({ ...manual, url: e.target.value || undefined })} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <input className="neo-field__input" type="number" placeholder="Bounty" aria-label="Bounty amount" value={manual.bountyAmount ?? ""} onChange={(e) => setManual({ ...manual, bountyAmount: e.target.value ? Number(e.target.value) : undefined })} />
              <input className="neo-field__input" placeholder="Currency" aria-label="Currency" value={manual.currency ?? ""} onChange={(e) => setManual({ ...manual, currency: e.target.value || undefined })} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <input className="neo-field__input" placeholder="Program" aria-label="Program" value={manual.program ?? ""} onChange={(e) => setManual({ ...manual, program: e.target.value || undefined })} />
              <input className="neo-field__input" placeholder="Asset" aria-label="Asset" value={manual.asset ?? ""} onChange={(e) => setManual({ ...manual, asset: e.target.value || undefined })} />
            </div>
            <div>
              <span className="neo-field__label">Severity</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                {(["critical", "high", "medium", "low", "info"] as const).map((s) => (
                  <Chip key={s} label={s} selected={manual.severity === s} onClick={() => setManual({ ...manual, severity: s })} />
                ))}
              </div>
            </div>
            <div>
              <span className="neo-field__label">Status</span>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                {STATUSES.map((s) => (
                  <Chip key={s} label={s.replace("_", " ")} selected={manual.status === s} onClick={() => setManual({ ...manual, status: s })} />
                ))}
              </div>
            </div>
            <Button label="Save report" fullWidth disabled={!manual.reportRef?.trim() || !manual.title?.trim()} onClick={async () => {
              await upsertReports([{
                platform: manual.platform ?? "custom",
                reportRef: manual.reportRef!.trim(),
                title: manual.title!.trim(),
                url: manual.url,
                severity: manual.severity ?? "medium",
                status: manual.status ?? "new",
                bountyAmount: manual.bountyAmount,
                currency: manual.currency,
                program: manual.program,
                asset: manual.asset,
                notesMd: manual.notesMd,
                source: "manual",
                lastActivityAt: new Date().toISOString(),
              }]);
              setManual(null);
              refresh();
            }} />
          </>
        )}
      </Sheet>

      {lastDeleted && (
        <div className="neo-snackbar" role="status">
          <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--sp-m)", alignItems: "center" }}>
            <span>Deleted “{lastDeleted.title.slice(0, 24)}…”</span>
            <button type="button" style={{ background: "none", border: 0, color: "inherit", fontWeight: 700, cursor: "pointer" }}
              onClick={async () => {
                const { uuid } = await import("../db/db.js");
                await db.bountyReports.add({ ...lastDeleted, id: uuid() });
                setLastDeleted(null);
                refresh();
              }}>
              Undo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function platformLetter(p: BountyPlatform): string {
  switch (p) {
    case "hackerone": return "H1";
    case "bugcrowd": return "BC";
    case "yeswehack": return "YWH";
    case "intigriti": return "INT";
    case "buck4bug": return "B4B";
    case "ghsa": return "GH";
    default: return "C";
  }
}

export function StatTile({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--outline)", borderRadius: "var(--radius-md)", padding: "var(--sp-m)", textAlign: "center" }}>
      <span className="neo-mono-label">{label}</span>
      <div className="neo-mono-body" style={{ fontSize: "var(--type-mono-value-size)" }}>{value}</div>
    </div>
  );
}

export { normalizeSeverity, normalizeStatus, upsertReports };
