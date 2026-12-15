import { test, expect } from "@playwright/test";

test("prelaunch serves only Coming soon", async ({ page, request }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/Coming soon/);
  for (const path of ["/shop", "/saree/demo-1", "/api/wishlist", "/checkout", "/design", "/account"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  for (const path of ["/health", "/robots.txt", "/favicon.ico", "/logo.webp"]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});
