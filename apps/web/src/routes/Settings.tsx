/**
 * S26 — Settings: theme, accent, dashboard widgets, security (app lock),
 * vault & sync, streak link, auto-backup, data reset/wipe, about link.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, Check, Database, Flame, FolderOpen, KeyRound, LayoutDashboard, Palette, ShieldCheck, Users } from "lucide-react";
import { localDateKey } from "@ne0/domain";
import { ACCENTS, useTheme, type AccentKey, type ThemeMode } from "../state/theme.js";
import { useDashboard, widgetLabel } from "../state/dashboard.js";
import { exportBackup, triggerDownload } from "../data/backup.js";
import { db } from "../db/db.js";
import { connectSync, disableSync, getSyncState, isEnrolled, manifest, subscribeSync, syncDeviceId, syncEncryptionState, syncNow, touchSync } from "../data/sync.js";
import { useVault } from "../state/vault.js";
import { useIdentity } from "../state/identity.js";
import { MembersCard } from "../components/settings/members-card.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { SettingRow, Switch } from "../ui/switch.js";
import { Segmented } from "../ui/tabs.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";
import { testPlatformAuth } from "./Lock.js";
import { cn } from "../lib/utils.js";

const THEMES: { key: ThemeMode; label: string; preview: string }[] = [
  { key: "auto", label: "System", preview: "linear-gradient(90deg,#ffffff 50%,#0a0a0a 50%)" },
  { key: "light", label: "Light", preview: "#ffffff" },
  { key: "dark", label: "Dark", preview: "#0a0a0a" },
  { key: "oled", label: "OLED black", preview: "#000000" },
];

interface FsaDirHandle {
  name: string;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (d: unknown) => Promise<void>; close: () => Promise<void> }>;
  }>;
  values?: () => AsyncIterableIterator<FsaDirHandle>;
  removeEntry?: (name: string) => Promise<void>;
}

export default function Settings(): JSX.Element {
  const navigate = useNavigate();
  const theme = useTheme();
  const identity = useIdentity();
  const dash = useDashboard();
  const vault = useVault();
  const [appLock, setAppLock] = useState(false);
  const [weekStart, setWeekStart] = useState(1);
  const [confirm, setConfirm] = useState<"reset" | "wipe" | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [backupDir, setBackupDir] = useState<FsaDirHandle | null>(null);
  const [backupLast, setBackupLast] = useState<string | null>(null);

  useEffect(() => {
    db.meta.get("appLock").then((row) => setAppLock(row?.value === "1"));
    db.meta.get("backupTree").then((row) => { if (row) setBackupDir(JSON.parse(row.value) as FsaDirHandle); });
    db.meta.get("backupLast").then((row) => setBackupLast(row?.value ?? null));
    db.settings.get("weekStart").then((row) => setWeekStart(row ? Number(row.value) : 1));
  }, []);

  const writeDailyBackup = useCallback(async (dir: FsaDirHandle) => {
    const dto = await exportBackup();
    const fh = await dir.getFileHandle(`ne0-auto-backup-${localDateKey(new Date())}.json`, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(dto, null, 2));
    await w.close();
    if (dir.values) {
      const names: string[] = [];
      for await (const entry of dir.values()) names.push(entry.name);
      const backups = names.filter((n) => n.startsWith("ne0-auto-backup-")).sort();
      for (const old of backups.slice(0, Math.max(0, backups.length - 7))) await dir.removeEntry?.(old);
    }
    await db.meta.put({ key: "backupLast", value: new Date().toISOString() });
    setBackupLast(new Date().toISOString());
  }, []);

  return (
    <Page>
      <PageHeader title="Settings" description="All changes apply instantly." />

      <div className="space-y-4">
        {/* Theme */}
        <Card>
          <CardContent className="grid gap-4 p-5">
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Palette className="size-4 text-muted-foreground" aria-hidden="true" /> Theme</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {THEMES.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={theme.themeMode === t.key}
                    onClick={() => theme.setThemeMode(t.key)}
                    className={cn(
                      "flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium transition-colors",
                      theme.themeMode === t.key ? "border-primary" : "border-border hover:border-primary/40",
                    )}
                    style={{ background: t.preview, color: t.key === "dark" || t.key === "oled" ? "#fafafa" : "#0a0a0a" }}
                  >
                    <span className="flex items-center gap-1 rounded-md border border-border bg-background/95 px-2 py-1 text-foreground">
                      {theme.themeMode === t.key ? <Check className="size-4" aria-hidden="true" /> : null}
                      {t.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Palette className="size-4 text-muted-foreground" aria-hidden="true" /> Accent</p>
              <div className="flex flex-wrap gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    aria-label={`Accent ${a.label}`}
                    aria-pressed={theme.accentKey === a.key}
                    onClick={() => theme.setAccent(a.key)}
                    className={cn(
                      "flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-lg border-0 bg-transparent px-1",
                      theme.accentKey === a.key && "text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-9 place-items-center rounded-full text-[10px] font-bold transition-transform",
                        theme.accentKey === a.key ? "scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-background" : "",
                      )}
                      style={{ background: a.swatch, color: "#0f1a00" }}
                    >
                      {theme.accentKey === a.key && <Check className="size-4" aria-hidden="true" />}
                    </span>
                    <span className="text-xs text-muted-foreground">{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* General */}
        <Card>
          <CardContent className="p-2">
            <SettingRow icon={CalendarDays} title="Week starts on" description="Affects the weekly review label.">
              <Segmented options={["Monday", "Sunday"]} value={weekStart === 1 ? "Monday" : "Sunday"} onChange={async (v) => {
                setWeekStart(v === "Monday" ? 1 : 2);
                await db.settings.put({ key: "weekStart", value: v === "Monday" ? "1" : "2" });
              }} />
            </SettingRow>
          </CardContent>
        </Card>

        {/* Dashboard widgets */}
        <Card>
          <CardContent className="p-2">
            <div className="px-3 py-3">
              <p className="flex items-center gap-2 text-sm font-semibold"><LayoutDashboard className="size-4 text-muted-foreground" aria-hidden="true" /> Dashboard widgets</p>
              <p className="text-xs text-muted-foreground">Hide, show and reorder — persisted instantly.</p>
            </div>
            <div className="divide-y divide-border">
              {dash.order.map((k, i) => (
                <div key={k} className="flex min-w-0 items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 break-words text-sm font-medium">{widgetLabel(k)}</span>
                  <Button variant="ghost" size="icon" aria-label={`Move ${widgetLabel(k)} up`} title={`Move ${widgetLabel(k)} up`} disabled={i === 0} onClick={() => dash.move(k, -1)}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${widgetLabel(k)} down`} title={`Move ${widgetLabel(k)} down`} disabled={i === dash.order.length - 1} onClick={() => dash.move(k, 1)}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                  <Switch checked={!dash.hidden.includes(k)} aria-label={`Show ${widgetLabel(k)}`} onCheckedChange={() => dash.toggle(k)} />
                </div>
              ))}
            </div>
            <div className="p-2">
              <Button variant="ghost" size="sm" onClick={dash.restoreDefaults}>Restore default layout</Button>
            </div>
          </CardContent>
        </Card>

        {/* Security */}
        <Card>
          <CardContent className="p-2">
            <SettingRow
              icon={ShieldCheck}
              title="App lock"
              description={appLock ? "Lock screen active — unlock with this device's screen lock." : "Require unlock when returning to the app (WebAuthn platform auth)."}
            >
              <Switch
                checked={appLock}
                aria-label="App lock"
                onCheckedChange={async (v) => {
                  if (v) {
                    const ok = await testPlatformAuth();
                    if (!ok) {
                      alert("This device doesn't have a screen lock set up (or WebAuthn is unavailable). App lock can't be enabled.");
                      return;
                    }
                  }
                  setAppLock(v);
                  await db.meta.put({ key: "appLock", value: v ? "1" : "0" });
                }}
              />
            </SettingRow>
          </CardContent>
        </Card>

        {identity.role === "member" && (
          <Callout tone="info">
            You're signed in as a member — the bounty module is limited to the owner.
          </Callout>
        )}

        {identity.role === "owner" && <MembersCard />}

        <AccessSessionsCard />

        <AutoSyncSection />

        {/* Streak */}
        <Card>
          <CardContent className="p-2">
            <SettingRow icon={Flame} title="Streak" description="Goal, rest days, freezes, day start." onClick={() => navigate("/streak")} />
          </CardContent>
        </Card>

        {/* Auto-backup */}
        <Card>
          <CardContent className="p-2">
            <SettingRow
              icon={FolderOpen}
              title={backupDir ? backupDir.name : "Auto-backup folder"}
              description={backupLast ? `Last backup ${new Date(backupLast).toLocaleString()} · keeps the last 7` : "Daily JSON snapshot into a folder you choose. Keeps the last 7."}
              onClick={async () => {
                const w = window as unknown as { showDirectoryPicker?: () => Promise<FsaDirHandle> };
                if (!w.showDirectoryPicker) {
                  alert("Your browser doesn't support folder access (File System Access API). Use Export backup instead.");
                  return;
                }
                const dir = await w.showDirectoryPicker();
                setBackupDir(dir);
                await db.meta.put({ key: "backupTree", value: JSON.stringify({ name: dir.name }) });
                await writeDailyBackup(dir);
              }}
            />
          </CardContent>
        </Card>

        {/* Data */}
        <Card>
          <CardContent className="grid gap-3 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold"><Database className="size-4 text-muted-foreground" aria-hidden="true" /> Data</p>
            <p className="text-xs text-muted-foreground">Reset progress keeps the plan structure; wipe starts over.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button variant="secondary" onClick={() => setConfirm("reset")}>Reset progress</Button>
              <Button variant="destructive" onClick={() => setConfirm("wipe")}>Delete all data</Button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate("/about")}>About and privacy <ArrowRight className="size-4" aria-hidden="true" /></Button>
          </CardContent>
        </Card>
      </div>

      <Sheet open={confirm !== null} title={confirm === "reset" ? "Reset progress?" : "Delete all data?"} onClose={() => setConfirm(null)}>
        {dataError && <Callout tone="destructive">{dataError}</Callout>}
        {confirm === "reset" && (
          <>
            <Callout tone="warning">Keeps your plans and definitions, but resets completions, tracker history, practice logs, focus sessions, journal entries, and streak/review history. A safety snapshot is downloaded first.</Callout>
            <Button className="w-full" disabled={dataBusy} onClick={async () => {
              setDataBusy(true);
              setDataError(null);
              try {
                if (isEnrolled()) await syncNow();
                const safety = await exportBackup();
                triggerDownload("ne0-safety.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
                await db.transaction("rw", [
                  db.habitLogs, db.focusSessions, db.journalEntries, db.streakDays, db.reviews, db.planBlockLogs,
                  db.trackerEntries, db.practiceLogs, db.tasks, db.planBlocks, db.planLabs,
                  db.planMilestones, db.planPhases, db.planRuns, db.goals, db.keyResults,
                ], async () => {
                  await Promise.all([
                    db.habitLogs.clear(), db.focusSessions.clear(), db.journalEntries.clear(),
                    db.streakDays.clear(), db.reviews.clear(), db.trackerEntries.clear(), db.practiceLogs.clear(), db.planBlockLogs.clear(),
                  ]);
                  await db.tasks.toCollection().modify((task) => { task.done = false; delete (task as typeof task & { doneAt?: number }).doneAt; });
                  await db.planBlocks.toCollection().modify((block) => { block.done = false; block.minimal = false; delete block.doneAt; });
                  await db.planLabs.toCollection().modify({ done: false });
                  await db.planMilestones.toCollection().modify({ done: false });
                  await db.planPhases.toCollection().modify((phase) => { if ("done" in phase) phase.done = false; });
                  await db.planRuns.toCollection().modify({ done: false });
                  await db.goals.toCollection().modify((goal) => {
                    goal.manualProgress = 0;
                    if (goal.status === "done") goal.status = "active";
                  });
                  await db.keyResults.toCollection().modify({ currentValue: 0, done: false });
                });
                touchSync();
                if (isEnrolled()) await syncNow();
                setConfirm(null);
              } catch (error) {
                setDataError(error instanceof Error ? error.message : "Could not reset progress. Your backup is available if it was downloaded.");
              } finally {
                setDataBusy(false);
              }
            }}>
              {dataBusy ? "Resetting…" : "Download snapshot & reset"}
            </Button>
            <Button variant="secondary" className="w-full" disabled={dataBusy} onClick={() => setConfirm(null)}>Cancel</Button>
          </>
        )}
        {confirm === "wipe" && (
          <>
            <Callout tone="destructive">This clears this device and publishes shared-data deletions when sync is enabled. Other devices apply them on their next sync; device-only files and integrations remain on those devices. A safety snapshot is downloaded first.</Callout>
            <Button variant="destructive" className="w-full" disabled={dataBusy} onClick={async () => {
              setDataBusy(true);
              setDataError(null);
              try {
                if (isEnrolled()) await syncNow();
                const safety = await exportBackup();
                triggerDownload("ne0-final-backup.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
                await db.transaction("rw", db.tables, async () => {
                  const baseline = await db.meta.get("syncBaseline");
                  for (const table of db.tables) {
                    if (table.name !== "meta") await table.clear();
                  }
                  await db.meta.clear();
                  if (baseline) await db.meta.put(baseline);
                });
                for (const key of ["ne0.themeMode", "ne0.accentKey", "ne0.dashOrder", "ne0.dashHidden"]) localStorage.removeItem(key);
                sessionStorage.clear();
                touchSync();
                if (isEnrolled()) await syncNow();
                window.location.href = "/onboarding?new=1";
              } catch (error) {
                setDataError(error instanceof Error ? error.message : "Could not delete workspace data. Your safety backup is available if it was downloaded.");
                setDataBusy(false);
              }
            }}>
              {dataBusy ? "Deleting…" : "Delete everything"}
            </Button>
            <Button variant="secondary" className="w-full" disabled={dataBusy} onClick={() => setConfirm(null)}>Cancel</Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}


/** Access & sessions — identity name, device sessions (max 5), passphrase. */
function AccessSessionsCard(): JSX.Element {
  const identity = useIdentity();
  const [pass, setPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    identity.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Card>
      <CardContent className="grid gap-4 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4 text-muted-foreground" aria-hidden="true" /> Access & sessions</p>
            <p className="text-xs text-muted-foreground">
              {identity.name ? `Signed in as ${identity.name}` : "Owner"} · up to 5 devices · 30-day sliding sessions
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void identity.logout()}>Sign out</Button>
        </div>

        {identity.sessions && identity.sessions.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-border">
            {identity.sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5 last:border-0">
                <div className="min-w-0">
                  <p className="flex min-w-0 flex-wrap items-center gap-2 break-words text-sm font-medium">
                    {s.device}
                    {s.current && <Badge variant="success">this device</Badge>}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    last active {new Date(s.last_seen).toLocaleString()} · expires {new Date(s.expires_at).toLocaleDateString()}
                  </p>
                </div>
                {!s.current && (
                  <Button variant="ghost" size="sm" onClick={() => void identity.revoke(s.id)}>Revoke</Button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-border pt-4">
          <p className="mb-2 text-sm font-medium">Change access passphrase</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="New access passphrase">
              <Input type="password" autoComplete="new-password" placeholder="At least 8 characters" value={pass} onChange={(e) => setPass(e.target.value)} />
            </Field>
            <Field label="Confirm access passphrase">
              <Input type="password" autoComplete="new-password" placeholder="Enter it again" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
            </Field>
          </div>
          {msg && <Callout tone="info">{msg}</Callout>}
          {err && <Callout tone="destructive">{err}</Callout>}
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            disabled={pass.length < 8 || pass !== confirmPass}
            onClick={async () => {
              setMsg(null);
              setErr(null);
              const r = await identity.changePassphrase(pass, confirmPass);
              if (r.ok) { setMsg("Passphrase changed — other devices sign in with the new one."); setPass(""); setConfirmPass(""); }
              else setErr(r.error ?? "failed");
            }}
          >
            Update passphrase
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Automatic sync when this device has been connected. */
function AutoSyncSection(): JSX.Element {
  const identity = useIdentity();
  const initVault = useVault((state) => state.init);
  const setupVault = useVault((state) => state.setup);
  const unlockVault = useVault((state) => state.unlock);
  const hasVault = useVault((state) => state.hasBlob);
  const vaultDek = useVault((state) => state.dek);
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<{ device_id: string; updated_at: number; size: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [syncPass, setSyncPass] = useState("");
  const [syncProtection, setSyncProtection] = useState({ protected: false, legacy: false });
  const [syncState, setSyncState] = useState(getSyncState());
  const lastSyncStatus = useRef(syncState.status);

  useEffect(() => subscribeSync((state) => {
    setSyncState(state);
    if (lastSyncStatus.current === "syncing" && state.status === "idle") {
      void manifest().then(setDevices).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not refresh the sync device list."));
    }
    lastSyncStatus.current = state.status;
  }), []);

  const refreshSync = useCallback(async () => {
    identity.refresh();
    try {
      if (isEnrolled()) setDevices(await manifest());
      else setDevices([]);
      setSyncProtection(await syncEncryptionState());
    } catch {
      setDevices([]);
      setSyncProtection({ protected: false, legacy: false });
    }
  }, []);

  useEffect(() => {
    void initVault();
    refreshSync();
  }, [initVault, refreshSync]);

  return (
    <Card>
      <CardContent className="grid gap-4 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold"><Database className="size-4 text-muted-foreground" aria-hidden="true" /> Sync</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Sync data is encrypted with a shared passphrase that Ne0 does not send to the server. Use the same passphrase on each device. Sync runs on app open, after edits, when you return, and every 3 minutes while open.
            </p>
          </div>
          <Badge variant={syncState.status === "error" ? "destructive" : syncState.lastSyncedAt ? "success" : "outline"}>
            {syncState.status === "syncing" ? "syncing" : syncState.status === "error" ? "needs attention" : syncState.lastSyncedAt ? "synced" : isEnrolled() ? "ready" : "off"}
          </Badge>
        </div>

        {syncState.lastSyncedAt && <p className="text-xs text-muted-foreground">Last synced {new Date(syncState.lastSyncedAt).toLocaleString()}</p>}
        {syncState.error && <Callout tone="destructive">{syncState.error}</Callout>}

        {devices.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-border">
            {devices.map((d) => (
              <div key={d.device_id} className="flex min-w-0 flex-col gap-1 border-b border-border px-3 py-2 text-xs last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="min-w-0 break-all font-mono">{d.device_id}{d.device_id === syncDeviceId() ? " (this device)" : ""}</span>
                <span className="text-muted-foreground sm:shrink-0">{new Date(d.updated_at).toLocaleString()} · {(d.size / 1024).toFixed(0)} KB</span>
              </div>
            ))}
          </div>
        )}

        {(!isEnrolled() || !syncProtection.protected) && (
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <Input
              type="password"
              value={syncPass}
              onChange={(e) => setSyncPass(e.target.value)}
              placeholder="Shared sync passphrase (8+ characters)"
              aria-label="Shared sync passphrase"
              autoComplete="current-password"
            />
            <Button variant="secondary" disabled={busy || syncPass.length < 8} onClick={async () => {
              setBusy(true); setError(null); setNote(null);
              try { await connectSync(syncPass); setSyncPass(""); setNote("This device is connected and synced."); await refreshSync(); }
              catch (e) { setError(e instanceof Error ? e.message : "Could not connect sync."); }
              finally { setBusy(false); }
            }}>{busy ? "Connecting…" : syncProtection.legacy ? "Protect existing sync data" : "Connect this device"}</Button>
          </div>
        )}
        {isEnrolled() && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={async () => {
              setBusy(true); setError(null);
              try { const r = await syncNow(); setNote(`Pulled ${r.pulled} other device(s), and uploaded this device.`); await refreshSync(); }
              catch (e) { setError(e instanceof Error ? e.message : "Sync failed"); } finally { setBusy(false); }
            }}>Sync now</Button>
            <Button variant="destructive" size="sm" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await disableSync(); setNote(null); setError(null); await refreshSync(); } catch (e) { setError(e instanceof Error ? e.message : "Could not disable sync."); } finally { setBusy(false); }
            }}>Disable sync</Button>
          </div>
        )}

        {note && <Callout tone="info">{note}</Callout>}
        {error && <Callout tone="destructive">{error}</Callout>}

        <div className="border-t border-border pt-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4 text-muted-foreground" aria-hidden="true" /> Vault (optional)</p>
          {!hasVault ? (
            <>
              <p className="mb-2 text-xs text-muted-foreground">Extra encryption layer for stored credentials. Optional — sync works without it.</p>
              <Input type="password" placeholder="Vault passphrase (8+ chars)" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
              {error && <Callout tone="destructive">{error}</Callout>}
              <Button className="w-full" disabled={pass.length < 8} onClick={async () => {
                setError(null);
                try { await setupVault(pass); setPass(""); } catch (e) { setError(e instanceof Error ? e.message : "Could not create the vault."); }
              }}>Create vault</Button>
            </>
          ) : vaultDek === null ? (
            <>
              <Callout tone="info">Vault is locked.</Callout>
              <Input type="password" placeholder="Vault passphrase" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
              <Button className="w-full" onClick={async () => {
                setError(null);
                const ok = await unlockVault(pass);
                if (!ok) setError("Wrong passphrase"); else setPass("");
              }}>Unlock</Button>
            </>
          ) : (
            <Badge variant="success" className="w-fit">Vault unlocked · auto-locks after 5 min in background</Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
