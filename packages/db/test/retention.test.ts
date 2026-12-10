import { describe, it, expect } from "vitest";
import { seededDb } from "./helpers.ts";
import { createCustomer, createOrder, createEnquiry, purgeExpired, verifyAudit } from "../src/index.ts";

const iso = (years: number, now: Date) => new Date(now.getTime() - years * 365.25 * 86_400_000).toISOString();
const NOW = new Date("2026-12-10T00:00:00Z");

async function order(db: ReturnType<typeof seededDb>, id: string, customerId: string | null) {
  return createOrder(db, "k", { items: [id], name: "Real Name", phone: "91234567", delivery: "ship", line1: "1 Test Road", line2: "", postalCode: "123456", note: "n", idempotencyKey: null, customerId });
}

describe("purgeExpired", () => {
  it("anonymises only old finished orders, keeps money records", async () => {
    const db = seededDb();
    const old = await order(db, "DEMO0000000000000000000001", null);
    const recent = await order(db, "DEMO0000000000000000000002", null);
    db.raw.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(iso(6, NOW), old.id);
    db.raw.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(iso(1, NOW), recent.id);
    const r = await purgeExpired(db, NOW);
    expect(r.orders).toBe(1);
    const get = (id: string) => db.raw.prepare("SELECT contact_name AS n, ship_line1 AS l, total_cents AS t FROM orders WHERE id = ?").get(id) as { n: string; l: string; t: number };
    expect(get(old.id)).toMatchObject({ n: "Deleted", l: "" });
    expect(get(old.id).t).toBeGreaterThan(0);
    expect(get(recent.id).n).toBe("Real Name");
    expect(await verifyAudit(db)).toBeNull();
  });

  it("never touches open orders, however old", async () => {
    const db = seededDb();
    const o = await order(db, "DEMO0000000000000000000001", null);
    db.raw.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").run(iso(9, NOW), o.id);
    expect((await purgeExpired(db, NOW)).orders).toBe(0);
  });

  it("deletes inactive accounts without open orders, keeps active ones", async () => {
    const db = seededDb();
    const gone = await createCustomer(db, { name: "Old" });
    const kept = await createCustomer(db, { name: "Recent" });
    const busy = await createCustomer(db, { name: "Busy" });
    await order(db, "DEMO0000000000000000000001", busy);
    for (const id of [gone, busy]) db.raw.prepare("UPDATE customers SET created_at = ?, last_seen_at = NULL WHERE id = ?").run(iso(3, NOW), id);
    const r = await purgeExpired(db, NOW);
    expect(r.accounts).toBe(1);
    const status = (id: string) => (db.raw.prepare("SELECT status FROM customers WHERE id = ?").get(id) as { status: string }).status;
    expect([status(gone), status(kept), status(busy)]).toEqual(["deleted", "active", "active"]);
  });

  it("drops answered enquiries older than a year and returns old return-photo keys", async () => {
    const db = seededDb();
    const e1 = await createEnquiry(db, { kind: "general", name: "A", phone: "81234567", message: "hi" });
    const e2 = await createEnquiry(db, { kind: "general", name: "B", phone: "81234567", message: "hi" });
    db.raw.prepare("UPDATE enquiries SET status = 'closed', created_at = ? WHERE id = ?").run(iso(2, NOW), e1);
    db.raw.prepare("UPDATE enquiries SET created_at = ? WHERE id = ?").run(iso(2, NOW), e2); // still 'new': kept
    const o = await order(db, "DEMO0000000000000000000001", null);
    const key = `r/${o.id}/${"A".repeat(26)}.webp`;
    db.raw.prepare("INSERT INTO returns (id, order_id, reason, photo_keys, decision, created_at) VALUES ('R1', ?, 'x', ?, 'approved', ?)")
      .run(o.id, JSON.stringify([key, "../../etc/passwd"]), new Date(NOW.getTime() - 100 * 86_400_000).toISOString());
    const r = await purgeExpired(db, NOW);
    expect(r.enquiries).toBe(1);
    expect(r.photoKeys).toEqual([key]);
    expect((db.raw.prepare("SELECT photo_keys AS k FROM returns WHERE id = 'R1'").get() as { k: string }).k).toBe("[]");
  });

  it("purges old sent and long-failed outbox rows, keeps recent ones", async () => {
    const db = seededDb();
    const ins = db.raw.prepare("INSERT INTO outbox (kind, payload, sent_at, created_at) VALUES ('x','{}',?,?)");
    const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
    ins.run(ago(40), ago(40)); ins.run(ago(5), ago(5)); ins.run(null, ago(100)); ins.run(null, ago(10));
    await purgeExpired(db, NOW);
    expect((db.raw.prepare("SELECT count(*) AS n FROM outbox").get() as { n: number }).n).toBe(2);
  });
});
