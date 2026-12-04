import { Hono } from "hono";
import { wishlistAdd, wishlistIds, wishlistRemove, type Db } from "@sy/db";
import { auth } from "./auth.ts";
import { currentCustomer } from "./session.ts";

export type Bindings = Env;
const ID = /^[0-9A-Z]{26}$/;

/** Same-origin JSON API under /api. No CORS headers on purpose. */
export const api = new Hono<{ Bindings: Bindings }>().basePath("/api");

api.use("*", async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
});

api.get("/health", (c) => c.json({ ok: true }));
api.route("/auth", auth);

/** Signed-in wishlist. Guests keep theirs on the device; it merges here on sign-in. */
api.get("/wishlist", async (c) => {
  const me = await currentCustomer(c.env.DB as unknown as Db, c.req.raw);
  if (!me) return c.json({ error: "unauthenticated" }, 401);
  return c.json({ ids: await wishlistIds(c.env.DB as unknown as Db, me.id) });
});

api.post("/wishlist", async (c) => {
  const db = c.env.DB as unknown as Db;
  const me = await currentCustomer(db, c.req.raw);
  if (!me) return c.json({ error: "unauthenticated" }, 401);
  const body = await c.req.json<{ add?: unknown; remove?: unknown }>().catch(() => ({}) as { add?: unknown; remove?: unknown });
  const add = Array.isArray(body.add) ? body.add.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, 100) : [];
  const remove = typeof body.remove === "string" && ID.test(body.remove) ? body.remove : null;
  if (add.length) await wishlistAdd(db, me.id, add);
  if (remove) await wishlistRemove(db, me.id, remove);
  return c.json({ ids: await wishlistIds(db, me.id) });
});

api.notFound((c) => c.json({ error: "not_found" }, 404));

api.onError((err, c) => {
  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ requestId, error: err.name, message: err.message.slice(0, 200) }));
  return c.json({ error: "internal_error", requestId }, 500);
});
