/**
 * S26 — Settings. All changes apply instantly. Sections: Theme (2×2 tiles with
 * preview swatches), Accent (7 swatches, wrap never clip), Week starts on,
 * Density, Dashboard widgets (12 rows: reorder + switch, restore defaults),
 * Security (App lock — gate arrives with Phase 5), Streak link, Auto-backup
 * (FSA folder, keeps last 7), Data (Reset progress + Delete all data,
 * both confirmed), About link.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, SwitchRow, TopBar } from "@ne0/neo-ui";
import { ACCENTS, useTheme, type AccentKey, type Density, type ThemeMode } from "../state/theme.js";
import { useDashboard, widgetLabel } from "../state/dashboard.js";
import { exportBackup, triggerDownload } from "../data/backup.js";
import { db } from "../db/db.js";
import { useVault } from "../state/vault.js";
import { disableSync, enableSync, isSyncEnabled, manifest, pull, push } from "../data/sync.js";
import { Sheet } from "../components/bits.js";

const THEMES: { key: ThemeMode; label: string; bg: string; fg: string }[] = [
  { key: "auto", label: "Match system", bg: "linear-gradient(90deg,#F6F5F2 50%,#0E0F12 50%)", fg: "#767A83" },
  { key: "light", label: "Light", bg: "#F6F5F2", fg: "#1A1B1E" },
  { key: "dark", label: "Dark", bg: "#0E0F12", fg: "#E8E9EB" },
  { key: "oled", label: "OLED black", bg: "#000000", fg: "#E8E9EB" },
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
  const dash = useDashboard();
  const [appLock, setAppLock] = useState(false);
  const [weekStart, setWeekStart] = useState<number>(1);
  const [confirm, setConfirm] = useState<"reset" | "wipe" | null>(null);
  const [backupDir, setBackupDir] = useState<FsaDirHandle | null>(null);
  const [backupLast, setBackupLast] = useState<string | null>(null);
  const dirRef = useRef<FsaDirHandle | null>(null);

  useEffect(() => {
    db.meta.get("appLock").then((row) => setAppLock(row?.value === "1"));
    db.meta.get("backupTree").then((row) => {
      if (row) setBackupDir(JSON.parse(row.value) as FsaDirHandle);
    });
    db.meta.get("backupLast").then((row) => setBackupLast(row?.value ?? null));
    db.settings.get("weekStart").then((row) => setWeekStart(row ? Number(row.value) : 1));
  }, []);

  async function writeDailyBackup(dir: FsaDirHandle): Promise<void> {
    const dto = await exportBackup();
    const name = `ne0-auto-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(dto, null, 2));
    await w.close();
    // Keep the last 7.
    if (dir.values) {
      const names: string[] = [];
      for await (const entry of dir.values()) names.push(entry.name);
      const backups = names.filter((n) => n.startsWith("ne0-auto-backup-")).sort();
      for (const old of backups.slice(0, Math.max(0, backups.length - 7))) {
        await dir.removeEntry?.(old);
      }
    }
    const now = new Date().toISOString();
    await db.meta.put({ key: "backupLast", value: now });
    setBackupLast(now);
  }

  const autoBackupRow = useCallback(async () => {
    const w = window as unknown as { showDirectoryPicker?: () => Promise<FsaDirHandle> };
    if (!w.showDirectoryPicker) {
      alert("Your browser doesn't support folder access (File System Access API). Use Export backup instead.");
      return;
    }
    const dir = await w.showDirectoryPicker();
    dirRef.current = dir;
    setBackupDir(dir);
    await db.meta.put({ key: "backupTree", value: JSON.stringify({ name: dir.name }) });
    await writeDailyBackup(dir);
  }, []);

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Settings" onBack={() => navigate("/more")} />
      <div className="neo-content">
        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>THEME</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
            {THEMES.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={theme.themeMode === t.key}
                onClick={() => theme.setThemeMode(t.key)}
                style={{
                  height: 56, borderRadius: "var(--radius-md)", border: theme.themeMode === t.key ? "2px solid var(--accent)" : "1px solid var(--outline)",
                  background: t.bg, color: t.fg, fontWeight: 700, cursor: "pointer", position: "relative",
                }}
              >
                {t.label}
                {theme.themeMode === t.key && <span style={{ position: "absolute", top: 4, insetInlineEnd: 8 }}>✓</span>}
              </button>
            ))}
          </div>
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>ACCENT</h2>
          <div style={{ display: "flex", gap: "var(--sp-m)", flexWrap: "wrap" }}>
            {ACCENTS.map((a: AccentKey) => (
              <button
                key={a}
                type="button"
                aria-pressed={theme.accentKey === a}
                aria-label={`Accent ${a}`}
                onClick={() => theme.setAccent(a)}
                style={{
                  display: "grid", justifyItems: "center", gap: 4, background: "none", border: 0, cursor: "pointer",
                }}
              >
                <span style={{
                  width: 40, height: 40, borderRadius: "50%", background: "var(--accent)",
                  border: theme.accentKey === a ? "3px solid var(--text)" : "1px solid var(--outline)",
                  display: "grid", placeItems: "center", color: "var(--on-accent)",
                }}>
                  {theme.accentKey === a ? "✓" : ""}
                </span>
                <span className="neo-mono-label" style={{ textTransform: "capitalize" }}>{a}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>WEEK STARTS ON</h2>
          <div style={{ display: "flex", gap: "var(--sp-s)" }}>
            {["Monday", "Sunday"].map((d, i) => (
              <button key={d} type="button" className={`neo-chip ${weekStart === i + 1 ? "neo-chip--selected" : ""}`} aria-pressed={weekStart === i + 1}
                onClick={async () => { setWeekStart(i + 1); await db.settings.put({ key: "weekStart", value: String(i + 1) }); }}>
                {d}
              </button>
            ))}
          </div>
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>DENSITY</h2>
          <div style={{ display: "flex", gap: "var(--sp-s)" }}>
            {(["comfortable", "compact"] as Density[]).map((d) => (
              <button key={d} type="button" className={`neo-chip ${theme.density === d ? "neo-chip--selected" : ""}`} aria-pressed={theme.density === d} onClick={() => theme.setDensity(d)}>
                {d === "compact" ? "Compact" : "Comfortable"}
              </button>
            ))}
          </div>
          <p className="neo-list-row__subtitle" style={{ marginBottom: 0 }}>
            Tighter rows (−2px) and gaps (×0.8); hit areas stay 48px.
          </p>
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>DASHBOARD WIDGETS</h2>
          <p className="neo-list-row__subtitle">Hide, show and reorder — persisted instantly.</p>
          {dash.order.map((k, i) => (
            <div key={k} className="neo-list-row" style={{ cursor: "default" }}>
              <span style={{ cursor: "grab", color: "var(--text-tertiary)" }} aria-hidden="true">⠿</span>
              <div className="neo-list-row__body">
                <span className="neo-list-row__title">{widgetLabel(k)}</span>
              </div>
              <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Move ${widgetLabel(k)} up`} disabled={i === 0} onClick={() => dash.move(k, -1)}>↑</button>
              <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Move ${widgetLabel(k)} down`} disabled={i === dash.order.length - 1} onClick={() => dash.move(k, 1)}>↓</button>
              <button type="button" role="switch" aria-checked={!dash.hidden.includes(k)} aria-label={`Show ${widgetLabel(k)}`}
                className={`neo-switch ${!dash.hidden.includes(k) ? "neo-switch--on" : ""}`}
                onClick={() => dash.toggle(k)}>
                <span className="neo-switch__thumb" />
              </button>
            </div>
          ))}
          <div style={{ display: "flex", gap: "var(--sp-m)", marginTop: "var(--sp-m)" }}>
            <Button variant="secondary" compact label="Restore default layout" onClick={dash.restoreDefaults} />
          </div>
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>SECURITY</h2>
          <SwitchRow
            title="App lock"
            helper={appLock ? "Lock screen active — unlock with this device's screen lock." : "Require unlock when returning to the app (uses WebAuthn platform auth)."}
            checked={appLock}
            onChange={async (v) => {
              if (v) {
                const { testPlatformAuth } = await import("../routes/Lock.js");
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
        </section>

        <VaultSyncSection />

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>STREAK</h2>
          <Button variant="secondary" label="Streak settings ›" fullWidth onClick={() => navigate("/streak")} />
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>AUTO-BACKUP</h2>
          <p className="neo-list-row__subtitle">Daily JSON snapshot into a folder you choose. Keeps the last 7.</p>
          <button type="button" className="neo-list-row" style={{ width: "100%" }} onClick={autoBackupRow}>
            <span className="neo-list-row__tile">📁</span>
            <div className="neo-list-row__body">
              <span className="neo-list-row__title">{backupDir ? backupDir.name : "Choose a backup folder"}</span>
              <span className="neo-list-row__subtitle">{backupLast ? `Last backup ${new Date(backupLast).toLocaleString()}` : "Not backed up yet"}</span>
            </div>
          </button>
          {backupDir && (
            <Button variant="secondary" compact label="Back up now" onClick={async () => {
              const w = window as unknown as { showDirectoryPicker?: () => Promise<FsaDirHandle> };
              if (w.showDirectoryPicker) {
                const dir = await w.showDirectoryPicker();
                await writeDailyBackup(dir);
              }
            }} />
          )}
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>DATA</h2>
          <p className="neo-list-row__subtitle">Reset progress keeps the plan structure; wipe starts over.</p>
          <Button variant="secondary" label="Reset progress" fullWidth onClick={() => setConfirm("reset")} />
          <Button variant="danger" label="Delete all data" fullWidth onClick={() => setConfirm("wipe")} />
        </section>

        <section className="neo-card">
          <h2 className="neo-mono-label" style={{ marginTop: 0 }}>ABOUT</h2>
          <p className="neo-mono-body" style={{ margin: 0 }}>Ne0 1.0.0 · package app.ne0</p>
          <Button variant="secondary" compact label="About and privacy ›" onClick={() => navigate("/about")} />
        </section>
      </div>

      <Sheet open={confirm !== null} title={confirm === "reset" ? "Reset progress?" : "Delete all data?"} onClose={() => setConfirm(null)}>
        {confirm === "reset" && (
          <>
            <Callout kind="warning">Keeps plans and habits; clears habit logs, task completions, focus sessions, journal and streak history. A safety snapshot is downloaded first.</Callout>
            <Button label="Download snapshot & reset" fullWidth onClick={async () => {
              const safety = await exportBackup();
              triggerDownload("ne0-safety.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
              await db.transaction("rw", [db.habitLogs, db.focusSessions, db.journalEntries, db.streakDays], async () => {
                await db.habitLogs.clear();
                await db.focusSessions.clear();
                await db.journalEntries.clear();
                await db.streakDays.clear();
              });
              setConfirm(null);
            }} />
            <Button variant="secondary" label="Cancel" fullWidth onClick={() => setConfirm(null)} />
          </>
        )}
        {confirm === "wipe" && (
          <>
            <Callout kind="danger">Everything is deleted and the app returns to onboarding. Download a backup first if in doubt.</Callout>
            <Button variant="danger" label="Delete everything" fullWidth onClick={async () => {
              const safety = await exportBackup();
              triggerDownload("ne0-final-backup.json", new Blob([JSON.stringify(safety)], { type: "application/json" }));
              for (const t of db.tables) await t.clear();
              localStorage.clear();
              window.location.href = "/onboarding";
            }} />
            <Button variant="secondary" label="Cancel" fullWidth onClick={() => setConfirm(null)} />
          </>
        )}
      </Sheet>
    </div>
  );
}

function useWeekStart(): number | null {
  const [v, setV] = useState<number | null>(null);
  useEffect(() => {
    db.settings.get("weekStart").then((row) => setV(row ? Number(row.value) : null));
  }, []);
  return v;
}
void useWeekStart;

/** Vault (§8.1) + optional E2EE sync (§8.3). Server stores ciphertext only. */
function VaultSyncSection(): JSX.Element {
  const vault = useVault();
  const [pass, setPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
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
    <section className="neo-card" style={{ display: "grid", gap: "var(--sp-m)" }}>
      <h2 className="neo-mono-label" style={{ margin: 0 }}>VAULT & SYNC</h2>
      {!vault.hasBlob ? (
        <>
          <p className="neo-list-row__subtitle" style={{ margin: 0 }}>
            The vault encrypts platform tokens and sync credentials with AES-256-GCM under a
            passphrase-derived key (Argon2id). Optional — device-level protection otherwise.
          </p>
          <input className="neo-field__input" type="password" placeholder="Vault passphrase (8+ chars)" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
          <input className="neo-field__input" type="password" placeholder="Confirm passphrase" aria-label="Confirm passphrase" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
          {error && <Callout kind="danger">{error}</Callout>}
          <Button label="Create vault" fullWidth disabled={pass.length < 8 || pass !== confirmPass} onClick={async () => {
            setError(null);
            try {
              await vault.setup(pass);
              setPass("");
              setConfirmPass("");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not create the vault.");
            }
          }} />
        </>
      ) : vault.dek === null ? (
        <>
          <Callout kind="neutral">Vault is locked. Unlock to use bounty tokens or sync.</Callout>
          <input className="neo-field__input" type="password" placeholder="Vault passphrase" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === "Enter" && vault.unlock(pass).then((ok) => !ok && setError("Wrong passphrase"))} />
          {error && <Callout kind="danger">{error}</Callout>}
          <Button label="Unlock" fullWidth onClick={async () => {
            setError(null);
            const ok = await vault.unlock(pass);
            if (!ok) setError("Wrong passphrase");
            else setPass("");
          }} />
        </>
      ) : (
        <p className="neo-list-row__subtitle" style={{ margin: 0 }}>Vault unlocked — it auto-locks after 5 minutes in the background.</p>
      )}

      <div style={{ borderTop: "1px solid var(--outline)", paddingTop: "var(--sp-m)", display: "grid", gap: "var(--sp-m)" }}>
        <h2 className="neo-mono-label" style={{ margin: 0 }}>ENCRYPTED SYNC</h2>
        {!syncOn ? (
          <>
            <p className="neo-list-row__subtitle" style={{ margin: 0 }}>
              Push an encrypted snapshot of your data and pull it on another device. The server stores only ciphertext.
            </p>
            <Button variant="secondary" label="Enable sync" fullWidth disabled={vault.dek === null || busy} onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await enableSync();
                await refreshSync();
                setNote("Sync enabled and first snapshot pushed.");
              } catch (e) {
                setError(e instanceof Error ? e.message : "Could not enable sync.");
              } finally {
                setBusy(false);
              }
            }} />
          </>
        ) : (
          <>
            {devices.map((d) => (
              <div key={d.device_id} className="neo-list-row" style={{ cursor: "default", minHeight: 44 }}>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title" style={{ fontFamily: "var(--font-mono)" }}>{d.device_id}</span>
                  <span className="neo-mono-body">{new Date(d.updated_at).toLocaleString()} · {(d.size / 1024).toFixed(0)} KB</span>
                </div>
              </div>
            ))}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sp-m)" }}>
              <Button compact variant="secondary" label="Push now" disabled={busy} onClick={async () => {
                setBusy(true);
                try { await push(); setNote("Pushed."); } catch (e) { setError(e instanceof Error ? e.message : "Push failed."); } finally { setBusy(false); }
              }} />
              <Button compact variant="secondary" label="Pull & merge" disabled={busy} onClick={async () => {
                setBusy(true);
                try { const r = await pull(); setNote(`Merged ${r.merged} device snapshot(s).`); } catch (e) { setError(e instanceof Error ? e.message : "Pull failed."); } finally { setBusy(false); }
              }} />
            </div>
            <Button compact variant="danger" label="Disable sync & revoke token" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await disableSync(); await refreshSync(); } finally { setBusy(false); }
            }} />
          </>
        )}
        {note && <Callout kind="info">{note}</Callout>}
        {error && <Callout kind="danger">{error}</Callout>}
      </div>
    </section>
  );
}
