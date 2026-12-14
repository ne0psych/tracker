/**
 * Ne0 Tracker Worker — PWA hosting + minimal BFF (guide §2 architecture).
 *
 * - Static: PWA shell via Workers Static Assets, SPA fallback, §12 headers.
 * - /healthz: deployment probe.
 * - /v1/bounty/proxy/*: stateless, allowlisted, rate-limited passthrough (S28).
 * - /v1/sync/*: encrypted snapshot sync BFF (§8.3).
 */

import { Hono } from "hono";
import type { AppEnv } from "./env.js";
import { securityHeaders } from "./headers.js";
import { bountyProxy } from "./bounty-proxy.js";
import { syncApi } from "./sync.js";
import { practiceApi } from "./practice.js";
import { gate } from "./gate.js";

const app = new Hono<AppEnv>();

app.onError((error, c) => {
  console.error("Unhandled Worker request error", {
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    name: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message : "Unknown error",
  });
  return securityHeaders(c.json({ error: "internal_error" }, 500));
});

// Private-access gate runs before everything — no route is reachable without it.
app.use("*", async (c, next) => {
  const denied = await gate(c, next);
  return securityHeaders(denied ?? c.res);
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
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-store, must-revalidate");
  return securityHeaders(out);
});

app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const pathname = new URL(c.req.url).pathname;
  const isHashedAsset = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\./.test(pathname);
  const out = new Response(res.body, res);
  if (isHashedAsset) {
    // Content-addressed files can stay cached because each release gets a new URL.
    out.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else {
    // Always revalidate the app shell and service-worker entry points so an
    // installed PWA can discover releases instead of pinning an old UI.
    out.headers.set("Cache-Control", "no-store, must-revalidate");
  }
  return securityHeaders(out);
});

export default app;
