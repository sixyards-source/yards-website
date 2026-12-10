/** Small formatting and config helpers shared by the storefront and admin Workers. */

/** DD-MM-YYYY in Singapore time; with `withTime`, adds HH:MM after `sep`. */
export function dmy(iso: string | null | undefined, withTime = false, sep = ", "): string {
  if (!iso) return "";
  const sg = new Date(Date.parse(iso) + 8 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  const d = `${p(sg.getUTCDate())}-${p(sg.getUTCMonth() + 1)}-${sg.getUTCFullYear()}`;
  return withTime ? `${d}${sep}${p(sg.getUTCHours())}:${p(sg.getUTCMinutes())}` : d;
}

/** HMAC key for phone lookups: a Worker secret in production; a fixed key only outside production. */
export function phoneKey(env: { ENVIRONMENT: string; PHONE_HASH_KEY?: string | undefined }): string {
  if (env.PHONE_HASH_KEY) return env.PHONE_HASH_KEY;
  if (env.ENVIRONMENT === "production") throw new Error("PHONE_HASH_KEY missing");
  return "dev-only-phone-key";
}
