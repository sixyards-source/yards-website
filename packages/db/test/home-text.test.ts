import { describe, it, expect } from "vitest";
import { getHomeText, setHomeText, HOME_TEXT_DEFAULTS } from "../src/index.ts";
import { createTestDb } from "./sqlite-d1.ts";

describe("home page text", () => {
  it("returns defaults, saves edits, and resets blanks", async () => {
    const db = createTestDb();
    expect(await getHomeText(db)).toEqual(HOME_TEXT_DEFAULTS);
    await setHomeText(db, { home_heading: "New arrivals this week" });
    const t = await getHomeText(db);
    expect(t.home_heading).toBe("New arrivals this week");
    expect(t.home_intro).toBe(HOME_TEXT_DEFAULTS.home_intro);
    await setHomeText(db, { home_heading: "" });
    expect((await getHomeText(db)).home_heading).toBe(HOME_TEXT_DEFAULTS.home_heading);
  });
  it("rejects markup and over-long text", async () => {
    const db = createTestDb();
    await expect(setHomeText(db, { home_heading: "<b>x</b>" })).rejects.toThrow("bad_home_text");
    await expect(setHomeText(db, { home_intro: "x".repeat(201) })).rejects.toThrow("bad_home_text");
  });
});
