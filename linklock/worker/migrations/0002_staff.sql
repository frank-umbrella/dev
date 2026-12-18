-- LinkLock worker 0.2.0: links made by signed-in staff, and an audit log.
--
-- A link made on the public page (no sign-in) still stores nothing about
-- anyone: owner_uid, owner_email, label and viewer_ip stay NULL for it, and
-- it never gets an audit row. A link made on the staff page (/linklock/dash/)
-- records who made it, an optional label, and the IP address of whoever
-- opened it, so the sender can see whether it was opened.
--
-- links.status gains 'deleted' (the sender withdrew the link). SQLite cannot
-- change a CHECK constraint in place, so the table is rebuilt and every
-- existing row is copied across unchanged.
--
-- Retention (daily cron): anonymous tombstones 30 days after expiry, as
-- before; owned link rows 365 days after expiry; audit rows 365 days after ts.

CREATE TABLE links_new (
  id          TEXT PRIMARY KEY,
  status      TEXT NOT NULL CHECK (status IN ('active', 'viewed', 'expired', 'deleted')),
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  viewed_at   INTEGER,
  owner_uid   TEXT,
  owner_email TEXT,
  label       TEXT,
  viewer_ip   TEXT
);

INSERT INTO links_new (id, status, created_at, expires_at, viewed_at)
  SELECT id, status, created_at, expires_at, viewed_at FROM links;

DROP TABLE links;
ALTER TABLE links_new RENAME TO links;

CREATE INDEX links_expires_at ON links (expires_at);
CREATE INDEX links_owner_created ON links (owner_uid, created_at);

-- Events: login, link_created, link_viewed, link_deleted, link_expired.
-- user_* are NULL for link_viewed (the recipient is not signed in) and
-- link_expired (nobody acted). ip is the staff member's for login,
-- link_created and link_deleted, the recipient's for link_viewed, NULL for
-- link_expired.
CREATE TABLE audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,
  event      TEXT NOT NULL,
  user_uid   TEXT,
  user_email TEXT,
  ip         TEXT,
  link_id    TEXT
);

CREATE INDEX audit_ts ON audit (ts);
-- Lets the reveal and delete steps check "already logged for this link" cheaply.
CREATE INDEX audit_link ON audit (link_id, event);
