import { describe, it, expect } from "vitest";
import { seededDb, OWNER } from "./helpers.ts";
import { createIgDraft, importedPostKeys, getAdmin, setSareeStatus, updateSaree, listAdmin, approveDraft, rereadCaption, addAttribute, TO_CONFIRM } from "../src/index.ts";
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

  it("bulk approve: refuses placeholders, saves quick edits, publishes", async () => {
    const db = seededDb();
    const { id } = await createIgDraft(db, OWNER, { ...base, postKey: "k-bulk", priceCents: null });
    expect(await approveDraft(db, OWNER, id!, {}, "available")).toMatch(/To confirm/);
    expect(await approveDraft(db, OWNER, id!, { type: "Banarasi", bodyColour: "Red" }, "available")).toMatch(/placeholder/);
    expect(await approveDraft(db, OWNER, id!, { type: "Banarasi", bodyColour: "Red", priceCents: 12500 }, "available")).toBeNull();
    expect(await getAdmin(db, id!)).toMatchObject({ status: "available", needsReview: 0, priceCents: 12500, type: "Banarasi" });
  });

  it("re-read captions fills only fields still to confirm, with the current lists", async () => {
    const db = seededDb();
    const { id } = await createIgDraft(db, OWNER, { ...base, postKey: "k-reread", caption: "Paithani silk saree in purple — S$140", fabric: "Silk" });
    expect(await rereadCaption(db, OWNER, id!)).toBe(false); // nothing in the lists matches yet
    await addAttribute(db, OWNER, "type", "Paithani");
    await addAttribute(db, OWNER, "body_colour", "Purple");
    expect(await rereadCaption(db, OWNER, id!)).toBe(true);
    expect(await getAdmin(db, id!)).toMatchObject({ type: "Paithani", bodyColour: "Purple", fabric: "Silk", priceCents: 9800, needsReview: 1 });
  });
});
