-- Stories (blog) written by staff in admin; plain text with "## " headings.
CREATE TABLE posts (
  id           TEXT PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND length(slug) BETWEEN 3 AND 80),
  title        TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 140),
  summary      TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 300),
  body         TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_posts_pub ON posts(status, published_at);

-- Admin-assisted account recovery: single-use, hashed, short-lived. The code is read out to the customer over WhatsApp.
CREATE TABLE recovery_codes (
  code_hash   TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  issued_by   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
