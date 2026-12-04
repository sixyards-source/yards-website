/** Public queries must never touch cost, supplier, notes or customer PII. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PRIVATE = /saree_private|cost_cents|supplier|notes|customers|contact_|phone|ship_line|email|google_sub|addresses/i;

describe("leak guard", () => {
  it("catalogue.ts (public reads) references no private table or column", () => {
    const src = readFileSync(join(import.meta.dirname, "..", "src", "catalogue.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src.match(PRIVATE)).toBeNull();
  });
});
