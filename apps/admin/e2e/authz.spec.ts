/** Authorisation matrix: every admin route × every role must match the policy table in @sy/shared. */
import { test, expect } from "@playwright/test";
import { can, STEP_UP, ROLES, type Action } from "@sy/shared";

const FAKE = "ZZZZZZZZZZZZZZZZZZZZZZZZZZ";
const ROUTES: [string, Action][] = [
  ["/", "inventory.read"], ["/inventory", "inventory.read"], ["/inventory/DEMO0000000000000000000001", "inventory.read"],
  ["/inventory/new", "inventory.write"], ["/inventory/import", "inventory.write"], ["/inventory/instagram", "inventory.write"], ["/inventory/attributes", "inventory.write"],
  ["/holds", "inventory.read"], ["/orders", "orders.read"], ["/orders/new", "orders.write"], [`/orders/${FAKE}`, "orders.read"],
  [`/orders/${FAKE}/slip`, "customers.pii.read"], [`/orders/${FAKE}/invoice`, "orders.read"], ["/customers", "customers.read"],
  ["/subscribers", "customers.pii.read"], ["/subscribers/export", "customers.pii.read"], ["/enquiries", "enquiries.write"], ["/reviews", "content.write"], ["/stories", "content.write"], ["/stories/new", "content.write"], ["/content", "content.write"], ["/finance", "finance.read"],
  ["/finance/export", "finance.read"], ["/settings", "settings.write"], ["/launch", "settings.write"], ["/team", "team.write"], ["/audit", "audit.read"],
  [`/private/r/${FAKE}/${FAKE}.webp`, "orders.read"],
];

for (const role of ROLES) {
  test(`authz matrix: ${role}`, async ({ page }) => {
    await page.goto(`/dev-login?as=${role}`);
    const wrong: string[] = [];
    for (const [path, action] of ROUTES) {
      const res = await page.request.get(path, { maxRedirects: 0 });
      const s = res.status();
      const loc = res.headers()["location"] ?? "";
      const allowed = can({ role, active: true }, action);
      if (!allowed && s !== 403) wrong.push(`${path} ${s} (expected 403)`);
      const stepUp = STEP_UP.has(action);
      // Endpoints (CSV export) answer 403 until step-up; pages redirect to /stepup.
      if (allowed && !stepUp && s === 403) wrong.push(`${path} 403 (expected access)`);
      if (allowed && stepUp && !(s === 303 && loc.startsWith("/stepup")) && !(path.endsWith("/export") && s === 403)) wrong.push(`${path} ${s} (expected step-up)`);
    }
    expect(wrong).toEqual([]);
  });
}

test("writes from a lower role are refused", async ({ page, baseURL }) => {
  await page.goto("/dev-login?as=support");
  const origin = baseURL ?? "";
  for (const path of ["/inventory/new", "/settings", "/team", "/content"]) {
    const res = await page.request.post(path, { headers: { origin }, form: { intent: "x" }, maxRedirects: 0 });
    expect(res.status(), path).toBe(403);
  }
});

test("an identity that is not on the team gets nothing", async ({ request }) => {
  // Locally the dev bypass stands in for Cloudflare Access; JWT checks are unit-tested in @sy/shared (auth.test.ts).
  const res = await request.get("/orders", { headers: { cookie: "sy_dev_as=stranger@example.test" }, maxRedirects: 0 });
  expect(res.status()).toBe(403);
});
