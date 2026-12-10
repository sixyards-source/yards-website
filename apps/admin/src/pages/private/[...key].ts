/** Customer return photos from the private bucket. Staff with orders.read only; never cached by shared caches. */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { can, RETURN_KEY_RE } from "@sy/shared";

export const GET: APIRoute = async ({ locals, params }) => {
  if (!can({ role: locals.staff.role, active: true }, "orders.read")) return new Response("Forbidden", { status: 403 });
  const key = params.key ?? "";
  const obj = RETURN_KEY_RE.test(key) ? await env.PRIVATE_FILES.get(key) : null;
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, { headers: { "content-type": "image/webp", "cache-control": "private, no-store", "content-disposition": "inline" } });
};
