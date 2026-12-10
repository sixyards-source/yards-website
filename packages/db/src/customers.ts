/** Customer accounts, sessions, passkeys, wishlist, addresses, consents, export and erasure (PDPA). */
import { randomId } from "@sy/shared";
import { addMinutes, nowIso, type Db } from "./db.ts";
import { audit } from "./audit.ts";

export const SESSION_DAYS = 30;

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const token = (): string => {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

// ───────── Customers ─────────
export interface Customer { id: string; name: string; phone: string; email: string | null; googleSub: string | null; createdAt: string }
const SQL_CUSTOMER = `SELECT id, name, phone, email, google_sub AS googleSub, created_at AS createdAt FROM customers WHERE id = ? AND status = 'active'`;

export async function createCustomer(db: Db, c: { name?: string; email?: string | null; googleSub?: string | null }): Promise<string> {
  const id = randomId();
  await db.prepare("INSERT INTO customers (id, name, email, google_sub) VALUES (?, ?, ?, ?)").bind(id, (c.name ?? "").slice(0, 120), c.email ?? null, c.googleSub ?? null).run();
  await audit(db, { actor: `customer:${id}`, action: "customer.create", target: id });
  return id;
}

export async function getCustomer(db: Db, id: string): Promise<Customer | null> {
  return db.prepare(SQL_CUSTOMER).bind(id).first<Customer>();
}

export async function customerByGoogle(db: Db, sub: string): Promise<string | null> {
  return (await db.prepare("SELECT id FROM customers WHERE google_sub = ? AND status = 'active'").bind(sub).first<{ id: string }>())?.id ?? null;
}

export async function linkGoogle(db: Db, customerId: string, sub: string, email: string | null): Promise<void> {
  await db.prepare("UPDATE customers SET google_sub = ?, email = coalesce(email, ?) WHERE id = ?").bind(sub, email, customerId).run();
  await audit(db, { actor: `customer:${customerId}`, action: "customer.link_google", target: customerId });
}

export async function updateProfile(db: Db, id: string, p: { name: string; phone: string }): Promise<void> {
  await db.prepare("UPDATE customers SET name = ?, phone = ? WHERE id = ? AND status = 'active'").bind(p.name, p.phone, id).run();
}

// ───────── Sessions (only the SHA-256 of the token is stored) ─────────
export async function createSession(db: Db, customerId: string): Promise<{ token: string; expiresAt: string }> {
  const t = token();
  const expiresAt = addMinutes(new Date(), SESSION_DAYS * 1440).toISOString();
  await db.batch([
    db.prepare("INSERT INTO sessions (token_hash, customer_id, expires_at) VALUES (?, ?, ?)").bind(await sha256Hex(t), customerId, expiresAt),
    db.prepare("UPDATE customers SET last_seen_at = ? WHERE id = ?").bind(nowIso(), customerId),
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(nowIso()),
  ]);
  return { token: t, expiresAt };
}

export async function sessionCustomer(db: Db, t: string | undefined): Promise<Customer | null> {
  if (!t || t.length > 100) return null;
  const r = await db.prepare(`SELECT c.id, c.name, c.phone, c.email, c.google_sub AS googleSub, c.created_at AS createdAt
    FROM sessions s JOIN customers c ON c.id = s.customer_id WHERE s.token_hash = ? AND s.expires_at > ? AND c.status = 'active'`)
    .bind(await sha256Hex(t), nowIso()).first<Customer>();
  return r;
}

export async function endSession(db: Db, t: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(t)).run();
}

export async function endAllSessions(db: Db, customerId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE customer_id = ?").bind(customerId).run();
  await audit(db, { actor: `customer:${customerId}`, action: "session.revoke_all", target: customerId });
}

// ───────── Auth challenges (single use, 5 minutes) ─────────
export async function putChallenge(db: Db, kind: "webauthn_reg" | "webauthn_auth" | "oidc", data: Record<string, string>): Promise<string> {
  const id = token();
  await db.batch([
    db.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").bind(nowIso()),
    db.prepare("INSERT INTO auth_challenges (id, kind, data, expires_at) VALUES (?, ?, ?, ?)").bind(id, kind, JSON.stringify(data), addMinutes(new Date(), 5).toISOString()),
  ]);
  return id;
}

/** Reads and deletes in one go: a challenge can be used once. */
export async function takeChallenge(db: Db, kind: string, id: string | undefined): Promise<Record<string, string> | null> {
  if (!id || id.length > 100) return null;
  const r = await db.prepare("DELETE FROM auth_challenges WHERE id = ? AND kind = ? AND expires_at > ? RETURNING data").bind(id, kind, nowIso()).first<{ data: string }>();
  return r ? (JSON.parse(r.data) as Record<string, string>) : null;
}

// ───────── Passkeys ─────────
export interface PasskeyRow { id: string; customerId: string; publicKey: string; counter: number; transports: string }

export async function addPasskey(db: Db, p: PasskeyRow): Promise<void> {
  await db.prepare("INSERT INTO passkeys (id, customer_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?)")
    .bind(p.id, p.customerId, p.publicKey, p.counter, p.transports).run();
  await audit(db, { actor: `customer:${p.customerId}`, action: "passkey.add", target: p.customerId });
}

export async function getPasskey(db: Db, id: string): Promise<PasskeyRow | null> {
  return db.prepare("SELECT p.id, p.customer_id AS customerId, p.public_key AS publicKey, p.counter, p.transports FROM passkeys p JOIN customers c ON c.id = p.customer_id WHERE p.id = ? AND c.status = 'active'")
    .bind(id).first<PasskeyRow>();
}

export async function passkeysFor(db: Db, customerId: string) {
  return (await db.prepare("SELECT id, transports, created_at AS createdAt FROM passkeys WHERE customer_id = ? ORDER BY created_at").bind(customerId)
    .all<{ id: string; transports: string; createdAt: string }>()).results;
}

export async function bumpPasskey(db: Db, id: string, counter: number): Promise<void> {
  await db.prepare("UPDATE passkeys SET counter = ? WHERE id = ?").bind(counter, id).run();
}

export async function removePasskey(db: Db, customerId: string, id: string): Promise<boolean> {
  const n = await db.prepare("SELECT count(*) AS n FROM passkeys WHERE customer_id = ?").bind(customerId).first<{ n: number }>();
  const c = await getCustomer(db, customerId);
  if ((n?.n ?? 0) <= 1 && !c?.googleSub) return false; // never lock someone out
  const r = await db.prepare("DELETE FROM passkeys WHERE id = ? AND customer_id = ?").bind(id, customerId).run();
  return r.meta.changes === 1;
}

// ───────── Wishlist ─────────
export async function wishlistIds(db: Db, customerId: string): Promise<string[]> {
  return (await db.prepare("SELECT saree_id AS id FROM wishlist WHERE customer_id = ? ORDER BY added_at DESC LIMIT 100").bind(customerId).all<{ id: string }>()).results.map((r) => r.id);
}

/** Adds ids that exist as public sarees; ignores the rest. Used for toggles and for the guest-list merge at sign-in. */
export async function wishlistAdd(db: Db, customerId: string, ids: string[]): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO wishlist (customer_id, saree_id) SELECT ?1, id FROM sarees
    WHERE id IN (SELECT value FROM json_each(?2)) AND status IN ('available','reserved','sold','coming_soon')`).bind(customerId, JSON.stringify(ids.slice(0, 100))).run();
}

export async function wishlistRemove(db: Db, customerId: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM wishlist WHERE customer_id = ? AND saree_id = ?").bind(customerId, id).run();
}

// ───────── Addresses ─────────
export interface Address { id: string; label: string; line1: string; line2: string; postalCode: string }
export async function addresses(db: Db, customerId: string): Promise<Address[]> {
  return (await db.prepare("SELECT id, label, line1, line2, postal_code AS postalCode FROM addresses WHERE customer_id = ? ORDER BY created_at").bind(customerId).all<Address>()).results;
}
export async function addAddress(db: Db, customerId: string, a: Omit<Address, "id">): Promise<void> {
  const n = await db.prepare("SELECT count(*) AS n FROM addresses WHERE customer_id = ?").bind(customerId).first<{ n: number }>();
  if ((n?.n ?? 0) >= 5) throw new Error("too_many_addresses");
  await db.prepare("INSERT INTO addresses (id, customer_id, label, line1, line2, postal_code) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(randomId(), customerId, a.label, a.line1, a.line2, a.postalCode).run();
}
export async function removeAddress(db: Db, customerId: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM addresses WHERE id = ? AND customer_id = ?").bind(id, customerId).run();
}

// ───────── Consents (append-only) ─────────
export const CONSENT_VERSION = "2026-12-04";
export async function recordConsent(db: Db, customerId: string | null, purpose: "privacy_notice" | "newsletter" | "terms", granted: boolean): Promise<void> {
  await db.prepare("INSERT INTO consents (customer_id, purpose, granted, version) VALUES (?, ?, ?, ?)").bind(customerId, purpose, granted ? 1 : 0, CONSENT_VERSION).run();
}
export async function latestConsents(db: Db, customerId: string): Promise<Record<string, boolean>> {
  const r = await db.prepare(`SELECT purpose, granted FROM consents c WHERE customer_id = ?1 AND id = (SELECT max(id) FROM consents WHERE customer_id = ?1 AND purpose = c.purpose)`)
    .bind(customerId).all<{ purpose: string; granted: number }>();
  return Object.fromEntries(r.results.map((x) => [x.purpose, x.granted === 1]));
}

// ───────── Export and erasure ─────────
export async function exportData(db: Db, customerId: string) {
  const [profile, addrs, wish, orders, consents, keys] = await Promise.all([
    getCustomer(db, customerId),
    addresses(db, customerId),
    wishlistIds(db, customerId),
    db.prepare(`SELECT number, status, total_cents AS totalCents, contact_name AS name, contact_phone AS phone, ship_line1 AS line1, ship_line2 AS line2,
      ship_postal AS postalCode, created_at AS createdAt FROM orders WHERE customer_id = ?`).bind(customerId).all(),
    db.prepare("SELECT purpose, granted, version, at FROM consents WHERE customer_id = ? ORDER BY id").bind(customerId).all(),
    passkeysFor(db, customerId),
  ]);
  await audit(db, { actor: `customer:${customerId}`, action: "customer.export", target: customerId });
  return { exportedAt: nowIso(), profile, addresses: addrs, wishlist: wish, orders: orders.results, consents: consents.results, passkeys: keys.map((k) => ({ createdAt: k.createdAt })) };
}

/**
 * Erasure: the account is anonymised. Orders keep amounts (accounting) but lose names, phones and addresses
 * unless they are still open, in which case deletion is refused until they finish.
 */
export async function deleteAccount(db: Db, customerId: string): Promise<{ ok: true } | { ok: false; reason: "open_orders" }> {
  const open = await db.prepare(`SELECT count(*) AS n FROM orders WHERE customer_id = ? AND status IN ('pending_payment','paid','packed','shipped','return_requested','return_approved','return_received')`)
    .bind(customerId).first<{ n: number }>();
  if ((open?.n ?? 0) > 0) return { ok: false, reason: "open_orders" };
  await db.batch([
    db.prepare("UPDATE orders SET contact_name = 'Deleted', contact_phone = '00000000', phone_hash = '', ship_line1 = '', ship_line2 = '', ship_postal = '', note = '' WHERE customer_id = ?").bind(customerId),
    db.prepare("DELETE FROM sessions WHERE customer_id = ?").bind(customerId),
    db.prepare("DELETE FROM passkeys WHERE customer_id = ?").bind(customerId),
    db.prepare("DELETE FROM addresses WHERE customer_id = ?").bind(customerId),
    db.prepare("DELETE FROM wishlist WHERE customer_id = ?").bind(customerId),
    db.prepare("UPDATE customers SET name = '', phone = '', email = NULL, google_sub = NULL, tags = '', status = 'deleted' WHERE id = ?").bind(customerId),
  ]);
  await audit(db, { actor: `customer:${customerId}`, action: "customer.delete", target: customerId });
  return { ok: true };
}

// ───────── Admin view ─────────
export async function adminCustomers(db: Db, q: string, limit = 50) {
  return (await db.prepare(`SELECT c.id, c.name, c.phone, c.email, c.tags, c.created_at AS createdAt,
    (SELECT coalesce(sum(total_cents), 0) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('paid','packed','shipped','delivered','completed')) AS lifetimeCents,
    (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS orders
    FROM customers c WHERE c.status = 'active' AND (?1 = '' OR instr(lower(c.name || ' ' || c.phone || ' ' || coalesce(c.email, '')), lower(?1)) > 0)
    ORDER BY c.created_at DESC LIMIT ?2`).bind(q, limit).all<{ id: string; name: string; phone: string; email: string | null; tags: string; createdAt: string; lifetimeCents: number; orders: number }>()).results;
}

export async function setCustomerTags(db: Db, actor: string, id: string, tags: string): Promise<void> {
  await db.prepare("UPDATE customers SET tags = ? WHERE id = ?").bind(tags.slice(0, 200), id).run();
  await audit(db, { actor, action: "customer.tags", target: id });
}

/** Merge duplicate accounts: orders, wishlist, addresses and keys move to `keep`; `drop` is anonymised. */
export async function mergeCustomers(db: Db, actor: string, keep: string, drop: string): Promise<void> {
  if (keep === drop) throw new Error("same_customer");
  await db.batch([
    db.prepare("UPDATE orders SET customer_id = ? WHERE customer_id = ?").bind(keep, drop),
    db.prepare("INSERT OR IGNORE INTO wishlist (customer_id, saree_id, added_at) SELECT ?, saree_id, added_at FROM wishlist WHERE customer_id = ?").bind(keep, drop),
    db.prepare("DELETE FROM wishlist WHERE customer_id = ?").bind(drop),
    db.prepare("UPDATE addresses SET customer_id = ? WHERE customer_id = ?").bind(keep, drop),
    db.prepare("UPDATE passkeys SET customer_id = ? WHERE customer_id = ?").bind(keep, drop),
    db.prepare("DELETE FROM sessions WHERE customer_id = ?").bind(drop),
    db.prepare("UPDATE customers SET name = '', phone = '', email = NULL, google_sub = NULL, status = 'deleted' WHERE id = ?").bind(drop),
  ]);
  await audit(db, { actor, action: "customer.merge", target: keep, details: { merged: drop } });
}

// ───────── Admin-assisted recovery (customer lost their passkey and has no Google link) ─────────
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const RECOVERY_MINUTES = 15;
const normaliseCode = (c: string): string => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Issues a one-time code. Only its hash is stored; the plain code is returned once, to be read out over WhatsApp. */
export async function issueRecoveryCode(db: Db, staffId: string, customerId: string, now = new Date()): Promise<{ code: string; expiresAt: string }> {
  const c = await getCustomer(db, customerId);
  if (!c) throw new Error("not_found");
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const raw = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  const expiresAt = addMinutes(now, RECOVERY_MINUTES).toISOString();
  await db.batch([
    db.prepare("DELETE FROM recovery_codes WHERE customer_id = ? OR expires_at < ?").bind(customerId, now.toISOString()),
    db.prepare("INSERT INTO recovery_codes (code_hash, customer_id, issued_by, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256Hex(raw), customerId, staffId, expiresAt),
  ]);
  await audit(db, { actor: `staff:${staffId}`, action: "customer.recovery_code", target: customerId });
  return { code: `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`, expiresAt };
}

/** Single use: returns the customer id and burns the code, or null. */
export async function redeemRecoveryCode(db: Db, code: string, now = new Date()): Promise<string | null> {
  const norm = normaliseCode(code);
  if (norm.length !== 12) return null;
  const r = await db.prepare("UPDATE recovery_codes SET used_at = ?2 WHERE code_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING customer_id")
    .bind(await sha256Hex(norm), now.toISOString()).first<{ customer_id: string }>();
  if (!r) return null;
  await audit(db, { actor: `customer:${r.customer_id}`, action: "customer.recovery_used", target: r.customer_id });
  return r.customer_id;
}
