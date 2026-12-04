# Progress

## Step 0 — Skeleton (in progress)
- done: Coming soon hardened (headers, favicon.ico, 400 px logo, a11y), pinned wrangler
- done: npm workspaces, TS strict, ESLint security bans, Vitest
- done: `packages/shared` (money, pricing, state machines, policy, ids, PayNow QR + CRC) with 19 tests
- done: `apps/storefront` (Astro on Workers, Hono `/api`, `LAUNCHED` flag, security headers)
- done: CI, staging deploy, manual prod deploy workflows (need repo secrets)
- waiting: Cloudflare token with D1/R2/Access/DNS edit; repo owner adds `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` secrets; card + billing alert for R2; Workers Builds auto-deploy switched off
