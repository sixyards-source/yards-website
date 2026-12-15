/** Every admin request: CSRF check, Cloudflare Access identity, staff role, step-up session. Deny by default. */
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { verifyAccessJwt, isSameOriginWrite, readCookie, cookieName, setCookie, securityEvent } from "@sy/shared";
import { staffByEmail, staffSession } from "@sy/db";

const PUBLIC = /^\/(?:_a\/|favicon|robots\.txt$)/;
const DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

const deny = (status: number, text: string) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export const onRequest = defineMiddleware(async (ctx, next) => {
  const url = ctx.url;
  if (PUBLIC.test(url.pathname)) return next();
  if (!isSameOriginWrite(ctx.request)) {
    securityEvent("csrf_blocked", { app: "admin", path: url.pathname.slice(0, 100) });
    return deny(403, "Cross-site request blocked.");
  }

  const dev = env.ENVIRONMENT === "dev" && DEV_HOSTS.has(url.hostname);
  const secure = url.protocol === "https:";
  let email: string | null;
  if (dev) {
    if (url.pathname === "/dev-login") {
      const as = url.searchParams.get("as") ?? "owner";
      const res = new Response(null, { status: 303, headers: { location: "/" } });
      res.headers.append("set-cookie", setCookie("sy_dev_as", `${as}@example.test`, { maxAge: 86400, secure: false }));
      return res;
    }
    email = readCookie(ctx.request, "sy_dev_as") ?? "owner@example.test";
  } else {
    email = await verifyAccessJwt(ctx.request.headers.get("cf-access-jwt-assertion"), env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD);
  }
  if (!email) {
    securityEvent("admin_denied", { reason: ctx.request.headers.has("cf-access-jwt-assertion") ? "bad_token" : "no_token", path: url.pathname.slice(0, 100) });
    return deny(401, "Sign in through Cloudflare Access.");
  }

  const staff = await staffByEmail(env.DB, email);
  if (!staff || !staff.active) {
    securityEvent("admin_denied", { reason: staff ? "inactive" : "not_on_team", path: url.pathname.slice(0, 100) });
    return deny(403, "This account has no admin access. Ask the owner.");
  }

  const cname = cookieName("sy_admin", secure);
  const session = await staffSession(env.DB, staff.id, readCookie(ctx.request, cname));
  ctx.locals.staff = { id: staff.id, email: staff.email, role: staff.role, totpSecret: staff.totpSecret };
  ctx.locals.steppedUp = !!session.steppedUpUntil && Date.parse(session.steppedUpUntil) > Date.now();
  ctx.locals.sessionToken = session.token;

  const res = await next();
  if (session.fresh) res.headers.append("set-cookie", setCookie(cname, session.token, { maxAge: 12 * 3600, secure, sameSite: "Strict" }));
  if (!res.headers.has("cache-control")) res.headers.set("cache-control", "no-store");
  return res;
});
