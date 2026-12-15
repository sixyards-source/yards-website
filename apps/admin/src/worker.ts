import { handle } from "@astrojs/cloudflare/handler";
import { withSecurityHeaders, PHOTO_KEY_RE, decodePath } from "@sy/shared";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return withSecurityHeaders(new Response("OK", { headers: { "content-type": "text/plain", "cache-control": "no-store" } }));
    }
    if (!["GET", "HEAD", "POST"].includes(request.method)) {
      return withSecurityHeaders(new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD, POST" } }));
    }
    if (url.pathname.startsWith("/img/") && request.method === "GET") {
      // Photos for staff previews. Identity is enforced by Cloudflare Access on the whole hostname.
      const key = decodePath(url.pathname.slice(5));
      const obj = PHOTO_KEY_RE.test(key) ? await env.PHOTOS.get(key) : null;
      return withSecurityHeaders(obj ? new Response(obj.body, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=3600" } }) : new Response("Not found", { status: 404 }));
    }
    const res = await handle(request, env, ctx);
    return withSecurityHeaders(res, {
      "x-robots-tag": "noindex, nofollow",
      "cache-control": res.headers.get("cache-control") ?? "no-store",
      "referrer-policy": "same-origin",
    });
  },
} satisfies ExportedHandler<Env>;
