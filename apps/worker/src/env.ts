export interface Env {
  /** Static PWA assets (Workers Static Assets, SPA fallback). */
  ASSETS: Fetcher;
  /** D1 — identities, sessions, invites, sync manifest. */
  DB: D1Database;
  /** R2 — encrypted per-device sync snapshots. */
  BLOBS: R2Bucket;
  /** Set via `wrangler secret put SESSION_SECRET` (Phase 5). */
  SESSION_SECRET?: string;
  /** Set via `wrangler secret put ACCESS_PASSPHRASE` — recovery key guarding setup + login. */
  ACCESS_PASSPHRASE?: string;
}

/** Hono context variables set by the gate middleware. */
export interface Vars {
  userId?: string;
  role?: string;
  /** Set by the sync API bearer auth. */
  syncUserId?: string;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
