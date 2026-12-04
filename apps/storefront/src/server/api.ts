import { Hono } from "hono";

export type Bindings = Env;

/** Same-origin JSON API under /api. No CORS headers on purpose. */
export const api = new Hono<{ Bindings: Bindings }>().basePath("/api");

api.get("/health", (c) => c.json({ ok: true }, 200, { "cache-control": "no-store" }));

api.notFound((c) => c.json({ error: "not_found" }, 404));

api.onError((err, c) => {
  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ requestId, error: err.name }));
  return c.json({ error: "internal_error", requestId }, 500);
});
