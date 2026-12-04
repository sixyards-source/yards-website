import { describe, it, expect } from "vitest";
import { seededDb, OWNER } from "./helpers.ts";
import { createSaree, updateSaree, getAdmin, setSareeStatus, setPrivate, getPrivate, belowFloor, addPhoto,
  PHOTO_MAX_PER_SAREE, verifyAudit, sareeBySlug, dryRunCsv, commitCsv } from "../src/index.ts";
import { sareeInput } from "@sy/shared";

const input = sareeInput.parse({ sku: "SY-100", title: "Silk blend banarasi", type: "Banarasi", fabric: "Silk blend", bodyColour: "Red", priceCents: 9800 });

describe("inventory", () => {
  it("creates as draft (not public), then publishes", async () => {
    const db = seededDb();
    const id = await createSaree(db, OWNER, input);
    const s = await getAdmin(db, id);
    expect(s?.status).toBe("draft");
    expect(await sareeBySlug(db, s!.slug)).toBeNull();
    await setSareeStatus(db, OWNER, id, "available");
    expect((await sareeBySlug(db, s!.slug))?.price).toBe(9800);
  });

  it("rejects stale updates and illegal transitions", async () => {
    const db = seededDb();
    const id = await createSaree(db, OWNER, input);
    await updateSaree(db, OWNER, id, 1, { ...input, priceCents: 9900 });
    await expect(updateSaree(db, OWNER, id, 1, input)).rejects.toThrow("stale");
    await expect(setSareeStatus(db, OWNER, id, "sold")).rejects.toThrow("Illegal");
    await expect(setSareeStatus(db, OWNER, id, "reserved")).rejects.toThrow("use_reservations");
  });

  it("computes floor and safe discount from private cost", async () => {
    const db = seededDb();
    const id = await createSaree(db, OWNER, input);
    await setPrivate(db, OWNER, id, { costCents: 5000, supplier: "", notes: "" });
    const p = await getPrivate(db, id);
    expect(p?.floorCents).toBe(7500); // (50 + 10) * 1.25
    expect(p?.safeDiscountCents).toBe(2300);
    expect(await belowFloor(db, id, 7000)).toBe(true);
  });

  it("caps photos per piece", async () => {
    const db = seededDb();
    const id = await createSaree(db, OWNER, input);
    for (let i = 0; i < PHOTO_MAX_PER_SAREE; i++) await addPhoto(db, OWNER, { sareeId: id, key: `p/${id}/${i}.webp`, alt: "", width: 1200, height: 1600, bytes: 100_000 });
    await expect(addPhoto(db, OWNER, { sareeId: id, key: "x", alt: "", width: 1, height: 1, bytes: 1 })).rejects.toThrow("too_many_photos");
  });

  it("keeps an intact, append-only audit chain", async () => {
    const db = seededDb();
    const id = await createSaree(db, OWNER, input);
    await setSareeStatus(db, OWNER, id, "available");
    expect(await verifyAudit(db)).toBeNull();
    expect(() => db.raw.exec("UPDATE audit_log SET action = 'x'")).toThrow("append_only");
    expect(() => db.raw.exec("DELETE FROM audit_log")).toThrow("append_only");
    const stock = db.raw.prepare("SELECT count(*) n FROM stock_events WHERE saree_id = ?").get(id) as { n: number };
    expect(stock.n).toBe(1);
  });
});

describe("CSV import", () => {
  const header = "sku,title,type,fabric,bodyColour,priceSGD";
  it("reports row errors on dry run and imports nothing", async () => {
    const db = seededDb();
    const csv = `${header}\nSY-200,"Kanjivaram, gold border",Kanjivaram,Silk,Green,120\nSY-DEMO-001,Dup,Banarasi,Silk,Red,98\nSY-201,=HYPERLINK(1),Linen,Linen,Blue,50\n`;
    const r = await dryRunCsv(db, csv);
    expect(r.map((x) => x.ok)).toEqual([true, false, false]);
    expect(r[0]?.input?.title).toBe("Kanjivaram, gold border");
    expect("errors" in (await commitCsv(db, OWNER, csv))).toBe(true);
  });
  it("imports a clean file as drafts", async () => {
    const db = seededDb();
    expect(await commitCsv(db, OWNER, `${header}\nSY-300,Tussar sample,Tussar,Silk,Yellow,150.50\n`)).toEqual({ created: 1 });
  });
  it("rejects unknown columns", async () => {
    const db = seededDb();
    expect((await dryRunCsv(db, `${header},costSGD\n`))[0]?.errors.header).toContain("costSGD");
  });
});
