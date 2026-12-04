-- Six Yards schema v1. Forward-only. Money in integer cents (SGD). Times are ISO-8601 UTC text.
-- Public reads use explicit column lists from packages/db/src (never SELECT *). PII and cost live in separate tables.
PRAGMA foreign_keys = ON;

-- ───────────── Settings (owner decisions; editable in admin) ─────────────
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ───────────── Catalogue ─────────────
CREATE TABLE attributes (
  kind  TEXT NOT NULL CHECK (kind IN ('type','fabric','body_colour','border_colour','design','occasion','zari','blouse','weave','origin')),
  value TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 60),
  sort  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, value)
) STRICT;

CREATE TABLE sarees (
  id            TEXT PRIMARY KEY,
  sku           TEXT NOT NULL UNIQUE CHECK (sku GLOB 'SY-*' AND length(sku) <= 20),
  slug          TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND length(slug) <= 80),
  title         TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  story         TEXT NOT NULL DEFAULT '' CHECK (length(story) <= 2000),
  type          TEXT NOT NULL,
  fabric        TEXT NOT NULL,
  weave         TEXT NOT NULL DEFAULT '',
  origin        TEXT NOT NULL DEFAULT '',
  body_colour   TEXT NOT NULL,
  border_colour TEXT NOT NULL DEFAULT '',
  design        TEXT NOT NULL DEFAULT '',
  occasion      TEXT NOT NULL DEFAULT '',
  zari          TEXT NOT NULL DEFAULT '',
  blouse        TEXT NOT NULL DEFAULT '',
  length_cm     INTEGER NOT NULL DEFAULT 630 CHECK (length_cm BETWEEN 400 AND 1000),
  weight_g      INTEGER CHECK (weight_g IS NULL OR weight_g BETWEEN 50 AND 5000),
  price_cents   INTEGER NOT NULL CHECK (price_cents BETWEEN 100 AND 10000000),
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','coming_soon','available','reserved','sold','returned','withdrawn')),
  location      TEXT NOT NULL DEFAULT 'SG' CHECK (location IN ('SG','IN')),
  published_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  version       INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE INDEX ix_sarees_public ON sarees(status, published_at DESC);
CREATE INDEX ix_sarees_type ON sarees(type);
CREATE INDEX ix_sarees_price ON sarees(price_cents);

-- Owner-only. Never joined into a public query (leak test enforces this).
CREATE TABLE saree_private (
  saree_id    TEXT PRIMARY KEY REFERENCES sarees(id) ON DELETE CASCADE,
  cost_cents  INTEGER NOT NULL CHECK (cost_cents BETWEEN 0 AND 10000000),
  supplier    TEXT NOT NULL DEFAULT '' CHECK (length(supplier) <= 120),
  notes       TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE photos (
  id        TEXT PRIMARY KEY,
  saree_id  TEXT NOT NULL REFERENCES sarees(id) ON DELETE CASCADE,
  key       TEXT NOT NULL UNIQUE,          -- R2 object key
  alt       TEXT NOT NULL DEFAULT '' CHECK (length(alt) <= 200),
  width     INTEGER NOT NULL CHECK (width BETWEEN 1 AND 4000),
  height    INTEGER NOT NULL CHECK (height BETWEEN 1 AND 4000),
  bytes     INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 2097152),
  sort      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_photos_saree ON photos(saree_id, sort);

-- Append-only stock history.
CREATE TABLE stock_events (
  id         INTEGER PRIMARY KEY,
  saree_id   TEXT NOT NULL REFERENCES sarees(id),
  from_status TEXT,
  to_status  TEXT NOT NULL,
  reason     TEXT NOT NULL DEFAULT '',
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TRIGGER trg_sarees_status AFTER UPDATE OF status ON sarees WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO stock_events (saree_id, from_status, to_status) VALUES (NEW.id, OLD.status, NEW.status);
END;

-- ───────────── Staff + audit ─────────────
CREATE TABLE staff (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role        TEXT NOT NULL CHECK (role IN ('owner','staff','support')),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  totp_secret TEXT,                        -- base32, set on first step-up enrolment
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE staff_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id   TEXT NOT NULL REFERENCES staff(id),
  stepped_up_until TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Hash-chained, append-only. Details hold ids, never customer PII.
CREATE TABLE audit_log (
  id        INTEGER PRIMARY KEY,
  at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor     TEXT NOT NULL,                 -- staff id, 'customer:<id>' or 'system'
  action    TEXT NOT NULL,
  target    TEXT NOT NULL DEFAULT '',
  details   TEXT NOT NULL DEFAULT '{}',
  prev_hash TEXT NOT NULL UNIQUE,         -- UNIQUE: a fork in the chain fails and is retried
  hash      TEXT NOT NULL UNIQUE
) STRICT;

-- ───────────── Customers (PII; never selected by public queries) ─────────────
CREATE TABLE customers (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 120),
  phone        TEXT NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  email        TEXT COLLATE NOCASE,
  google_sub   TEXT UNIQUE,
  tags         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deleted')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT
) STRICT;

CREATE TABLE passkeys (
  id           TEXT PRIMARY KEY,           -- credential id, base64url
  customer_id  TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  public_key   TEXT NOT NULL,              -- base64url COSE
  counter      INTEGER NOT NULL DEFAULT 0,
  transports   TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_passkeys_customer ON passkeys(customer_id);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_sessions_customer ON sessions(customer_id);

-- Short-lived login challenges (WebAuthn, OIDC state/nonce/PKCE).
CREATE TABLE auth_challenges (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('webauthn_reg','webauthn_auth','oidc')),
  data       TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE TABLE addresses (
  id          TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label       TEXT NOT NULL DEFAULT '' CHECK (length(label) <= 40),
  line1       TEXT NOT NULL CHECK (length(line1) BETWEEN 1 AND 120),
  line2       TEXT NOT NULL DEFAULT '' CHECK (length(line2) <= 120),
  postal_code TEXT NOT NULL CHECK (length(postal_code) = 6 AND postal_code GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]'),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE wishlist (
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  saree_id    TEXT NOT NULL REFERENCES sarees(id) ON DELETE CASCADE,
  added_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (customer_id, saree_id)
) STRICT;

-- Append-only consent records (PDPA). Newsletter is a separate, unticked consent.
CREATE TABLE consents (
  id          INTEGER PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('privacy_notice','newsletter','terms')),
  granted     INTEGER NOT NULL CHECK (granted IN (0,1)),
  version     TEXT NOT NULL,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ───────────── Orders, holds, payments ─────────────
CREATE TABLE orders (
  id              TEXT PRIMARY KEY,         -- unguessable, shown to customer
  number          INTEGER NOT NULL UNIQUE,  -- human order number
  customer_id     TEXT REFERENCES customers(id) ON DELETE SET NULL,
  source          TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','instagram','whatsapp','in_person')),
  status          TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','paid','packed','shipped','delivered','completed','cancelled','expired','return_requested','return_approved','return_received','refunded','return_declined')),
  contact_name    TEXT NOT NULL CHECK (length(contact_name) BETWEEN 1 AND 120),
  contact_phone   TEXT NOT NULL CHECK (length(contact_phone) BETWEEN 8 AND 20),
  phone_hash      TEXT NOT NULL,            -- for order tracking lookups without scanning PII
  ship_line1      TEXT NOT NULL DEFAULT '',
  ship_line2      TEXT NOT NULL DEFAULT '',
  ship_postal     TEXT NOT NULL DEFAULT '',
  delivery        TEXT NOT NULL DEFAULT 'ship' CHECK (delivery IN ('ship','collect')),
  subtotal_cents  INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  shipping_cents  INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  discount_cents  INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents     INTEGER NOT NULL CHECK (total_cents >= 0),
  pay_reference   TEXT NOT NULL UNIQUE,
  pay_expires_at  TEXT NOT NULL,
  customer_says_paid_at TEXT,
  courier         TEXT NOT NULL DEFAULT '',
  tracking_url    TEXT NOT NULL DEFAULT '',
  note            TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  idempotency_key TEXT UNIQUE,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (total_cents = subtotal_cents + shipping_cents - discount_cents)
) STRICT;
CREATE INDEX ix_orders_status ON orders(status, created_at);
CREATE INDEX ix_orders_customer ON orders(customer_id, created_at DESC);
CREATE INDEX ix_orders_track ON orders(phone_hash);

CREATE TABLE order_items (
  order_id    TEXT NOT NULL REFERENCES orders(id),
  saree_id    TEXT NOT NULL REFERENCES sarees(id),
  sku         TEXT NOT NULL,
  title       TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  PRIMARY KEY (order_id, saree_id)
) STRICT;

CREATE TABLE order_events (
  id         INTEGER PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id),
  from_status TEXT,
  to_status  TEXT NOT NULL,
  actor      TEXT NOT NULL DEFAULT 'system',
  reason     TEXT NOT NULL DEFAULT '',
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_order_events ON order_events(order_id, id);

-- One active hold per saree, enforced by the database.
CREATE TABLE reservations (
  id         TEXT PRIMARY KEY,
  saree_id   TEXT NOT NULL REFERENCES sarees(id),
  order_id   TEXT REFERENCES orders(id),
  kind       TEXT NOT NULL DEFAULT 'web' CHECK (kind IN ('web','dm')),
  note       TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','converted','expired','released')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE UNIQUE INDEX ux_reservations_active ON reservations(saree_id) WHERE status = 'active';
CREATE INDEX ix_reservations_expiry ON reservations(status, expires_at);

-- A hold may only be placed on an available piece in Singapore. Aborts the whole batch otherwise.
CREATE TRIGGER trg_reservation_guard BEFORE INSERT ON reservations
WHEN (SELECT status FROM sarees WHERE id = NEW.saree_id) IS NOT 'available'
  OR (SELECT location FROM sarees WHERE id = NEW.saree_id) IS NOT 'SG'
BEGIN
  SELECT RAISE(ABORT, 'not_available');
END;
CREATE TRIGGER trg_reservation_hold AFTER INSERT ON reservations
BEGIN
  UPDATE sarees SET status = 'reserved', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.saree_id;
END;
CREATE TRIGGER trg_reservation_end AFTER UPDATE OF status ON reservations
WHEN OLD.status = 'active' AND NEW.status IN ('expired','released')
BEGIN
  UPDATE sarees SET status = 'available', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = NEW.saree_id AND status = 'reserved';
END;
CREATE TRIGGER trg_reservation_convert AFTER UPDATE OF status ON reservations
WHEN OLD.status = 'active' AND NEW.status = 'converted'
BEGIN
  UPDATE sarees SET status = 'sold', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE id = NEW.saree_id AND status = 'reserved';
END;

CREATE TABLE payments (
  id           TEXT PRIMARY KEY,
  order_id     TEXT NOT NULL REFERENCES orders(id),
  kind         TEXT NOT NULL CHECK (kind IN ('payment','refund')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  reference    TEXT NOT NULL DEFAULT '' CHECK (length(reference) <= 60),
  reason       TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
  actor        TEXT NOT NULL,
  at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX ix_payments_order ON payments(order_id);

-- Gapless numbering for orders, invoices and credit notes.
CREATE TABLE counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL
) STRICT;
INSERT INTO counters (name, value) VALUES ('order', 1000), ('invoice', 0), ('credit_note', 0);

CREATE TABLE invoices (
  number     TEXT PRIMARY KEY,               -- INV-000001 / CN-000001
  kind       TEXT NOT NULL CHECK (kind IN ('invoice','credit_note')),
  order_id   TEXT NOT NULL REFERENCES orders(id),
  amount_cents INTEGER NOT NULL,
  issued_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE UNIQUE INDEX ux_invoice_per_order ON invoices(order_id) WHERE kind = 'invoice';

CREATE TABLE returns (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL REFERENCES orders(id),
  reason      TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  photo_keys  TEXT NOT NULL DEFAULT '[]',     -- private R2 keys
  decision    TEXT CHECK (decision IN ('approved','declined')),
  decided_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ───────────── Engagement ─────────────
CREATE TABLE reviews (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL REFERENCES orders(id),
  saree_id    TEXT NOT NULL REFERENCES sarees(id),
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (order_id, saree_id)
) STRICT;

CREATE TABLE enquiries (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('saree','appointment','general')),
  saree_id    TEXT REFERENCES sarees(id) ON DELETE SET NULL,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  phone       TEXT NOT NULL CHECK (length(phone) BETWEEN 8 AND 20),
  message     TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
  preferred_at TEXT,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','replied','closed')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE content_blocks (
  key        TEXT PRIMARY KEY CHECK (key IN ('banner','instagram')),
  body       TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE policy_versions (
  slug       TEXT NOT NULL CHECK (slug IN ('privacy','terms','shipping-returns')),
  version    INTEGER NOT NULL,
  body       TEXT NOT NULL,
  published_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (slug, version)
) STRICT;

-- ───────────── Infra ─────────────
CREATE TABLE rate_limits (
  bucket       TEXT PRIMARY KEY,               -- '<route>:<hashed key>:<window>'
  count        INTEGER NOT NULL,
  expires_at   TEXT NOT NULL
) STRICT;

-- Outbox for owner alerts (sent by cron to verified addresses only).
CREATE TABLE outbox (
  id          INTEGER PRIMARY KEY,
  kind        TEXT NOT NULL,
  payload     TEXT NOT NULL,                   -- ids only, no PII
  attempts    INTEGER NOT NULL DEFAULT 0,
  sent_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Append-only guards.
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_stock_no_update BEFORE UPDATE ON stock_events BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_stock_no_delete BEFORE DELETE ON stock_events BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_oev_no_update BEFORE UPDATE ON order_events BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_oev_no_delete BEFORE DELETE ON order_events BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_pay_no_update BEFORE UPDATE ON payments BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_pay_no_delete BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_inv_no_update BEFORE UPDATE ON invoices BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_inv_no_delete BEFORE DELETE ON invoices BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER trg_consent_no_update BEFORE UPDATE OF purpose, granted, version, at ON consents BEGIN SELECT RAISE(ABORT, 'append_only'); END;

-- Order status changes are recorded automatically.
CREATE TRIGGER trg_orders_status AFTER UPDATE OF status ON orders WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO order_events (order_id, from_status, to_status) VALUES (NEW.id, OLD.status, NEW.status);
END;

INSERT INTO settings (key, value) VALUES
  ('hold_minutes', '120'),
  ('shipping_cents', '0'),
  ('self_collect', 'false'),
  ('returns_window_days', '7'),
  ('retention_order_years', '5'),
  ('retention_inactive_years', '2'),
  ('paynow_merchant_name', 'SIX YARDS'),
  ('whatsapp', '+6565564354'),
  ('instagram', 'six.yard.stories');
