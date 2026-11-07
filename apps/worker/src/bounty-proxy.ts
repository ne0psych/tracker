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

export const bountyProxy = new Hono<AppEnv>();

async function rateLimited(env: Env, ip: string, platform: string): Promise<boolean> {
  const key = `rl:${platform}:${ip}:${Math.floor(Date.now() / 3_600_000)}`;
  const current = Number((await env.RATE_LIMIT.get(key)) ?? "0");
  if (current >= HOURLY_LIMIT) return true;
  // KV is eventually consistent — fine for a single-user personal deployment.
  await env.RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 3600 });
  return false;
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
  const body = await c.req.arrayBuffer();
  if (body.byteLength > 0) {
    headers["Content-Type"] = c.req.header("Content-Type") ?? "application/json";
  }

  try {
    // Forward the client's method — H1 reports is GET, others vary.
    const upstream = await fetch(target, {
      method: c.req.method,
      headers,
      body: body.byteLength > 0 ? body : undefined,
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
