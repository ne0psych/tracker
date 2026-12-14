/**
 * Practice trackers — LeetCode / HackerRank / TryHackMe / HackTheBox (owner).
 * Auto-fetch public stats server-side where possible + quick manual logging.
 * Everything lives in Dexie and syncs across devices via the E2EE sync.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { CloudDownload, ExternalLink, Plus, Trash2 } from "lucide-react";
import { localDateKey } from "@ne0/domain";
import { db, uuid, type PracticeLog, type PracticePlatform } from "../db/db.js";
import { Page, PageHeader, StatCard, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input, Textarea } from "../ui/input.js";
import { Tabs } from "../ui/tabs.js";
import { Callout } from "../ui/misc.js";
import { useIdentity } from "../state/identity.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const PLATFORMS: { key: PracticePlatform; label: string; ownerOnly?: boolean; urlBase: string }[] = [
  { key: "leetcode", label: "LeetCode", urlBase: "https://leetcode.com/u/" },
  { key: "hackerrank", label: "HackerRank", urlBase: "https://www.hackerrank.com/profile/" },
  { key: "tryhackme", label: "TryHackMe", urlBase: "https://tryhackme.com/p/" },
  { key: "hackthebox", label: "HackTheBox", ownerOnly: true, urlBase: "https://www.hackthebox.com/users/" },
];

const KINDS: Record<PracticePlatform, string[]> = {
  leetcode: ["problem", "contest", "study plan"],
  hackerrank: ["problem", "badge grind", "certificate"],
  tryhackme: ["room", "module", "path task", "learning"],
  hackthebox: ["machine", "challenge", "sherlock", "academy module", "pro lab"],
};

interface StatsRecord {
  platform: PracticePlatform;
  handle: string;
  stats: Record<string, unknown>;
  fetchedAt: number;
}

export default function Practice(): JSX.Element {
  const identity = useIdentity();
  const isOwner = identity.role === "owner";
  const visiblePlatforms = PLATFORMS.filter((p) => isOwner || !p.ownerOnly);
  const [tab, setTab] = useState<PracticePlatform>(visiblePlatforms[0]!.key);
  const [logs, setLogs] = useState<PracticeLog[]>([]);
  const [profile, setProfile] = useState<{ handle: string; meta?: string; lastStats?: string; lastFetchedAt?: number } | null>(null);
  const [handle, setHandle] = useState("");
  const [htbToken, setHtbToken] = useState("");
  const [htbUserId, setHtbUserId] = useState("");
  const [fetching, setFetching] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [logDraft, setLogDraft] = useState({ title: "", kind: "", difficulty: "", url: "", notes: "" });
  const profileInputsRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async (preserveFocusedInputs = false) => {
    setLogs(await db.practiceLogs.where("platform").equals(tab).reverse().sortBy("createdAt"));
    const prof = await db.practiceProfiles.get(tab);
    setProfile(prof ? { handle: prof.handle, meta: prof.meta, lastStats: prof.lastStats, lastFetchedAt: prof.lastFetchedAt } : null);
    const inputsAreFocused = preserveFocusedInputs && !!profileInputsRef.current?.contains(document.activeElement);
    if (!inputsAreFocused) setHandle(prof?.handle ?? "");
    if (prof?.meta) {
      try {
        const meta = JSON.parse(prof.meta) as { token?: string; userId?: string };
        if (!inputsAreFocused) {
          setHtbToken(meta.token ?? "");
          setHtbUserId(meta.userId ?? "");
        }
      } catch { /* ignore */ }
    }
  }, [tab]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  const refreshAfterSync = useCallback(() => refresh(true), [refresh]);
  useSyncRefresh(refreshAfterSync);

  useEffect(() => {
    identity.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const platform = visiblePlatforms.find((p) => p.key === tab)!;

  const stats = useMemo(() => {
    if (!profile?.lastStats) return null;
    try {
      return JSON.parse(profile.lastStats) as Record<string, unknown>;
    } catch {
      return null;
    }
  }, [profile]);

  async function fetchStats() {
    setFetching(true);
    setErr(null);
    setMsg(null);
    try {
      const body: Record<string, string> = { handle: handle.trim() };
      if (tab === "hackthebox") {
        body.userId = htbUserId.trim();
        body.token = htbToken.trim();
      }
      const res = await fetch(`/v1/practice/${tab}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json() as { error?: string; message?: string; stats?: Record<string, unknown>; handle?: string; fetchedAt?: number };
      if (!res.ok) {
        setErr(data.message ?? data.error ?? `fetch failed (${res.status})`);
        return;
      }
      const meta = tab === "hackthebox" ? JSON.stringify({ token: htbToken.trim(), userId: htbUserId.trim() }) : undefined;
      await db.practiceProfiles.put({
        id: tab, platform: tab, handle: data.handle ?? handle.trim(),
        meta, lastStats: JSON.stringify(data.stats), lastFetchedAt: data.fetchedAt ?? Date.now(),
      });
      setMsg("Stats fetched and saved on this device.");
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "fetch failed");
    } finally {
      setFetching(false);
    }
  }

  async function addLog() {
    const title = logDraft.title.trim();
    if (!title) return;
    await db.practiceLogs.add({
      id: uuid(),
      platform: tab,
      date: localDateKey(new Date()),
      kind: logDraft.kind || KINDS[tab][0] || "",
      title,
      difficulty: logDraft.difficulty || undefined,
      url: logDraft.url || undefined,
      notes: logDraft.notes || undefined,
      createdAt: Date.now(),
    });
    setLogDraft({ title: "", kind: "", difficulty: "", url: "", notes: "" });
    setShowLog(false);
    refresh();
  }

  const last14 = useMemo(() => {
    const days: { date: string; n: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = localDateKey(d);
      days.push({ date: key, n: logs.filter((l) => l.date === key).length });
    }
    return days;
  }, [logs]);

  const weekCount = last14.slice(-7).reduce((n, d) => n + d.n, 0);
  const maxDay = Math.max(...last14.map((d) => d.n), 1);

  return (
    <Page>
      <PageHeader
        title="Practice"
        description="Progress across platforms — public stats auto-fetched, sessions logged by hand."
        actions={<Button onClick={() => setShowLog(!showLog)}><Plus /> Log activity</Button>}
      />

      <Tabs
        tabs={visiblePlatforms.map((p) => p.label)}
        value={platform.label}
        onChange={(v) => setTab(visiblePlatforms.find((p) => p.label === v)!.key)}
        className="mb-4"
      />

      <div className="space-y-4">
        {/* Connect + fetch */}
        <Card>
          <CardContent className="grid gap-3 p-4">
            <div ref={profileInputsRef} className="flex flex-wrap items-end gap-3">
              <Field label={tab === "hackthebox" ? "HTB account id (numeric)" : "Handle / username"} className="flex-1 min-w-40">
                <Input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder={tab === "hackthebox" ? "e.g. 1234567" : platform.urlBase.replace("https://", "") + "…"}
                />
              </Field>
              {tab === "hackthebox" && (
                <>
                  <Field label="API token (on-device only)" className="flex-1 min-w-40">
                    <Input type="password" value={htbToken} onChange={(e) => setHtbToken(e.target.value)} />
                  </Field>
                  <Button onClick={fetchStats} disabled={fetching || !handle.trim() || !htbToken.trim() || !htbUserId.trim()}>
                    <CloudDownload /> Fetch
                  </Button>
                </>
              )}
              {tab !== "hackthebox" && (
                <Button onClick={fetchStats} disabled={fetching || !handle.trim()}>
                  <CloudDownload /> {fetching ? "Fetching…" : "Fetch stats"}
                </Button>
              )}
              {handle.trim() && (
                <a href={platform.urlBase + encodeURIComponent(handle)} target="_blank" rel="noopener noreferrer" className="mb-1">
                  <Button variant="ghost" size="icon" aria-label="Open profile"><ExternalLink className="size-4" /></Button>
                </a>
              )}
            </div>
            {tab === "hackthebox" && (
              <p className="text-xs text-muted-foreground">
                Create an API token on HTB (Profile → Settings → API Key). It's stored only on this device
                and forwarded per request — never synced in plaintext.
              </p>
            )}
            {msg && <Callout tone="info">{msg}</Callout>}
            {err && <Callout tone="destructive">{err}</Callout>}
          </CardContent>
        </Card>

        {/* Stats */}
        {stats && (
          <Card className="border-primary/25">
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Last fetched {profile?.lastFetchedAt ? new Date(profile.lastFetchedAt).toLocaleString() : ""}
                </p>
                <Badge variant="outline" className="font-mono text-[10px]">@{profile?.handle}</Badge>
              </div>
              <div className="grid flex-wrap gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}>
                {Object.entries(stats).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-muted/60 p-2.5 text-center">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</p>
                    <p className="font-mono text-sm font-bold">
                      {typeof v === "object" ? JSON.stringify(v).slice(0, 24) : String(v)}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Quick log */}
        {showLog && (
          <Card>
            <CardContent className="grid gap-3 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="What did you do?">
                  <Input value={logDraft.title} onChange={(e) => setLogDraft({ ...logDraft, title: e.target.value })} placeholder={tab === "hackthebox" ? "Jerry — writeup done" : "Two-pointer problems"} />
                </Field>
                <Field label="Type">
                  <select
                    className="flex h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm"
                    value={logDraft.kind}
                    onChange={(e) => setLogDraft({ ...logDraft, kind: e.target.value })}
                  >
                    {KINDS[tab].map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Difficulty (optional)">
                  <Input value={logDraft.difficulty} onChange={(e) => setLogDraft({ ...logDraft, difficulty: e.target.value })} placeholder="easy / medium / hard" />
                </Field>
                <Field label="Link (optional)">
                  <Input value={logDraft.url} onChange={(e) => setLogDraft({ ...logDraft, url: e.target.value })} placeholder="https://…" />
                </Field>
              </div>
              <Field label="Notes (optional)"><Textarea rows={2} value={logDraft.notes} onChange={(e) => setLogDraft({ ...logDraft, notes: e.target.value })} /></Field>
              <Button className="w-full" disabled={!logDraft.title.trim()} onClick={addLog}>Add to {platform.label} log</Button>
            </CardContent>
          </Card>
        )}

        {/* 14-day activity */}
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Last 14 days</p>
              <Badge variant="outline">{weekCount} this week</Badge>
            </div>
            <div className="flex h-16 items-end gap-1">
              {last14.map((d) => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.n}`}>
                  <div
                    className={cn("w-full rounded-t", d.n === 0 ? "bg-muted" : "bg-primary")}
                    style={{ height: `${d.n === 0 ? 3 : Math.max(8, (d.n / maxDay) * 56)}px` }}
                  />
                  <span className="font-mono text-[9px] text-muted-foreground">{d.date.slice(8)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* History */}
        {logs.length === 0 ? (
          <EmptyState icon={Plus} title={`No ${platform.label} entries yet`} description="Log sessions by hand or connect your profile above — history syncs across your devices." />
        ) : (
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {logs.slice(0, 30).map((l) => (
                  <div key={l.id} className="flex items-center gap-3 px-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 flex-wrap items-center gap-2 break-words text-sm font-medium leading-5">
                        {l.title}
                        {l.difficulty && <Badge variant="outline" className="capitalize">{l.difficulty}</Badge>}
                        <span className="font-mono text-[10px] text-muted-foreground">{l.kind}</span>
                      </p>
                      {l.notes && <p className="break-words text-xs leading-4 text-muted-foreground">{l.notes}</p>}
                    </div>
                    {l.url && (
                      <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label="Open link" className="text-muted-foreground hover:text-foreground">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">{l.date}</span>
                    <Button variant="ghost" size="icon" aria-label="Delete entry" onClick={async () => { await db.practiceLogs.delete(l.id); refresh(); }}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </Page>
  );
}
