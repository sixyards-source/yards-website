/** Enquiries, appointments, reviews, banners/Instagram blocks, versioned policies, rate limits, finance. */
import { randomId, securityEvent } from "@sy/shared";
import type { Db } from "./db.ts";
import { audit } from "./audit.ts";
import { enqueue } from "./orders.ts";

// ───────── Rate limits (fixed window, keyed by a hash, never a raw IP/phone) ─────────
export async function rateLimit(db: Db, bucket: string, limit: number, windowSec: number, now = Date.now()): Promise<boolean> {
  const win = Math.floor(now / (windowSec * 1000));
  const key = `${bucket}:${win}`;
  const exp = new Date((win + 1) * windowSec * 1000).toISOString();
  const r = await db.prepare(`INSERT INTO rate_limits (bucket, count, expires_at) VALUES (?1, 1, ?2)
    ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count`).bind(key, exp).first<{ count: number }>();
  if (Math.random() < 0.02) await db.prepare("DELETE FROM rate_limits WHERE expires_at < ?").bind(new Date(now).toISOString()).run();
  const ok = (r?.count ?? 0) <= limit;
  if (!ok && r?.count === limit + 1) securityEvent("rate_limited", { bucket: bucket.split(":").slice(0, 2).join(":") }); // once per window
  return ok;
}

// ───────── Enquiries ─────────
export async function createEnquiry(db: Db, e: { kind: "saree" | "appointment" | "general"; sareeId?: string | undefined; name: string; phone: string; message: string; preferredAt?: string | undefined }): Promise<string> {
  const id = randomId();
  await db.prepare(`INSERT INTO enquiries (id, kind, saree_id, name, phone, message, preferred_at)
    VALUES (?1, ?2, (SELECT id FROM sarees WHERE id = ?3), ?4, ?5, ?6, ?7)`).bind(id, e.kind, e.sareeId ?? null, e.name, e.phone, e.message, e.preferredAt ?? null).run();
  await enqueue(db, "enquiry.created", { enquiry: id, kind: e.kind });
  return id;
}

export async function listEnquiries(db: Db, status: string) {
  return (await db.prepare(`SELECT e.id, e.kind, e.name, e.phone, e.message, e.preferred_at AS preferredAt, e.status, e.created_at AS createdAt, s.sku
    FROM enquiries e LEFT JOIN sarees s ON s.id = e.saree_id WHERE (?1 = '' OR e.status = ?1) ORDER BY e.created_at DESC LIMIT 200`).bind(status)
    .all<{ id: string; kind: string; name: string; phone: string; message: string; preferredAt: string | null; status: string; createdAt: string; sku: string | null }>()).results;
}

export async function setEnquiryStatus(db: Db, actor: string, id: string, status: "new" | "replied" | "closed"): Promise<void> {
  await db.prepare("UPDATE enquiries SET status = ? WHERE id = ?").bind(status, id).run();
  await audit(db, { actor, action: "enquiry.status", target: id, details: { status } });
}

// ───────── Reviews (verified buyers only) ─────────
export async function canReview(db: Db, customerId: string, orderId: string, sareeId: string): Promise<boolean> {
  const r = await db.prepare(`SELECT 1 AS ok FROM orders o JOIN order_items i ON i.order_id = o.id
    WHERE o.id = ? AND o.customer_id = ? AND i.saree_id = ? AND o.status IN ('delivered','completed')`).bind(orderId, customerId, sareeId).first();
  return !!r;
}

export async function createReview(db: Db, customerId: string, r: { orderId: string; sareeId: string; rating: number; body: string; displayName: string }): Promise<void> {
  if (!(await canReview(db, customerId, r.orderId, r.sareeId))) throw new Error("not_verified");
  await db.prepare("INSERT INTO reviews (id, order_id, saree_id, rating, body, display_name) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(randomId(), r.orderId, r.sareeId, r.rating, r.body, r.displayName).run();
  await enqueue(db, "review.created", { order: r.orderId });
}

export async function publishedReviews(db: Db, sareeId: string | null, limit = 10) {
  return (await db.prepare(`SELECT r.rating, r.body, r.display_name AS displayName, r.created_at AS createdAt FROM reviews r
    WHERE r.status = 'published' AND (?1 IS NULL OR r.saree_id = ?1) ORDER BY r.created_at DESC LIMIT ?2`).bind(sareeId, limit)
    .all<{ rating: number; body: string; displayName: string; createdAt: string }>()).results;
}

export async function adminReviews(db: Db) {
  return (await db.prepare(`SELECT r.id, r.rating, r.body, r.display_name AS displayName, r.status, r.created_at AS createdAt, s.sku
    FROM reviews r JOIN sarees s ON s.id = r.saree_id ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 200`)
    .all<{ id: string; rating: number; body: string; displayName: string; status: string; createdAt: string; sku: string }>()).results;
}

export async function moderateReview(db: Db, actor: string, id: string, status: "published" | "hidden"): Promise<void> {
  await db.prepare("UPDATE reviews SET status = ? WHERE id = ?").bind(status, id).run();
  await audit(db, { actor, action: "review.moderate", target: id, details: { status } });
}

// ───────── Content blocks ─────────
export interface Banner { text: string; link: string; active: boolean }
export interface InstagramBlock { posts: { url: string; caption: string; sareeSlug: string }[] }

export async function getBlock<T>(db: Db, key: "banner" | "instagram"): Promise<T | null> {
  const r = await db.prepare("SELECT body FROM content_blocks WHERE key = ?").bind(key).first<{ body: string }>();
  return r ? (JSON.parse(r.body) as T) : null;
}

export async function setBlock(db: Db, actor: string, key: "banner" | "instagram", body: Banner | InstagramBlock): Promise<void> {
  await db.prepare(`INSERT INTO content_blocks (key, body) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET body = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
    .bind(key, JSON.stringify(body)).run();
  await audit(db, { actor, action: "content.update", target: key });
}

// ───────── Policies (versioned; old versions kept) ─────────
export type PolicySlug = "privacy" | "terms" | "shipping-returns";
export async function currentPolicy(db: Db, slug: PolicySlug) {
  return db.prepare("SELECT version, body, published_at AS publishedAt FROM policy_versions WHERE slug = ? ORDER BY version DESC LIMIT 1").bind(slug)
    .first<{ version: number; body: string; publishedAt: string }>();
}
export async function publishPolicy(db: Db, actor: string, slug: PolicySlug, body: string): Promise<number> {
  const r = await db.prepare(`INSERT INTO policy_versions (slug, version, body) VALUES (?1, (SELECT coalesce(max(version), 0) + 1 FROM policy_versions WHERE slug = ?1), ?2) RETURNING version`)
    .bind(slug, body.slice(0, 20000)).first<{ version: number }>();
  await audit(db, { actor, action: "policy.publish", target: slug, details: { version: r?.version ?? 0 } });
  return r?.version ?? 0;
}

// ───────── Finance (owner only) ─────────
export async function financeSummary(db: Db, from: string, to: string) {
  const sales = await db.prepare(`SELECT coalesce(sum(CASE WHEN kind = 'payment' THEN amount_cents END), 0) AS received,
    coalesce(sum(CASE WHEN kind = 'refund' THEN amount_cents END), 0) AS refunded, count(DISTINCT order_id) AS orders
    FROM payments WHERE at >= ? AND at < ?`).bind(from, to).first<{ received: number; refunded: number; orders: number }>();
  // Cost of goods: once per paid order in the period, and not for orders that were fully refunded or reversed (the piece goes back to stock).
  const cost = await db.prepare(`SELECT coalesce(sum(p.cost_cents), 0) AS cost FROM order_items i
    JOIN saree_private p ON p.saree_id = i.saree_id JOIN orders o ON o.id = i.order_id
    WHERE o.status NOT IN ('refunded','cancelled')
      AND i.order_id IN (SELECT order_id FROM payments WHERE kind = 'payment' AND at >= ?1 AND at < ?2)`).bind(from, to).first<{ cost: number }>();
  const received = sales?.received ?? 0;
  const refunded = sales?.refunded ?? 0;
  return { received, refunded, net: received - refunded, orders: sales?.orders ?? 0, costOfGoods: cost?.cost ?? 0, grossMargin: received - refunded - (cost?.cost ?? 0) };
}

/** Reconciliation rows for matching against the bank statement. */
export async function reconciliation(db: Db, from: string, to: string) {
  return (await db.prepare(`SELECT pay.at, o.number, pay.kind, pay.amount_cents AS amountCents, o.pay_reference AS orderReference, pay.reference AS bankReference
    FROM payments pay JOIN orders o ON o.id = pay.order_id WHERE pay.at >= ? AND pay.at < ? ORDER BY pay.at`).bind(from, to)
    .all<{ at: string; number: number; kind: string; amountCents: number; orderReference: string; bankReference: string }>()).results;
}

const csvCell = (v: string | number): string => {
  const s = String(v);
  // Neutralise spreadsheet formulas; only a plain number (e.g. -500 or -12.50) may start with "-".
  const safe = /^[=+\-@\t\r]/.test(s) && !(/^-?[\d.]+$/.test(s) && Number.isFinite(Number(s))) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export const toCsv = (rows: Record<string, string | number>[]): string => {
  const first = rows[0];
  if (!first) return "";
  const cols = Object.keys(first);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c] ?? "")).join(","))].join("\n");
};

// ───────── Newsletter (stored only; no sender yet) ─────────
const SQL_SUBSCRIBE = `INSERT INTO subscribers (id, email, interests, consent_version) VALUES (?1, ?2, ?3, ?4)
  ON CONFLICT(email) DO UPDATE SET interests = ?3, consent_version = ?4, unsubscribed_at = NULL`;

/** Idempotent: signing up twice just updates interests. Does not reveal whether the address was already known. */
export async function subscribe(db: Db, email: string, interests: string[], consentVersion: string): Promise<void> {
  await db.prepare(SQL_SUBSCRIBE).bind(randomId(), email, JSON.stringify([...new Set(interests)]), consentVersion).run();
}

export async function listSubscribers(db: Db) {
  return (await db.prepare(`SELECT id, email, interests, created_at AS createdAt, unsubscribed_at AS unsubscribedAt FROM subscribers ORDER BY created_at DESC LIMIT 5000`)
    .all<{ id: string; email: string; interests: string; createdAt: string; unsubscribedAt: string | null }>()).results;
}

export async function removeSubscriber(db: Db, actor: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM subscribers WHERE id = ?").bind(id).run();
  await audit(db, { actor, action: "subscriber.remove", target: id });
}
