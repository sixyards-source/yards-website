import { describe, it, expect } from "vitest";
import { seededDb, OWNER } from "./helpers.ts";
import { createIgDraft, importedPostKeys, getAdmin, setSareeStatus, updateSaree, listAdmin, TO_CONFIRM } from "../src/index.ts";
import { sareeInput } from "@sy/shared";

const base = { postKey: "1673000000:media/posts/a.jpg", takenAt: "2023-01-06T10:13:20.000Z", caption: "Silk saree — $98", title: "Silk saree",
  sku: null, priceCents: 9800, type: null, fabric: "Silk", weave: null, bodyColour: null, occasion: null };

describe("instagram drafts", () => {
  it("creates a draft that needs review, once per post", async () => {
    const db = seededDb();
    const a = await createIgDraft(db, OWNER, base);
    expect(a.created).toBe(true);
    const b = await createIgDraft(db, OWNER, base);
    expect(b).toEqual({ id: a.id, created: false });
    expect(await importedPostKeys(db)).toContain(base.postKey);
    const s = (await getAdmin(db, a.id!))!;
    expect(s).toMatchObject({ status: "draft", source: "instagram", needsReview: 1, type: TO_CONFIRM, fabric: "Silk", priceCents: 9800, importNote: "Silk saree — $98" });
    expect(s.sku).toMatch(/^SY-IG-[0-9A-Z]{8}$/);
    expect((await listAdmin(db, { source: "instagram", review: true })).map((r) => r.id)).toEqual([a.id]);
  });

  it("blocks publishing until the owner saves the details", async () => {
    const db = seededDb();
    const { id } = await createIgDraft(db, OWNER, { ...base, postKey: "k2" });
    await expect(setSareeStatus(db, OWNER, id!, "available")).rejects.toThrow(/needs_review/);
    const s = (await getAdmin(db, id!))!;
    const input = sareeInput.parse({ sku: s.sku, title: "Red silk saree", type: "Banarasi", fabric: "Silk", bodyColour: "Red", priceCents: 9800 });
    await updateSaree(db, OWNER, id!, s.version, input);
    await setSareeStatus(db, OWNER, id!, "available");
    expect((await getAdmin(db, id!))!).toMatchObject({ status: "available", needsReview: 0 });
  });

  it("uses the SKU from the caption when it is free, otherwise generates one; short titles fall back to the date", async () => {
    const db = seededDb();
    const one = await createIgDraft(db, OWNER, { ...base, postKey: "k3", sku: "SY-IGTEST1", title: "" });
    expect((await getAdmin(db, one.id!))!).toMatchObject({ sku: "SY-IGTEST1", title: "Instagram post 06-01-2023" });
    const two = await createIgDraft(db, OWNER, { ...base, postKey: "k4", sku: "SY-IGTEST1" });
    expect((await getAdmin(db, two.id!))!.sku).toMatch(/^SY-IG-/);
  });
});
