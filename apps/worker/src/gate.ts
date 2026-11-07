/**
 * Private-access gate — the whole deployment is reachable only by the owner.
 *
 * Mechanism: every request (app shell, static assets, service worker, both
 * APIs) must carry a valid `ne0_gate` cookie: `${expiryMs}.${base64url(
 * HMAC-SHA256(expiryMs, key))}` where key = SHA-256(ACCESS_PASSPHRASE).
 * The cookie is issued by POST /__gate with the passphrase and lives 30 days.
 * Requests without it get the gate page (403). Nothing about the app leaks —
 * not the shell, not the manifest, not the APIs.
 *
 * Set the passphrase with:  wrangler secret put ACCESS_PASSPHRASE
 * No secret set (local dev) → gate is disabled.
 */

import type { Context, Next } from "hono";
import type { Env } from "./env.js";

const COOKIE_NAME = "ne0_gate";
const THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;
const MAX_AGE_S = 30 * 24 * 3600;

const te = new TextEncoder();

async function hmacKey(passphrase: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", te.encode(`ne0-gate:${passphrase}`));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Constant-time comparison over equal-length hex-ish strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(expiry: number, key: CryptoKey): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(String(expiry)));
  return b64url(new Uint8Array(sig));
}

function gateCookie(passphrase: string): Promise<string> {
  return (async () => {
    const key = await hmacKey(passphrase);
    const expiry = Date.now() + THIRTY_DAYS_MS;
    return `${expiry}.${await sign(expiry, key)}`;
  })();
}

async function validCookie(cookieValue: string | undefined, passphrase: string): Promise<boolean> {
  if (!cookieValue) return false;
  const dot = cookieValue.indexOf(".");
  if (dot <= 0) return false;
  const expiry = Number(cookieValue.slice(0, dot));
  const sig = cookieValue.slice(dot + 1);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return false;
  const key = await hmacKey(passphrase);
  return safeEqual(sig, await sign(expiry, key));
}

/** Matches ne0_gate=... among other cookies. */
function extractCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === COOKIE_NAME) return rest.join("=");
  }
  return undefined;
}

function gatePage(target: string, error = false): Response {
  const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, nofollow" />
<title>Private access · Ne0</title>
<style>
  body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0a0a0a;color:#fafafa;
       font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
  .card{width:min(92vw,380px);border:1px solid rgba(255,255,255,.1);border-radius:16px;background:#171717;padding:32px}
  .logo{width:48px;height:48px;border-radius:12px;background:#80cd00;color:#0f1a00;display:grid;place-items:center;
        font-family:ui-monospace,monospace;font-size:22px;font-weight:700;margin:0 auto}
  h1{font-size:18px;text-align:center;margin:18px 0 4px}
  p{font-size:13px;color:#a1a1aa;text-align:center;margin:0 0 20px}
  input{width:100%;box-sizing:border-box;height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.15);
        background:transparent;color:#fafafa;padding:0 12px;font-size:14px;outline:none}
  input:focus{border-color:#80cd00}
  button{width:100%;height:44px;margin-top:12px;border:0;border-radius:10px;background:#80cd00;color:#0f1a00;
         font-size:14px;font-weight:600;cursor:pointer}
  .err{display:${error ? "block" : "none"};color:#ff6568;font-size:12px;text-align:center;margin-top:12px}
  .note{font-size:11px;color:#737373;text-align:center;margin-top:18px}
</style>
</head>
<body>
  <form class="card" method="POST" action="/__gate">
    <div class="logo">N</div>
    <h1>Private access</h1>
    <p>This tracker is limited to its owner. Enter your access passphrase to continue.</p>
    <input type="password" name="passphrase" placeholder="Access passphrase" autocomplete="current-password" required autofocus />
    <button type="submit">Unlock</button>
    <div class="err">Wrong passphrase — try again.</div>
    <p class="note">offline · local data only · 30-day session</p>
    <input type="hidden" name="next" value="${target.replace(/"/g, "")}" />
  </form>
</body>
</html>`;
  return new Response(html, {
    status: error ? 403 : 403,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export async function gate(c: Context<{ Bindings: Env }>, next: Next): Promise<Response | undefined> {
  const passphrase = c.env.ACCESS_PASSPHRASE;
  // No passphrase configured → gate disabled (local dev / opt-out).
  if (!passphrase) {
    await next();
    return undefined;
  }

  const path = new URL(c.req.url).pathname;

  // Issue a cookie on successful POST.
  if (path === "/__gate" && c.req.method === "POST") {
    const form = await c.req.parseBody();
    const attempt = typeof form.passphrase === "string" ? form.passphrase : "";
    const next_ = typeof form.next === "string" && form.next.startsWith("/") ? form.next : "/";
    if (attempt && safeEqual(attempt.padEnd(256).slice(0, 256), passphrase.padEnd(256).slice(0, 256))) {
      const cookie = await gateCookie(passphrase);
      return new Response(null, {
        status: 303,
        headers: {
          Location: next_,
          "Set-Cookie": `${COOKIE_NAME}=${cookie}; Max-Age=${MAX_AGE_S}; Path=/; HttpOnly; Secure; SameSite=Lax`,
          "Cache-Control": "no-store",
        },
      });
    }
    return gatePage(next_, true);
  }

  // Already unlocked?
  if (await validCookie(extractCookie(c.req.header("Cookie")), passphrase)) {
    await next();
    return undefined;
  }
  // Browsers get the gate page; API clients get a bare 401.
  if ((c.req.header("Accept") ?? "").includes("text/html") || c.req.method === "GET") {
    return gatePage(path);
  }
  return new Response(JSON.stringify({ error: "private_access" }), {
    status: 401,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
