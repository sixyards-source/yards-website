/** Staff authentication helpers: Cloudflare Access JWT (RS256) verification and TOTP (RFC 6238) step-up. */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/[\s=]/g, "");
  const out: number[] = [];
  let bits = 0, value = 0;
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("bad_base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

export function newTotpSecret(): string {
  const b = new Uint8Array(20);
  crypto.getRandomValues(b);
  return base32Encode(b);
}

export async function totp(secret: string, at = Date.now(), step = 30): Promise<string> {
  const counter = Math.floor(at / 1000 / step);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const key = await crypto.subtle.importKey("raw", base32Decode(secret) as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const off = (h[19] ?? 0) & 15;
  const bin = (((h[off] ?? 0) & 127) << 24) | ((h[off + 1] ?? 0) << 16) | ((h[off + 2] ?? 0) << 8) | (h[off + 3] ?? 0);
  return String(bin % 1_000_000).padStart(6, "0");
}

/** Accepts the current code and one step either side (clock drift). Constant-time compare. */
export async function verifyTotp(secret: string, code: string, at = Date.now()): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  let ok = false;
  for (const d of [-1, 0, 1]) {
    const expected = await totp(secret, at + d * 30_000);
    let diff = 0;
    for (let i = 0; i < 6; i++) diff |= expected.charCodeAt(i) ^ code.charCodeAt(i);
    ok = ok || diff === 0;
  }
  return ok;
}

export const otpauthUri = (secret: string, account: string): string =>
  `otpauth://totp/${encodeURIComponent(`Six Yards admin:${account}`)}?${new URLSearchParams({ secret, issuer: "Six Yards admin", algorithm: "SHA1", digits: "6", period: "30" })}`;

// ───────── Cloudflare Access ─────────
const b64urlToBytes = (s: string): Uint8Array => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const b64urlJson = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64urlToBytes(s))) as T;

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let jwksCache: { at: number; teamDomain: string; keys: Jwk[] } | null = null;

export interface AccessClaims { email: string; aud: string[] | string; exp: number; iss: string; sub: string }

/**
 * Verifies the Cf-Access-Jwt-Assertion header: RS256 signature against the team's public keys,
 * audience tag, issuer and expiry. Returns the email, or null.
 */
export async function verifyAccessJwt(token: string | null, teamDomain: string, aud: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<string | null> {
  if (!token || !teamDomain || !aud) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: { alg: string; kid: string };
  let claims: AccessClaims;
  try { header = b64urlJson(h); claims = b64urlJson(p); } catch { return null; }
  if (header.alg !== "RS256") return null;
  const issuer = `https://${teamDomain}`;
  if (claims.iss !== issuer) return null;
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!auds.includes(aud)) return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 < now) return null;

  const load = async (): Promise<boolean> => {
    const res = await fetcher(`${issuer}/cdn-cgi/access/certs`);
    if (!res.ok) return false;
    jwksCache = { at: now, teamDomain, keys: ((await res.json()) as { keys: Jwk[] }).keys };
    return true;
  };
  if ((!jwksCache || jwksCache.teamDomain !== teamDomain || now - jwksCache.at > 3600_000) && !(await load())) return null;
  let jwk = jwksCache?.keys.find((k) => k.kid === header.kid);
  // Cloudflare rotates its signing keys: an unknown key id refreshes the list, at most once every 5 minutes.
  if (!jwk && jwksCache && now - jwksCache.at > 300_000 && (await load())) jwk = jwksCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s) as BufferSource, new TextEncoder().encode(`${h}.${p}`));
  return ok && typeof claims.email === "string" ? claims.email.toLowerCase() : null;
}

export function resetJwksCache(): void { jwksCache = null; }
