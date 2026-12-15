import { handle } from "@astrojs/cloudflare/handler";
import type { Db } from "@sy/db";
import { api } from "./server/api.ts";
import { withSecurityHeaders } from "./server/security.ts";
import { isSameOriginWrite, securityEvent } from "@sy/shared";
import { servePhoto } from "./server/media.ts";
import { sitemap } from "./server/sitemap.ts";
import { runScheduled } from "./server/scheduled.ts";

/** The site only uses these methods; anything else (PUT, DELETE, TRACE…) is refused before routing. */
const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST"]);

/** Paths served while LAUNCHED=false (Coming soon mode). Everything else is 404. */
const PRELAUNCH_ALLOWED = /^\/(?:$|health$|robots\.txt$|favicon\.ico$|favicon-\d+\.png$|og\.png$|logo\.webp$|_a\/)/;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const launched = env.LAUNCHED === "true";

    if (url.pathname === "/health") {
      return withSecurityHeaders(
        new Response("OK", { headers: { "content-type": "text/plain", "cache-control": "no-store" } }),
      );
    }
    if (!ALLOWED_METHODS.has(request.method)) {
      return withSecurityHeaders(new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD, POST" } }));
    }
    if (!launched && !PRELAUNCH_ALLOWED.test(url.pathname)) {
      return withSecurityHeaders(new Response("Not found", { status: 404 }));
    }
    if (!isSameOriginWrite(request)) {
      securityEvent("csrf_blocked", { path: url.pathname.slice(0, 100) });
      return withSecurityHeaders(new Response("Cross-site request blocked.", { status: 403 }));
    }
    if (url.pathname.startsWith("/img/")) return withSecurityHeaders(await servePhoto(request, env, ctx));
    if (url.pathname === "/sitemap.xml") return withSecurityHeaders(await sitemap(env.DB as unknown as Db, url.origin));
    if (url.pathname.startsWith("/api/")) {
      return withSecurityHeaders(await api.fetch(request, env, ctx));
    }
    const res = withSecurityHeaders(await handle(request, env, ctx));
    // Pages that are safe to cache set their own header; everything else (account, checkout, order pages) is never stored.
    if (!res.headers.has("cache-control")) res.headers.set("cache-control", "private, no-store");
    if (env.ENVIRONMENT !== "production") res.headers.set("x-robots-tag", "noindex, nofollow");
    return res;
  },
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;
