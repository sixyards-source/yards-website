/** Retention purge (PDPA). Runs from the 5-minute cron at most once a day. Owner-set periods live in settings (defaults 5 y / 2 y). */
import { RETURN_KEY_RE } from "@sy/shared";
import type { Db } from "./db.ts";
import { getSettings } from "./settings.ts";
import { deleteAccount } from "./customers.ts";
import { audit } from "./audit.ts";

const yearsAgo = (now: Date, years: number): string => new Date(now.getTime() - years * 365.25 * 86_400_000).toISOString();
const daysAgo = (now: Date, days: number): string => new Date(now.getTime() - days * 86_400_000).toISOString();

const SQL_OLD_ORDERS = `UPDATE orders SET contact_name = 'Deleted', contact_phone = '00000000', phone_hash = '', ship_line1 = '', ship_line2 = '', ship_postal = '', note = ''
  WHERE updated_at < ?1 AND status IN ('completed','delivered','cancelled','expired','refunded','return_declined') AND contact_name != 'Deleted'`;
const SQL_OLD_ENQUIRIES = `DELETE FROM enquiries WHERE created_at < ?1 AND status IN ('replied','closed')`;
const SQL_OLD_UNSUBSCRIBED = `DELETE FROM subscribers WHERE unsubscribed_at IS NOT NULL AND unsubscribed_at < ?1`;
const SQL_OLD_OUTBOX = `DELETE FROM outbox WHERE (sent_at IS NOT NULL AND sent_at < ?1) OR (sent_at IS NULL AND created_at < ?2)`;
const SQL_INACTIVE = `SELECT id FROM customers WHERE status = 'active' AND coalesce(last_seen_at, created_at) < ?1 LIMIT 50`;
const SQL_RETURN_PHOTOS = `SELECT id, photo_keys AS photoKeys FROM returns WHERE decision IS NOT NULL AND created_at < ?1 AND photo_keys != '[]' LIMIT 50`;
const SQL_CLEAR_PHOTOS = `UPDATE returns SET photo_keys = '[]' WHERE id = ?`;

export interface PurgeResult { orders: number; enquiries: number; accounts: number; photoKeys: string[] }

/**
 * Anonymises old finished orders, deletes answered enquiries older than a year, deletes accounts inactive past the limit
 * (skipped while they have open orders) and returns the private R2 keys of long-closed returns for the caller to delete.
 * Invoices, payments and the audit log are kept: accounting law and tamper-evidence.
 */
export async function purgeExpired(db: Db, now = new Date()): Promise<PurgeResult> {
  const s = await getSettings(db);
  const orders = (await db.prepare(SQL_OLD_ORDERS).bind(yearsAgo(now, s.retention_order_years)).run()).meta.changes;
  const enquiries = (await db.prepare(SQL_OLD_ENQUIRIES).bind(yearsAgo(now, 1)).run()).meta.changes;

  await db.prepare(SQL_OLD_UNSUBSCRIBED).bind(daysAgo(now, 30)).run();
  await db.prepare(SQL_OLD_OUTBOX).bind(daysAgo(now, 30), daysAgo(now, 90)).run();

  let accounts = 0;
  for (const c of (await db.prepare(SQL_INACTIVE).bind(yearsAgo(now, s.retention_inactive_years)).all<{ id: string }>()).results) {
    if ((await deleteAccount(db, c.id)).ok) accounts++;
  }

  const photoKeys: string[] = [];
  for (const r of (await db.prepare(SQL_RETURN_PHOTOS).bind(daysAgo(now, 90)).all<{ id: string; photoKeys: string }>()).results) {
    try { photoKeys.push(...(JSON.parse(r.photoKeys) as string[]).filter((k) => RETURN_KEY_RE.test(k))); } catch { /* malformed: just clear it */ }
    await db.prepare(SQL_CLEAR_PHOTOS).bind(r.id).run();
  }

  if (orders || enquiries || accounts || photoKeys.length) {
    await audit(db, { actor: "system", action: "retention.purge", target: `orders=${orders} enquiries=${enquiries} accounts=${accounts} photos=${photoKeys.length}` });
  }
  return { orders, enquiries, accounts, photoKeys };
}
