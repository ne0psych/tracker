/**
 * Sync BFF (guide §8.3) — the server stores encrypted snapshots plus sync
 * metadata. Auth: bearer sync
 * token (32B random, stored SHA-256-hashed in D1). Blob size capped at 8 MB.
 *
 * Note on accounts: the guide's full design registers passkeys with the BFF.
 * This deployment is single-user personal — a generated sync token provides
 * the same capability without WebAuthn server verification; tokens are
 * revocable and never expire client-side until rotated.
 */

import { Hono } from "hono";
import type { AppEnv, Env } from "./env.js";
import { consumeRateLimit } from "./rate-limit.js";
import { readBodyLimited, readJsonObject } from "./request.js";

const MAX_BLOB_BYTES = 8 * 1024 * 1024;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function rateLimited(env: Env, key: string, limit: number): Promise<boolean> {
  return consumeRateLimit(env.DB, key, limit);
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
// Issues only a revocable device token. The shared data key is client-generated
// and is stored server-side only as a passphrase-wrapped envelope.
syncApi.post("/register", async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (await rateLimited(c.env, `reg:${ip}`, 5)) {
    return c.json({ error: "rate_limited" }, 429);
  }
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256Hex(token);
  await c.env.DB.prepare("INSERT INTO sync_tokens (token_hash, label, user_id, created_at) VALUES (?, ?, ?, ?)")
    .bind(hash, "primary", userId, Date.now())
    .run();
  return c.json({ token }, 201, { "Cache-Control": "no-store" });
});

syncApi.get("/key", async (c) => {
  const userId = c.get("syncUserId");
  const envelope = await c.env.DB.prepare(
    "SELECT salt_b64, kdf_json, wrapped_iv, wrapped_ct FROM sync_key_envelopes WHERE user_id = ?",
  ).bind(userId).first<{ salt_b64: string; kdf_json: string; wrapped_iv: string; wrapped_ct: string }>();
  const legacy = await c.env.DB.prepare("SELECT key_hex FROM sync_keys WHERE user_id = ?").bind(userId).first<{ key_hex: string }>();
  if (!envelope) return c.json({ envelope: null, legacyKeyExists: !!legacy, legacyKey: legacy?.key_hex ?? null }, { "Cache-Control": "no-store" } as never);
  let kdf: unknown;
  try { kdf = JSON.parse(envelope.kdf_json); } catch { return c.json({ error: "invalid_key_envelope" }, 500); }
  return c.json({
    envelope: { saltB64: envelope.salt_b64, kdf, wrapped: { iv: envelope.wrapped_iv, ct: envelope.wrapped_ct } },
    legacyKeyExists: !!legacy,
    legacyKey: null,
  }, { "Cache-Control": "no-store" } as never);
});

syncApi.put("/key", async (c) => {
  const userId = c.get("syncUserId");
  if (await rateLimited(c.env, `key:${userId}`, 5)) return c.json({ error: "rate_limited" }, 429);
  const contentLength = Number(c.req.header("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > 4096) return c.json({ error: "bad_size" }, 413);
  const body = await readJsonObject<{ saltB64?: unknown; kdf?: unknown; wrapped?: { iv?: unknown; ct?: unknown } }>(c.req.raw, 4096);
  if (!body) return c.json({ error: "invalid_json" }, 400);
  if (typeof body.saltB64 !== "string" || typeof body.wrapped?.iv !== "string" || typeof body.wrapped?.ct !== "string") {
    return c.json({ error: "invalid_key_envelope" }, 400);
  }
  let salt: string;
  let iv: string;
  let ct: string;
  try {
    salt = atob(body.saltB64);
    iv = atob(body.wrapped.iv);
    ct = atob(body.wrapped.ct);
  } catch { return c.json({ error: "invalid_key_envelope" }, 400); }
  const kdf = body.kdf as { algo?: unknown; m?: unknown; t?: unknown; p?: unknown } | null;
  if (salt.length !== 16 || iv.length !== 12 || ct.length !== 48 ||
      !kdf || kdf.algo !== "argon2id" || kdf.m !== 65536 || kdf.t !== 3 || kdf.p !== 1) {
    return c.json({ error: "invalid_key_envelope" }, 400);
  }
  const now = Date.now();
  const saved = await c.env.DB.prepare(
    "INSERT INTO sync_key_envelopes (user_id, salt_b64, kdf_json, wrapped_iv, wrapped_ct, created_at, updated_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO NOTHING",
  ).bind(userId, body.saltB64, JSON.stringify(kdf), body.wrapped.iv, body.wrapped.ct, now, now).run();
  if ((saved.meta.changes ?? 0) !== 1) return c.json({ error: "key_already_configured" }, 409);
  await c.env.DB.prepare("DELETE FROM sync_keys WHERE user_id = ?").bind(userId).run();
  return c.json({ ok: true });
});

// Revoke all tokens (account deletion equivalent).
syncApi.delete("/tokens", async (c) => {
  await c.env.DB.prepare("DELETE FROM sync_tokens WHERE user_id = ?").bind(c.get("syncUserId")).run();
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
  const body = await readBodyLimited(c.req.raw, MAX_BLOB_BYTES);
  if (!body || body.byteLength === 0) {
    return c.json({ error: "bad_size" }, 413);
  }
  let blob: { v?: unknown; deviceId?: unknown; iv?: unknown; ciphertext?: unknown };
  try {
    blob = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body)) as typeof blob;
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (blob.v !== 3 || blob.deviceId !== deviceId || typeof blob.iv !== "string" || typeof blob.ciphertext !== "string") {
    return c.json({ error: "invalid_encrypted_snapshot" }, 400);
  }
  try {
    if (atob(blob.iv).length !== 12 || atob(blob.ciphertext).length < 16) return c.json({ error: "invalid_encrypted_snapshot" }, 400);
  } catch {
    return c.json({ error: "invalid_encrypted_snapshot" }, 400);
  }
  // Write under the user namespace first. If metadata registration fails, only
  // an inaccessible orphan remains; a colliding device id cannot overwrite a
  // different user's object.
  const userId = c.get("syncUserId")!;
  const objectKey = `blobs/${userId}/${deviceId}`;
  await c.env.BLOBS.put(objectKey, body);
  const result = await c.env.DB.prepare(
    "INSERT INTO sync_blobs (device_id, updated_at, size, user_id) VALUES (?, ?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET updated_at = excluded.updated_at, size = excluded.size WHERE sync_blobs.user_id = excluded.user_id",
  )
    .bind(deviceId, Date.now(), body.byteLength, userId)
    .run();
  if ((result.meta.changes ?? 0) === 0) return c.json({ error: "device_id_in_use" }, 409);
  return c.json({ ok: true });
});

syncApi.get("/pull/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) {
    return c.json({ error: "bad_device_id" }, 400);
  }
  const meta = await c.env.DB.prepare("SELECT user_id FROM sync_blobs WHERE device_id = ?").bind(deviceId).first<{ user_id: string | null }>();
  if (!meta || meta.user_id !== c.get("syncUserId")) return c.json({ error: "not_found" }, 404);
  const obj = await c.env.BLOBS.get(`blobs/${c.get("syncUserId")}/${deviceId}`) ??
    await c.env.BLOBS.get(`blobs/${deviceId}`); // legacy path during rollout
  if (!obj) return c.json({ error: "not_found" }, 404);
  return new Response(obj.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
});

syncApi.delete("/device/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  const owned = await c.env.DB.prepare("SELECT 1 FROM sync_blobs WHERE device_id = ? AND user_id = ?")
    .bind(deviceId, c.get("syncUserId")).first();
  if (!owned) return c.json({ error: "not_found" }, 404);
  await c.env.DB.prepare("DELETE FROM sync_blobs WHERE device_id = ? AND user_id = ?").bind(deviceId, c.get("syncUserId")).run();
  await Promise.all([
    c.env.BLOBS.delete(`blobs/${c.get("syncUserId")}/${deviceId}`),
    c.env.BLOBS.delete(`blobs/${deviceId}`),
  ]);
  return c.json({ ok: true });
});

// Revoke only the bearer token used by this device; other devices keep syncing.
syncApi.delete("/token", async (c) => {
  const authorization = c.req.header("Authorization") ?? "";
  const hash = await sha256Hex(authorization.slice(7));
  await c.env.DB.prepare("DELETE FROM sync_tokens WHERE token_hash = ? AND user_id = ?")
    .bind(hash, c.get("syncUserId")).run();
  return c.json({ ok: true });
});

syncApi.all("*", (c) => c.json({ error: "not_found" }, 404));
