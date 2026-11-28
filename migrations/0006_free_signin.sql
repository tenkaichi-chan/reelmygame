-- Free clips need a signed-in account with a confirmed email (2026-11-29).
-- email_verified: 1 once the person clicked the emailed link, reset their password by email, or signed in with Google.
-- email_canon: the email with +tags (and dots, for Gmail) removed, so one inbox can't make many free accounts.
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_canon TEXT;
UPDATE users SET email_verified = 1 WHERE google_sub IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_email_canon ON users(email_canon);
-- Email-confirmation links. Only the SHA-256 of the emailed token is stored; a link works once, for 24 hours.
CREATE TABLE IF NOT EXISTS email_verifications (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_verif_user ON email_verifications(user_id);
