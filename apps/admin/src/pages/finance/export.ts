import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { reconciliation, toCsv } from "@sy/db";
import { can, STEP_UP } from "@sy/shared";

export const GET: APIRoute = async ({ locals, url }) => {
  if (!can({ role: locals.staff.role, active: true }, "finance.read") || (STEP_UP.has("finance.read") && !locals.steppedUp)) {
    return new Response("Forbidden", { status: 403 });
  }
  const iso = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const from = iso(url.searchParams.get("from")) ?? "2000-01-01";
  const to = new Date(Date.parse(iso(url.searchParams.get("to")) ?? "2100-01-01") + 86_400_000).toISOString().slice(0, 10);
  const rows = await reconciliation(env.DB, from, to);
  const csv = toCsv(rows.map((r) => ({ date: r.at.slice(0, 10), order: r.number, kind: r.kind, amountSGD: (r.amountCents / 100).toFixed(2), orderReference: r.orderReference, bankReference: r.bankReference })));
  return new Response(csv || "date,order,kind,amountSGD,orderReference,bankReference\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="sixyards-reconciliation-${from}.csv"`, "cache-control": "no-store" },
  });
};
