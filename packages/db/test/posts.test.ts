import { describe, it, expect } from "vitest";
import { seededDb } from "./helpers.ts";
import { savePost, publishedPosts, postBySlug, adminPosts, deletePost, postSlug, createCustomer, issueRecoveryCode, redeemRecoveryCode, verifyAudit } from "../src/index.ts";

const draft = { title: "Why Banarasi?", summary: "s", body: "## Heading\n\nText", status: "draft" as const };

describe("stories", () => {
  it("hides drafts from the public, publishes with a unique slug", async () => {
    const db = seededDb();
    db.raw.exec("DELETE FROM posts"); // the dev seed ships one demo story
    const a = await savePost(db, "staff:x", null, draft);
    expect(await publishedPosts(db)).toHaveLength(0);
    expect(await postBySlug(db, "why-banarasi")).toBeNull();
    await savePost(db, "staff:x", a, { ...draft, status: "published" });
    const b = await savePost(db, "staff:x", null, { ...draft, status: "published" });
    expect((await publishedPosts(db)).map((p) => p.slug).sort()).toEqual(["why-banarasi", "why-banarasi-2"]);
    expect((await postBySlug(db, "why-banarasi"))?.publishedAt).not.toBeNull();
    await savePost(db, "staff:x", b, draft); // unpublish
    expect(await publishedPosts(db)).toHaveLength(1);
    expect(await adminPosts(db)).toHaveLength(2);
    await deletePost(db, "staff:x", a);
    expect(await adminPosts(db)).toHaveLength(1);
    expect(await verifyAudit(db)).toBeNull();
  });
  it("makes safe slugs", () => {
    expect(postSlug("  Sungudi: Madurai's story! ")).toBe("sungudi-madurai-s-story");
    expect(postSlug("✨")).toBe("story");
  });
});

describe("recovery codes", () => {
  it("are single use, hashed, expire, and the newest replaces older ones", async () => {
    const db = seededDb();
    const id = await createCustomer(db, { name: "A" });
    const now = new Date("2026-12-10T00:00:00Z");
    const { code } = await issueRecoveryCode(db, "STAFF1", id, now);
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const stored = db.raw.prepare("SELECT code_hash FROM recovery_codes").all() as { code_hash: string }[];
    expect(stored).toHaveLength(1);
    expect(stored[0]!.code_hash).not.toContain(code.replaceAll("-", ""));
    expect(await redeemRecoveryCode(db, "AAAA-AAAA-AAAA", now)).toBeNull();
    expect(await redeemRecoveryCode(db, code.toLowerCase(), now)).toBe(id);
    expect(await redeemRecoveryCode(db, code, now)).toBeNull();

    const late = await issueRecoveryCode(db, "STAFF1", id, now);
    expect(await redeemRecoveryCode(db, late.code, new Date(now.getTime() + 16 * 60_000))).toBeNull();
    const first = await issueRecoveryCode(db, "STAFF1", id, now);
    const second = await issueRecoveryCode(db, "STAFF1", id, now);
    expect(await redeemRecoveryCode(db, first.code, now)).toBeNull();
    expect(await redeemRecoveryCode(db, second.code, now)).toBe(id);
  });
  it("refuses unknown customers", async () => {
    await expect(issueRecoveryCode(seededDb(), "S", "NOPE")).rejects.toThrow("not_found");
  });
});
