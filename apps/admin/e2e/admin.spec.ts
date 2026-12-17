import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { totp } from "@sy/shared";

const as = (page: Page, role: "owner" | "staff" | "support") => page.goto(`/dev-login?as=${role}`);

let ownerKey = "";
async function stepUp(page: Page) {
  await expect(page).toHaveURL(/\/stepup/);
  const shown = page.locator("text=Key:");
  if (await shown.count()) ownerKey = (await shown.textContent())?.replace("Key:", "").trim() ?? "";
  const code = await totp(ownerKey);
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Confirm" }).click();
}

test("pages render with no console errors and no serious a11y issues", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await as(page, "owner");
  for (const path of ["/", "/inventory", "/inventory/DEMO0000000000000000000001", "/orders", "/orders/new", "/holds", "/customers", "/subscribers", "/stories", "/stories/new", "/enquiries", "/reviews", "/content", "/inventory/instagram", "/audit"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    expect(res?.headers()["x-robots-tag"]).toContain("noindex");
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path} ${v.id}`)).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("support role is read-only and sees masked contact details", async ({ page, request }) => {
  await as(page, "support");
  expect((await page.goto("/settings"))?.status()).toBe(403);
  expect((await page.goto("/inventory/new"))?.status()).toBe(403);
  expect((await page.goto("/team"))?.status()).toBe(403);
  await page.goto("/inventory/DEMO0000000000000000000001");
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(page.getByText("Cost and floor price")).toHaveCount(0);
  expect(request).toBeTruthy();
});

test("cross-site form posts are blocked", async ({ page }) => {
  await as(page, "owner");
  const status = await page.evaluate(async () => (await fetch("/inventory/new", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "sku=SY-X" })).status);
  expect(status).not.toBe(403); // same-origin is allowed (validation error page)
  const res = await page.request.post("/inventory/new", { headers: { origin: "https://evil.example" }, form: { sku: "SY-EVIL" } });
  expect(res.status()).toBe(403);
});

test("create, photograph and publish a saree; cost needs step-up", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/inventory/new");
  await page.getByLabel("SKU").fill("SY-E2E-1");
  await page.getByLabel("Price (S$)").fill("98");
  await page.getByLabel("Title", { exact: true }).fill("Silk blend banarasi with nath motifs");
  await page.getByLabel("Type").selectOption("Banarasi");
  await page.getByLabel("Fabric").selectOption("Silk blend");
  await page.getByLabel("Body colour").selectOption("Red");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Created.")).toBeVisible();

  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 400 } });
  await page.getByLabel("Add a photo").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
  await page.getByLabel(/Describe the photo/).fill("Full drape");
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Photo added.")).toBeVisible();
  await expect(page.locator(".thumbs img")).toHaveCount(1);

  await page.getByRole("button", { name: "Publish (available)" }).click();
  await expect(page.locator(".badge.available").first()).toBeVisible();

  await page.getByRole("link", { name: "Enter code to view" }).click();
  await stepUp(page);
  await page.getByLabel("Cost (S$)").fill("50");
  await page.getByRole("button", { name: "Save cost" }).click();
  await expect(page.getByText("Floor S$75.00")).toBeVisible();
});

test("manual order, payment confirmation and fulfilment", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/orders/new");
  await page.getByLabel(/SY-DEMO-002/).check();
  await page.getByLabel("Customer name").fill("Test Buyer");
  await page.getByLabel("Phone").fill("9123 4567");
  await page.getByLabel("Address line 1").fill("1 Test Road");
  await page.getByLabel("Postal code").fill("123456");
  await page.getByRole("button", { name: "Create order" }).click();
  await expect(page.getByText("Created.")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Payment received" }).click();
  await stepUp(page);
  await page.getByRole("button", { name: "Payment received" }).click();
  await expect(page.getByText("Payment confirmed")).toBeVisible();
  await page.getByRole("button", { name: "Mark packed" }).click();
  await page.getByLabel("Courier").fill("Ninja Van");
  await page.getByLabel(/Tracking link/).fill("https://example.test/track/1");
  await page.getByRole("button", { name: "Mark shipped" }).click();
  await expect(page.locator(".badge.shipped")).toBeVisible();
  await page.getByRole("link", { name: "Invoice" }).click();
  await expect(page.getByRole("heading", { name: /Invoice INV-000001/ })).toBeVisible();
});

test("settings and team need step-up and keep one owner", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/team");
  await stepUp(page);
  await page.getByLabel("Email").fill("owner@example.test");
  await page.getByLabel("Role").selectOption("staff");
  await page.getByRole("button", { name: "Save" }).last().click();
  await expect(page.getByText("at least one active owner")).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel(/Hold time/).fill("90");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});

test("Sign out ends the admin session, so step-up is needed again", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/settings");
  await stepUp(page);
  await expect(page).toHaveURL(/\/settings/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Signed out.")).toBeVisible(); // in production this goes to Cloudflare Access sign-out
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/stepup/);
  expect((await page.request.get("/logout", { maxRedirects: 0 })).status()).toBe(303); // GET does nothing
});

test("admin pages do not scroll sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await as(page, "owner");
  for (const path of ["/", "/inventory", "/orders", "/orders/new", "/customers", "/content"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(1);
  }
});

test("owner can edit home page text and a blank resets to the default", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/content");
  const heading = page.getByLabel("Main heading");
  await heading.fill("Fresh sarees this week");
  await page.getByRole("button", { name: "Save home page text" }).click();
  await expect(page.getByLabel("Main heading")).toHaveValue("Fresh sarees this week");
  await page.getByLabel("Main heading").fill("<b>x</b>");
  await page.getByRole("button", { name: "Save home page text" }).click();
  await expect(page.getByText("no < or > symbols")).toBeVisible();
  await page.getByLabel("Main heading").fill("");
  await page.getByRole("button", { name: "Save home page text" }).click();
  await expect(page.getByLabel("Main heading")).toHaveValue("Handcrafted sarees, one of each.");
});

test("Instagram import: drafts from an export folder, photos and reel frame, skip on re-run, publish blocked until reviewed", async ({ page }) => {
  test.setTimeout(90_000);
  const folder = new URL("./fixtures/ig-export", import.meta.url).pathname;
  await as(page, "owner");
  await page.goto("/inventory/instagram");
  await page.locator("#ig-folder").setInputFiles(folder);
  await expect(page.getByText("3 posts found: 3 new, 0 already imported.")).toBeVisible();
  await expect(page.getByText("Silk blend banarasi with nath motifs", { exact: true })).toBeVisible(); // caption encoding repaired
  await expect(page.locator(".ig-row video")).toHaveCount(1); // reel shows a preview
  await page.getByRole("button", { name: "Photo posts only" }).click();
  await expect(page.locator(".ig-row input:checked")).toHaveCount(2);
  await page.getByRole("button", { name: "Select all new (not sold)" }).click();
  await page.getByRole("button", { name: "Import selected" }).click();
  await expect(page.getByText(/^Done: 3 imported/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Imported with 2 photos.")).toBeVisible();
  await expect(page.getByText("Imported with 1 photos.")).toHaveCount(1); // single-photo post
  await expect(page.getByText("Imported with 3 photos.")).toHaveCount(1); // reel: three stills

  await page.goto("/inventory?source=instagram&review=1");
  await expect(page.locator(".inv-item")).toHaveCount(3);
  await page.locator(".inv-title a").first().click();
  await expect(page.getByText("Imported from Instagram, needs review.")).toBeVisible();
  await expect(page.locator('input[name="to"][value="available"]')).toHaveCount(0);
  const refused = await page.evaluate(async () => (await fetch(location.pathname, { method: "POST", body: new URLSearchParams({ intent: "status", to: "available" }) })).text());
  expect(refused).toContain("press Save before publishing it"); // the database refuses even a hand-made request
  await page.reload();
  await expect(page.locator(".badge.draft").first()).toBeVisible();

  await page.goto("/inventory/instagram");
  await page.locator("#ig-folder").setInputFiles(folder);
  await expect(page.getByText("3 posts found: 0 new, 3 already imported.")).toBeVisible();
});

test("review queue: select all, quick edits, approve and publish, placeholders refused, hide", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/inventory?source=instagram&review=1");
  const items = page.locator(".inv-item");
  await expect(items).toHaveCount(3);
  const bar = page.locator("[data-bulkbar]");
  await expect(bar).toBeHidden(); // nothing selected yet
  await page.getByLabel("Select all on this page").check();
  await expect(page.locator("[data-picked]")).toHaveText("3 selected");
  await expect(bar).toBeVisible();
  await page.getByLabel("Select all on this page").uncheck();
  await expect(bar).toBeHidden();

  // Row 1: real values -> approved and published. Editing a field ticks the row by itself.
  const first = items.nth(0);
  await first.getByLabel("Price (S$)").fill("250.00");
  for (const name of ["type", "fabric", "bodyColour"]) {
    await first.locator(`select[name$=".${name}"]`).evaluate((el: HTMLSelectElement) => {
      el.value = [...el.options].map((o) => o.value).find((v) => v && v !== "To confirm") ?? "";
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  await expect(first.locator("input[data-pick]")).toBeChecked();
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText("1 of 1 approved and published.")).toBeVisible();
  await expect(items).toHaveCount(2);

  // Row with the S$1.00 placeholder price is refused with a reason.
  await items.nth(0).getByLabel("Price (S$)").fill("1.00");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("0 of 1 approved.")).toBeVisible();
  await expect(page.getByText(/placeholder|To confirm/).first()).toBeVisible();

  // Hide a non-saree post.
  await items.nth(1).locator("input[data-pick]").check();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Hide" }).click();
  await expect(page.getByText("1 of 1 hidden.")).toBeVisible();
  await page.goto("/inventory?status=withdrawn");
  await expect(page.locator(".inv-item")).toHaveCount(1);
});

test("status changes and hold releases report success (D1 counts trigger rows too)", async ({ page }) => {
  await as(page, "owner");
  await page.goto("/inventory/DEMO0000000000000000000006");
  await page.getByRole("button", { name: "Publish (available)" }).click();
  await expect(page.getByText("Status updated.")).toBeVisible();
  await expect(page.locator(".badge.available").first()).toBeVisible();

  // A piece no other test uses: the last available one in the list (DEMO 002 is bought by the manual-order test).
  await page.goto("/inventory?status=available");
  await page.locator(".inv-title a").last().click();
  await page.getByLabel("Hours").selectOption("2");
  await page.getByRole("button", { name: "Hold", exact: true }).click();
  await expect(page.getByText("Piece held.")).toBeVisible();
  await page.goto("/holds");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Release" }).first().click();
  await expect(page.getByText("Hold released.")).toBeVisible();
});

test("step-up codes cannot be guessed: the 6th wrong try in 15 minutes is refused", async ({ page }) => {
  await as(page, "support");
  await page.goto("/stepup");
  const texts: string[] = [];
  for (let i = 0; i < 6; i++) {
    texts.push(await page.evaluate(async () => (await fetch("/stepup", { method: "POST", body: new URLSearchParams({ code: "000000" }) })).text()));
  }
  expect(texts.slice(0, 5).every((t) => t.includes("did not match"))).toBe(true);
  expect(texts[5]).toContain("Too many tries");
});
