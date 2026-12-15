/** Resolves the signed-in customer for pages. CSRF is enforced earlier, in worker.ts, for every route. */
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { currentCustomer } from "./server/session.ts";

export const onRequest = defineMiddleware(async (ctx, next) => {
  ctx.locals.customer = env.LAUNCHED === "true" ? await currentCustomer(env.DB, ctx.request) : null;
  const res = await next();
  if (ctx.locals.customer || ctx.request.method !== "GET") res.headers.set("cache-control", "private, no-store");
  return res;
});
