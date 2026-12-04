import { describe, expect, it } from "vitest";
import { ACTIONS, can } from "../src/policy.ts";

describe("policy", () => {
  it("denies by default", () => {
    expect(can(null, "orders.read")).toBe(false);
    expect(can({ role: "owner", active: false }, "orders.read")).toBe(false);
  });
  it("owner can do everything", () => {
    for (const a of ACTIONS) expect(can({ role: "owner", active: true }, a)).toBe(true);
  });
  it("staff never sees cost, finance or reversals", () => {
    const staff = { role: "staff", active: true } as const;
    for (const a of ["inventory.cost.read", "inventory.cost.write", "finance.read", "reversals.write", "refunds.write"] as const) {
      expect(can(staff, a)).toBe(false);
    }
  });
  it("support is read-only without PII (except replying to enquiries)", () => {
    const support = { role: "support", active: true } as const;
    for (const a of ACTIONS) {
      const allowed = can(support, a);
      if (allowed) expect((a.endsWith(".read") && a !== "customers.pii.read") || a === "enquiries.write").toBe(true);
    }
  });
});
