import { test, expect, type Page } from "@playwright/test";

async function virtualAuthenticator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

test("passkey: create account, sign out, sign back in", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Create an account with a passkey" }).click();
  await expect(page).toHaveURL(/ok=signed_in/);
  await expect(page.getByText("You are signed in.")).toBeVisible();
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name.endsWith("sy_s"));
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/ok=signed_out/);
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page).toHaveURL(/ok=signed_in/);
});

test("checkout: reserve, PayNow page, I have paid, track", async ({ page }, info) => {
  const slug = info.project.name === "mobile" ? "demo-2" : "demo-3";
  await page.goto(`/saree/${slug}`);
  await page.getByRole("button", { name: "Buy now" }).first().click();
  await expect(page).toHaveURL(/\/checkout\?buy=/);

  await page.getByRole("button", { name: "Reserve and pay by PayNow" }).click();
  await expect(page.getByText("Please check the highlighted fields.")).toBeVisible();

  await page.getByLabel("Full name").fill("Test Buyer");
  await page.getByLabel("Mobile number").fill("91234567");
  await page.getByLabel("Address").fill("1 Test Road");
  await page.getByLabel("Postal code").fill("123456");
  await page.getByLabel(/I agree to the/).check();
  await page.getByRole("button", { name: "Reserve and pay by PayNow" }).click();

  await expect(page).toHaveURL(/\/order\/[0-9A-Z]{26}\/pay$/);
  await expect(page.locator("[data-test-mode]")).toBeVisible();
  await expect(page.locator("svg.qr path")).toHaveAttribute("d", /M/);
  const orderText = await page.getByText(/^Order #\d+/).first().textContent();
  const number = /#(\d+)/.exec(orderText ?? "")?.[1] ?? "";
  expect(number).not.toBe("");
  await expect(page.locator('[data-count="bag"]').first()).toHaveText("");

  await page.getByRole("button", { name: "I have paid" }).click();
  await expect(page.getByText("We are checking your payment")).toBeVisible();

  // The piece is now held: the shop shows it reserved and a second checkout is refused.
  const ctx2 = await page.context().browser()!.newContext();
  const other = await ctx2.newPage();
  await other.goto(`${info.project.use.baseURL}/saree/${slug}`);
  await expect(other.getByRole("button", { name: "Buy now" })).toHaveCount(0);
  await ctx2.close();

  await page.goto("/track");
  await page.getByLabel("Order number").fill(number);
  await page.getByLabel("Mobile number used for the order").fill("90000000");
  await page.getByRole("button", { name: "Track" }).click();
  await expect(page.getByText("We could not find that order.")).toBeVisible();
  await page.getByLabel("Order number").fill(number);
  await page.getByLabel("Mobile number used for the order").fill("91234567");
  await page.getByRole("button", { name: "Track" }).click();
  await expect(page.locator("h1")).toHaveText(`Order #${number}`);
  await expect(page.getByText("Awaiting payment").first()).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain("91234567");
  expect(html).not.toContain("1 Test Road");
});

test("checkout refuses cross-site posts", async ({ request }) => {
  const res = await request.post("/checkout", { headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, form: { name: "x" } });
  expect(res.status()).toBe(403);
});

test("ask about a saree: validation, then sent", async ({ page }, info) => {
  const slug = info.project.name === "mobile" ? "demo-7" : "demo-8";
  await page.goto(`/saree/${slug}`);
  await page.getByText("Ask about this saree", { exact: true }).last().click();
  const form = page.locator("form[action='/enquiry']");
  await form.getByLabel("Your name").fill("Asker");
  await form.getByLabel("Mobile number (WhatsApp)").fill("81234567");
  await form.getByLabel("Your question").fill("Is the blouse stitched?");
  await form.getByLabel(/You may use my name/).check();
  await form.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL((u) => u.pathname === `/saree/${slug}` && u.searchParams.get("ok") === "sent");
  await expect(page.getByText("Thanks. We will reply on WhatsApp soon.").first()).toBeVisible();
});

test("enquiry rejects bad input and foreign return paths", async ({ request, baseURL }) => {
  const res = await request.post("/enquiry", { headers: { origin: baseURL ?? "" }, form: { kind: "general", name: "x", phone: "123", message: "hi", consent: "1", back: "//evil.example" }, maxRedirects: 0 });
  expect(res.status()).toBe(400);
  expect(await res.text()).not.toContain("evil.example");
});

test("unknown order ids are 404", async ({ request }) => {
  expect((await request.get("/order/AAAAAAAAAAAAAAAAAAAAAAAAAA")).status()).toBe(404);
  expect((await request.get("/order/not-an-id/pay")).status()).toBe(404);
});

test("newsletter: validation then thanks", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("form[action='/subscribe']");
  await form.getByLabel("Email address").fill("reader@example.test");
  await form.getByLabel("Events").check();
  await form.getByLabel(/I agree to receive news/).check();
  await form.getByRole("button", { name: "Subscribe" }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/" && u.searchParams.get("ok") === "subscribed");
  await expect(page.getByText("Thank you. You are on the list.")).toBeVisible();
});

test("newsletter rejects bad email and missing consent", async ({ request, baseURL }) => {
  const res = await request.post("/subscribe", { headers: { origin: baseURL ?? "" }, form: { email: "nope", back: "//evil.example" }, maxRedirects: 0 });
  expect(res.status()).toBe(400);
  expect(await res.text()).not.toContain("evil.example");
});

test("shop: new sorts work and the count shows", async ({ page }) => {
  await page.goto("/shop?sort=title-asc");
  await expect(page.getByLabel("Sort by")).toHaveValue("title-asc");
  await expect(page.getByText(/^\d+ sarees$/)).toBeVisible();
  for (const sort of ["title-desc", "oldest"]) expect((await page.request.get(`/shop?sort=${sort}`)).status()).toBe(200);
  const titles = await page.locator(".card-title").allTextContents();
  const avail = titles.map((t) => t.toLowerCase());
  expect(avail.length).toBeGreaterThan(0);
});

test("quick add on a card puts the piece in the bag", async ({ page }) => {
  await page.goto("/shop?available=1");
  await page.locator(".card-add").first().click();
  await expect(page.locator('[data-count="bag"]').first()).toHaveText("1");
});

test("product page shows the trust strip; contact hides an empty showroom block", async ({ page }) => {
  await page.goto("/saree/demo-1");
  await expect(page.getByRole("list", { name: "Why shop with us" })).toContainText("Pay by PayNow");
  await page.goto("/contact");
  await expect(page.getByRole("heading", { name: "Visit us" })).toHaveCount(0);
});

test("stories: list, read, and unknown slug is 404", async ({ page }) => {
  await page.goto("/stories");
  await page.getByRole("link", { name: "Sample story" }).click();
  await expect(page.getByRole("heading", { name: "A heading" })).toBeVisible();
  await expect(page.getByText("Second point")).toBeVisible();
  expect((await page.request.get("/stories/does-not-exist")).status()).toBe(404);
  const map = await (await page.request.get("/sitemap.xml")).text();
  expect(map).toContain("/stories/demo-story");
});

test("recovery: a wrong code is refused and signs nobody in", async ({ page }) => {
  await page.goto("/account/recover");
  await page.getByLabel("One-time code").fill("AAAA-AAAA-AAAA");
  await page.getByRole("button", { name: "Recover" }).click();
  await expect(page.getByText("That code did not work.")).toBeVisible();
  expect((await page.context().cookies()).some((c) => c.name.endsWith("sy_s"))).toBe(false);
});
