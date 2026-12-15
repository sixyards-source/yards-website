import { describe, it, expect, beforeEach } from "vitest";
import { totp, verifyTotp, base32Decode, base32Encode, verifyAccessJwt, resetJwksCache } from "../src/auth.ts";

describe("TOTP", () => {
  // RFC 6238 test vector (SHA-1, secret "12345678901234567890").
  const secret = base32Encode(new TextEncoder().encode("12345678901234567890"));
  it("matches the RFC vector", async () => {
    expect(await totp(secret, 59_000)).toBe("287082");
    expect(await totp(secret, 1111111109_000)).toBe("081804");
  });
  it("accepts ±1 step and rejects others", async () => {
    const code = await totp(secret, 1_000_000_000_000);
    expect(await verifyTotp(secret, code, 1_000_000_030_000)).toBe(true);
    expect(await verifyTotp(secret, code, 1_000_000_120_000)).toBe(false);
    expect(await verifyTotp(secret, "abc123")).toBe(false);
  });
  it("round-trips base32", () => {
    expect(new TextDecoder().decode(base32Decode(base32Encode(new TextEncoder().encode("hi there"))))).toBe("hi there");
  });
});

describe("Access JWT", () => {
  const team = "example.cloudflareaccess.com";
  const aud = "aud-tag";
  let keys: CryptoKeyPair;
  let jwk: JsonWebKey;
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function sign(claims: Record<string, unknown>, kid = "k1") {
    const h = b64({ alg: "RS256", kid });
    const p = b64(claims);
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(`${h}.${p}`)));
    return `${h}.${p}.${btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  }
  const fetcher = (async () => new Response(JSON.stringify({ keys: [{ ...jwk, kid: "k1" }] }))) as unknown as typeof fetch;
  beforeEach(async () => {
    resetJwksCache();
    keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  });
  const good = () => ({ email: "Owner@Example.test", aud: [aud], iss: `https://${team}`, exp: Math.floor(Date.now() / 1000) + 60, sub: "x" });
  it("accepts a valid token", async () => {
    expect(await verifyAccessJwt(await sign(good()), team, aud, fetcher)).toBe("owner@example.test");
  });
  it("rejects wrong audience, issuer, expiry, kid and tampering", async () => {
    expect(await verifyAccessJwt(await sign({ ...good(), aud: ["other"] }), team, aud, fetcher)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...good(), iss: "https://evil" }), team, aud, fetcher)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...good(), exp: 1 }), team, aud, fetcher)).toBeNull();
    expect(await verifyAccessJwt(await sign(good(), "k2"), team, aud, fetcher)).toBeNull();
    const t = await sign(good());
    const [h, , s] = t.split(".");
    expect(await verifyAccessJwt(`${h}.${b64({ ...good(), email: "attacker@x" })}.${s}`, team, aud, fetcher)).toBeNull();
    expect(await verifyAccessJwt(null, team, aud, fetcher)).toBeNull();
  });
  it("picks up a rotated key, refreshing the key list at most every 5 minutes", async () => {
    let calls = 0;
    let kid = "k1";
    const rotating = (async () => { calls++; return new Response(JSON.stringify({ keys: [{ ...jwk, kid }] })); }) as unknown as typeof fetch;
    const t0 = Date.now();
    const long = () => ({ ...good(), exp: Math.floor(t0 / 1000) + 3600 });
    expect(await verifyAccessJwt(await sign(long()), team, aud, rotating, t0)).toBe("owner@example.test");
    kid = "k2";
    expect(await verifyAccessJwt(await sign(long(), "k2"), team, aud, rotating, t0 + 60_000)).toBeNull(); // too soon to refetch
    expect(calls).toBe(1);
    expect(await verifyAccessJwt(await sign(long(), "k2"), team, aud, rotating, t0 + 400_000)).toBe("owner@example.test");
    expect(calls).toBe(2);
  });
});
