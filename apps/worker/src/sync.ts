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
import type { Env } from "./env.js";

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

async function tokenAuth(c: { req: { header: (k: string) => string | undefined }; env: Env }): Promise<boolean> {
  const auth = c.req.header("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const hash = await sha256Hex(auth.slice(7));
  const row = await c.env.DB.prepare("SELECT id FROM sync_tokens WHERE token_hash = ?").bind(hash).first();
  return row !== null;
}

export const syncApi = new Hono<{ Bindings: Env }>();

syncApi.use("*", async (c, next) => {
  if (c.req.path === "/register") {
    return next();
  }
  if (!(await tokenAuth(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});

// Register a sync token. Rate-limited hard: this is an account-creation surface.
syncApi.post("/register", async (c) => {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (await rateLimited(c.env, `reg:${ip}`, 5)) {
    return c.json({ error: "rate_limited" }, 429);
  }
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256Hex(token);
  await c.env.DB.prepare("INSERT INTO sync_tokens (token_hash, label, created_at) VALUES (?, ?, ?)")
    .bind(hash, "primary", Date.now())
    .run();
  return c.json({ token }, 201, { "Cache-Control": "no-store" });
});

// Revoke all tokens (account deletion equivalent).
syncApi.delete("/tokens", async (c) => {
  await c.env.DB.prepare("DELETE FROM sync_tokens").run();
  return c.json({ ok: true });
});

syncApi.get("/manifest", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT device_id, updated_at, size FROM sync_blobs ORDER BY updated_at DESC",
  ).all();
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
    "INSERT INTO sync_blobs (device_id, updated_at, size) VALUES (?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET updated_at = excluded.updated_at, size = excluded.size",
  )
    .bind(deviceId, Date.now(), body.byteLength)
    .run();
  return c.json({ ok: true });
});

syncApi.get("/pull/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) {
    return c.json({ error: "bad_device_id" }, 400);
  }
  const obj = await c.env.BLOBS.get(`blobs/${deviceId}`);
  if (!obj) return c.json({ error: "not_found" }, 404);
  return new Response(obj.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
});

syncApi.delete("/device/:deviceId", async (c) => {
  const deviceId = c.req.param("deviceId");
  await c.env.BLOBS.delete(`blobs/${deviceId}`);
  await c.env.DB.prepare("DELETE FROM sync_blobs WHERE device_id = ?").bind(deviceId).run();
  return c.json({ ok: true });
});

syncApi.all("*", (c) => c.json({ error: "not_found" }, 404));
