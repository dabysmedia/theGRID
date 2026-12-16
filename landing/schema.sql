CREATE TABLE IF NOT EXISTS beta_requests (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  requested_at TEXT NOT NULL,
  resend_id TEXT
);

CREATE TABLE IF NOT EXISTS beta_limits (
  bucket TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS beta_limits_expiry ON beta_limits(expires);

-- The requester's own confirmation email, transactional only: at most one per person per state,
-- 'waiting' ("you're in line") and 'open' (with the TestFlight link, BETA_TESTFLIGHT_OPEN=on).
-- It has nothing to do with marketing consent (beta_consent) and never touches Resend Contacts.
-- Existing requests get no confirmation unless the person submits again. Never backfill sends.
CREATE TABLE IF NOT EXISTS beta_confirmations (
  email TEXT COLLATE NOCASE NOT NULL REFERENCES beta_requests(email) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('waiting', 'open')),
  sent_at TEXT NOT NULL,
  resend_id TEXT NOT NULL,
  PRIMARY KEY (email, kind)
);

-- Prior beta_requests have no documented updates consent. Never backfill it.
CREATE TABLE IF NOT EXISTS beta_consent (
  email TEXT COLLATE NOCASE NOT NULL REFERENCES beta_requests(email) ON DELETE CASCADE,
  submitted_at TEXT NOT NULL,
  source TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  opted_in INTEGER NOT NULL CHECK (opted_in IN (0, 1)),
  sync_status TEXT NOT NULL CHECK (sync_status IN ('not_requested', 'pending', 'synced', 'suppressed')),
  contact_id TEXT,
  PRIMARY KEY (email, consent_version, opted_in)
);
