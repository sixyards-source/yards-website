# CONTEXT.md — Six Yards by Shraddha (website project)

Read this file first, in full, before doing anything. Keep this repository PRIVATE.

## 1. What this project is
A website for **Six Yards by Shraddha**, a handcrafted saree business based in Singapore. The work is pro bono. The owner builds the content; you build and host the site.

Today's scope is ONE thing: a **"Coming soon" page**, hosted on Cloudflare, on the purchased domain. Nothing else goes on the site until the owner says what to add. Do not add shop pages, prices, stock, forms, analytics or trackers on your own.

## 2. Business facts (public)
- Brand: Six Yards by Shraddha. Instagram: @six.yard.stories
- WhatsApp: +65 6556 4354
- Sells handcrafted sarees in Singapore. Singapore only. Free shipping.
- Payment: PayNow only (static QR). No card payments. No payment processing on the site.
- Tone: warm, short, specific. Not generic marketing lines.
- Sample of the owner's own voice (caption): "Silk blend banarasi with nath motifs — $98. In stock in SG. Free shipping. DM us on Instagram or WhatsApp (+65 6556 4354) if you're curious."
- The logo is supplied by the owner (not in this repo yet). Never redraw, restyle or add a ring, band or tagline to it. Ask for the file.

## 3. Systems that already exist (do NOT touch)
- **Muse**: the owner's own Claude-based assistant. It runs intake, captions, QC and approvals. Its rule files are locked (SKILL.md, brand-context.md, dashboard-skill.md).
- **Google Sheet "Six Yards — Operations"** (ID kept out of the repo). It holds Stock, Orders, Customers, Enquiries, Saree Attributes, Posting Plan, Expenses and more. It contains customer data and cost prices.
- **Approval dashboard**: a separate app (Stock, posts, enquiries, finance). Nothing is published automatically; the owner posts to Instagram herself.
- This website must NOT read from or write to the Sheet, Muse or the dashboard unless the owner explicitly asks later, with a written design for it. If that day comes, the Sheet stays the single source of truth for stock and prices.

## 4. Rules that apply to anything you build
- PDPA (Singapore) only. No customer names, phones or addresses on the site, in the repo or in logs. No cookies, analytics or third-party scripts without the owner's explicit yes.
- Never publish cost price, floor price or margins. These are internal.
- Facebook is out of scope. No website payment gateway. PayNow static QR only, and only if the owner asks.
- No secrets in the repo. API tokens, account IDs and keys go in environment variables or Cloudflare secrets. Add a `.gitignore` for `.env*`, `.dev.vars` and `node_modules`.
- Prices on any future page are in S$. Dates are day-month-year.
- Real saree photos belong to the owner. Do not use stock photos of people or invented product shots.

## 5. Domain and Cloudflare (status)
- The domain has been purchased.
- A Cloudflare account and zone have been created. The nameservers at the registrar have been changed to Cloudflare's.
- The owner will give you: the domain name, the Cloudflare nameservers assigned, and (if used) an API token. Domain: `<DOMAIN — owner to provide>`. Cloudflare account/zone ID: `<owner to provide, kept out of the repo>`.
- To do: set up **Cloudflare Pages** (static site, connected to this GitHub repo, production branch `main`) and a **Cloudflare Worker** (scaffold only for now), then attach the custom domain, apex and `www` (redirect one to the other), HTTPS on.
- Check first that the nameserver change is active (zone status "Active") and report the DNS records you find. Do not delete existing DNS records without asking.
- Your cloud session may not be able to reach the Cloudflare API (network allowlist). If so, prepare the code, config (`wrangler.toml`) and exact click-by-click steps for the Cloudflare dashboard, say plainly what you could not do, and let the owner connect the repo in the dashboard (Workers & Pages > Create > Pages > Connect to Git).

## 6. The Coming Soon page (build this, nothing more)
- One static page, fast, no framework needed (plain HTML + CSS is enough). Mobile first (390 px), readable on desktop.
- Content: brand name "Six Yards by Shraddha", the words "Coming soon", one short warm line about handcrafted sarees in Singapore, links to Instagram (@six.yard.stories) and WhatsApp (+65 6556 4354). The owner's logo at top-left if she supplies it.
- Required: `<title>`, meta description, favicon, Open Graph tags, `robots` allowed, `lang="en-SG"`, accessible contrast, no external fonts or scripts.
- Worker: a minimal Worker with a `/health` route returning OK, wired in `wrangler.toml`, so it is ready for later. No business logic.
- Add a short `README.md` (how to edit, deploy and roll back) and keep commits small.

## 7. How to work
1. Read this file, then show a short PLAN (files, Cloudflare steps, what you need from the owner). Wait for a yes before changing anything.
2. Ask for the missing items in one message (domain, logo, any wording).
3. Build, preview, then report in a few lines: what is live, the URL, what you could not test.
4. Do not add features. If something seems useful, list it under "Suggestions" at the end instead.

## 8. Open items (owner decides, later)
- What the full website should contain (shop, stock view, about, contact). Not decided.
- Whether the site should ever show live stock from the Sheet.
- Logo file and any brand colours or fonts (not defined in this file; do not invent them).
