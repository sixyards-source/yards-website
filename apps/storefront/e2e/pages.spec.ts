import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PAGES = [
  "/", "/shop", "/shop?type=Banarasi&sort=price-asc", "/saree/demo-1", "/saree/demo-5", "/bag", "/checkout",
  "/track", "/stories", "/account/recover", "/account", "/account/wishlist", "/account/orders", "/about", "/how-to-order",
  "/shipping-returns", "/care", "/faq", "/privacy", "/terms", "/contact", "/design",
];

for (const path of PAGES) {
  test(`${path} renders cleanly`, async ({ page, baseURL }) => {
    const problems: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("request", (r) => { if (!r.url().startsWith(baseURL ?? "")) problems.push(`external request: ${r.url()}`); });

    const res = await page.goto(path, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);
    expect(res?.headers()["content-security-policy"]).toContain("default-src 'self'");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test("unknown saree and page return 404", async ({ request }) => {
  expect((await request.get("/saree/does-not-exist")).status()).toBe(404);
  expect((await request.get("/no-such-page")).status()).toBe(404);
});

test("shop ignores unknown filter values", async ({ page }) => {
  await page.goto("/shop?type=<script>&sort=evil&page=-5");
  await expect(page.locator("h1")).toHaveText("All sarees");
});

test("wishlist and bag persist on device", async ({ page }) => {
  await page.goto("/saree/demo-1");
  await page.getByRole("button", { name: "Save to wishlist" }).first().click();
  await page.getByRole("button", { name: "Add to bag" }).click();
  await expect(page.locator('[data-count="bag"]').first()).toHaveText("1");
  await page.goto("/account/wishlist");
  await expect(page.locator("[data-wishlist] .card")).toHaveCount(1);
});

test("shop uses the theme from settings (default C · Warm) and loads only that theme's fonts", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith(".woff2")) fonts.push(r.url()); });
  await page.goto("/shop");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "warm");
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.some((u) => /eb-garamond|dm-sans/.test(u))).toBe(true);
  expect(fonts.some((u) => /cormorant|inter-latin|fraunces|source-sans/.test(u))).toBe(false);
});

test("methods other than GET, HEAD and POST are refused", async ({ request, baseURL }) => {
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const r = await request.fetch("/", { method, headers: { origin: baseURL ?? "" } });
    expect(r.status(), method).toBe(405);
  }
  expect((await request.head("/")).status()).toBe(200);
});

test("a broken form body gets a normal page, not a server error", async ({ request, baseURL }) => {
  for (const path of ["/enquiry", "/subscribe", "/track", "/checkout", "/account/recover"]) {
    const r = await request.post(path, {
      headers: { origin: baseURL ?? "", "content-type": "multipart/form-data; boundary=zz" },
      data: "--zz\r\nbroken",
    });
    expect(r.status(), path).toBeLessThan(500);
  }
});

test("personal pages are never cached; public pages say how long they may be", async ({ request }) => {
  for (const path of ["/account", "/checkout", "/bag", "/track", "/account/recover"]) {
    expect((await request.get(path)).headers()["cache-control"], path).toMatch(/no-store/);
  }
  expect((await request.get("/shop")).headers()["cache-control"]).toMatch(/^public/);
});
