import { PHOTO_KEY_RE, decodePath } from "@sy/shared";

/** Same-origin photo delivery from R2 with edge caching. Only public photo keys (p/...) are served. */
export async function servePhoto(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const key = decodePath(url.pathname.slice("/img/".length));
  if (!PHOTO_KEY_RE.test(key) || request.method !== "GET") return new Response("Not found", { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const obj = await env.PHOTOS.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const res = new Response(obj.body, {
    headers: {
      "content-type": "image/webp",
      "cache-control": "public, max-age=31536000, immutable",
      etag: obj.httpEtag,
    },
  });
  ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}
