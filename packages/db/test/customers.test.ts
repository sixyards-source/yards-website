import { describe, it, expect } from "vitest";
import { seededDb } from "./helpers.ts";
import { createCustomer, createSession, sessionCustomer, endSession, endAllSessions, putChallenge, takeChallenge,
  wishlistAdd, wishlistIds, addAddress, addresses, recordConsent, latestConsents, exportData, deleteAccount, createOrder,
  addPasskey, removePasskey, mergeCustomers } from "../src/index.ts";

describe("customers", () => {
  it("stores only token hashes and revokes sessions", async () => {
    const db = seededDb();
    const id = await createCustomer(db, { name: "A" });
    const s = await createSession(db, id);
    expect((await sessionCustomer(db, s.token))?.id).toBe(id);
    const stored = db.raw.prepare("SELECT token_hash FROM sessions").get() as { token_hash: string };
    expect(stored.token_hash).not.toBe(s.token);
    await endSession(db, s.token);
    expect(await sessionCustomer(db, s.token)).toBeNull();
    const s2 = await createSession(db, id);
    await endAllSessions(db, id);
    expect(await sessionCustomer(db, s2.token)).toBeNull();
  });

  it("uses challenges once", async () => {
    const db = seededDb();
    const c = await putChallenge(db, "oidc", { state: "x" });
    expect(await takeChallenge(db, "oidc", c)).toEqual({ state: "x" });
    expect(await takeChallenge(db, "oidc", c)).toBeNull();
    expect(await takeChallenge(db, "webauthn_auth", await putChallenge(db, "oidc", {}))).toBeNull();
  });

  it("merges guest wishlist ignoring unknown ids; caps addresses", async () => {
    const db = seededDb();
    const id = await createCustomer(db, {});
    await wishlistAdd(db, id, ["DEMO0000000000000000000001", "NOPE0000000000000000000000"]);
    expect(await wishlistIds(db, id)).toEqual(["DEMO0000000000000000000001"]);
    for (let i = 0; i < 5; i++) await addAddress(db, id, { label: "", line1: `${i} Road`, line2: "", postalCode: "123456" });
    await expect(addAddress(db, id, { label: "", line1: "x", line2: "", postalCode: "123456" })).rejects.toThrow();
    expect(await addresses(db, id)).toHaveLength(5);
  });

  it("keeps the latest consent and exports data", async () => {
    const db = seededDb();
    const id = await createCustomer(db, {});
    await recordConsent(db, id, "newsletter", true);
    await recordConsent(db, id, "newsletter", false);
    expect(await latestConsents(db, id)).toEqual({ newsletter: false });
    const e = await exportData(db, id);
    expect(e.consents).toHaveLength(2);
  });

  it("refuses deletion with open orders, then anonymises", async () => {
    const db = seededDb();
    const id = await createCustomer(db, { name: "Real Name" });
    const o = await createOrder(db, "k", { items: ["DEMO0000000000000000000001"], name: "Real Name", phone: "91234567", delivery: "collect",
      line1: "", line2: "", postalCode: "", note: "", idempotencyKey: null, customerId: id });
    expect(await deleteAccount(db, id)).toEqual({ ok: false, reason: "open_orders" });
    db.raw.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(o.id);
    expect(await deleteAccount(db, id)).toEqual({ ok: true });
    const row = db.raw.prepare("SELECT contact_name, contact_phone FROM orders WHERE id = ?").get(o.id) as Record<string, string>;
    expect(row).toEqual({ contact_name: "Deleted", contact_phone: "00000000" });
  });

  it("never removes the last way to sign in; merges accounts", async () => {
    const db = seededDb();
    const a = await createCustomer(db, {});
    await addPasskey(db, { id: "cred1", customerId: a, publicKey: "pk", counter: 0, transports: "" });
    expect(await removePasskey(db, a, "cred1")).toBe(false);
    const b = await createCustomer(db, {});
    await wishlistAdd(db, b, ["DEMO0000000000000000000002"]);
    await mergeCustomers(db, "owner", a, b);
    expect(await wishlistIds(db, a)).toEqual(["DEMO0000000000000000000002"]);
  });
});
