import { describe, it, expect } from "vitest";
import { subscribeInput } from "../src/schemas.ts";

describe("subscribeInput", () => {
  it("normalises email and requires consent", () => {
    const ok = subscribeInput.safeParse({ email: "  Me@Example.COM ", interests: ["events"], consent: true });
    expect(ok.success && ok.data.email).toBe("me@example.com");
    expect(subscribeInput.safeParse({ email: "me@example.com", consent: false }).success).toBe(false);
    expect(subscribeInput.safeParse({ email: "not-an-email", consent: true }).success).toBe(false);
  });
  it("rejects unknown interests and extra fields", () => {
    expect(subscribeInput.safeParse({ email: "a@b.co", interests: ["spam"], consent: true }).success).toBe(false);
    expect(subscribeInput.safeParse({ email: "a@b.co", consent: true, admin: true }).success).toBe(false);
  });
});
