import type { D1Database } from "@cloudflare/workers-types";

/** Atomic fixed-window counter shared by all Worker endpoints. */
export async function consumeRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  now = Date.now(),
): Promise<boolean> {
  const window = Math.floor(now / 3_600_000);
  const bucket = `${key}:${window}`;
  const expiresAt = (window + 1) * 3_600_000 + 60_000;
  const result = await db.prepare(
    "INSERT INTO rate_limits (bucket_key, count, expires_at) VALUES (?, 1, ?) " +
    "ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1, expires_at = excluded.expires_at " +
    "RETURNING count",
  ).bind(bucket, expiresAt).first<{ count: number }>();
  if (!result) throw new Error("Rate limit counter could not be updated.");

  // Expired buckets are bounded by deleting them during normal traffic.
  await db.prepare("DELETE FROM rate_limits WHERE expires_at < ?").bind(now).run();
  return result.count > limit;
}
