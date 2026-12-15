import { describe, it, expect } from "vitest";
import { seededDb, OWNER } from "./helpers.ts";
import { createOrder, orderSummary, expireOverdue, confirmPayment, rejectPayment, markCustomerPaid, findForTracking,
  setFulfilment, refund, requestReturn, decideReturn, receiveReturn, holdForDm, releaseHold, extendHold, reverseOrder,
  OrderError, sareeBySlug, type NewOrder } from "../src/index.ts";

const KEY = "test-phone-key";
const order = (items: string[], extra: Partial<NewOrder> = {}): NewOrder => ({
  items, name: "Test Buyer", phone: "91234567", delivery: "ship", line1: "1 Test Road", line2: "", postalCode: "123456",
  note: "", idempotencyKey: null, customerId: null, ...extra,
});
const ID1 = "DEMO0000000000000000000001";
const ID2 = "DEMO0000000000000000000002";
const status = async (db: ReturnType<typeof seededDb>, slug: string) => (await sareeBySlug(db, slug))?.status;

describe("orders and holds", () => {
  it("allows at most two unpaid web orders per phone number; staff orders are exempt", async () => {
    const db = seededDb();
    await createOrder(db, KEY, order([ID1]));
    await createOrder(db, KEY, order([ID2]));
    await expect(createOrder(db, KEY, order(["DEMO0000000000000000000003"]))).rejects.toMatchObject({ code: "too_many_pending" });
    await expect(createOrder(db, KEY, order(["DEMO0000000000000000000003"], { phone: "81234567" }))).resolves.toMatchObject({ reused: false });
    await expect(createOrder(db, KEY, order(["DEMO0000000000000000000004"], { source: "whatsapp" }))).resolves.toMatchObject({ reused: false });
  });
  it("prices from the database and holds pieces", async () => {
    const db = seededDb();
    const { id } = await createOrder(db, KEY, order([ID1, ID2]));
    const s = await orderSummary(db, id);
    expect(s?.status).toBe("pending_payment");
    expect(s?.totalCents).toBe(s!.items.reduce((a, i) => a + i.priceCents, 0));
    expect(await status(db, "demo-1")).toBe("reserved");
  });

  it("lets exactly one of 50 parallel buyers hold a piece", async () => {
    const db = seededDb();
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => createOrder(db, KEY, order([ID1]))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason instanceof OrderError)).toBe(true);
  });

  it("is idempotent on retry", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1], { idempotencyKey: "retry-key-0123456789" }));
    const b = await createOrder(db, KEY, order([ID1], { idempotencyKey: "retry-key-0123456789" }));
    expect(b).toEqual({ ...a, reused: true });
  });

  it("refuses sold, coming-soon (India) and unknown pieces atomically", async () => {
    const db = seededDb();
    await expect(createOrder(db, KEY, order([ID2, "DEMO0000000000000000000005"]))).rejects.toThrow("not_available"); // 5 is sold
    expect(await status(db, "demo-2")).toBe("available"); // rolled back
    await expect(createOrder(db, KEY, order(["DEMO0000000000000000000006"]))).rejects.toThrow("not_available"); // coming soon / IN
  });

  it("expires unpaid orders and frees pieces, but waits when the customer said they paid", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    const b = await createOrder(db, KEY, order([ID2]));
    await markCustomerPaid(db, b.id);
    expect(await expireOverdue(db, new Date(Date.now() + 3 * 3600_000))).toBe(1);
    expect((await orderSummary(db, a.id))?.status).toBe("expired");
    expect(await status(db, "demo-1")).toBe("available");
    expect(await status(db, "demo-2")).toBe("reserved");
  });

  it("confirms payment: sold, invoice issued, gapless numbers", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    const b = await createOrder(db, KEY, order([ID2]));
    expect(b.number).toBe(a.number + 1);
    await confirmPayment(db, OWNER, a.id, { reference: "SY123", reason: "Seen in bank app" });
    expect(await status(db, "demo-1")).toBe("sold");
    const inv = db.raw.prepare("SELECT number FROM invoices").all() as { number: string }[];
    expect(inv.map((i) => i.number)).toEqual(["INV-000001"]);
    await expect(confirmPayment(db, OWNER, a.id, { reference: "", reason: "" })).rejects.toThrow("bad_state");
  });

  it("an order can hold only one payment, so a racing second confirmation fails as a whole", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    await confirmPayment(db, OWNER, a.id, { reference: "R1", reason: "ok" });
    // What the second of two simultaneous confirmations would write after both read "pending_payment":
    expect(() => db.raw.prepare("INSERT INTO payments (id, order_id, kind, amount_cents, reference, reason, actor) VALUES ('X', ?, 'payment', 100, 'R2', '', 'o')").run(a.id))
      .toThrow("UNIQUE constraint failed: payments");
    expect(db.raw.prepare("SELECT count(*) AS n FROM invoices").get()).toEqual({ n: 1 });
  });

  it("rejects payment and releases holds", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    await rejectPayment(db, OWNER, a.id, "Not received");
    expect(await status(db, "demo-1")).toBe("available");
  });

  it("tracks only with the matching phone", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    expect(await findForTracking(db, KEY, a.number, "+65 9123 4567")).toBe(a.id);
    expect(await findForTracking(db, KEY, a.number, "81234567")).toBeNull();
  });

  it("runs fulfilment, return and refund with limits", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    await confirmPayment(db, OWNER, a.id, { reference: "R", reason: "ok" });
    await setFulfilment(db, OWNER, a.id, "packed");
    await expect(setFulfilment(db, OWNER, a.id, "shipped", { trackingUrl: "javascript:alert(1)" })).rejects.toThrow();
    await setFulfilment(db, OWNER, a.id, "shipped", { courier: "Ninja Van", trackingUrl: "https://example.test/t/1" });
    await setFulfilment(db, OWNER, a.id, "delivered");
    await requestReturn(db, null, a.id, "Colour differs", [], 7);
    await decideReturn(db, OWNER, a.id, true);
    await receiveReturn(db, OWNER, a.id);
    const total = (await orderSummary(db, a.id))!.totalCents;
    await expect(refund(db, OWNER, a.id, { amountCents: total + 1, reference: "", reason: "x", kind: "full" })).rejects.toThrow("amount");
    await refund(db, OWNER, a.id, { amountCents: total, reference: "PN1", reason: "Return", kind: "full" });
    expect((await orderSummary(db, a.id))?.status).toBe("refunded");
    expect(await status(db, "demo-1")).toBeUndefined(); // 'returned' is not public until re-listed
  });

  it("supports DM holds, release, extend and owner reversal", async () => {
    const db = seededDb();
    const h = await holdForDm(db, OWNER, ID1, 24, "IG buyer");
    await expect(createOrder(db, KEY, order([ID1]))).rejects.toThrow("not_available");
    const manual = await createOrder(db, KEY, order([ID1], { source: "instagram", takeOverHolds: true }));
    expect((await orderSummary(db, manual.id))?.source).toBe("instagram");
    await extendHold(db, OWNER, manual.id, 60);
    await confirmPayment(db, OWNER, manual.id, { reference: "R", reason: "ok" });
    await reverseOrder(db, OWNER, manual.id, "Customer cancelled before packing");
    expect((await orderSummary(db, manual.id))?.status).toBe("cancelled");
    const h2 = await holdForDm(db, OWNER, ID2, 2, "");
    await releaseHold(db, OWNER, h2);
    expect(await status(db, "demo-2")).toBe("available");
    expect(h).toBeTruthy();
  });

  it("alerts the owner once, however often 'I have paid' is posted", async () => {
    const db = seededDb();
    const a = await createOrder(db, "k", { items: ["DEMO0000000000000000000001"], name: "N", phone: "91234567", delivery: "collect", line1: "", line2: "", postalCode: "", note: "", idempotencyKey: null, customerId: null });
    await markCustomerPaid(db, a.id); await markCustomerPaid(db, a.id); await markCustomerPaid(db, a.id);
    const n = (db.raw.prepare("SELECT count(*) AS n FROM outbox WHERE kind = 'order.customer_paid'").get() as { n: number }).n;
    expect(n).toBe(1);
  });

  it("totals always match the item prices stored on the order", async () => {
    const db = seededDb();
    const a = await createOrder(db, "k", { items: ["DEMO0000000000000000000001", "DEMO0000000000000000000002"], name: "N", phone: "91234567", delivery: "collect", line1: "", line2: "", postalCode: "", note: "", idempotencyKey: null, customerId: null });
    const r = db.raw.prepare("SELECT subtotal_cents AS s, total_cents AS t, (SELECT sum(price_cents) FROM order_items WHERE order_id = o.id) AS i FROM orders o WHERE id = ?").get(a.id) as { s: number; t: number; i: number };
    expect(r.s).toBe(r.i);
    expect(r.t).toBe(r.i);
  });

  it("refunds add up: partial refunds accumulate and the database refuses any over-refund", async () => {
    const db = seededDb();
    const a = await createOrder(db, KEY, order([ID1]));
    await confirmPayment(db, OWNER, a.id, { reference: "R", reason: "ok" });
    const total = (await orderSummary(db, a.id))!.totalCents;
    const half = Math.floor(total / 2);
    await refund(db, OWNER, a.id, { amountCents: half, reference: "PN1", reason: "goodwill", kind: "goodwill" });
    await expect(refund(db, OWNER, a.id, { amountCents: total - half + 1, reference: "PN2", reason: "x", kind: "partial" })).rejects.toThrow("amount");
    // Simulates a racing refund that passed the app check: the trigger still blocks it.
    expect(() => db.raw.prepare("INSERT INTO payments (id, order_id, kind, amount_cents, reference, reason, actor) VALUES ('X', ?, 'refund', ?, '', 'race', 'x')").run(a.id, total)).toThrow(/over_refund/);
    await refund(db, OWNER, a.id, { amountCents: total - half, reference: "PN3", reason: "rest", kind: "partial" });
    const n = (db.raw.prepare("SELECT count(*) AS n FROM invoices WHERE order_id = ? AND kind = 'credit_note'").get(a.id) as { n: number }).n;
    expect(n).toBe(2);
  });
});
