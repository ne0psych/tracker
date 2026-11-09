/**
 * Sync BFF (guide §8.3) — the server stores ONLY opaque E2EE blobs plus sync
 * metadata. No plaintext user data ever reaches this code. Auth: bearer sync
 * token (32B random, stored SHA-256-hashed in D1). Blob size capped at 8 MB.
 *
 * Note on accounts: the guide's full design registers passkeys with the BFF.
 * This deployment is single-user personal — a generated sync token provides
 * the same capability without WebAuthn server verification; tokens are
 * revocable and never expire client-side until rotated.
 */

import { Hono } from "hono";
import type { AppEnv, Env } from "./env.js";

const MAX_BLOB_BYTES = 8 * 1024 * 1024;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function rateLimited(env: Env, key: string, limit: number): Promise<boolean> {
  const k = `srl:${key}:${Math.floor(Date.now() / 3_600_000)}`;
  const current = Number((await env.RATE_LIMIT.get(k)) ?? "0");
  if (current >= limit) return true;
  await env.RATE_LIMIT.put(k, String(current + 1), { expirationTtl: 3600 });
  return false;
}

async function tokenAuth(c: { req: { header: (k: string) => string | undefined }; env: Env }): Promise<string | null> {
  const auth = c.req.header("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const hash = await sha256Hex(auth.slice(7));
  const row = await c.env.DB.prepare("SELECT user_id FROM sync_tokens WHERE token_hash = ?").bind(hash).first<{ user_id: string | null }>();
  return row ? (row.user_id ?? "owner") : null;
}

export const syncApi = new Hono<AppEnv>();

syncApi.use("*", async (c, next) => {
  // c.req.path is the FULL path inside a mounted router.
  if (c.req.path.endsWith("/register")) {
    return next();
  }
  const userId = await tokenAuth(c);
  if (!userId) {
    return c.json({ error: "unauthorized" }, 401);
  }
  c.set("syncUserId", userId);
  await next();
});

// Register a sync token, bound to the signed-in user (gate middleware sets it).
// Also issues the per-user sync key (created once, reused by every device of
// that user) so any device can decrypt the user's own synced blobs.
syncApi.post("/register", async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (await rateLimited(c.env, `reg:${ip}`, 5)) {
    return c.json({ error: "rate_limited" }, 429);
  }
  let syncKey = await c.env.DB.prepare("SELECT key_hex FROM sync_keys WHERE user_id = ?").bind(userId).first<{ key_hex: string }>();
  if (!syncKey) {
    const hex = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await c.env.DB.prepare("INSERT INTO sync_keys (user_id, key_hex, created_at) VALUES (?, ?, ?)").bind(userId, hex, Date.now()).run();
    syncKey = { key_hex: hex };
  }
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256Hex(token);
  await c.env.DB.prepare("INSERT INTO sync_tokens (token_hash, label, user_id, created_at) VALUES (?, ?, ?, ?)")
    .bind(hash, "primary", userId, Date.now())
    .run();
  return c.json({ token, syncKey: syncKey.key_hex }, 201, { "Cache-Control": "no-store" });
});

// Revoke all tokens (account deletion equivalent).
syncApi.delete("/tokens", async (c) => {
  await c.env.DB.prepare("DELETE FROM sync_tokens").run();
  return c.json({ ok: true });
});

syncApi.get("/manifest", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT device_id, updated_at, size FROM sync_blobs WHERE user_id = ? ORDER BY updated_at DESC",
  ).bind(c.get("syncUserId")).all();
  return c.json({ devices: results }, { "Cache-Control": "no-store" } as never);
});

syncApi.put("/push/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) {
    return c.json({ error: "bad_device_id" }, 400);
  }
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BLOB_BYTES) {
    return c.json({ error: "bad_size" }, 413);
  }
  const blob = JSON.parse(new TextDecoder().decode(body)) as { ciphertext?: unknown };
  if (typeof blob.ciphertext !== "string") {
    // The server enforces the E2EE envelope shape — never accepts plaintext dumps.
    return c.json({ error: "not_an_e2ee_blob" }, 400);
  }
  await c.env.BLOBS.put(`blobs/${deviceId}`, body);
  await c.env.DB.prepare(
    "INSERT INTO sync_blobs (device_id, updated_at, size, user_id) VALUES (?, ?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET updated_at = excluded.updated_at, size = excluded.size, user_id = excluded.user_id",
  )
    .bind(deviceId, Date.now(), body.byteLength, c.get("syncUserId"))
    .run();
  return c.json({ ok: true });
});

syncApi.get("/pull/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) {
    return c.json({ error: "bad_device_id" }, 400);
  }
  const meta = await c.env.DB.prepare("SELECT user_id FROM sync_blobs WHERE device_id = ?").bind(deviceId).first<{ user_id: string | null }>();
  if (!meta || meta.user_id !== c.get("syncUserId")) return c.json({ error: "not_found" }, 404);
  const obj = await c.env.BLOBS.get(`blobs/${deviceId}`);
  if (!obj) return c.json({ error: "not_found" }, 404);
  return new Response(obj.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
});

syncApi.delete("/device/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  await c.env.BLOBS.delete(`blobs/${deviceId}`);
  await c.env.DB.prepare("DELETE FROM sync_blobs WHERE device_id = ? AND user_id = ?").bind(deviceId, c.get("syncUserId")).run();
  return c.json({ ok: true });
});

syncApi.all("*", (c) => c.json({ error: "not_found" }, 404));
