/** S28c — Connections: token flow (vault-sealed), fetch per platform, sync log. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { db, type BountyPlatform } from "../db/db.js";
import { adapters, accountsSnapshot, clearCredential, fetchPlatform, PLATFORMS, recentSyncLog, storeCredential } from "../data/bounty.js";
import { useVault } from "../state/vault.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Sheet } from "../ui/sheet.js";
import { Callout } from "../ui/misc.js";

interface Acct {
  platform: BountyPlatform;
  handle?: string;
  credRef?: string;
  fetchMode: "proxy" | "direct";
  lastSyncAt?: number;
}

export default function BountyConnections(): JSX.Element {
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
    <Page>
      <PageHeader title="Connections" description="Platform tokens are sealed in the vault and decrypted per fetch only." />

      <div className="space-y-4">
        {!vault.hasBlob && (
          <Callout tone="warning">Tokens are sealed in the vault — create a vault passphrase first (Settings → Vault & sync).</Callout>
        )}
        {vault.hasBlob && vault.dek === null && (
          <Callout tone="warning">Vault is locked — unlock it in Settings to store or use tokens.</Callout>
        )}
        {note && <Callout tone="info">{note}</Callout>}

        {PLATFORMS.length === 0 ? null : (
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {PLATFORMS.map((p) => {
                  const acct = accounts.find((a) => a.platform === p.key);
                  const connected = Boolean(acct?.credRef);
                  return (
                    <div key={p.key} className="flex flex-wrap items-center gap-3 px-2 py-3">
                      <ShieldCheck className={connected ? "size-5 text-primary" : "size-5 text-muted-foreground"} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium">{p.label}</p>
                          <Badge variant={connected ? "success" : "outline"}>{connected ? "connected" : "not connected"}</Badge>
                          <Badge variant="outline" className="font-mono text-[10px]">{p.needsProxy ? "proxy" : "direct"}</Badge>
                        </div>
                        <p className="font-mono text-xs text-muted-foreground">
                          {acct?.handle ? `${acct.handle} · ` : ""}
                          {acct?.lastSyncAt ? `last sync ${new Date(acct.lastSyncAt).toLocaleString()}` : "never synced"}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button variant={connected ? "secondary" : "default"} size="sm" onClick={() => { setTokenFor(p.key); setHandle(acct?.handle ?? ""); }}>
                          {connected ? "Update token" : "Connect"}
                        </Button>
                        {connected && (
                          <>
                            <Button variant="outline" size="sm" disabled={busy !== null} onClick={async () => {
                              setBusy(p.key);
                              setNote(null);
                              const r = await fetchPlatform(p.key);
                              setNote(`${p.label}: ${r.added} new, ${r.updated} updated.`);
                              setBusy(null);
                              refresh();
                            }}>
                              {busy === p.key ? "…" : "Fetch now"}
                            </Button>
                            <Button variant="ghost" size="icon" aria-label={`Remove ${p.label}`} onClick={async () => { await clearCredential(p.key); refresh(); }}>
                              <Trash2 />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">SYNC LOG</h2>
          <Card>
            <CardContent className="p-2">
              {log.length === 0 && <p className="p-4 text-sm text-muted-foreground">No fetches yet.</p>}
              <div className="divide-y divide-border">
                {log.map((l) => (
                  <div key={l.id} className="flex items-center gap-3 px-2 py-2.5">
                    <Badge variant={l.ok ? "success" : "destructive"}>{l.ok ? "ok" : "fail"}</Badge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{l.platform} — {l.ok ? `${l.fetched} rows` : "failed"}</p>
                      {l.message && <p className="truncate text-xs text-muted-foreground">{l.message}</p>}
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">{new Date(l.at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        <Callout tone="primary" icon={KeyRound}>
          Tokens are decrypted in memory only for the duration of a fetch, sent as one-shot request
          headers through the proxy, and never logged. HackerOne expects `email:api_token` as Basic
          auth; GitHub expects a PAT with security-events scope.
        </Callout>
      </div>

      <Sheet open={tokenFor !== null} title={`Connect ${PLATFORMS.find((p) => p.key === tokenFor)?.label ?? ""}`} onClose={() => setTokenFor(null)}>
        <Field label="Handle / username (optional)"><Input value={handle} onChange={(e) => setHandle(e.target.value)} /></Field>
        <Field label="API token (write-only, stored encrypted)"><Input type="password" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
        <Callout tone="warning">Sealed with the vault DEK immediately, never displayed again, never written to plain settings or logs.</Callout>
        <Button className="w-full" disabled={!token.trim()} onClick={saveToken}>Save token</Button>
      </Sheet>
    </Page>
  );
}

void EmptyState;
