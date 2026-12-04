import { describe, it, expect } from "vitest";
import { seededDb } from "./helpers.ts";
import { listSarees, sareeBySlug, facets, latestSarees, sareesByIds, relatedSarees, sitemapEntries, type ListQuery } from "../src/index.ts";

const base: ListQuery = { filters: {}, minCents: null, maxCents: null, availableOnly: false, q: "", sort: "newest", limit: 12, offset: 0 };

describe("public catalogue", () => {
  it("lists published pieces with sold last and paging", async () => {
    const db = seededDb();
    const { items, total } = await listSarees(db, { ...base, limit: 100 });
    expect(total).toBe(24);
    const firstSold = items.findIndex((s) => s.status === "sold");
    expect(items.slice(firstSold).every((s) => s.status === "sold")).toBe(true);
    expect((await listSarees(db, base)).items).toHaveLength(12);
  });

  it("filters by attribute JSON lists, price and availability", async () => {
    const db = seededDb();
    const r = await listSarees(db, { ...base, filters: { type: ["Banarasi"] }, limit: 100 });
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items.every((s) => s.type === "Banarasi")).toBe(true);
    const cheap = await listSarees(db, { ...base, maxCents: 9999, availableOnly: true, limit: 100 });
    expect(cheap.items.every((s) => s.price <= 9999 && s.status === "available")).toBe(true);
  });

  it("sorts by price", async () => {
    const db = seededDb();
    const r = await listSarees(db, { ...base, sort: "price-asc", availableOnly: true, limit: 100 });
    const prices = r.items.map((s) => s.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("searches without treating input as SQL", async () => {
    const db = seededDb();
    expect((await listSarees(db, { ...base, q: "sy-demo-001" })).total).toBe(1);
    expect((await listSarees(db, { ...base, q: "' OR 1=1 --" })).total).toBe(0);
  });

  it("hides drafts and withdrawn pieces", async () => {
    const db = seededDb();
    db.raw.exec("UPDATE sarees SET status = 'withdrawn' WHERE slug = 'demo-1'");
    expect(await sareeBySlug(db, "demo-1")).toBeNull();
    expect((await sitemapEntries(db)).some((e) => e.slug === "demo-1")).toBe(false);
  });

  it("loads facets, latest, by ids and related", async () => {
    const db = seededDb();
    expect((await facets(db)).type).toContain("Banarasi");
    expect((await latestSarees(db, 4)).every((s) => s.status !== "sold")).toBe(true);
    const one = await sareeBySlug(db, "demo-2");
    expect(one?.lengthM).toBe(6.3);
    expect((await sareesByIds(db, [one!.id])).map((s) => s.slug)).toEqual(["demo-2"]);
    expect((await relatedSarees(db, one!)).some((s) => s.id === one!.id)).toBe(false);
  });
});
