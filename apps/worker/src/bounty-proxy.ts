/**
 * Bounty proxy passthrough (guide §7.7 / S28) — the app's single deliberate
 * network exception, server side.
 *
 * Contract:
 *  - Stateless. The client decrypts the platform token from its local vault
 *    and sends it as the Authorization header; the proxy forwards it and
 *    stores/logs nothing (§12: header-only, no query strings).
 *  - Allowlisted platform origins only. No arbitrary URL forwarding.
 *  - Rate limited per IP per platform (KV counter, hourly window).
 */

import { Hono } from "hono";
import type { AppEnv, Env } from "./env.js";
import { consumeRateLimit } from "./rate-limit.js";
import { readBodyLimited } from "./request.js";

interface PlatformDef {
  /** Upstream API origin. */
  origin: string;
  /** Extra headers the platform requires (e.g. User-Agent policy). */
  extraHeaders?: Record<string, string>;
}

const PLATFORMS: Record<string, PlatformDef> = {
  hackerone: { origin: "https://api.hackerone.com" },
  bugcrowd: { origin: "https://api.bugcrowd.com" },
  yeswehack: { origin: "https://api.yeswehack.com" },
  intigriti: { origin: "https://api.intigriti.com" },
  ghsa: { origin: "https://api.github.com" },
  // buck4bug: token + configurable base URL — adapter stub, not allowlisted yet.
};

const HOURLY_LIMIT = 60;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

export const bountyProxy = new Hono<AppEnv>();

async function rateLimited(env: Env, ip: string, platform: string): Promise<boolean> {
  return consumeRateLimit(env.DB, `bounty:${platform}:${ip}`, HOURLY_LIMIT);
}

bountyProxy.all("/:platform/*", async (c) => {
  const platform = c.req.param("platform");
  const def = PLATFORMS[platform];
  if (!def) {
    return c.json({ error: "unknown_platform" }, 400);
  }
  const auth = c.req.header("Authorization");
  if (!auth) {
    // Tokens live in the client vault; the proxy never stores them.
    return c.json({ error: "missing_authorization" }, 401);
  }
  if (auth.length > 8192 || /[\r\n]/.test(auth)) return c.json({ error: "invalid_authorization" }, 400);
  const ip =
    c.req.header("CF-Connecting-IP") ??
    c.req.header("X-Forwarded-For") ??
    "unknown";
  if (await rateLimited(c.env, ip, platform)) {
    return c.json({ error: "rate_limited" }, 429);
  }

  const upstreamPath = new URL(c.req.url).pathname.replace(/^\/v1\/bounty\/proxy\/[^/]+/, "");
  const target = `${def.origin}${upstreamPath}${new URL(c.req.url).search}`;

  const headers: Record<string, string> = {
    Authorization: auth,
    Accept: "application/json",
    "User-Agent": "ne0-tracker-pwa",
    ...def.extraHeaders,
  };
  const body = await readBodyLimited(c.req.raw, MAX_BODY_BYTES);
  if (!body) return c.json({ error: "bad_size" }, 413);
  if (body.byteLength > 0) {
    headers["Content-Type"] = c.req.header("Content-Type") ?? "application/json";
  }

  try {
    // Forward the client's method — H1 reports is GET, others vary.
    const upstream = await fetch(target, {
      method: c.req.method,
      headers,
      body: body.byteLength > 0 ? body : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    // Forward status + payload; strip any upstream set-cookie/credential echo.
    const res = new Response(upstream.body, upstream);
    res.headers.delete("set-cookie");
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    return c.json({ error: "upstream_unreachable" }, 502);
  }
});

bountyProxy.all("*", (c) => c.json({ error: "method_not_allowed" }, 405));
