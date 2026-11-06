/**
 * S28c — Platform connections & fetch. One row per platform: name, handle,
 * connected state, last sync, token field (write-only; sealed to the vault —
 * never in plain settings), fetch-mode badge, Fetch now, remove. Global sync
 * log (per fetch: ok/fail, rows pulled).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, Icon, TextField, TopBar } from "@ne0/neo-ui";
import { db, type BountyPlatform } from "../db/db.js";
import { adapters, clearCredential, fetchPlatform, PLATFORMS, recentSyncLog, storeCredential, accountsSnapshot } from "../data/bounty.js";
import { useVault } from "../state/vault.js";
import { Sheet } from "../components/bits.js";

interface Acct {
  platform: BountyPlatform;
  handle?: string;
  credRef?: string;
  fetchMode: "proxy" | "direct";
  lastSyncAt?: number;
}

export default function BountyConnections(): JSX.Element {
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [log, setLog] = useState<{ id?: number; platform: string; at: number; ok: boolean; fetched: number; message?: string }[]>([]);
  const [tokenFor, setTokenFor] = useState<BountyPlatform | null>(null);
  const [token, setToken] = useState("");
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState<BountyPlatform | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const vault = useVault();

  const refresh = useCallback(async () => {
    setAccounts((await accountsSnapshot()) as Acct[]);
    setLog((await recentSyncLog()) as never);
  }, []);

  useEffect(() => {
    vault.init();
    refresh().catch(() => {});
  }, [refresh, vault]);

  async function saveToken() {
    if (!tokenFor || !token.trim()) return;
    await db.bountyAccounts.put({
      platform: tokenFor,
      handle: handle.trim() || undefined,
      credRef: undefined,
      fetchMode: adapters[tokenFor]?.needsProxy === false ? "direct" : "proxy",
    });
    await storeCredential(tokenFor, token.trim());
    setToken("");
    setTokenFor(null);
    setHandle("");
    refresh();
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Platform connections" onBack={() => navigate("/bounty")} />
      <div className="neo-content">
        {!vault.hasBlob && (
          <Callout kind="warning">
            Tokens are sealed in the vault — create a vault passphrase first (Settings → Vault & Sync).
          </Callout>
        )}
        {vault.hasBlob && vault.dek === null && (
          <Callout kind="warning">Vault is locked — unlock it in Settings → Vault & Sync to store or use tokens.</Callout>
        )}

        {note && <Callout kind="info">{note}</Callout>}

        <div className="neo-card" style={{ padding: 0 }}>
          {PLATFORMS.map((p) => {
            const acct = accounts.find((a) => a.platform === p.key);
            const connected = Boolean(acct?.credRef);
            return (
              <div key={p.key} className="neo-list-row" style={{ cursor: "default", alignItems: "flex-start" }}>
                <span className="neo-list-row__tile"><Icon name={connected ? "lock" : "info"} size={18} /></span>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title">{p.label}</span>
                  <span className="neo-list-row__subtitle neo-list-row__subtitle--mono">
                    {connected ? `connected${acct?.handle ? ` · ${acct.handle}` : ""}` : "not connected"}
                    {acct?.lastSyncAt ? ` · last sync ${new Date(acct.lastSyncAt).toLocaleString()}` : ""}
                    {" · "}
                    {p.needsProxy ? "proxy" : "direct"}
                  </span>
                </div>
                <div style={{ display: "grid", gap: "var(--sp-xs)", justifyItems: "end" }}>
                  <Button compact variant={connected ? "secondary" : "tonal"} label={connected ? "Update token" : "Connect"} onClick={() => { setTokenFor(p.key); setHandle(acct?.handle ?? ""); }} />
                  {connected && (
                    <div style={{ display: "flex", gap: "var(--sp-xs)" }}>
                      <Button compact variant="secondary" label={busy === p.key ? "…" : "Fetch now"} disabled={busy !== null} onClick={async () => {
                        setBusy(p.key);
                        setNote(null);
                        const r = await fetchPlatform(p.key);
                        setNote(`${p.label}: ${r.added} new, ${r.updated} updated.`);
                        setBusy(null);
                        refresh();
                      }} />
                      <Button compact variant="danger" label="Remove" onClick={async () => {
                        await clearCredential(p.key);
                        refresh();
                      }} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>SYNC LOG</h2>
        <div className="neo-card" style={{ padding: 0 }}>
          {log.length === 0 && <p className="neo-list-row__subtitle" style={{ margin: "var(--sp-m)" }}>No fetches yet.</p>}
          {log.map((l) => (
            <div key={l.id} className="neo-list-row" style={{ cursor: "default" }}>
              <div className="neo-list-row__body">
                <span className="neo-list-row__title" style={{ fontSize: "var(--type-body-small-size)" }}>
                  {l.platform} — {l.ok ? `ok, ${l.fetched} rows` : "failed"}
                </span>
                {l.message && <span className="neo-list-row__subtitle">{l.message}</span>}
              </div>
              <span className="neo-mono-body">{new Date(l.at).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>

        <Callout kind="neutral">
          Tokens are decrypted in memory only for the duration of a fetch, sent as one-shot request
          headers through the proxy, and never logged. HackerOne expects `email:api_token` encoded as
          Basic auth; GitHub expects a PAT with the security-events scope.
        </Callout>
      </div>

      <Sheet open={tokenFor !== null} title={`Connect ${PLATFORMS.find((p) => p.key === tokenFor)?.label ?? ""}`} onClose={() => setTokenFor(null)}>
        <TextField label="Handle / username (optional)" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <TextField label="API token (write-only — stored encrypted)" password value={token} onChange={(e) => setToken(e.target.value)} />
        <Callout kind="warning">
          The token is sealed with the vault DEK immediately and never displayed again. It is never
          written to plain settings or logs.
        </Callout>
        <Button label="Save token" fullWidth disabled={!token.trim()} onClick={saveToken} />
      </Sheet>
    </div>
  );
}
