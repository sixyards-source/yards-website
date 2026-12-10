/** Customer session cookie (HttpOnly, SameSite=Lax, __Host- on HTTPS). Only a hash of the token is stored. */
import { cookieName, readCookie, setCookie } from "@sy/shared";
import { sessionCustomer, SESSION_DAYS, type Customer, type Db } from "@sy/db";

const secure = (req: Request) => new URL(req.url).protocol === "https:";
export const sessionCookie = (req: Request) => cookieName("sy_s", secure(req));
export const challengeCookie = (req: Request) => cookieName("sy_ch", secure(req));

export async function currentCustomer(db: Db, req: Request): Promise<Customer | null> {
  return sessionCustomer(db, readCookie(req, sessionCookie(req)));
}

export const sessionSetCookie = (req: Request, token: string) =>
  setCookie(sessionCookie(req), token, { maxAge: SESSION_DAYS * 86400, secure: secure(req) });
export const sessionClearCookie = (req: Request) => setCookie(sessionCookie(req), "", { maxAge: 0, secure: secure(req) });
export const challengeSetCookie = (req: Request, id: string) => setCookie(challengeCookie(req), id, { maxAge: 300, secure: secure(req) });
export const challengeClearCookie = (req: Request) => setCookie(challengeCookie(req), "", { maxAge: 0, secure: secure(req) });

export { phoneKey } from "@sy/shared";

/** Rate-limit key from the client IP, hashed so raw IPs are never stored. */
export async function clientKey(req: Request): Promise<string> {
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`sy:${ip}`));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
