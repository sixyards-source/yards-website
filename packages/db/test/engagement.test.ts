import { describe, it, expect } from "vitest";
import { seededDb, OWNER } from "./helpers.ts";
import { rateLimit, createEnquiry, listEnquiries, createCustomer, createOrder, confirmPayment, setFulfilment, createReview,
  moderateReview, adminReviews, publishedReviews, publishPolicy, currentPolicy, financeSummary, reconciliation, requestReturn, decideReturn, receiveReturn, refund, toCsv, subscribe, listSubscribers, removeSubscriber } from "../src/index.ts";

describe("engagement", () => {
  it("rate limits per window", async () => {
    const db = seededDb();
    const t = Date.UTC(2026, 11, 4, 0, 0, 0);
    for (let i = 0; i < 3; i++) expect(await rateLimit(db, "track:x", 3, 60, t)).toBe(true);
    expect(await rateLimit(db, "track:x", 3, 60, t)).toBe(false);
    expect(await rateLimit(db, "track:x", 3, 60, t + 61_000)).toBe(true);
  });

  it("stores enquiries and queues an owner alert with ids only", async () => {
    const db = seededDb();
    await createEnquiry(db, { kind: "saree", sareeId: "DEMO0000000000000000000001", name: "N", phone: "91234567", message: "Is it soft?" });
    expect((await listEnquiries(db, "new"))[0]?.sku).toBe("SY-DEMO-001");
    const out = db.raw.prepare("SELECT payload FROM outbox WHERE kind = 'enquiry.created'").get() as { payload: string };
    expect(out.payload).not.toContain("91234567");
  });

  it("only verified buyers review; reviews need moderation", async () => {
    const db = seededDb();
    const c = await createCustomer(db, {});
    const sid = "DEMO0000000000000000000001";
    const o = await createOrder(db, "k", { items: [sid], name: "N", phone: "91234567", delivery: "collect", line1: "", line2: "", postalCode: "", note: "", idempotencyKey: null, customerId: c });
    await expect(createReview(db, c, { orderId: o.id, sareeId: sid, rating: 5, body: "Lovely", displayName: "A" })).rejects.toThrow("not_verified");
    await confirmPayment(db, OWNER, o.id, { reference: "", reason: "" });
    for (const s of ["packed", "shipped", "delivered"] as const) await setFulfilment(db, OWNER, o.id, s);
    await createReview(db, c, { orderId: o.id, sareeId: sid, rating: 5, body: "Lovely", displayName: "A" });
    expect(await publishedReviews(db, sid)).toHaveLength(0);
    await moderateReview(db, OWNER, (await adminReviews(db))[0]!.id, "published");
    expect(await publishedReviews(db, sid)).toHaveLength(1);
    const f = await financeSummary(db, "2000-01-01", "2100-01-01");
    expect(f.received).toBeGreaterThan(0);
    expect(f.costOfGoods).toBe(Math.floor(f.received / 2));
    expect((await reconciliation(db, "2000-01-01", "2100-01-01"))).toHaveLength(1);
  });

  it("finance leaves out the cost of goods of fully refunded orders", async () => {
    const db = seededDb();
    const sid = "DEMO0000000000000000000002";
    const o = await createOrder(db, "k", { items: [sid], name: "N", phone: "91234567", delivery: "collect", line1: "", line2: "", postalCode: "", note: "", idempotencyKey: null, customerId: null });
    await confirmPayment(db, OWNER, o.id, { reference: "", reason: "" });
    const before = await financeSummary(db, "2000-01-01", "2100-01-01");
    expect(before.costOfGoods).toBeGreaterThan(0);
    for (const s of ["packed", "shipped", "delivered"] as const) await setFulfilment(db, OWNER, o.id, s);
    await requestReturn(db, null, o.id, "Colour differs", [], 7);
    await decideReturn(db, OWNER, o.id, true);
    await receiveReturn(db, OWNER, o.id);
    await refund(db, OWNER, o.id, { amountCents: before.received, reference: "PN", reason: "Return", kind: "full" });
    const after = await financeSummary(db, "2000-01-01", "2100-01-01");
    expect(after.net).toBe(0);
    expect(after.costOfGoods).toBe(0);
    expect(after.grossMargin).toBe(0);
  });

  it("versions policies", async () => {
    const db = seededDb();
    await publishPolicy(db, OWNER, "privacy", "v1");
    await publishPolicy(db, OWNER, "privacy", "v2");
    expect(await currentPolicy(db, "privacy")).toMatchObject({ version: 2, body: "v2" });
  });

  it("neutralises formulas in CSV export", () => {
    expect(toCsv([{ a: "=SUM(1)", b: "x,y", c: -5 }])).toBe(`a,b,c\n'=SUM(1),"x,y",-5`);
    expect(toCsv([{ a: "-1+1|cmd", b: "-12.50", c: "+6591234567" }])).toBe(`a,b,c\n'-1+1|cmd,-12.50,'+6591234567`);
  });
});

describe("newsletter", () => {
  it("stores one row per email, updates interests, never duplicates", async () => {
    const db = seededDb();
    await subscribe(db, "a@example.test", ["events"], "v1");
    await subscribe(db, "A@Example.test", ["events", "pop_ups", "events"], "v1");
    const rows = await listSubscribers(db);
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.interests)).toEqual(["events", "pop_ups"]);
  });
  it("can be removed with an audit entry", async () => {
    const db = seededDb();
    await subscribe(db, "b@example.test", [], "v1");
    const [row] = await listSubscribers(db);
    await removeSubscriber(db, "staff:x", row!.id);
    expect(await listSubscribers(db)).toHaveLength(0);
  });
});
