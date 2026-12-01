-- Site activity log for the owner's email alerts (2026-11-29).
-- kind: view | signup | clip_free | clip_pro | topup | error.  No IP addresses or cookies are stored.
CREATE TABLE IF NOT EXISTS site_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       TEXT NOT NULL DEFAULT (datetime('now')),
  kind     TEXT NOT NULL,
  path     TEXT,
  ref      TEXT,      -- referring site (host only)
  country  TEXT,      -- 2-letter code from Cloudflare
  detail   TEXT       -- e.g. the signup email, or an error message
);
CREATE INDEX IF NOT EXISTS idx_site_events_at ON site_events(at);

-- Throttling for instant emails and the uptime checker's last known state.
CREATE TABLE IF NOT EXISTS alert_state (
  key    TEXT PRIMARY KEY,
  value  TEXT,
  at     TEXT NOT NULL DEFAULT (datetime('now'))
);
