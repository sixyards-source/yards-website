-- Newsletter signups from the site (no account needed). Stored with consent proof; nothing is sent until a free email sender exists.
CREATE TABLE subscribers (
  id               TEXT PRIMARY KEY,
  email            TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(email) BETWEEN 5 AND 254),
  interests        TEXT NOT NULL DEFAULT '[]',              -- JSON array of: new_arrivals, events, pop_ups
  consent_version  TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unsubscribed_at  TEXT
) STRICT;
