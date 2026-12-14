/**
 * Practice platform stat fetchers — server-side (no CORS limits), public
 * profile data only. Nothing is stored server-side; the client keeps the
 * snapshots in its own IndexedDB and includes them in encrypted account sync.
 *
 *   POST /v1/practice/leetcode   { handle }            → public GraphQL (no auth)
 *   POST /v1/practice/hackerrank { handle }            → unofficial scorecards (best effort)
 *   POST /v1/practice/tryhackme  { handle }            → public profile endpoints (best effort)
 *   POST /v1/practice/hackthebox { userId, token }     → HTB API v4 (owner-only, token per-request)
 *
 * All endpoints require a valid session (gate middleware). HackTheBox is
 * owner-only. Rate limited per IP. Tokens are forwarded per-request and
 * never stored or logged.
 */

import { Hono, type Context } from "hono";
import type { AppEnv } from "./env.js";
import { consumeRateLimit } from "./rate-limit.js";
import { readJsonObject } from "./request.js";

export const practiceApi = new Hono<AppEnv>();

async function rateLimited(c: Context<AppEnv>, bucket: string, limit: number): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  return consumeRateLimit(c.env.DB, `practice:${bucket}:${ip}`, limit);
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 12_000): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`non-JSON response (${res.status})`);
  }
}

/* LeetCode — public GraphQL for public profiles */
practiceApi.post("/leetcode", async (c) => {
  if (await rateLimited(c, "leetcode", 20)) return c.json({ error: "rate_limited" }, 429);
  const body = await readJsonObject<{ handle?: unknown }>(c.req.raw);
  const handle = typeof body?.handle === "string" ? body.handle.trim() : "";
  if (!body) return c.json({ error: "bad_request" }, 400);
  if (!handle || handle.length > 128) return c.json({ error: "invalid_handle" }, 400);
  try {
    const query = `query userPublicProfile($username: String!) {
      matchedUser(username: $username) {
        username
        profile { ranking }
        submitStats: submitStatsGlobal { acSubmissionNum { difficulty count } }
      }
      allQuestionsCount { difficulty count }
    }`;
    const data = await fetchJson("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json", Referer: "https://leetcode.com" },
      body: JSON.stringify({ query, variables: { username: handle } }),
    }) as {
      data?: {
        matchedUser?: {
          username: string;
          profile?: { ranking?: number };
          submitStats?: { acSubmissionNum?: { difficulty: string; count: number }[] };
        } | null;
        allQuestionsCount?: { difficulty: string; count: number }[];
      };
    };
    const mu = data.data?.matchedUser;
    if (!mu) return c.json({ error: "profile_not_found" }, 404);
    const ac = mu.submitStats?.acSubmissionNum ?? [];
    const byDifficulty = (d: string) => ac.find((x) => x.difficulty.toLowerCase() === d.toLowerCase())?.count ?? 0;
    return c.json({
      platform: "leetcode",
      handle: mu.username,
      stats: {
        solved: byDifficulty("All"),
        easy: byDifficulty("Easy"),
        medium: byDifficulty("Medium"),
        hard: byDifficulty("Hard"),
        ranking: mu.profile?.ranking ?? null,
        total: data.data?.allQuestionsCount?.find((x) => x.difficulty.toLowerCase() === "all")?.count ?? null,
      },
      fetchedAt: Date.now(),
    });
  } catch (e) {
    return c.json({ error: "fetch_failed", message: e instanceof Error ? e.message : "unknown" }, 502);
  }
});

/* TryHackMe — public profile endpoints (unofficial, best effort) */
practiceApi.post("/tryhackme", async (c) => {
  if (await rateLimited(c, "tryhackme", 20)) return c.json({ error: "rate_limited" }, 429);
  const body = await readJsonObject<{ handle?: unknown }>(c.req.raw);
  const handle = typeof body?.handle === "string" ? body.handle.trim() : "";
  if (!body) return c.json({ error: "bad_request" }, 400);
  if (!handle || handle.length > 128) return c.json({ error: "invalid_handle" }, 400);
  const attempts = [
    `https://tryhackme.com/api/user/${encodeURIComponent(handle)}/stats`,
    `https://tryhackme.com/api/user/${encodeURIComponent(handle)}`,
  ];
  for (const url of attempts) {
    try {
      const data = await fetchJson(url, { headers: { Accept: "application/json" } }) as Record<string, unknown>;
      if (data && typeof data === "object" && Object.keys(data).length > 0) {
        return c.json({ platform: "tryhackme", handle, stats: data, fetchedAt: Date.now() });
      }
    } catch { /* try next */ }
  }
  return c.json({ error: "unavailable", message: "TryHackMe exposes no reliable public stats endpoint — log rooms manually." }, 502);
});

/* HackerRank — unofficial scorecards (best effort) */
practiceApi.post("/hackerrank", async (c) => {
  if (await rateLimited(c, "hackerrank", 20)) return c.json({ error: "rate_limited" }, 429);
  const body = await readJsonObject<{ handle?: unknown }>(c.req.raw);
  const handle = typeof body?.handle === "string" ? body.handle.trim() : "";
  if (!body) return c.json({ error: "bad_request" }, 400);
  if (!handle || handle.length > 128) return c.json({ error: "invalid_handle" }, 400);
  try {
    const data = await fetchJson(`https://www.hackerrank.com/rest/hackers/${encodeURIComponent(handle)}/scorecards`, {
      headers: { Accept: "application/json" },
    }) as { models?: { name?: string; score?: number }[] } | { error?: string };
    if (!data || (data as { error?: string }).error) {
      return c.json({ error: "unavailable", message: "HackerRank scorecards unavailable for this handle — log manually." }, 502);
    }
    const models = (data as { models?: { name?: string; score?: number }[] }).models ?? [];
    return c.json({
      platform: "hackerrank",
      handle,
      stats: { badges: models.map((m) => ({ name: m.name ?? "unknown", score: m.score ?? 0 })) },
      fetchedAt: Date.now(),
    });
  } catch (e) {
    return c.json({ error: "unavailable", message: e instanceof Error ? e.message : "fetch failed" }, 502);
  }
});

/* HackTheBox — official API v4, needs the user's own API token. Owner-only. */
practiceApi.post("/hackthebox", async (c) => {
  if (c.get("role") !== "owner") return c.json({ error: "owner_only" }, 403);
  if (await rateLimited(c, "hackthebox", 20)) return c.json({ error: "rate_limited" }, 429);
  const body = await readJsonObject<{ userId?: unknown; token?: unknown }>(c.req.raw);
  const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!body) return c.json({ error: "bad_request" }, 400);
  if (!/^\d{1,12}$/.test(userId) || !token || token.length > 4096 || /[\r\n]/.test(token)) {
    return c.json({ error: "invalid_credentials" }, 400);
  }
  try {
    const data = await fetchJson(`https://www.hackthebox.com/api/v4/profile/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "ne0-tracker-pwa" },
    }) as { data?: Record<string, unknown> };
    const d = data.data ?? {};
    return c.json({
      platform: "hackthebox",
      handle: String(d.name ?? userId),
      stats: {
        rank: d.rank_ordinal ?? d.rank ?? null,
        points: d.points ?? null,
        userOwns: d.user_owns ?? null,
        machineOwns: d.machine_owns ?? null,
        challengesSolved: d.challenges_solved ?? null,
        countryName: d.country_name ?? null,
      },
      fetchedAt: Date.now(),
    });
  } catch (e) {
    return c.json({ error: "fetch_failed", message: e instanceof Error ? e.message : "unknown" }, 502);
  }
});

practiceApi.all("*", (c) => c.json({ error: "not_found" }, 404));
