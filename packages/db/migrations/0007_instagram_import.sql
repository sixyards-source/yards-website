-- Instagram backfill: imported posts become drafts that the owner must review before they can be published.
ALTER TABLE sarees ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','instagram'));
ALTER TABLE sarees ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0,1));
-- Original caption, admin-only (never selected by public queries).
ALTER TABLE sarees ADD COLUMN import_note TEXT NOT NULL DEFAULT '' CHECK (length(import_note) <= 2200);

-- One row per imported post, so a second import run skips it.
CREATE TABLE ig_imports (
  post_key    TEXT PRIMARY KEY CHECK (length(post_key) BETWEEN 1 AND 300),
  saree_id    TEXT REFERENCES sarees(id) ON DELETE SET NULL,
  imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- A piece still marked for review can never go on sale or show as coming soon.
CREATE TRIGGER trg_sarees_review_before_publish BEFORE UPDATE OF status ON sarees
WHEN NEW.needs_review = 1 AND NEW.status IN ('available','coming_soon')
BEGIN SELECT RAISE(ABORT, 'needs_review'); END;

CREATE INDEX ix_sarees_source ON sarees(source, needs_review);
