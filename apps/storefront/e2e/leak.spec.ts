/** Leak crawler: walks every same-origin link and checks no page exposes private data or breaks. */
import { test, expect } from "@playwright/test";

const FORBIDDEN = [/cost[_ ]?(price|cents)/i, /floor[_ ]?price/i, /\bmargin\b/i, /saree_private/i, /@example\.test/i, /phone_hash/i, /contact_phone/i, /91234567/, /1 Test Road/i];

test("crawl: no private data, no server errors", async ({ request, baseURL }, info) => {
  test.skip(info.project.name !== "desktop", "one crawl is enough");
  test.setTimeout(180_000);
  const origin = new URL(baseURL ?? "").origin;
  const seen = new Set<string>();
  const queue = ["/", "/shop", "/sitemap.xml", "/api/health"];
  const problems: string[] = [];
  while (queue.length && seen.size < 250) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await request.get(path, { maxRedirects: 0 });
    if (res.status() >= 500) problems.push(`${path} ${res.status()}`);
    const type = res.headers()["content-type"] ?? "";
    if (!/html|xml|json|text/.test(type)) continue;
    const body = await res.text();
    for (const re of FORBIDDEN) if (re.test(body)) problems.push(`${path} matches ${re}`);
    for (const m of body.matchAll(/(?:href|<loc>)=?"?([^"<\s>]+)/g)) {
      const raw = m[1] ?? "";
      let u: URL;
      try { u = new URL(raw, `${origin}${path}`); } catch { continue; }
      if (u.origin !== origin || u.pathname.startsWith("/_astro/") || u.pathname.startsWith("/_a/") || /\.(css|js|woff2?|svg|png|ico|webp)$/.test(u.pathname) || u.pathname.startsWith("/api/auth")) continue;
      const next = u.pathname + u.search;
      if (!seen.has(next) && !/[?&]page=\d{2,}/.test(next)) queue.push(next);
    }
  }
  expect(problems).toEqual([]);
  expect(seen.size).toBeGreaterThan(30);
});
