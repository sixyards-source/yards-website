/** Cron (every 5 min): release expired holds and expire unpaid orders, then send owner alerts from the outbox. */
import type { Db } from "@sy/db";

interface AlertBinding { send(msg: { to: string; from: string; subject: string; text: string }): Promise<unknown> }

const SUBJECT: Record<string, string> = {
  "order.created": "New order reserved", "order.customer_paid": "Customer says they have paid",
  "return.requested": "Return requested", "enquiry.created": "New enquiry",
};

export async function runScheduled(env: Env): Promise<void> {
  const db = env.DB as unknown as Db;
  const { expireOverdue, pendingOutbox, markOutbox } = await import("@sy/db");
  const n = await expireOverdue(db, new Date());
  if (n) console.log(JSON.stringify({ job: "expire", orders: n }));

  // Retention purge (PDPA): once a day, shortly after 03:00 Singapore time (19:00 UTC).
  const now = new Date();
  const last = await db.prepare("SELECT value FROM settings WHERE key = 'last_retention_run'").first<{ value: string }>();
  if (!last || now.getTime() - Date.parse(last.value) > 23 * 3600_000) {
    await db.prepare("INSERT INTO settings (key, value) VALUES ('last_retention_run', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?1").bind(now.toISOString()).run();
    const { purgeExpired } = await import("@sy/db");
    const r = await purgeExpired(db, now);
    const bucket = (env as unknown as { PRIVATE_FILES?: { delete(keys: string[]): Promise<void> } }).PRIVATE_FILES;
    if (bucket && r.photoKeys.length) await bucket.delete(r.photoKeys);
    console.log(JSON.stringify({ job: "retention", orders: r.orders, enquiries: r.enquiries, accounts: r.accounts, photos: r.photoKeys.length }));
  }

  // Owner alerts: Cloudflare Email Routing to verified owner addresses only (free). Ids only, never customer details.
  const e = env as unknown as { ALERTS?: AlertBinding; ALERT_TO?: string; ALERT_FROM?: string; ADMIN_URL?: string };
  const { recordCron } = await import("@sy/db");
  await recordCron(db, !!(e.ALERTS && e.ALERT_TO && e.ALERT_FROM));
  if (!e.ALERTS || !e.ALERT_TO || !e.ALERT_FROM) return;
  const admin = e.ADMIN_URL ?? "";
  for (const m of await pendingOutbox(db)) {
    let ok = false;
    try {
      const p = JSON.parse(m.payload) as Record<string, string>;
      const link = p.order ? `${admin}/orders/${p.order}` : `${admin}/`;
      await e.ALERTS.send({ to: e.ALERT_TO, from: e.ALERT_FROM, subject: `Six Yards: ${SUBJECT[m.kind] ?? m.kind}`, text: `${SUBJECT[m.kind] ?? m.kind}.\n\nOpen admin: ${link}\n` });
      ok = true;
    } catch (err) {
      console.log(JSON.stringify({ job: "outbox", id: m.id, error: err instanceof Error ? err.message : "send_failed" }));
    }
    await markOutbox(db, m.id, ok);
  }
}
