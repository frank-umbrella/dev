-- LinkLock worker 0.3.0: link options on staff links.
--
-- Three options, all chosen on the staff page and all zero-knowledge:
--   note_ct, note_iv   A message to the recipient, shown before they reveal.
--                      Encrypted in the browser with the key in the link, so
--                      this worker cannot read it. Cleared once the link ends.
--   max_views, views   How many times the link may be opened (1 to 10) and
--                      how many times it has been. The secret is deleted on
--                      the last one.
--   pass_salt,         A passphrase the recipient must type. The browser
--   pass_hash,         stretches it (PBKDF2) and sends only a token derived
--   pass_fails         from it; pass_hash is the SHA-256 of that token, never
--                      the token or the passphrase. Five wrong tries lock the
--                      link for good (status 'locked'). pass_hash is cleared
--                      when the link ends; pass_salt is kept so the staff list
--                      can still show that a passphrase was set.
--
-- links.status gains 'locked'. SQLite cannot change a CHECK constraint in
-- place, so the table is rebuilt (as in 0002) and every row is copied across.
-- A link already viewed counts as opened once.

CREATE TABLE links_new (
  id          TEXT PRIMARY KEY,
  status      TEXT NOT NULL CHECK (status IN ('active', 'viewed', 'expired', 'deleted', 'locked')),
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  viewed_at   INTEGER,
  owner_uid   TEXT,
  owner_email TEXT,
  label       TEXT,
  viewer_ip   TEXT,
  max_views   INTEGER NOT NULL DEFAULT 1 CHECK (max_views BETWEEN 1 AND 10),
  views       INTEGER NOT NULL DEFAULT 0,
  note_ct     TEXT,
  note_iv     TEXT,
  pass_salt   TEXT,
  pass_hash   TEXT,
  pass_fails  INTEGER NOT NULL DEFAULT 0
);

INSERT INTO links_new (id, status, created_at, expires_at, viewed_at, owner_uid, owner_email, label, viewer_ip, views)
  SELECT id, status, created_at, expires_at, viewed_at, owner_uid, owner_email, label, viewer_ip,
         CASE WHEN status = 'viewed' THEN 1 ELSE 0 END
  FROM links;

DROP TABLE links;
ALTER TABLE links_new RENAME TO links;

CREATE INDEX links_expires_at ON links (expires_at);
CREATE INDEX links_owner_created ON links (owner_uid, created_at);

-- New audit event: link_locked (five wrong passphrases; ip is the last guesser's).
