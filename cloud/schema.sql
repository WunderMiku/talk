-- Cloudflare D1 (SQLite) schema for talk-cloud.
-- Designed for the Workers Free tier (5M rows read/day, 100k rows written/day, 5 GB storage, 2 MB max row).
-- Every query hits a primary key or composite index — zero full table scans.

CREATE TABLE IF NOT EXISTS spaces (
  uid TEXT PRIMARY KEY,
  rev INTEGER NOT NULL DEFAULT 0,
  etag TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  device_name TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sync_chunks (
  uid TEXT NOT NULL,
  chunk_id TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (uid, chunk_id)
);

CREATE TABLE IF NOT EXISTS delta_words (
  uid TEXT NOT NULL,
  word_key TEXT NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  PRIMARY KEY (uid, word_key)
);

CREATE INDEX IF NOT EXISTS idx_delta_words_uid_rev ON delta_words (uid, rev);

CREATE TABLE IF NOT EXISTS vault_profiles (
  uid TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  base_url TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  encrypted_api_key TEXT NOT NULL,
  key_mask TEXT NOT NULL,
  enable_thinking INTEGER NOT NULL DEFAULT 0,
  thinking_budget INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uid, id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_uid ON auth_sessions (uid);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  encrypted_refresh_token TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
