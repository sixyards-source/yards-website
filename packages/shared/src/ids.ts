/** Random, unguessable ids for anything that appears in a URL. 128 bits, base32 (Crockford). */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomId(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Short human reference for PayNow (e.g. "SY7K3M9Q2A"). 50 bits of randomness. */
export function paymentReference(): string {
  return `SY${randomId(7).slice(0, 10)}`;
}

/** An id as it appears in URLs and forms (see randomId). */
export const ID_RE = /^[0-9A-Z]{26}$/;
export const isId = (v: unknown): v is string => typeof v === "string" && ID_RE.test(v);
/** R2 key shapes: public saree photos and private return photos. */
export const PHOTO_KEY_RE = /^p\/[0-9A-Z]{26}\/[0-9A-Z]{26}\.webp$/;
export const RETURN_KEY_RE = /^r\/[0-9A-Z]{26}\/[0-9A-Z]{26}\.webp$/;
/** decodeURIComponent that returns "" instead of throwing on malformed input like "%E0%A4%A". */
export function decodePath(s: string): string {
  try { return decodeURIComponent(s); } catch { return ""; }
}
