CREATE TABLE IF NOT EXISTS monthly_usage (
  month TEXT PRIMARY KEY,
  bytes_served INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  tripped INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS release_state (
  id TEXT PRIMARY KEY,
  tag TEXT NOT NULL,
  version TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  published_at TEXT NOT NULL,
  channel TEXT NOT NULL,
  checksums_text TEXT NOT NULL DEFAULT '',
  synced_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  sync_in_progress_until TEXT
);
