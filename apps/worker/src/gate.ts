/**
 * Private access & identity — accounts for a single owner, sessions for their
 * devices (guide §8 posture, single-user deployment).
 *
 * Identity: one row in D1 `gate_identity` (name + salted passphrase hash),
 * created by the first-run SETUP flow which requires the recovery key
 * (ACCESS_PASSPHRASE secret). The recovery key always remains valid for login.
 *
 * Sessions: up to MAX_SESSIONS device sessions in `gate_sessions`
 * (oldest evicted when the limit is exceeded). Cookie `ne0_session` =
 * `<id>.<secret>`; only sha256(secret) is stored. Sliding expiry: sessions
 * within 7 days of expiring roll forward 30 days on use.
 *
 * Endpoints (all under /__gate):
 *   GET  /__gate            → setup or login page (HTML, noindex)
 *   GET  /__gate/state      → { setupRequired, devices } (public)
 *   POST /__gate/setup      → { recoveryKey, name, passphrase } → identity + session
 *   POST /__gate/login      → { passphrase } (or form) → session
 *   POST /__gate/logout     → (auth) destroy current session
 *   GET  /__gate/me         → (auth) { name, sessions[] }
 *   POST /__gate/revoke     → (auth) { id } destroy another session
 *   POST /__gate/change     → (auth) { passphrase } change access passphrase
 *
 * No passphrase/secret configured → gate disabled (local dev).
 */

import type { Context, Next } from "hono";
import type { Env } from "./env.js";

const COOKIE_NAME = "ne0_session";
const THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;
const MAX_AGE_S = 30 * 24 * 3600;
const ROLL_THRESHOLD_MS = 7 * 24 * 3600 * 1000;
export const MAX_SESSIONS = 5;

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

/** Constant-time comparison for equal-length hex strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPassphrase(passphrase: string, salt: string): Promise<string> {
  // 2 iterations keyed with the salt — enough for a personal deployment's
  // rate-limited endpoint; the passphrase never leaves the worker.
  const a = await sha256Hex(`ne0:${salt}:${passphrase}`);
  return sha256Hex(`${a}:${salt}`);
}

function randomHex(n: number): string {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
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

interface IdentityRow { id: string; name: string; pass_hash: string; salt: string; created_at: number }
interface SessionRow { id: string; token_hash: string; device: string; created_at: number; last_seen: number; expires_at: number }

async function getIdentity(db: D1Database): Promise<IdentityRow | null> {
  return (await db.prepare("SELECT id, name, pass_hash, salt, created_at FROM gate_identity WHERE id = 'singleton'").first()) as IdentityRow | null;
}

async function rateLimited(c: Context<{ Bindings: Env }>, bucket: string, limit: number): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const key = `srl:${bucket}:${ip}:${Math.floor(Date.now() / 3_600_000)}`;
  const current = Number((await c.env.RATE_LIMIT.get(key)) ?? "0");
  if (current >= limit) return true;
  await c.env.RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 3600 });
  return false;
}

/** Validates the session cookie; returns the session row (rolled) or null. */
async function validSession(c: Context<{ Bindings: Env }>): Promise<SessionRow | null> {
  const cookie = extractCookie(c.req.header("Cookie"));
  if (!cookie) return null;
  const row = (await c.env.DB.prepare(
    "SELECT id, token_hash, device, created_at, last_seen, expires_at FROM gate_sessions WHERE id = ?",
  ).bind(cookie.id).first()) as SessionRow | null;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(cookie.id).run();
    return null;
  }
  if (!safeEqual(row.token_hash, await sha256Hex(cookie.secret))) return null;

  // Sliding expiry.
  if (row.expires_at - Date.now() < ROLL_THRESHOLD_MS) {
    const newExpiry = Date.now() + THIRTY_DAYS_MS;
    await c.env.DB.prepare("UPDATE gate_sessions SET expires_at = ? WHERE id = ?").bind(newExpiry, cookie.id).run();
    row.expires_at = newExpiry;
    c.header("Set-Cookie", cookieHeader(cookie.id, cookie.secret));
  }
  await c.env.DB.prepare("UPDATE gate_sessions SET last_seen = ? WHERE id = ?").bind(Date.now(), cookie.id).run();
  return row;
}

async function createSession(c: Context<{ Bindings: Env }>): Promise<string> {
  const id = randomHex(12);
  const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const device = (c.req.header("User-Agent") ?? "Unknown device").slice(0, 80);
  const now = Date.now();
  // Enforce the device limit — evict the least-recently-seen sessions.
  const sessions = await c.env.DB.prepare(
    "SELECT id FROM gate_sessions ORDER BY last_seen ASC",
  ).all<{ id: string }>();
  const overflow = (sessions.results?.length ?? 0) + 1 - MAX_SESSIONS;
  if (overflow > 0) {
    const victims = (sessions.results ?? []).slice(0, overflow);
    for (const v of victims) {
      await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(v.id).run();
    }
  }
  await c.env.DB.prepare(
    "INSERT INTO gate_sessions (id, token_hash, device, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(id, await sha256Hex(secret), device, now, now, now + THIRTY_DAYS_MS).run();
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
  .err{display:none;color:#ff6568;font-size:12px;text-align:center;margin-top:12px}
  .note{font-size:11px;color:#737373;text-align:center;margin-top:16px}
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
      <p class="note">30-day session per device · up to 5 devices</p>
    </form>`);
}

function setupPage(error = "", prefillName = ""): Response {
  return pageShell(`
    <h1>Welcome to your Ne0</h1>
    <p class="sub">First-time setup: create your identity. Your access passphrase signs you in on every device.</p>
    <form method="POST" action="/__gate/setup">
      <label for="recovery">Recovery key <span style="color:#737373">(from your setup notes)</span></label>
      <input id="recovery" type="password" name="recoveryKey" autocomplete="off" required />
      <label for="name">Your name</label>
      <input id="name" type="text" name="name" value="${prefillName.replace(/"/g, "")}" required maxlength="40" />
      <label for="p1">Access passphrase <span style="color:#737373">(8+ chars)</span></label>
      <input id="p1" type="password" name="passphrase" autocomplete="new-password" required minlength="8" />
      <label for="p2">Confirm passphrase</label>
      <input id="p2" type="password" name="confirm" autocomplete="new-password" required minlength="8" />
      <button type="submit">Create & sign in</button>
      <div class="err" style="display:${error ? "block" : "none"}">${error}</div>
      <p class="note">The recovery key always works, even after a passphrase change.</p>
    </form>`, error ? 403 : 403);
}

/* ── Middleware + endpoints ─────────────────────────────────────────────── */

async function json(c: Context<{ Bindings: Env }>, body: unknown, status = 200): Promise<Response> {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function gate(c: Context<{ Bindings: Env }>, next: Next): Promise<Response | undefined> {
  const recoveryKey = c.env.ACCESS_PASSPHRASE;
  if (!recoveryKey) {
    await next();
    return undefined;
  }

  const url = new URL(c.req.url);
  const path = url.pathname;
  const method = c.req.method;

  // Public: gate pages + state + auth POSTs.
  if (path === "/__gate" && method === "GET") {
    const identity = await getIdentity(c.env.DB);
    return identity ? loginPage() : setupPage();
  }

  if (path === "/__gate/state" && method === "GET") {
    const identity = await getIdentity(c.env.DB);
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM gate_sessions").first<{ n: number }>();
    return json(c, { setupRequired: identity === null, devices: n?.n ?? 0 });
  }

  if (path === "/__gate/setup" && method === "POST") {
    if (await rateLimited(c, "setup", 5)) return json(c, { error: "rate_limited" }, 429);
    const identity = await getIdentity(c.env.DB);
    if (identity) return json(c, { error: "already_setup" }, 409);
    let body: { recoveryKey?: string; name?: string; passphrase?: string; confirm?: string };
    try {
      body = method === "POST" && (c.req.header("Content-Type") ?? "").includes("json")
        ? await c.req.json()
        : (await c.req.parseBody()) as never;
    } catch {
      return json(c, { error: "bad_request" }, 400);
    }
    const recovery = typeof body.recoveryKey === "string" ? body.recoveryKey : "";
    const name = (typeof body.name === "string" ? body.name : "").trim();
    const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";

    if (!safeEqual((await sha256Hex(recovery)).padEnd(64), (await sha256Hex(recoveryKey)).padEnd(64))) {
      return json(c, { error: "bad_recovery_key" }, 403);
    }
    if (name.length < 1 || name.length > 40) return json(c, { error: "bad_name" }, 400);
    if (passphrase.length < 8) return json(c, { error: "passphrase_too_short" }, 400);
    if (passphrase !== confirm) return json(c, { error: "passphrase_mismatch" }, 400);

    const salt = randomHex(16);
    await c.env.DB.prepare(
      "INSERT INTO gate_identity (id, name, pass_hash, salt, created_at) VALUES ('singleton', ?, ?, ?, ?)",
    ).bind(name, await hashPassphrase(passphrase, salt), salt, Date.now()).run();
    const cookie = await createSession(c);
    return new Response(null, {
      status: 303,
      headers: { Location: "/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
    });
  }

  if (path === "/__gate/login" && method === "POST") {
    if (await rateLimited(c, "login", 10)) return json(c, { error: "rate_limited" }, 429);
    const identity = await getIdentity(c.env.DB);
    let passphrase = "";
    try {
      if ((c.req.header("Content-Type") ?? "").includes("json")) {
        const body = await c.req.json() as { passphrase?: string };
        passphrase = body.passphrase ?? "";
      } else {
        const form = await c.req.parseBody();
        passphrase = typeof form.passphrase === "string" ? form.passphrase : "";
      }
    } catch { /* empty body */ }

    let ok = false;
    if (identity) {
      ok = safeEqual(await hashPassphrase(passphrase, identity.salt).catch(() => ""), identity.pass_hash);
    }
    // The recovery key always signs in.
    if (!ok) {
      ok = safeEqual((await sha256Hex(passphrase)).padEnd(64), (await sha256Hex(recoveryKey)).padEnd(64));
    }
    if (!ok) {
      if ((c.req.header("Accept") ?? "").includes("text/html")) return loginPage(true);
      return json(c, { error: "bad_passphrase" }, 403);
    }
    const cookie = await createSession(c);
    if ((c.req.header("Content-Type") ?? "").includes("json")) {
      const body = JSON.stringify({ ok: true });
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Set-Cookie": cookie,
        },
      });
    }
    return new Response(null, {
      status: 303,
      headers: { Location: "/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
    });
  }

  // Everything below requires a valid session (the app itself included).
  const session = await validSession(c);
  if (!session) {
    if ((c.req.header("Accept") ?? "").includes("text/html") || method === "GET") {
      const identity = await getIdentity(c.env.DB);
      return identity ? loginPage() : setupPage();
    }
    return json(c, { error: "private_access" }, 401);
  }

  if (path === "/__gate/me" && method === "GET") {
    const identity = await getIdentity(c.env.DB);
    const sessions = await c.env.DB.prepare(
      "SELECT id, device, created_at, last_seen, expires_at FROM gate_sessions ORDER BY last_seen DESC",
    ).all<{ id: string; device: string; created_at: number; last_seen: number; expires_at: number }>();
    return json(c, {
      name: identity?.name ?? "Owner",
      sessions: (sessions.results ?? []).map((s) => ({ ...s, current: s.id === session.id })),
    });
  }

  if (path === "/__gate/logout" && method === "POST") {
    await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(session.id).run();
    const res = new Response(null, { status: 303, headers: { Location: "/__gate", "Set-Cookie": clearCookieHeader() } });
    return res;
  }

  if (path === "/__gate/revoke" && method === "POST") {
    const body = await c.req.json() as { id?: string };
    if (typeof body.id === "string" && body.id !== session.id) {
      await c.env.DB.prepare("DELETE FROM gate_sessions WHERE id = ?").bind(body.id).run();
    }
    return json(c, { ok: true });
  }

  if (path === "/__gate/change" && method === "POST") {
    if (await rateLimited(c, "change", 5)) return json(c, { error: "rate_limited" }, 429);
    const body = await c.req.json() as { passphrase?: string; confirm?: string };
    const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";
    if (passphrase.length < 8) return json(c, { error: "passphrase_too_short" }, 400);
    if (passphrase !== confirm) return json(c, { error: "passphrase_mismatch" }, 400);
    const identity = await getIdentity(c.env.DB);
    if (!identity) return json(c, { error: "no_identity" }, 409);
    await c.env.DB.prepare("UPDATE gate_identity SET pass_hash = ? WHERE id = 'singleton'")
      .bind(await hashPassphrase(passphrase, identity.salt)).run();
    return json(c, { ok: true });
  }

  await next();
  return undefined;
}
