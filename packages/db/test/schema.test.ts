import { describe, it, expect } from "vitest";
import { createTestDb } from "./sqlite-d1.ts";

describe("migrations", () => {
  it("apply cleanly and seed settings", async () => {
    const db = createTestDb();
    const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind("hold_minutes").first<{ value: string }>();
    expect(row?.value).toBe("120");
  });
});
