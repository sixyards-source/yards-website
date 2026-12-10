import { describe, it, expect } from "vitest";
import { seededDb } from "./helpers.ts";
import { launchReadiness, setSetting, publishPolicy } from "../src/index.ts";

describe("launchReadiness", () => {
  it("lists every owner item as to-do on a fresh database, then ticks them off", async () => {
    const db = seededDb();
    db.raw.prepare("DELETE FROM policy_versions").run();
    const before = await launchReadiness(db);
    expect(before.length).toBe(7);
    expect(before.every((i) => !i.ok)).toBe(true);
    for (const k of ["business_details", "delivery_promise", "dpo_contact", "story_text"] as const) await setSetting(db, k, "x");
    for (const slug of ["shipping-returns", "privacy", "terms"] as const) await publishPolicy(db, "owner", slug, "Body");
    expect((await launchReadiness(db)).every((i) => i.ok)).toBe(true);
  });
});
