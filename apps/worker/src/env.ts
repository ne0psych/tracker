export interface Env {
  /** Static PWA assets (Workers Static Assets, SPA fallback). */
  ASSETS: Fetcher;
  /** D1 — sync identity + sync index (Phase 5). */
  DB: D1Database;
  /** KV — general cache. */
  CACHE: KVNamespace;
  /** KV — rate limiting counters. */
  RATE_LIMIT: KVNamespace;
  /** R2 — E2EE sync blobs (Phase 5). Server never sees plaintext. */
  BLOBS: R2Bucket;
  /** Set via `wrangler secret put SESSION_SECRET` (Phase 5). */
  SESSION_SECRET?: string;
  /** Set via `wrangler secret put ACCESS_PASSPHRASE` — enables the private-access gate. */
  ACCESS_PASSPHRASE?: string;
}
