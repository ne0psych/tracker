/**
 * S26 — Settings: theme, accent, dashboard widgets, security (app lock),
 * vault & sync, streak link, auto-backup, data reset/wipe, about link.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { ACCENTS, useTheme, type AccentKey, type ThemeMode } from "../state/theme.js";
import { useDashboard, widgetLabel } from "../state/dashboard.js";
import { exportBackup, triggerDownload } from "../data/backup.js";
import { db } from "../db/db.js";
import { disableSync, enableSync, isSyncEnabled, manifest, pull, push } from "../data/sync.js";
import { useVault } from "../state/vault.js";
import { useIdentity } from "../state/identity.js";
import { MembersCard } from "../components/settings/members-card.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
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
    const fh = await dir.getFileHandle(`ne0-auto-backup-${new Date().toISOString().slice(0, 10)}.json`, { create: true });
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
              <p className="mb-2 text-sm font-semibold">Theme</p>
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
                    style={{ background: t.preview, color: t.key === "light" ? "#0a0a0a" : "#fafafa" }}
                  >
                    {theme.themeMode === t.key ? <Check className="size-3.5" /> : null}
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Accent</p>
              <div className="flex flex-wrap gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    aria-label={`Accent ${a.label}`}
                    aria-pressed={theme.accentKey === a.key}
                    onClick={() => theme.setAccent(a.key)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg border-0 bg-transparent",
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
                      {theme.accentKey === a.key ? "✓" : ""}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* General */}
        <Card>
          <CardContent className="p-2">
            <SettingRow title="Week starts on" description="Affects the weekly review label.">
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
              <p className="text-sm font-semibold">Dashboard widgets</p>
              <p className="text-xs text-muted-foreground">Hide, show and reorder — persisted instantly.</p>
            </div>
            <div className="divide-y divide-border">
              {dash.order.map((k, i) => (
                <div key={k} className="flex items-center gap-2 px-3 py-2">
                  <span className="cursor-grab text-muted-foreground" aria-hidden="true">⠿</span>
                  <span className="flex-1 truncate text-sm font-medium">{widgetLabel(k)}</span>
                  <Button variant="ghost" size="icon" className="size-7" aria-label={`Move ${widgetLabel(k)} up`} disabled={i === 0} onClick={() => dash.move(k, -1)}>↑</Button>
                  <Button variant="ghost" size="icon" className="size-7" aria-label={`Move ${widgetLabel(k)} down`} disabled={i === dash.order.length - 1} onClick={() => dash.move(k, 1)}>↓</Button>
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

        <VaultSyncSection />

        {/* Streak */}
        <Card>
          <CardContent className="p-2">
            <SettingRow title="Streak" description="Goal, rest days, freezes, day start." onClick={() => navigate("/streak")} />
          </CardContent>
        </Card>

        {/* Auto-backup */}
        <Card>
          <CardContent className="p-2">
            <SettingRow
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
            <p className="text-sm font-semibold">Data</p>
            <p className="text-xs text-muted-foreground">Reset progress keeps the plan structure; wipe starts over.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button variant="secondary" onClick={() => setConfirm("reset")}>Reset progress</Button>
              <Button variant="destructive" onClick={() => setConfirm("wipe")}>Delete all data</Button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate("/about")}>About and privacy ›</Button>
          </CardContent>
        </Card>
      </div>

      <Sheet open={confirm !== null} title={confirm === "reset" ? "Reset progress?" : "Delete all data?"} onClose={() => setConfirm(null)}>
        {confirm === "reset" && (
          <>
            <Callout tone="warning">Keeps plans and habits; clears habit logs, task completions, focus sessions, journal and streak history. A safety snapshot is downloaded first.</Callout>
            <Button className="w-full" onClick={async () => {
              const safety = await exportBackup();
              triggerDownload("ne0-safety.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
              await db.transaction("rw", [db.habitLogs, db.focusSessions, db.journalEntries, db.streakDays], async () => {
                await db.habitLogs.clear();
                await db.focusSessions.clear();
                await db.journalEntries.clear();
                await db.streakDays.clear();
              });
              setConfirm(null);
            }}>
              Download snapshot & reset
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => setConfirm(null)}>Cancel</Button>
          </>
        )}
        {confirm === "wipe" && (
          <>
            <Callout tone="destructive">Everything is deleted and the app returns to onboarding. Download a backup first if in doubt.</Callout>
            <Button variant="destructive" className="w-full" onClick={async () => {
              const safety = await exportBackup();
              triggerDownload("ne0-final-backup.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
              for (const t of db.tables) await t.clear();
              localStorage.clear();
              window.location.href = "/onboarding";
            }}>
              Delete everything
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => setConfirm(null)}>Cancel</Button>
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
            <p className="text-sm font-semibold">Access & sessions</p>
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
                  <p className="flex items-center gap-2 truncate text-sm font-medium">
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
            <Input type="password" placeholder="New passphrase (8+)" value={pass} onChange={(e) => setPass(e.target.value)} />
            <Input type="password" placeholder="Confirm" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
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

/** Vault (§8.1) + optional E2EE sync (§8.3). Server stores ciphertext only. */
function VaultSyncSection(): JSX.Element {
  const vault = useVault();
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [syncOn, setSyncOn] = useState(false);
  const [devices, setDevices] = useState<{ device_id: string; updated_at: number; size: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const refreshSync = useCallback(async () => {
    try {
      setSyncOn(await isSyncEnabled());
      if (useVault.getState().dek && (await isSyncEnabled())) setDevices(await manifest());
    } catch {
      setDevices([]);
    }
  }, []);

  useEffect(() => {
    vault.init();
    refreshSync();
  }, [vault, refreshSync]);

  return (
    <Card>
      <CardContent className="grid gap-4 p-4">
        <div>
          <p className="text-sm font-semibold">Vault & sync</p>
          <p className="text-xs text-muted-foreground">Tokens and sync credentials are sealed with AES-256-GCM (Argon2id KDF).</p>
        </div>

        {!vault.hasBlob ? (
          <>
            <Input type="password" placeholder="Create vault passphrase (8+ chars)" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
            {error && <Callout tone="destructive">{error}</Callout>}
            <Button className="w-full" disabled={pass.length < 8} onClick={async () => {
              setError(null);
              try { await vault.setup(pass); setPass(""); } catch (e) { setError(e instanceof Error ? e.message : "Could not create the vault."); }
            }}>
              Create vault
            </Button>
          </>
        ) : vault.dek === null ? (
          <>
            <Callout tone="info">Vault is locked. Unlock to use bounty tokens or sync.</Callout>
            <Input type="password" placeholder="Vault passphrase" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
            {error && <Callout tone="destructive">{error}</Callout>}
            <Button className="w-full" onClick={async () => {
              setError(null);
              const ok = await vault.unlock(pass);
              if (!ok) setError("Wrong passphrase");
              else setPass("");
            }}>
              Unlock
            </Button>
          </>
        ) : (
          <Badge variant="success" className="w-fit">Vault unlocked · auto-locks after 5 min in background</Badge>
        )}

        <div className="border-t border-border pt-4">
          {!syncOn ? (
            <>
              <p className="mb-3 text-sm text-muted-foreground">Push an encrypted snapshot and pull it on another device. The server stores only ciphertext.</p>
              <Button variant="secondary" className="w-full" disabled={vault.dek === null || busy} onClick={async () => {
                setBusy(true);
                setError(null);
                try { await enableSync(); await refreshSync(); setNote("Sync enabled and first snapshot pushed."); }
                catch (e) { setError(e instanceof Error ? e.message : "Could not enable sync."); }
                finally { setBusy(false); }
              }}>
                Enable sync
              </Button>
            </>
          ) : (
            <>
              {devices.map((d) => (
                <div key={d.device_id} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 font-mono text-xs">
                  <span>{d.device_id}</span>
                  <span className="text-muted-foreground">{new Date(d.updated_at).toLocaleString()} · {(d.size / 1024).toFixed(0)} KB</span>
                </div>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Button variant="secondary" size="sm" disabled={busy} onClick={async () => {
                  setBusy(true);
                  try { await push(); setNote("Pushed."); } catch (e) { setError(e instanceof Error ? e.message : "Push failed."); } finally { setBusy(false); }
                }}>Push now</Button>
                <Button variant="secondary" size="sm" disabled={busy} onClick={async () => {
                  setBusy(true);
                  try { const r = await pull(); setNote(`Merged ${r.merged} device snapshot(s).`); } catch (e) { setError(e instanceof Error ? e.message : "Pull failed."); } finally { setBusy(false); }
                }}>Pull & merge</Button>
              </div>
              <Button variant="destructive" size="sm" className="mt-2 w-full" disabled={busy} onClick={async () => {
                setBusy(true);
                try { await disableSync(); await refreshSync(); } finally { setBusy(false); }
              }}>
                Disable sync & revoke token
              </Button>
            </>
          )}
          {note && <Callout tone="info">{note}</Callout>}
          {error && <Callout tone="destructive">{error}</Callout>}
        </div>
      </CardContent>
    </Card>
  );
}
