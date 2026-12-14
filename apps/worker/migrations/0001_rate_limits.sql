CREATE TABLE IF NOT EXISTS gate_identity (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gate_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  device TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gate_sessions_user_seen ON gate_sessions (user_id, last_seen);
CREATE INDEX IF NOT EXISTS gate_sessions_expiry ON gate_sessions (expires_at);

CREATE TABLE IF NOT EXISTS gate_invites (
  code TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_by TEXT
);

CREATE TABLE IF NOT EXISTS sync_tokens (
  token_hash TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sync_tokens_user ON sync_tokens (user_id);

CREATE TABLE IF NOT EXISTS sync_keys (
  user_id TEXT PRIMARY KEY,
  key_hex TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_blobs (
  device_id TEXT PRIMARY KEY,
  updated_at INTEGER NOT NULL,
  size INTEGER NOT NULL CHECK (size >= 0),
  user_id TEXT
);
CREATE INDEX IF NOT EXISTS sync_blobs_user_updated ON sync_blobs (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL CHECK (count >= 0),
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS rate_limits_expires_at ON rate_limits (expires_at);

CREATE TABLE IF NOT EXISTS sync_key_envelopes (
  user_id TEXT PRIMARY KEY,
  salt_b64 TEXT NOT NULL,
  kdf_json TEXT NOT NULL,
  wrapped_iv TEXT NOT NULL,
  wrapped_ct TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
