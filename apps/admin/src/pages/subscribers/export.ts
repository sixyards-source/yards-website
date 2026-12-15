import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listSubscribers, toCsv } from "@sy/db";
import { permitted } from "../../lib/guard.ts";

export const GET: APIRoute = async ({ locals }) => {
  if (!permitted(locals, "customers.pii.read")) return new Response("Forbidden", { status: 403 });
  const rows = await listSubscribers(env.DB);
  const csv = toCsv(rows.map((r) => ({ email: r.email, interests: (JSON.parse(r.interests) as string[]).join(" "), joined: r.createdAt.slice(0, 10) })));
  return new Response(csv || "email,interests,joined\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="sixyards-newsletter.csv"', "cache-control": "no-store" },
  });
};
