import { sitemapEntries, type Db } from "@sy/db";

const STATIC = ["/", "/shop", "/about", "/how-to-order", "/shipping-returns", "/care", "/faq", "/contact", "/privacy", "/terms"];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sitemap(db: Db, origin: string): Promise<Response> {
  const items = await sitemapEntries(db);
  const urls = [
    ...STATIC.map((p) => `<url><loc>${esc(origin + p)}</loc></url>`),
    ...items.map((i) => `<url><loc>${esc(`${origin}/saree/${i.slug}`)}</loc><lastmod>${esc(i.updatedAt.slice(0, 10))}</lastmod></url>`),
  ];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
