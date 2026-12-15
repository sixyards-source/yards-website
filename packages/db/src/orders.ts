/**
 * Orders, holds and payments. Invariants live in the database (see 0001_init.sql triggers):
 * one active hold per saree, holds only on available SG pieces, totals add up, history is append-only.
 * Every multi-step change is one D1 batch (atomic).
 */
import { assertTransition, hmacSha256Hex, ORDER_TRANSITIONS, paymentReference, randomId, type OrderStatus } from "@sy/shared";
import { addMinutes, isDbError, nowIso, type Db, type Stmt } from "./db.ts";
import { audit } from "./audit.ts";
import { getSettings } from "./settings.ts";

export class OrderError extends Error {
  constructor(readonly code: "not_available" | "not_found" | "bad_state" | "empty" | "too_many" | "too_many_pending" | "amount", readonly detail: string[] = []) {
    super(code);
    this.name = "OrderError";
  }
}

/** HMAC of the normalised phone: lets customers track orders without us scanning or logging phones. */
const phoneHash = (key: string, phone: string): Promise<string> => hmacSha256Hex(key, phone.replace(/\D/g, "").slice(-8));

export interface NewOrder {
  items: string[];
  name: string;
  phone: string;
  delivery: "ship" | "collect";
  line1: string;
  line2: string;
  postalCode: string;
  note: string;
  idempotencyKey: string | null;
  customerId: string | null;
  source?: "web" | "instagram" | "whatsapp" | "in_person";
  /** Holds placed earlier by staff (DM holds) that this order takes over. */
  takeOverHolds?: boolean;
}

export interface OrderSummary {
  id: string; number: number; status: OrderStatus; source: string; totalCents: number; subtotalCents: number;
  shippingCents: number; discountCents: number; payReference: string; payExpiresAt: string;
  customerSaysPaidAt: string | null; delivery: string; courier: string; trackingUrl: string; createdAt: string;
  items: { sareeId: string; sku: string; title: string; priceCents: number; slug: string }[];
}

const SQL_FIND_IDEM = "SELECT id FROM orders WHERE idempotency_key = ?";
const SQL_ITEMS_PRICE = `SELECT id, sku, title, price_cents AS priceCents, status, location FROM sarees WHERE id IN (SELECT value FROM json_each(?))`;
const SQL_BUMP = "UPDATE counters SET value = value + 1 WHERE name = ?";
const SQL_INSERT_ORDER = `INSERT INTO orders (id, number, customer_id, source, contact_name, contact_phone, phone_hash, ship_line1, ship_line2, ship_postal,
  delivery, subtotal_cents, shipping_cents, total_cents, pay_reference, pay_expires_at, note, idempotency_key)
  VALUES (?1, (SELECT value FROM counters WHERE name = 'order'), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10,
  (SELECT coalesce(sum(price_cents), 0) FROM sarees WHERE id IN (SELECT value FROM json_each(?16))), ?11,
  (SELECT coalesce(sum(price_cents), 0) FROM sarees WHERE id IN (SELECT value FROM json_each(?16))) + ?11, ?12, ?13, ?14, ?15)`;
const SQL_INSERT_ITEM = `INSERT INTO order_items (order_id, saree_id, sku, title, price_cents) SELECT ?1, id, sku, title, price_cents FROM sarees WHERE id = ?2`;
const SQL_INSERT_HOLD = `INSERT INTO reservations (id, saree_id, order_id, kind, expires_at) VALUES (?, ?, ?, 'web', ?)`;
const SQL_TAKE_DM = `UPDATE reservations SET status = 'released' WHERE saree_id = ? AND status = 'active' AND kind = 'dm'`;

/** Unpaid web orders allowed at once for one phone number. */
export const MAX_UNPAID_PER_PHONE = 2;

/** Creates an order and holds every piece atomically. Prices come from the database, never the client. */
export async function createOrder(db: Db, phoneKey: string, o: NewOrder, now = new Date()): Promise<{ id: string; number: number; reused: boolean }> {
  if (o.idempotencyKey) {
    const prior = await db.prepare(SQL_FIND_IDEM).bind(o.idempotencyKey).first<{ id: string }>();
    if (prior) return { ...(await numberOf(db, prior.id)), reused: true };
  }
  const ids = [...new Set(o.items)];
  if (!ids.length) throw new OrderError("empty");
  if (ids.length > 10) throw new OrderError("too_many");
  await expireOverdue(db, now); // lazy release before we check availability
  const hash = await phoneHash(phoneKey, o.phone);
  // Stops one person from holding much of the stock with unpaid orders (staff-made orders are exempt).
  if ((o.source ?? "web") === "web") {
    const open = await db.prepare("SELECT count(*) AS n FROM orders WHERE phone_hash = ? AND status = 'pending_payment' AND source = 'web'").bind(hash).first<{ n: number }>();
    if ((open?.n ?? 0) >= MAX_UNPAID_PER_PHONE) throw new OrderError("too_many_pending");
  }

  const rows = (await db.prepare(SQL_ITEMS_PRICE).bind(JSON.stringify(ids)).all<{ id: string; sku: string; priceCents: number; status: string; location: string }>()).results;
  const missing = ids.filter((id) => !rows.some((r) => r.id === id));
  if (missing.length) throw new OrderError("not_available", missing);

  const s = await getSettings(db);
  const shipping = o.delivery === "ship" ? s.shipping_cents : 0;
  const id = randomId();
  const expires = addMinutes(now, s.hold_minutes).toISOString();

  const stmts: Stmt[] = [db.prepare(SQL_BUMP).bind("order")];
  stmts.push(db.prepare(SQL_INSERT_ORDER).bind(id, o.customerId, o.source ?? "web", o.name, o.phone, hash,
    o.delivery === "ship" ? o.line1 : "", o.delivery === "ship" ? o.line2 : "", o.delivery === "ship" ? o.postalCode : "",
    o.delivery, shipping, paymentReference(), expires, o.note, o.idempotencyKey, JSON.stringify(ids)));
  for (const sid of ids) {
    if (o.takeOverHolds) stmts.push(db.prepare(SQL_TAKE_DM).bind(sid));
    stmts.push(db.prepare(SQL_INSERT_ITEM).bind(id, sid));
    stmts.push(db.prepare(SQL_INSERT_HOLD).bind(randomId(), sid, id, expires));
  }
  try {
    await db.batch(stmts);
  } catch (err) {
    if (isDbError(err, "not_available") || isDbError(err, "UNIQUE constraint failed: reservations")) {
      const unavailable = rows.filter((r) => r.status !== "available" || r.location !== "SG").map((r) => r.id);
      throw new OrderError("not_available", unavailable.length ? unavailable : ids);
    }
    if (o.idempotencyKey && isDbError(err, "orders.idempotency_key")) {
      const prior = await db.prepare(SQL_FIND_IDEM).bind(o.idempotencyKey).first<{ id: string }>();
      if (prior) return { ...(await numberOf(db, prior.id)), reused: true };
    }
    throw err;
  }
  await enqueue(db, "order.created", { order: id });
  await audit(db, { actor: o.customerId ? `customer:${o.customerId}` : "guest", action: "order.create", target: id });
  return { ...(await numberOf(db, id)), reused: false };
}

async function numberOf(db: Db, id: string): Promise<{ id: string; number: number }> {
  const r = await db.prepare("SELECT number FROM orders WHERE id = ?").bind(id).first<{ number: number }>();
  if (!r) throw new OrderError("not_found");
  return { id, number: r.number };
}

const SQL_OVERDUE = `SELECT id FROM orders WHERE status = 'pending_payment' AND pay_expires_at < ? AND customer_says_paid_at IS NULL LIMIT 100`;
const SQL_EXPIRE_ORDER = `UPDATE orders SET status = 'expired', updated_at = ?2 WHERE id = ?1 AND status = 'pending_payment' AND customer_says_paid_at IS NULL`;
const SQL_EXPIRE_HOLDS = `UPDATE reservations SET status = 'expired' WHERE order_id = ? AND status = 'active'`;
const SQL_EXPIRE_DM = `UPDATE reservations SET status = 'expired' WHERE order_id IS NULL AND status = 'active' AND expires_at < ?`;

/** Releases holds whose time is up. Orders where the customer said "I have paid" wait for a human. */
export async function expireOverdue(db: Db, now = new Date()): Promise<number> {
  const at = now.toISOString();
  const due = (await db.prepare(SQL_OVERDUE).bind(at).all<{ id: string }>()).results;
  const stmts: Stmt[] = [db.prepare(SQL_EXPIRE_DM).bind(at)];
  for (const o of due) stmts.push(db.prepare(SQL_EXPIRE_ORDER).bind(o.id, at), db.prepare(SQL_EXPIRE_HOLDS).bind(o.id));
  await db.batch(stmts);
  return due.length;
}

const SQL_SUMMARY = `SELECT id, number, status, source, total_cents AS totalCents, subtotal_cents AS subtotalCents, shipping_cents AS shippingCents,
  discount_cents AS discountCents, pay_reference AS payReference, pay_expires_at AS payExpiresAt, customer_says_paid_at AS customerSaysPaidAt,
  delivery, courier, tracking_url AS trackingUrl, created_at AS createdAt FROM orders WHERE id = ?`;
const SQL_ORDER_ITEMS = `SELECT i.saree_id AS sareeId, i.sku, i.title, i.price_cents AS priceCents, s.slug FROM order_items i JOIN sarees s ON s.id = i.saree_id WHERE i.order_id = ?`;

/** Customer-safe view (no address or phone). */
export async function orderSummary(db: Db, id: string): Promise<OrderSummary | null> {
  const o = await db.prepare(SQL_SUMMARY).bind(id).first<Omit<OrderSummary, "items">>();
  if (!o) return null;
  const items = (await db.prepare(SQL_ORDER_ITEMS).bind(id).all<OrderSummary["items"][number]>()).results;
  return { ...o, items };
}

export async function orderEvents(db: Db, id: string) {
  return (await db.prepare("SELECT to_status AS status, at FROM order_events WHERE order_id = ? ORDER BY id").bind(id)
    .all<{ status: OrderStatus; at: string }>()).results;
}

/** Order tracking by number + phone. Returns the order id only when both match. */
export async function findForTracking(db: Db, phoneKey: string, number: number, phone: string): Promise<string | null> {
  const hash = await phoneHash(phoneKey, phone);
  const r = await db.prepare("SELECT id FROM orders WHERE number = ? AND phone_hash = ?").bind(number, hash).first<{ id: string }>();
  return r?.id ?? null;
}

export async function customerOrders(db: Db, customerId: string) {
  return (await db.prepare(`SELECT id, number, status, total_cents AS totalCents, created_at AS createdAt FROM orders
    WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100`).bind(customerId)
    .all<{ id: string; number: number; status: OrderStatus; totalCents: number; createdAt: string }>()).results;
}

export async function markCustomerPaid(db: Db, id: string): Promise<boolean> {
  const r = await db.prepare(`UPDATE orders SET customer_says_paid_at = coalesce(customer_says_paid_at, ?2), updated_at = ?2
    WHERE id = ?1 AND status = 'pending_payment' AND customer_says_paid_at IS NULL`).bind(id, nowIso()).run();
  if (r.meta.changes === 1) await enqueue(db, "order.customer_paid", { order: id });
  return r.meta.changes === 1;
}

// ───────── Staff actions ─────────
async function currentStatus(db: Db, id: string): Promise<OrderStatus> {
  const r = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(id).first<{ status: OrderStatus }>();
  if (!r) throw new OrderError("not_found");
  return r.status;
}

const SQL_SET_STATUS = "UPDATE orders SET status = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND status = ?2";

function transition(db: Db, id: string, from: OrderStatus, to: OrderStatus): Stmt {
  assertTransition("order", ORDER_TRANSITIONS, from, to);
  return db.prepare(SQL_SET_STATUS).bind(id, from, to);
}

/** Payment confirmed by a human after checking the bank app. Converts holds (pieces become sold) and issues the invoice. */
export async function confirmPayment(db: Db, actor: string, id: string, p: { reference: string; reason: string }): Promise<void> {
  const from = await currentStatus(db, id);
  if (from !== "pending_payment") throw new OrderError("bad_state");
  const total = await db.prepare("SELECT total_cents AS t FROM orders WHERE id = ?").bind(id).first<{ t: number }>();
  const active = await db.prepare("SELECT count(*) AS n FROM reservations WHERE order_id = ? AND status = 'active'").bind(id).first<{ n: number }>();
  const items = await db.prepare("SELECT count(*) AS n FROM order_items WHERE order_id = ?").bind(id).first<{ n: number }>();
  if ((active?.n ?? 0) !== (items?.n ?? -1)) throw new OrderError("not_available");
  const confirm = db.batch([
    transition(db, id, from, "paid"),
    db.prepare("INSERT INTO payments (id, order_id, kind, amount_cents, reference, reason, actor) VALUES (?, ?, 'payment', ?, ?, ?, ?)")
      .bind(randomId(), id, total?.t ?? 0, p.reference, p.reason, actor),
    db.prepare("UPDATE reservations SET status = 'converted' WHERE order_id = ? AND status = 'active'").bind(id),
    db.prepare(SQL_BUMP).bind("invoice"),
    db.prepare(`INSERT INTO invoices (number, kind, order_id, amount_cents) SELECT 'INV-' || printf('%06d', value), 'invoice', ?, ? FROM counters WHERE name = 'invoice'`)
      .bind(id, total?.t ?? 0),
  ]);
  try {
    await confirm;
  } catch (err) {
    if (isDbError(err, "UNIQUE constraint failed: payments")) throw new OrderError("bad_state"); // already confirmed by someone else
    throw err;
  }
  await audit(db, { actor, action: "order.paid", target: id, details: { reference: p.reference } });
}

/** Payment not received: cancel and release the pieces. */
export async function rejectPayment(db: Db, actor: string, id: string, reason: string): Promise<void> {
  const from = await currentStatus(db, id);
  if (from !== "pending_payment" && from !== "expired") throw new OrderError("bad_state");
  const stmts: Stmt[] = [db.prepare("UPDATE reservations SET status = 'released' WHERE order_id = ? AND status = 'active'").bind(id)];
  if (from === "pending_payment") stmts.unshift(transition(db, id, from, "cancelled"));
  await db.batch(stmts);
  await audit(db, { actor, action: "order.reject", target: id, details: { reason } });
}

export async function extendHold(db: Db, actor: string, id: string, minutes: number): Promise<void> {
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 2880) throw new OrderError("bad_state");
  if ((await currentStatus(db, id)) !== "pending_payment") throw new OrderError("bad_state");
  const until = addMinutes(new Date(), minutes).toISOString();
  await db.batch([
    db.prepare("UPDATE orders SET pay_expires_at = max(pay_expires_at, ?2) WHERE id = ?1").bind(id, until),
    db.prepare("UPDATE reservations SET expires_at = max(expires_at, ?2) WHERE order_id = ?1 AND status = 'active'").bind(id, until),
  ]);
  await audit(db, { actor, action: "order.extend", target: id, details: { minutes } });
}

export async function setFulfilment(db: Db, actor: string, id: string, to: "packed" | "shipped" | "delivered" | "completed",
  extra: { courier?: string; trackingUrl?: string } = {}): Promise<void> {
  const from = await currentStatus(db, id);
  const stmts: Stmt[] = [transition(db, id, from, to)];
  if (to === "shipped") {
    const url = extra.trackingUrl ?? "";
    if (url && !/^https:\/\/[^\s<>"']{4,300}$/.test(url)) throw new OrderError("bad_state");
    stmts.push(db.prepare("UPDATE orders SET courier = ?, tracking_url = ? WHERE id = ?").bind((extra.courier ?? "").slice(0, 60), url, id));
  }
  await db.batch(stmts);
  await audit(db, { actor, action: `order.${to}`, target: id });
}

export async function editAddress(db: Db, actor: string, id: string, a: { line1: string; line2: string; postalCode: string }): Promise<void> {
  const r = await db.prepare(`UPDATE orders SET ship_line1 = ?2, ship_line2 = ?3, ship_postal = ?4, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id = ?1 AND status IN ('pending_payment','paid') AND delivery = 'ship'`).bind(id, a.line1, a.line2, a.postalCode).run();
  if (r.meta.changes !== 1) throw new OrderError("bad_state");
  await audit(db, { actor, action: "order.address", target: id });
}

/** Owner-only reversal of a paid, unshipped order: pieces go to 'returned' for inspection; money goes back via refund(). */
export async function reverseOrder(db: Db, actor: string, id: string, reason: string): Promise<void> {
  const from = await currentStatus(db, id);
  if (from !== "paid" && from !== "packed") throw new OrderError("bad_state");
  await db.batch([
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status IN ('paid','packed')").bind(id),
    db.prepare("UPDATE sarees SET status = 'returned' WHERE id IN (SELECT saree_id FROM order_items WHERE order_id = ?) AND status = 'sold'").bind(id),
  ]);
  await audit(db, { actor, action: "order.reverse", target: id, details: { reason } });
}

/** Refunds never exceed what was paid. A full refund on a received return closes the order and issues a credit note. */
export async function refund(db: Db, actor: string, id: string, r: { amountCents: number; reference: string; reason: string; kind: "full" | "partial" | "goodwill" }): Promise<void> {
  const sums = await db.prepare(`SELECT coalesce(sum(CASE WHEN kind = 'payment' THEN amount_cents END), 0) AS paid,
    coalesce(sum(CASE WHEN kind = 'refund' THEN amount_cents END), 0) AS refunded FROM payments WHERE order_id = ?`).bind(id).first<{ paid: number; refunded: number }>();
  const left = (sums?.paid ?? 0) - (sums?.refunded ?? 0);
  if (r.amountCents <= 0 || r.amountCents > left) throw new OrderError("amount");
  const status = await currentStatus(db, id);
  const stmts: Stmt[] = [
    db.prepare("INSERT INTO payments (id, order_id, kind, amount_cents, reference, reason, actor) VALUES (?, ?, 'refund', ?, ?, ?, ?)")
      .bind(randomId(), id, r.amountCents, r.reference, `${r.kind}: ${r.reason}`, actor),
    db.prepare(SQL_BUMP).bind("credit_note"),
    db.prepare(`INSERT INTO invoices (number, kind, order_id, amount_cents) SELECT 'CN-' || printf('%06d', value), 'credit_note', ?, ? FROM counters WHERE name = 'credit_note'`)
      .bind(id, -r.amountCents),
  ];
  if (status === "return_received" && r.amountCents === left) stmts.push(transition(db, id, status, "refunded"));
  try {
    await db.batch(stmts);
  } catch (err) {
    if (isDbError(err, "over_refund")) throw new OrderError("amount"); // a parallel refund got there first
    throw err;
  }
  await audit(db, { actor, action: "order.refund", target: id, details: { amountCents: r.amountCents, kind: r.kind } });
}

// ───────── Returns ─────────
export async function requestReturn(db: Db, customerId: string | null, id: string, reason: string, photoKeys: string[], windowDays: number): Promise<string> {
  const o = await db.prepare(`SELECT o.status, (SELECT max(at) FROM order_events e WHERE e.order_id = o.id AND e.to_status = 'delivered') AS at
    FROM orders o WHERE o.id = ?`).bind(id).first<{ status: OrderStatus; at: string | null }>();
  if (!o || o.status !== "delivered" || !o.at) throw new OrderError("bad_state");
  if (Date.now() - Date.parse(o.at) > windowDays * 86_400_000) throw new OrderError("bad_state");
  const rid = randomId();
  await db.batch([
    transition(db, id, "delivered", "return_requested"),
    db.prepare("INSERT INTO returns (id, order_id, reason, photo_keys) VALUES (?, ?, ?, ?)").bind(rid, id, reason, JSON.stringify(photoKeys.slice(0, 4))),
  ]);
  await enqueue(db, "return.requested", { order: id });
  await audit(db, { actor: customerId ? `customer:${customerId}` : "guest", action: "return.request", target: id });
  return rid;
}

export async function decideReturn(db: Db, actor: string, id: string, approve: boolean): Promise<void> {
  const to = approve ? "return_approved" : "return_declined";
  await db.batch([
    transition(db, id, "return_requested", to),
    db.prepare("UPDATE returns SET decision = ?, decided_by = ? WHERE order_id = ? AND decision IS NULL").bind(approve ? "approved" : "declined", actor, id),
  ]);
  await audit(db, { actor, action: `return.${approve ? "approve" : "decline"}`, target: id });
}

export async function receiveReturn(db: Db, actor: string, id: string): Promise<void> {
  await db.batch([
    transition(db, id, "return_approved", "return_received"),
    db.prepare("UPDATE sarees SET status = 'returned' WHERE id IN (SELECT saree_id FROM order_items WHERE order_id = ?) AND status = 'sold'").bind(id),
  ]);
  await audit(db, { actor, action: "return.receive", target: id });
}

// ───────── DM holds (staff hold a piece for an Instagram/WhatsApp buyer) ─────────
export async function holdForDm(db: Db, actor: string, sareeId: string, hours: number, note: string): Promise<string> {
  if (!Number.isInteger(hours) || hours < 1 || hours > 72) throw new OrderError("bad_state");
  const id = randomId();
  try {
    await db.prepare("INSERT INTO reservations (id, saree_id, kind, note, expires_at) VALUES (?, ?, 'dm', ?, ?)")
      .bind(id, sareeId, note.slice(0, 200), addMinutes(new Date(), hours * 60).toISOString()).run();
  } catch (err) {
    if (isDbError(err, "not_available") || isDbError(err, "UNIQUE")) throw new OrderError("not_available", [sareeId]);
    throw err;
  }
  await audit(db, { actor, action: "hold.dm", target: sareeId, details: { hours } });
  return id;
}

export async function releaseHold(db: Db, actor: string, reservationId: string): Promise<void> {
  const r = await db.prepare("UPDATE reservations SET status = 'released' WHERE id = ? AND status = 'active' AND order_id IS NULL").bind(reservationId).run();
  if (r.meta.changes !== 1) throw new OrderError("bad_state");
  await audit(db, { actor, action: "hold.release", target: reservationId });
}

export async function activeHolds(db: Db) {
  return (await db.prepare(`SELECT r.id, r.kind, r.note, r.expires_at AS expiresAt, r.order_id AS orderId, s.sku, s.title, s.id AS sareeId
    FROM reservations r JOIN sarees s ON s.id = r.saree_id WHERE r.status = 'active' ORDER BY r.expires_at`).all<{
      id: string; kind: string; note: string; expiresAt: string; orderId: string | null; sku: string; title: string; sareeId: string }>()).results;
}

// ───────── Admin lists ─────────
export interface AdminOrderRow { id: string; number: number; status: OrderStatus; source: string; totalCents: number; createdAt: string;
  payReference: string; payExpiresAt: string; customerSaysPaidAt: string | null; contactName: string; contactPhone: string }

export async function adminOrders(db: Db, status: string, limit = 100): Promise<AdminOrderRow[]> {
  return (await db.prepare(`SELECT id, number, status, source, total_cents AS totalCents, created_at AS createdAt, pay_reference AS payReference,
    pay_expires_at AS payExpiresAt, customer_says_paid_at AS customerSaysPaidAt, contact_name AS contactName, contact_phone AS contactPhone
    FROM orders WHERE (?1 = '' OR status = ?1) ORDER BY (customer_says_paid_at IS NULL), created_at DESC LIMIT ?2`).bind(status, limit).all<AdminOrderRow>()).results;
}

export interface AdminOrderDetail {
  id: string; number: number; status: OrderStatus; source: string; contactName: string; contactPhone: string; line1: string; line2: string;
  postalCode: string; delivery: "ship" | "collect"; subtotalCents: number; shippingCents: number; discountCents: number; totalCents: number;
  payReference: string; payExpiresAt: string; customerSaysPaidAt: string | null; courier: string; trackingUrl: string; note: string;
  customerId: string | null; createdAt: string;
}

export async function adminOrder(db: Db, id: string) {
  const o = await db.prepare(`SELECT id, number, status, source, contact_name AS contactName, contact_phone AS contactPhone, ship_line1 AS line1,
    ship_line2 AS line2, ship_postal AS postalCode, delivery, subtotal_cents AS subtotalCents, shipping_cents AS shippingCents,
    discount_cents AS discountCents, total_cents AS totalCents, pay_reference AS payReference, pay_expires_at AS payExpiresAt,
    customer_says_paid_at AS customerSaysPaidAt, courier, tracking_url AS trackingUrl, note, customer_id AS customerId, created_at AS createdAt
    FROM orders WHERE id = ?`).bind(id).first<AdminOrderDetail>();
  if (!o) return null;
  const [items, events, payments, invoices, returns] = await Promise.all([
    db.prepare(SQL_ORDER_ITEMS).bind(id).all<OrderSummary["items"][number]>(),
    db.prepare("SELECT from_status AS fromStatus, to_status AS toStatus, actor, reason, at FROM order_events WHERE order_id = ? ORDER BY id").bind(id)
      .all<{ fromStatus: string | null; toStatus: string; actor: string; reason: string; at: string }>(),
    db.prepare("SELECT kind, amount_cents AS amountCents, reference, reason, actor, at FROM payments WHERE order_id = ? ORDER BY at").bind(id).all<{ kind: string; amountCents: number; reference: string; reason: string; actor: string; at: string }>(),
    db.prepare("SELECT number, kind, amount_cents AS amountCents, issued_at AS issuedAt FROM invoices WHERE order_id = ? ORDER BY issued_at").bind(id).all<{ number: string; kind: string; amountCents: number; issuedAt: string }>(),
    db.prepare("SELECT id, reason, photo_keys AS photoKeys, decision, created_at AS createdAt FROM returns WHERE order_id = ?").bind(id).all<{ id: string; reason: string; photoKeys: string; decision: string | null; createdAt: string }>(),
  ]);
  return { ...o, items: items.results, events: events.results, payments: payments.results, invoices: invoices.results, returns: returns.results };
}

// ───────── Outbox (owner alerts; ids only) ─────────
export async function enqueue(db: Db, kind: string, payload: Record<string, string>): Promise<void> {
  await db.prepare("INSERT INTO outbox (kind, payload) VALUES (?, ?)").bind(kind, JSON.stringify(payload)).run();
}

export async function pendingOutbox(db: Db, limit = 20) {
  return (await db.prepare("SELECT id, kind, payload, attempts FROM outbox WHERE sent_at IS NULL AND attempts < 5 ORDER BY id LIMIT ?").bind(limit)
    .all<{ id: number; kind: string; payload: string; attempts: number }>()).results;
}

export async function markOutbox(db: Db, id: number, sent: boolean): Promise<void> {
  await db.prepare(sent ? "UPDATE outbox SET sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), attempts = attempts + 1 WHERE id = ?"
    : "UPDATE outbox SET attempts = attempts + 1 WHERE id = ?").bind(id).run();
}
