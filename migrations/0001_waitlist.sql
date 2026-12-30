-- TabView Pro waitlist (Cloudflare D1). Apply with:
--   wrangler d1 migrations apply tabview-waitlist --local   (dev)
--   wrangler d1 migrations apply tabview-waitlist --remote  (after CF's OK)

CREATE TABLE IF NOT EXISTS waitlist (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT,
  consent_email INTEGER NOT NULL DEFAULT 0,
  consent_sms   INTEGER NOT NULL DEFAULT 0,
  consent_text  TEXT NOT NULL,
  source       TEXT NOT NULL DEFAULT 'upgrade',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash    TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_time
  ON rate_limits (ip_hash, created_at);
