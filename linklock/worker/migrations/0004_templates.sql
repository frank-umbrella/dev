-- LinkLock worker 0.5.0: wording for the recipient pages, set by an admin.
--
-- One row per page that has its own wording; no row means the built-in one.
--   reveal    shown before the password is revealed
--   viewed    shown when the link was already opened
--   expired   shown when it ran out unopened
-- Plain text only. Used for links made while signed in, never for a link made
-- on the public page. title or body may be NULL: that part stays built-in.

CREATE TABLE templates (
  name       TEXT PRIMARY KEY CHECK (name IN ('reveal', 'viewed', 'expired')),
  title      TEXT,
  body       TEXT,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);

-- What an audit row was about when that is not a link. New events:
-- template_saved and template_reset, where detail is the template's name.
ALTER TABLE audit ADD COLUMN detail TEXT;
