import { describe, it, expect } from "vitest";
import { dmy, phoneKey } from "../src/index.ts";

describe("dmy", () => {
  it("formats DD-MM-YYYY in Singapore time", () => {
    expect(dmy("2026-12-09T20:30:00Z")).toBe("10-12-2026");
    expect(dmy("2026-12-09T20:30:00Z", true)).toBe("10-12-2026, 04:30");
    expect(dmy("2026-12-09T20:30:00Z", true, " ")).toBe("10-12-2026 04:30");
    expect(dmy(null)).toBe("");
  });
});

describe("phoneKey", () => {
  it("uses the secret, a dev key outside production, and refuses production without one", () => {
    expect(phoneKey({ ENVIRONMENT: "production", PHONE_HASH_KEY: "k" })).toBe("k");
    expect(phoneKey({ ENVIRONMENT: "staging" })).toBe("dev-only-phone-key");
    expect(() => phoneKey({ ENVIRONMENT: "production" })).toThrow("PHONE_HASH_KEY missing");
  });
});

import { isId, decodePath, PHOTO_KEY_RE, RETURN_KEY_RE, randomId } from "../src/index.ts";
describe("ids and keys", () => {
  it("accepts generated ids and keys, rejects look-alikes", () => {
    const id = randomId();
    expect(isId(id)).toBe(true);
    expect(isId(id.toLowerCase())).toBe(false);
    expect(isId(`${id}0`)).toBe(false);
    expect(PHOTO_KEY_RE.test(`p/${id}/${randomId()}.webp`)).toBe(true);
    expect(PHOTO_KEY_RE.test(`r/${id}/${randomId()}.webp`)).toBe(false);
    expect(RETURN_KEY_RE.test(`r/${id}/${randomId()}.webp`)).toBe(true);
  });
  it("decodePath does not throw on malformed escapes", () => {
    expect(decodePath("a%20b")).toBe("a b");
    expect(decodePath("%E0%A4%A")).toBe("");
  });
});
