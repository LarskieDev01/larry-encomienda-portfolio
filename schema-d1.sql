-- Optional: the Pages Functions create these tables automatically on first use.
-- You can also run this once in the Cloudflare D1 SQL console or with: wrangler d1 execute <db> --remote --file=schema-d1.sql
-- Existing site_counter data is preserved (IF NOT EXISTS / INSERT OR IGNORE).
CREATE TABLE IF NOT EXISTS site_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  visits INTEGER NOT NULL DEFAULT 0 CHECK (visits >= 0)
);
INSERT OR IGNORE INTO site_counter (id, visits) VALUES (1, 0);

-- Daily totals per metric (day is the Asia/Riyadh calendar date, YYYY-MM-DD).
CREATE TABLE IF NOT EXISTS daily_metrics (
  day TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('visit', 'cv_download')),
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, metric)
);

-- One row per counted CV download (timestamp only; no IP, user agent or referrer stored).
CREATE TABLE IF NOT EXISTS cv_downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  downloaded_at TEXT NOT NULL,
  day TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('website', 'direct_or_external'))
);
CREATE INDEX IF NOT EXISTS idx_cv_downloads_day ON cv_downloads (day);

-- Short-lived, daily-rotating one-way hashes used only to ignore repeat events.
CREATE TABLE IF NOT EXISTS event_dedupe (
  key TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
