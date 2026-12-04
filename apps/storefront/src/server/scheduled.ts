/** Cron (every 5 min): release expired holds and expire unpaid orders, then send owner alerts from the outbox. */
import type { Db } from "@sy/db";

export async function runScheduled(env: Env): Promise<void> {
  const db = env.DB as unknown as Db;
  const { expireOverdue } = await import("@sy/db");
  const n = await expireOverdue(db, new Date());
  if (n) console.log(JSON.stringify({ job: "expire", orders: n }));
}
