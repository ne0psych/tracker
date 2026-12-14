/**
 * Private access & identity — multi-user (owner + up to 4 members).
 *
 * Identities: rows in D1 `gate_identity` (user_id, name, role 'owner'|'member',
 * salted passphrase hash). The owner is created by the one-time SETUP flow,
 * which requires the recovery key (ACCESS_PASSPHRASE secret). Members are
 * created by the owner through single-use invite codes. The recovery key
 * always signs in as the owner.
 *
 * Sessions: per-user device sessions in `gate_sessions` (max 5 per user,
 * oldest evicted; sliding 30-day expiry). Cookie `ne0_session` = `<id>.<secret>`,
 * only sha256(secret) stored.
 *
 * Isolation:
 *   - sync tokens and R2 blobs are scoped to user_id (per-user sync pools)
 *   - the bounty proxy is OWNER-ONLY (members get 403)
 *
 * Endpoints (under /__gate):
 *   GET  /__gate              → setup | invite-setup | login page (HTML)
 *   GET  /__gate/state        → { setupRequired, devices } (public)
 *   POST /__gate/setup        → { recoveryKey, name, passphrase, confirm } (once)
 *   POST /__gate/login        → { passphrase } (or form)
 *   POST /__gate/invite-setup → { code, name, passphrase, confirm }
 *   POST /__gate/logout       → (auth) destroy current session
 *   GET  /__gate/me           → (auth) { name, role, userId, sessions[] }
 *   POST /__gate/revoke       → (auth) { id }
 *   POST /__gate/change       → (auth) { passphrase, confirm }
 *   GET  /__gate/members      → (owner) members + invites
 *   POST /__gate/invites      → (owner) create invite code
 *   POST /__gate/invites/remove → (owner) { code } revoke invite
 *   POST /__gate/members/remove → (owner) { userId } remove member + their data
 */

import type { Context, Next } from "hono";
import type { AppEnv } from "./env.js";
import { consumeRateLimit } from "./rate-limit.js";
import { readFormObject, readJsonObject } from "./request.js";

const COOKIE_NAME = "ne0_session";
const THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;
const MAX_AGE_S = 30 * 24 * 3600;
const ROLL_THRESHOLD_MS = 7 * 24 * 3600 * 1000;
export const MAX_SESSIONS_PER_USER = 5;
export const MAX_MEMBERS = 4; // + owner = 5 identities total

const te = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(input: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", te.encode(input));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const PASSPHRASE_ITERATIONS = 600_000;
const LEGACY_HASH_PREFIX = "pbkdf2-sha256$";

async function hashPassphrase(passphrase: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", te.encode(passphrase), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: te.encode(salt), iterations: PASSPHRASE_ITERATIONS },
    key,
    256,
  ));
  return `${LEGACY_HASH_PREFIX}${PASSPHRASE_ITERATIONS}$${[...bits].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function verifyPassphrase(passphrase: string, salt: string, stored: string): Promise<{ ok: boolean; legacy: boolean }> {
  if (!stored.startsWith(LEGACY_HASH_PREFIX)) {
    const inner = await sha256Hex(`ne0:${salt}:${passphrase}`);
    const legacy = await sha256Hex(`${inner}:${salt}`);
    return { ok: safeEqual(legacy, stored), legacy: true };
  }
  const [, rawIterations, expected] = stored.split("$");
  const iterations = Number(rawIterations);
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || !/^[0-9a-f]{64}$/i.test(expected ?? "")) {
    return { ok: false, legacy: false };
  }
  const key = await crypto.subtle.importKey("raw", te.encode(passphrase), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: te.encode(salt), iterations },
    key,
    256,
  ));
  const actual = [...bits].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { ok: safeEqual(actual, expected ?? ""), legacy: false };
}

function randomHex(n: number): string {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function inviteCode(): string {
  const raw = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(36).padStart(2, "0")).join("");
  return `wm-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function extractCookie(header: string | undefined): { id: string; secret: string } | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === COOKIE_NAME) {
      const value = rest.join("=");
      const dot = value.indexOf(".");
      if (dot > 0) return { id: value.slice(0, dot), secret: value.slice(dot + 1) };
    }
  }
  return null;
}

function cookieHeader(id: string, secret: string, maxAge = MAX_AGE_S): string {
  return `${COOKIE_NAME}=${id}.${secret}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function clearCookieHeader(): string {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

interface IdentityRow { id: string; user_id: string; name: string; role: string; pass_hash: string; salt: string; created_at: number }
interface SessionRow { id: string; token_hash: string; device: string; user_id: string; created_at: number; last_seen: number; expires_at: number }

async function allIdentities(db: D1Database): Promise<IdentityRow[]> {
  const r = await db.prepare(
    "SELECT id, user_id, name, role, pass_hash, salt, created_at FROM gate_identity ORDER BY created_at ASC",
  ).all<{ id: string; user_id: string; name: string; role: string; pass_hash: string; salt: string; created_at: number }>();
  return r.results ?? [];
}

async function identityByUserId(db: D1Database, userId: string): Promise<IdentityRow | null> {
  return (await db.prepare(
    "SELECT id, user_id, name, role, pass_hash, salt, created_at FROM gate_identity WHERE user_id = ?",
  ).bind(userId).first()) as IdentityRow | null;
}

async function rateLimited(c: Context<AppEnv>, bucket: string, limit: number): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  return consumeRateLimit(c.env.DB, `gate:${bucket}:${ip}`, limit);
}

interface AuthedSession { row: SessionRow; role: string; name: string }

async function validSession(c: Context<AppEnv>): Promise<AuthedSession | null> {
  const cookie = extractCookie(c.req.header("Cookie"));
  if (!cookie) return null;
  const row = (await c.env.DB.prepare(
    "SELECT id, token_hash, device, user_id, created_at, last_seen, expires_at FROM gate_sessions WHERE id = ?",
  ).bind(cookie.id).first()) as SessionRow | null;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(cookie.id).run();
    return null;
  }
  if (!safeEqual(row.token_hash, await sha256Hex(cookie.secret))) return null;
  const identity = await identityByUserId(c.env.DB, row.user_id);
  if (!identity) return null; // identity removed → session dead

  if (row.expires_at - Date.now() < ROLL_THRESHOLD_MS) {
    const newExpiry = Date.now() + THIRTY_DAYS_MS;
    await c.env.DB.prepare("UPDATE gate_sessions SET expires_at = ? WHERE id = ?").bind(newExpiry, cookie.id).run();
    row.expires_at = newExpiry;
    c.header("Set-Cookie", cookieHeader(cookie.id, cookie.secret));
  }
  await c.env.DB.prepare("UPDATE gate_sessions SET last_seen = ? WHERE id = ?").bind(Date.now(), cookie.id).run();
  return { row, role: identity.role, name: identity.name };
}

async function createSession(c: Context<AppEnv>, userId: string): Promise<string> {
  const id = randomHex(12);
  const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const device = (c.req.header("User-Agent") ?? "Unknown device").slice(0, 80);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      "DELETE FROM gate_sessions WHERE user_id = ? AND id NOT IN " +
      "(SELECT id FROM gate_sessions WHERE user_id = ? ORDER BY last_seen DESC, created_at DESC LIMIT ?)",
    ).bind(userId, userId, MAX_SESSIONS_PER_USER - 1),
    c.env.DB.prepare(
      "INSERT INTO gate_sessions (id, token_hash, device, user_id, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, await sha256Hex(secret), device, userId, now, now, now + THIRTY_DAYS_MS),
  ]);
  return cookieHeader(id, secret);
}

/* ── Pages ──────────────────────────────────────────────────────────────── */

function pageShell(inner: string, status = 403): Response {
  return new Response(`<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, nofollow" />
<title>Ne0 · private access</title>
<style>
  body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0a0a0a;color:#fafafa;
       font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
  .card{width:min(92vw,400px);border:1px solid rgba(255,255,255,.1);border-radius:16px;background:#171717;padding:30px;box-sizing:border-box}
  .logo{width:46px;height:46px;border-radius:12px;background:#80cd00;color:#0f1a00;display:grid;place-items:center;
        font-family:ui-monospace,monospace;font-size:21px;font-weight:700;margin:0 auto}
  h1{font-size:17px;text-align:center;margin:16px 0 4px}
  p.sub{font-size:13px;color:#a1a1aa;text-align:center;margin:0 0 18px;line-height:1.5}
  label{display:block;font-size:12px;font-weight:600;color:#d4d4d8;margin:12px 0 5px}
  input{width:100%;box-sizing:border-box;height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.15);
        background:transparent;color:#fafafa;padding:0 12px;font-size:14px;outline:none}
  input:focus{border-color:#80cd00}
  button{width:100%;height:44px;margin-top:18px;border:0;border-radius:10px;background:#80cd00;color:#0f1a00;
         font-size:14px;font-weight:600;cursor:pointer}
  button:hover{filter:brightness(1.06)}
  .err{color:#ff6568;font-size:12px;text-align:center;margin-top:12px}
  .note{font-size:11px;color:#737373;text-align:center;margin-top:16px}
  a.link{display:block;text-align:center;color:#a1a1aa;font-size:12px;margin-top:14px}
</style>
</head>
<body>
  <div class="card">
    <div class="logo">N</div>
    ${inner}
  </div>
</body>
</html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function loginPage(error = false): Response {
  return pageShell(`
    <h1>Private access</h1>
    <p class="sub">Sign in with your access passphrase — works on every device.</p>
    <form method="POST" action="/__gate/login">
      <label for="passphrase">Access passphrase</label>
      <input id="passphrase" type="password" name="passphrase" autocomplete="current-password" required autofocus />
      <button type="submit">Sign in</button>
      <div class="err" style="display:${error ? "block" : "none"}">Wrong passphrase — try again.</div>
      <p class="note">30-day session per device · up to 5 devices per user</p>
    </form>
    <a class="link" href="/__gate?invite=1">Have an invite code?</a>`);
}

function setupPage(error = ""): Response {
  return pageShell(`
    <h1>Welcome to your Ne0</h1>
    <p class="sub">First-time setup: create the owner identity. Your access passphrase signs you in on every device.</p>
    <form method="POST" action="/__gate/setup">
      <label for="recovery">Recovery key <span style="color:#737373">(from your setup notes)</span></label>
      <input id="recovery" type="password" name="recoveryKey" autocomplete="off" required />
      <label for="name">Your name</label>
      <input id="name" type="text" name="name" required maxlength="40" />
      <label for="p1">Access passphrase <span style="color:#737373">(8+ chars)</span></label>
      <input id="p1" type="password" name="passphrase" autocomplete="new-password" required minlength="8" />
      <label for="p2">Confirm passphrase</label>
      <input id="p2" type="password" name="confirm" autocomplete="new-password" required minlength="8" />
      <button type="submit">Create & sign in</button>
      <div class="err">${error}</div>
      <p class="note">The recovery key always works, even after a passphrase change.</p>
    </form>`, error ? 403 : 403);
}

function invitePage(code: string, error = ""): Response {
  return pageShell(`
    <h1>Join this Ne0</h1>
    <p class="sub">You've been invited as a member. Choose your name and passphrase.</p>
    <form method="POST" action="/__gate/invite-setup">
      <label for="code">Invite code</label>
      <input id="code" type="text" name="code" value="${code.replace(/"/g, "")}" required />
      <label for="name">Your name</label>
      <input id="name" type="text" name="name" required maxlength="40" />
      <label for="p1">Access passphrase <span style="color:#737373">(8+ chars)</span></label>
      <input id="p1" type="password" name="passphrase" autocomplete="new-password" required minlength="8" />
      <label for="p2">Confirm passphrase</label>
      <input id="p2" type="password" name="confirm" autocomplete="new-password" required minlength="8" />
      <button type="submit">Join & sign in</button>
      <div class="err">${error}</div>
      <p class="note">Members get their own private tracker — the bounty module stays owner-only.</p>
    </form>`, error ? 403 : 403);
}

/* ── Middleware + endpoints ─────────────────────────────────────────────── */

async function json(c: Context<AppEnv>, body: unknown, status = 200): Promise<Response> {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function readGateBody(c: Context<AppEnv>): Promise<Record<string, unknown> | null> {
  const contentType = c.req.header("Content-Type") ?? "";
  return contentType.toLowerCase().includes("json")
    ? readJsonObject<Record<string, unknown>>(c.req.raw)
    : readFormObject(c.req.raw);
}

function isSameOriginMutation(c: Context<AppEnv>): boolean {
  const origin = c.req.header("Origin");
  if (origin) {
    try { return new URL(origin).origin === new URL(c.req.url).origin; } catch { return false; }
  }
  return c.req.header("Sec-Fetch-Site") !== "cross-site";
}

export async function gate(c: Context<AppEnv>, next: Next): Promise<Response | undefined> {
  const recoveryKey = c.env.ACCESS_PASSPHRASE;
  if (!recoveryKey) {
    return new Response("Private access is not configured.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const url = new URL(c.req.url);
  const path = url.pathname;
  const method = c.req.method;

  if (path === "/__gate" && method === "GET") {
    const identities = await allIdentities(c.env.DB);
    const inviteParam = url.searchParams.get("invite");
    if (inviteParam !== null || url.searchParams.get("mode") === "invite") {
      return invitePage(inviteParam ?? "");
    }
    if (identities.length === 0) return setupPage();
    return loginPage();
  }

  if (path === "/__gate/state" && method === "GET") {
    const identities = await allIdentities(c.env.DB);
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM gate_sessions").first<{ n: number }>();
    return json(c, { setupRequired: identities.length === 0, devices: n?.n ?? 0 });
  }

  if (path === "/__gate/setup" && method === "POST") {
    if (await rateLimited(c, "setup", 5)) return json(c, { error: "rate_limited" }, 429);
    const identities = await allIdentities(c.env.DB);
    if (identities.length > 0) return json(c, { error: "already_setup" }, 409);
    const body = await readGateBody(c) as { recoveryKey?: unknown; name?: unknown; passphrase?: unknown; confirm?: unknown } | null;
    if (!body) return json(c, { error: "bad_request" }, 400);
    const recovery = typeof body.recoveryKey === "string" ? body.recoveryKey : "";
    const name = (typeof body.name === "string" ? body.name : "").trim();
    const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";

    if (!safeEqual(await sha256Hex(recovery), await sha256Hex(recoveryKey))) {
      return json(c, { error: "bad_recovery_key" }, 403);
    }
    if (name.length < 1 || name.length > 40) return json(c, { error: "bad_name" }, 400);
    if (passphrase.length < 8) return json(c, { error: "passphrase_too_short" }, 400);
    if (passphrase !== confirm) return json(c, { error: "passphrase_mismatch" }, 400);

    const salt = randomHex(16);
    const created = await c.env.DB.prepare(
      "INSERT INTO gate_identity (id, user_id, name, role, pass_hash, salt, created_at) " +
      "SELECT ?, 'owner', ?, 'owner', ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM gate_identity)",
    ).bind(`owner-${randomHex(12)}`, name, await hashPassphrase(passphrase, salt), salt, Date.now()).run();
    if ((created.meta.changes ?? 0) !== 1) return json(c, { error: "already_setup" }, 409);
    const cookie = await createSession(c, "owner");
    return new Response(null, {
      status: 303,
      headers: { Location: "/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
    });
  }

  if (path === "/__gate/invite-setup" && method === "POST") {
    if (await rateLimited(c, "invite-setup", 5)) return json(c, { error: "rate_limited" }, 429);
    const body = await readGateBody(c) as { code?: unknown; name?: unknown; passphrase?: unknown; confirm?: unknown } | null;
    if (!body) return json(c, { error: "bad_request" }, 400);
    const code = (typeof body.code === "string" ? body.code : "").trim();
    const name = (typeof body.name === "string" ? body.name : "").trim();
    const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";

    const invite = await c.env.DB.prepare(
      "SELECT code, expires_at, used_by FROM gate_invites WHERE code = ?",
    ).bind(code).first<{ code: string; expires_at: number; used_by: string | null }>();
    if (!invite) return json(c, { error: "bad_invite" }, 403);
    if (invite.used_by) return json(c, { error: "invite_used" }, 403);
    if (invite.expires_at < Date.now()) return json(c, { error: "invite_expired" }, 403);
    const identities = await allIdentities(c.env.DB);
    if (identities.length >= MAX_MEMBERS + 1) return json(c, { error: "member_limit" }, 403);
    if (name.length < 1 || name.length > 40) return json(c, { error: "bad_name" }, 400);
    if (passphrase.length < 8) return json(c, { error: "passphrase_too_short" }, 400);
    if (passphrase !== confirm) return json(c, { error: "passphrase_mismatch" }, 400);

    const userId = `u-${randomHex(6)}`;
    const salt = randomHex(16);
    const claimed = await c.env.DB.batch([
      c.env.DB.prepare(
        "UPDATE gate_invites SET used_by = ? WHERE code = ? AND used_by IS NULL AND expires_at >= ? " +
        "AND (SELECT COUNT(*) FROM gate_identity) < ?",
      ).bind(userId, code, Date.now(), MAX_MEMBERS + 1),
      c.env.DB.prepare(
        "INSERT INTO gate_identity (id, user_id, name, role, pass_hash, salt, created_at) " +
        "SELECT ?, ?, ?, 'member', ?, ?, ? WHERE EXISTS " +
        "(SELECT 1 FROM gate_invites WHERE code = ? AND used_by = ?) AND (SELECT COUNT(*) FROM gate_identity) < ?",
      ).bind(userId, userId, name, await hashPassphrase(passphrase, salt), salt, Date.now(), code, userId, MAX_MEMBERS + 1),
    ]);
    if ((claimed[0]?.meta.changes ?? 0) !== 1 || (claimed[1]?.meta.changes ?? 0) !== 1) {
      return json(c, { error: "bad_invite_or_member_limit" }, 403);
    }
    const cookie = await createSession(c, userId);
    return new Response(null, {
      status: 303,
      headers: { Location: "/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
    });
  }

  if (path === "/__gate/login" && method === "POST") {
    if (await rateLimited(c, "login", 10)) return json(c, { error: "rate_limited" }, 429);
    const body = await readGateBody(c) as { passphrase?: unknown } | null;
    const passphrase = typeof body?.passphrase === "string" ? body.passphrase : "";

    let matchedUser: string | null = null;
    let legacyUpgrade: { userId: string; oldHash: string; passphrase: string } | null = null;
    for (const identity of await allIdentities(c.env.DB)) {
      const verified = await verifyPassphrase(passphrase, identity.salt, identity.pass_hash);
      if (verified.ok) {
        matchedUser = identity.user_id;
        if (verified.legacy) {
          legacyUpgrade = { userId: identity.user_id, oldHash: identity.pass_hash, passphrase };
        }
        break;
      }
    }
    if (!matchedUser && safeEqual(await sha256Hex(passphrase), await sha256Hex(recoveryKey))) {
      matchedUser = "owner"; // recovery key always signs in as the owner
    }
    if (!matchedUser) {
      if ((c.req.header("Accept") ?? "").includes("text/html")) return loginPage(true);
      return json(c, { error: "bad_passphrase" }, 403);
    }
    const cookie = await createSession(c, matchedUser);
    const response = (c.req.header("Content-Type") ?? "").includes("json")
      ? new Response(JSON.stringify({ ok: true, userId: matchedUser }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Set-Cookie": cookie },
      })
      : new Response(null, {
        status: 303,
        headers: { Location: "/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
      });

    if (legacyUpgrade) {
      const { userId, oldHash, passphrase: verifiedPassphrase } = legacyUpgrade;
      c.executionCtx.waitUntil((async () => {
        const salt = randomHex(16);
        const passHash = await hashPassphrase(verifiedPassphrase, salt);
        await c.env.DB.prepare(
          "UPDATE gate_identity SET pass_hash = ?, salt = ? WHERE user_id = ? AND pass_hash = ?",
        ).bind(passHash, salt, userId, oldHash).run();
      })().catch((error: unknown) => {
        console.error("Legacy passphrase hash upgrade failed", {
          name: error instanceof Error ? error.name : "UnknownError",
        });
      }));
    }

    return response;
  }

  // Everything below requires a valid session.
  const auth = await validSession(c);
  if (!auth) {
    if ((c.req.header("Accept") ?? "").includes("text/html") || method === "GET") {
      const identities = await allIdentities(c.env.DB);
      return identities.length === 0 ? setupPage() : loginPage();
    }
    return json(c, { error: "private_access" }, 401);
  }
  const userId = auth.row.user_id;
  const isOwner = auth.role === "owner";
  c.set("userId", userId);
  c.set("role", auth.role);

  if (["POST", "PUT", "DELETE"].includes(method) && !isSameOriginMutation(c)) {
    return json(c, { error: "cross_origin_request" }, 403);
  }

  // Bounty module is owner-only, server-side too.
  if (!isOwner && path.startsWith("/v1/bounty")) {
    return json(c, { error: "owner_only" }, 403);
  }

  if (path === "/__gate/me" && method === "GET") {
    const identity = await identityByUserId(c.env.DB, userId);
    const sessions = await c.env.DB.prepare(
      "SELECT id, device, created_at, last_seen, expires_at FROM gate_sessions WHERE user_id = ? ORDER BY last_seen DESC",
    ).bind(userId).all<{ id: string; device: string; created_at: number; last_seen: number; expires_at: number }>();
    return json(c, {
      name: identity?.name ?? "Member",
      role: auth.role,
      userId,
      sessions: (sessions.results ?? []).map((s) => ({ ...s, current: s.id === auth.row.id })),
    });
  }

  if (path === "/__gate/logout" && method === "POST") {
    await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(auth.row.id).run();
    return new Response(null, { status: 303, headers: { Location: "/__gate", "Set-Cookie": clearCookieHeader() } });
  }

  if (path === "/__gate/revoke" && method === "POST") {
    const body = await readJsonObject<{ id?: unknown }>(c.req.raw);
    if (!body) return json(c, { error: "bad_request" }, 400);
    if (typeof body.id === "string" && body.id !== auth.row.id) {
      await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ? AND user_id = ?").bind(body.id, userId).run();
    }
    return json(c, { ok: true });
  }

  if (path === "/__gate/change" && method === "POST") {
    if (await rateLimited(c, "change", 5)) return json(c, { error: "rate_limited" }, 429);
    const body = await readJsonObject<{ passphrase?: unknown; confirm?: unknown }>(c.req.raw);
    if (!body) return json(c, { error: "bad_request" }, 400);
    const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";
    if (passphrase.length < 8) return json(c, { error: "passphrase_too_short" }, 400);
    if (passphrase !== confirm) return json(c, { error: "passphrase_mismatch" }, 400);
    const identity = await identityByUserId(c.env.DB, userId);
    if (!identity) return json(c, { error: "no_identity" }, 409);
    const salt = randomHex(16);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE gate_identity SET pass_hash = ?, salt = ? WHERE user_id = ?")
        .bind(await hashPassphrase(passphrase, salt), salt, userId),
      c.env.DB.prepare("DELETE FROM gate_sessions WHERE user_id = ? AND id <> ?").bind(userId, auth.row.id),
      c.env.DB.prepare("DELETE FROM sync_tokens WHERE user_id = ?").bind(userId),
    ]);
    return json(c, { ok: true });
  }

  /* Owner-only member management */
  if (!isOwner) {
    await next();
    return undefined;
  }

  if (path === "/__gate/members" && method === "GET") {
    const identities = await allIdentities(c.env.DB);
    const invites = await c.env.DB.prepare(
      "SELECT code, created_at, expires_at, used_by FROM gate_invites ORDER BY created_at DESC",
    ).all<{ code: string; created_at: number; expires_at: number; used_by: string | null }>();
    return json(c, {
      members: identities.map((i) => ({
        userId: i.user_id, name: i.name, role: i.role,
        joinedAt: i.created_at, isSelf: i.user_id === userId,
      })),
      invites: invites.results ?? [],
    });
  }

  if (path === "/__gate/invites" && method === "POST") {
    if (await rateLimited(c, "invites", 10)) return json(c, { error: "rate_limited" }, 429);
    const identities = await allIdentities(c.env.DB);
    if (identities.length >= MAX_MEMBERS + 1) return json(c, { error: "member_limit" }, 403);
    const code = inviteCode();
    const expires = Date.now() + 24 * 3600 * 1000;
    await c.env.DB.prepare(
      "INSERT INTO gate_invites (code, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)",
    ).bind(code, userId, Date.now(), expires).run();
    return json(c, { code, expiresAt: expires }, 201);
  }

  if (path === "/__gate/invites/remove" && method === "POST") {
    const body = await readJsonObject<{ code?: unknown }>(c.req.raw);
    if (!body) return json(c, { error: "bad_request" }, 400);
    if (typeof body.code === "string") {
      await c.env.DB.prepare("DELETE FROM gate_invites WHERE code = ?").bind(body.code).run();
    }
    return json(c, { ok: true });
  }

  if (path === "/__gate/members/remove" && method === "POST") {
    const body = await readJsonObject<{ userId?: unknown }>(c.req.raw);
    if (!body) return json(c, { error: "bad_request" }, 400);
    const target = typeof body.userId === "string" ? body.userId : "";
    if (!target || target === userId) return json(c, { error: "bad_target" }, 400);
    const targetIdentity = await identityByUserId(c.env.DB, target);
    if (!targetIdentity || targetIdentity.role === "owner") return json(c, { error: "bad_target" }, 400);
    const blobs = await c.env.DB.prepare("SELECT device_id FROM sync_blobs WHERE user_id = ?").bind(target).all<{ device_id: string }>();
    await Promise.all((blobs.results ?? []).flatMap((b) => [
      c.env.BLOBS.delete(`blobs/${target}/${b.device_id}`),
      c.env.BLOBS.delete(`blobs/${b.device_id}`),
    ]));
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM gate_identity WHERE user_id = ?").bind(target),
      c.env.DB.prepare("DELETE FROM gate_sessions WHERE user_id = ?").bind(target),
      c.env.DB.prepare("DELETE FROM sync_tokens WHERE user_id = ?").bind(target),
      c.env.DB.prepare("DELETE FROM sync_keys WHERE user_id = ?").bind(target),
      c.env.DB.prepare("DELETE FROM sync_key_envelopes WHERE user_id = ?").bind(target),
      c.env.DB.prepare("DELETE FROM sync_blobs WHERE user_id = ?").bind(target),
    ]);
    return json(c, { ok: true });
  }

  await next();
  return undefined;
}
