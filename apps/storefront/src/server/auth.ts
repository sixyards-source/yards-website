/**
 * Customer sign-in. Passkeys (WebAuthn, discoverable, attestation "none") and Google (OIDC code flow with
 * state, nonce and PKCE). No passwords and no email codes (customer email sending is paid on Cloudflare).
 */
import { Hono, type Context } from "hono";
import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse,
  type RegistrationResponseJSON, type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { readCookie, checkIdClaims, securityEvent, type IdClaims } from "@sy/shared";
import {
  createCustomer, createSession, endSession, endAllSessions, putChallenge, takeChallenge, addPasskey, getPasskey, bumpPasskey,
  customerByGoogle, linkGoogle, recordConsent, removePasskey, rateLimit, type Db,
} from "@sy/db";
import {
  clientKey, currentCustomer, sessionSetCookie, sessionClearCookie, challengeCookie, challengeSetCookie, challengeClearCookie, sessionCookie,
} from "./session.ts";

type Env = { Bindings: CloudflareEnv };
type CloudflareEnv = globalThis.Env;
const db = (c: Context<Env>) => c.env.DB as unknown as Db;
const RP_NAME = "Six Yards by Shraddha";
const rp = (c: Context<Env>) => { const u = new URL(c.req.url); return { id: u.hostname, origin: u.origin }; };
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (ch) => ch.charCodeAt(0));

async function signIn(c: Context<Env>, customerId: string) {
  const s = await createSession(db(c), customerId);
  c.header("set-cookie", sessionSetCookie(c.req.raw, s.token), { append: true });
}

export const auth = new Hono<Env>();

/** Each options/start call writes a challenge row, so unauthenticated callers are limited per client (hashed IP). */
auth.use("/passkey/register/options", async (c, next) => limited(c, next, "reg", 20));
auth.use("/passkey/login/options", async (c, next) => limited(c, next, "login", 40));
auth.use("/google/start", async (c, next) => limited(c, next, "google", 20));
async function limited(c: Context<Env>, next: () => Promise<void>, name: string, max: number) {
  if (!(await rateLimit(db(c), `auth:${name}:${await clientKey(c.req.raw)}`, max, 600))) return c.json({ error: "rate_limited" }, 429);
  await next();
}

// ───────── Passkeys ─────────
auth.post("/passkey/register/options", async (c) => {
  const me = await currentCustomer(db(c), c.req.raw);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);
  const { id } = rp(c);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: id, userName: "Six Yards customer", userDisplayName: "Six Yards customer", userID: userId,
    attestationType: "none", authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    supportedAlgorithmIDs: [-7, -257],
  });
  const ch = await putChallenge(db(c), "webauthn_reg", { challenge: options.challenge, customerId: me?.id ?? "" });
  c.header("set-cookie", challengeSetCookie(c.req.raw, ch), { append: true });
  return c.json(options, 200, { "cache-control": "no-store" });
});

auth.post("/passkey/register/verify", async (c) => {
  const saved = await takeChallenge(db(c), "webauthn_reg", readCookie(c.req.raw, challengeCookie(c.req.raw)));
  c.header("set-cookie", challengeClearCookie(c.req.raw), { append: true });
  if (!saved) return c.json({ error: "expired" }, 400);
  const body = await c.req.json<{ response: RegistrationResponseJSON; newsletter?: boolean }>().catch(() => null);
  if (!body?.response) return c.json({ error: "bad_request" }, 400);
  const { id, origin } = rp(c);
  let v;
  try {
    v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: saved.challenge ?? "", expectedOrigin: origin, expectedRPID: id, requireUserVerification: false });
  } catch { return c.json({ error: "verification_failed" }, 400); }
  if (!v.verified || !v.registrationInfo) return c.json({ error: "verification_failed" }, 400);
  const cred = v.registrationInfo.credential;
  const customerId = saved.customerId || (await createCustomer(db(c), {}));
  await addPasskey(db(c), { id: cred.id, customerId, publicKey: b64url(cred.publicKey), counter: cred.counter, transports: (cred.transports ?? []).join(",") });
  if (!saved.customerId) {
    await recordConsent(db(c), customerId, "terms", true);
    await recordConsent(db(c), customerId, "privacy_notice", true);
    if (body.newsletter === true) await recordConsent(db(c), customerId, "newsletter", true);
    await signIn(c, customerId);
  }
  return c.json({ ok: true });
});

auth.post("/passkey/login/options", async (c) => {
  const options = await generateAuthenticationOptions({ rpID: rp(c).id, userVerification: "preferred", allowCredentials: [] });
  const ch = await putChallenge(db(c), "webauthn_auth", { challenge: options.challenge });
  c.header("set-cookie", challengeSetCookie(c.req.raw, ch), { append: true });
  return c.json(options, 200, { "cache-control": "no-store" });
});

auth.post("/passkey/login/verify", async (c) => {
  const saved = await takeChallenge(db(c), "webauthn_auth", readCookie(c.req.raw, challengeCookie(c.req.raw)));
  c.header("set-cookie", challengeClearCookie(c.req.raw), { append: true });
  if (!saved) return c.json({ error: "expired" }, 400);
  const body = await c.req.json<{ response: AuthenticationResponseJSON }>().catch(() => null);
  if (!body?.response?.id || body.response.id.length > 1024) return c.json({ error: "bad_request" }, 400);
  const key = await getPasskey(db(c), body.response.id);
  if (!key) { securityEvent("login_failed", { method: "passkey", reason: "unknown_key" }); return c.json({ error: "unknown_passkey" }, 400); }
  const { id, origin } = rp(c);
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: body.response, expectedChallenge: saved.challenge ?? "", expectedOrigin: origin, expectedRPID: id, requireUserVerification: false,
      credential: { id: key.id, publicKey: fromB64url(key.publicKey), counter: key.counter, transports: key.transports ? (key.transports.split(",") as never) : [] },
    });
  } catch { securityEvent("login_failed", { method: "passkey" }); return c.json({ error: "verification_failed" }, 400); }
  if (!v.verified) { securityEvent("login_failed", { method: "passkey" }); return c.json({ error: "verification_failed" }, 400); }
  await bumpPasskey(db(c), key.id, v.authenticationInfo.newCounter);
  await signIn(c, key.customerId);
  return c.json({ ok: true });
});

auth.post("/passkey/remove", async (c) => {
  const me = await currentCustomer(db(c), c.req.raw);
  if (!me) return c.json({ error: "unauthenticated" }, 401);
  const body = await c.req.parseBody();
  const ok = await removePasskey(db(c), me.id, String(body.id ?? ""));
  return c.redirect(`/account?${ok ? "ok=removed" : "error=last_key"}`, 303);
});

// ───────── Google (OIDC) ─────────
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";

async function s256(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}
const rand = (n = 32) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b64url(b); };

auth.get("/google/start", async (c) => {
  const env = c.env as CloudflareEnv & { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return c.redirect("/account?error=google_unavailable", 303);
  const me = await currentCustomer(db(c), c.req.raw);
  const state = rand();
  const nonce = rand();
  const verifier = rand(48);
  const ch = await putChallenge(db(c), "oidc", { state, nonce, verifier, customerId: me?.id ?? "" });
  c.header("set-cookie", challengeSetCookie(c.req.raw, ch), { append: true });
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, response_type: "code", scope: "openid email", redirect_uri: `${rp(c).origin}/api/auth/google/callback`,
    state, nonce, code_challenge: await s256(verifier), code_challenge_method: "S256", prompt: "select_account",
  });
  return c.redirect(`${GOOGLE_AUTH}?${params}`, 302);
});

auth.get("/google/callback", async (c) => {
  const env = c.env as CloudflareEnv & { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };
  const saved = await takeChallenge(db(c), "oidc", readCookie(c.req.raw, challengeCookie(c.req.raw)));
  c.header("set-cookie", challengeClearCookie(c.req.raw), { append: true });
  const code = c.req.query("code");
  if (!saved || !code || c.req.query("state") !== saved.state || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return c.redirect("/account?error=google_failed", 303);
  const res = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${rp(c).origin}/api/auth/google/callback`, grant_type: "authorization_code", code_verifier: saved.verifier ?? "" }),
  });
  if (!res.ok) return c.redirect("/account?error=google_failed", 303);
  const token = (await res.json()) as { id_token?: string };
  let claims: IdClaims;
  try { claims = JSON.parse(new TextDecoder().decode(fromB64url(token.id_token?.split(".")[1] ?? ""))) as IdClaims; } catch { return c.redirect("/account?error=google_failed", 303); }
  if (!checkIdClaims(claims, env.GOOGLE_CLIENT_ID, saved.nonce ?? "")) return c.redirect("/account?error=google_failed", 303);
  const email = claims.email_verified ? (claims.email ?? null) : null;
  const existing = await customerByGoogle(db(c), claims.sub);
  if (saved.customerId) {
    if (existing && existing !== saved.customerId) return c.redirect("/account?error=google_in_use", 303);
    if (!existing) await linkGoogle(db(c), saved.customerId, claims.sub, email);
    return c.redirect("/account?ok=linked", 303);
  }
  let customerId = existing;
  if (!customerId) {
    customerId = await createCustomer(db(c), { googleSub: claims.sub, email });
    await recordConsent(db(c), customerId, "terms", true);
    await recordConsent(db(c), customerId, "privacy_notice", true);
  }
  await signIn(c, customerId);
  return c.redirect("/account?ok=signed_in", 303);
});

// ───────── Sign out ─────────
auth.post("/logout", async (c) => {
  const t = readCookie(c.req.raw, sessionCookie(c.req.raw));
  const body = await c.req.parseBody();
  const me = await currentCustomer(db(c), c.req.raw);
  if (me && body.everywhere === "1") await endAllSessions(db(c), me.id);
  else if (t) await endSession(db(c), t);
  c.header("set-cookie", sessionClearCookie(c.req.raw), { append: true });
  return c.redirect("/account?ok=signed_out", 303);
});
