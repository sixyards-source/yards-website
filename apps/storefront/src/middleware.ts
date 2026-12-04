/** Resolves the signed-in customer for pages, and blocks cross-site form posts (CSRF). */
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { isSameOriginWrite } from "@sy/shared";
import { currentCustomer } from "./server/session.ts";

export const onRequest = defineMiddleware(async (ctx, next) => {
  if (!isSameOriginWrite(ctx.request)) return new Response("Cross-site request blocked.", { status: 403 });
  ctx.locals.customer = env.LAUNCHED === "true" ? await currentCustomer(env.DB, ctx.request) : null;
  const res = await next();
  if (ctx.locals.customer || ctx.request.method !== "GET") res.headers.set("cache-control", "private, no-store");
  return res;
});
