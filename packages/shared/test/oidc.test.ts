import { describe, it, expect } from "vitest";
import { checkIdClaims, type IdClaims } from "../src/oidc.ts";

const NOW = Date.parse("2026-12-10T00:00:00Z");
const ok: IdClaims = { iss: "https://accounts.google.com", aud: "client-1", sub: "123", exp: NOW / 1000 + 600, nonce: "n1" };

describe("checkIdClaims", () => {
  it("accepts a valid token", () => {
    expect(checkIdClaims(ok, "client-1", "n1", NOW)).toBe(true);
    expect(checkIdClaims({ ...ok, iss: "accounts.google.com" }, "client-1", "n1", NOW)).toBe(true);
  });
  it("rejects wrong issuer, audience, nonce, expiry or subject", () => {
    expect(checkIdClaims({ ...ok, iss: "https://evil.example" }, "client-1", "n1", NOW)).toBe(false);
    expect(checkIdClaims({ ...ok, aud: "other" }, "client-1", "n1", NOW)).toBe(false);
    expect(checkIdClaims({ ...ok, nonce: "x" }, "client-1", "n1", NOW)).toBe(false);
    expect(checkIdClaims({ ...ok, exp: NOW / 1000 - 1 }, "client-1", "n1", NOW)).toBe(false);
    expect(checkIdClaims({ ...ok, sub: "" }, "client-1", "n1", NOW)).toBe(false);
  });
  it("rejects when no nonce was saved", () => {
    const { nonce: _n, ...noNonce } = ok;
    expect(checkIdClaims(noNonce, "client-1", "", NOW)).toBe(false);
  });
});
