-- LinkLock worker, first schema.
-- A link row outlives its secret: when a link is viewed or expires, the secret
-- row is deleted and the link row stays as a tombstone, so a second visitor is
-- told "already viewed" or "expired" instead of "not found". Tombstones are
-- purged 30 days after expiry by the daily cron. Times are ms since the epoch.
-- Nothing about visitors (IP address, browser) is stored anywhere.

CREATE TABLE links (
  id         TEXT PRIMARY KEY,
  status     TEXT NOT NULL CHECK (status IN ('active', 'viewed', 'expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  viewed_at  INTEGER
);

CREATE INDEX links_expires_at ON links (expires_at);

CREATE TABLE secrets (
  id         TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  iv         TEXT NOT NULL
);
