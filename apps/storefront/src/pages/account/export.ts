import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { exportData } from "@sy/db";

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.customer) return new Response("Sign in first.", { status: 401 });
  const data = await exportData(env.DB, locals.customer.id);
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="six-yards-my-data.json"', "cache-control": "private, no-store" },
  });
};
