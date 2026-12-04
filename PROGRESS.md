# Progress

## Step 0 — Skeleton (code done; Cloudflare setup waiting)
- done: Coming soon hardened (headers, favicon.ico, 400 px logo, a11y), pinned wrangler
- done: npm workspaces, TS strict, ESLint security bans, Vitest
- done: `packages/shared` (money, pricing, state machines, policy, ids, PayNow QR + CRC) with 19 tests
- done: `apps/storefront` (Astro on Workers, Hono `/api`, `LAUNCHED` flag, security headers)
- done: CI, staging deploy, manual prod deploy workflows (need repo secrets)
- waiting: Cloudflare token with D1/R2/Access/DNS edit; repo owner adds `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` secrets; card + billing alert for R2; Workers Builds auto-deploy switched off

## Step 1 — Design system + pages (waiting for owner design sign-off)
- done: tokens, 3 theme directions on `/design` (A Heritage, B Gallery, C Warm), self-hosted fonts
- done: header, mega menu, drawers (menu, search, bag), product card, gallery, filters, sticky reserve bar, toasts, footer
- done: Home, Shop (filters/sort/paging as URL params), Product (Buy now, WhatsApp, JSON-LD), Bag, Checkout, Pay, Track, Account (wishlist, orders, addresses, privacy), content pages, 404 — fake `SY-DEMO` data
- done: bag, wishlist, recently viewed on device only (localStorage, validated)
- done: e2e (Playwright + axe) on 21 pages at 390/1280 px: no console/CSP errors, no external requests, no overflow, no serious a11y issues; prelaunch blocks everything but Coming soon
- waiting: owner picks a theme; 10–15 real photos and 3 captions
