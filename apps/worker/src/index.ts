/**
 * Ne0 Tracker Worker — PWA hosting + minimal BFF (guide §2 architecture).
 *
 * - Static: PWA shell via Workers Static Assets, SPA fallback, §12 headers.
 * - /healthz: deployment probe.
 * - /v1/bounty/proxy/*: stateless, allowlisted, rate-limited passthrough (S28).
 * - /v1/sync/*: E2EE blob sync BFF (§8.3) — server stores ciphertext only.
 */

import { Hono } from "hono";
import type { AppEnv } from "./env.js";
import { securityHeaders } from "./headers.js";
import { bountyProxy } from "./bounty-proxy.js";
import { syncApi } from "./sync.js";
import { practiceApi } from "./practice.js";
import { gate } from "./gate.js";

const app = new Hono<AppEnv>();

// Private-access gate runs before everything — no route is reachable without it.
app.use("*", async (c, next) => {
  const denied = await gate(c, next);
  if (denied) return securityHeaders(denied);
  return undefined;
});

app.get("/healthz", (c) =>
  c.json({
    ok: true,
    service: "ne0-tracker",
    version: "1.7.0",
    time: new Date().toISOString(),
  }),
);

app.route("/v1/bounty/proxy", bountyProxy);
app.route("/v1/sync", syncApi);
app.route("/v1/practice", practiceApi);

app.notFound(async (c) => {
  // Non-API routes fall through to static assets (SPA fallback → index.html).
  const res = await c.env.ASSETS.fetch(c.req.raw);
  return securityHeaders(res);
});

app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  // Immutable hashed assets; index.html revalidates for SW update flow (§9.4).
  const isAsset = /\/assets\//.test(new URL(c.req.url).pathname);
  if (isAsset) {
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "public, max-age=31536000, immutable");
    return out;
  }
  return securityHeaders(res);
});

export default app;
