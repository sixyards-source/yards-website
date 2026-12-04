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

  // Owner alerts: Cloudflare Email Routing to verified owner addresses only (free). Ids only, never customer details.
  const e = env as unknown as { ALERTS?: AlertBinding; ALERT_TO?: string; ALERT_FROM?: string; ADMIN_URL?: string };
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
