# Progress

Live site: still Coming soon (unchanged). Everything below runs locally (Miniflare D1/R2/cron) and in CI. Nothing is deployed to Cloudflare yet.

## Step 0 — Skeleton: code done; Cloudflare setup waiting (see `scripts/provision.md`)
## Step 1 — Design system: done; owner to pick theme A/B/C any time before launch (Heritage is the working theme)

## Step 2 — Catalogue + admin: done
- D1 schema with trigger-enforced invariants (one hold per saree, SG-only holds, status flows, append-only history, gapless numbers); hash-chained audit log
- Admin: Access JWT, roles, TOTP step-up; inventory CRUD, browser WebP photos to R2, CSV import with dry run, attributes, owner-only cost/floor/safe discount, settings, audit
- Storefront reads D1: filters, search, sort, sitemap, JSON-LD, India pieces enquiry-only

## Step 3 — Accounts: done
- Passkeys (create, sign in, add, remove), Google OIDC (state, nonce, PKCE; live once the OAuth client exists), hashed sessions, sign out everywhere
- Wishlist sync, addresses, newsletter consent, data export, delete/anonymise

## Step 4 — Checkout + PayNow: done (test mode)
- Checkout with server pricing and idempotency, holds, 5-min cron expiry, PayNow page (QR, countdown, copy, "I have paid"), order page, tracking by number + phone
- Admin pending payments (confirm/reject/extend), manual orders, DM holds; owner email alerts via outbox
- 50-parallel race test: exactly 1 wins

## Steps 5–6 — Fulfilment, back office, engagement: done
- Shipping/tracking, slip, address edit, invoices + credit notes, refunds, returns with private photos, reversals, customers (masked for Support, merge), reviews, finance + reconciliation CSV
- Enquiries + appointments, verified reviews on product pages, banner, Instagram picks, versioned policy pages

## Step 7 — Hardening: in place
- Tests: db 37, shared 25, storefront e2e (pages, flows, leak crawler), admin e2e (pages, authorisation matrix across 22 routes × 3 roles)
- CI: typecheck, lint, unit, both e2e suites, audit, SBOM, gitleaks, Semgrep, osv-scanner, ZAP baseline
- Docs: `docs/PDPA.md`, `docs/OWNER_GUIDE.md`, `docs/runbooks/restore-drill.md`, `scripts/provision.md`, `scripts/load.mjs` (local: 200 req, p95 89 ms, 0 errors)

## Extras from the Chithra Looms study: done
- Newsletter signup (stored with consent) + admin list/CSV, quick Add to bag on cards, second photo on hover, more sort options (name A–Z/Z–A, oldest), result count, product trust strip, optional showroom address/hours (Settings)
- Not copied: video shopping, international shipping, gift cards, blog and weave sub-menus (need owner content/decisions)

## Last buildable items: done
- Stories (blog): admin editor, public list and pages, sitemap, home teaser; demo story in dev seed only
- Admin-assisted account recovery (one-time code, audited)
- Left for the owner: weave sub-menus (needs your categories), video, gift cards, international shipping

## Before launch (STOP points)
Owner theme pick; real photos/captions; D1 business registration, D2 PayNow account; secrets + token + provisioning; S$1 real PayNow test; restore drill on staging; independent pentest; then `LAUNCHED=true`.

## Production-readiness audit (10-12-2026)
Fixed: one owner alert per "I have paid"; order totals computed in the database (no price race); `/design` returns 404 in production; daily retention runs by last-run time and old outbox rows are purged; return window counts from the delivered date; saree pages revalidate; pay page rate limited; admin dashboard warns when the cron is stale or alerts are not set up; one shared browser WebP module; leftover `data/catalogue.ts` renamed to `lib/labels.ts`; `deploy.sh` verifies the D1 id and can smoke-test `/health`; `scripts/launch-check.mjs` blocks `deploy-prod` once `LAUNCHED` is true while placeholder wording remains (14 places today, all owner-supplied).
Open: `npm audit` css-what advisory (fix 8.1.0 is eligible on 16-12-2026 under the 14-day rule); Semgrep findings (owner decision A/B).

## Cloudflare provisioning (10-12-2026)
Created: D1 `sy-staging` and `sy-prod` (APAC), R2 `sy-photos-{staging,prod}` and `sy-private-{staging,prod}`. Migrations 0001–0004 applied to `sy-staging` only (36 tables, 17 triggers, no data); `sy-prod` stays empty until launch. Not yet done: Zero Trust/Access, Email Routing alert address, billing alert, first staging deploy.

## Gaps closed (10-12-2026)
Routes for the three hostnames; alert vars and a deploy-time `ALERTS` binding (only when `ALERT_TO` is set); Access vars passed at deploy; owner wording is now settings-driven (business details, delivery promise, DPO, story) with an admin Launch checklist; unused exports removed; refunds are guarded in the database (migration 0005) against racing over-refunds; every storefront page checked at 390 and 1280 px (no horizontal overflow). Local dev servers now pass `--local-upstream` (otherwise wrangler rewrites the host to the route and passkeys fail). Known minor: finance gross margin counts cost of goods again for returned pieces; revisit if returns become common.

## Refactor and hardening pass (10-12-2026)
Shared `dmy`, `phoneKey`, id and R2-key patterns and a safe path decoder now live in `@sy/shared` (duplicates removed from both apps). Fixed: a malformed `%` in `/img/…` threw a 500; challenge-creating auth endpoints are rate limited per client; migration 0006 adds indexes for review, return, enquiry, rate-limit, outbox and challenge lookups. No dependencies were unused (`@astrojs/check` and `@types/node` are used by scripts and tests).

## Follow-ups closed (12-12-2026)
Finance cost of goods now counts once per paid order and skips fully refunded or reversed orders (test added). Admin layout overflowed sideways on phones (grid column grew to the nav width); fixed with `minmax(0, 1fr)` and covered by an e2e check; all 19 admin pages checked at 390 px. Migrations 0005 and 0006 applied to `sy-staging`. Still open: css-what 8.1.0 override (eligible 16-12-2026 under the 14-day rule), first staging deploy (blocked by that), policies show built-in draft text until published in admin.

## Home page text editable (13-12-2026)
Admin > Content > "Home page text": heading, intro, buttons and the four "How it works" steps. Stored in `settings` as `home_*` keys (defaults in `HOME_TEXT_DEFAULTS`); a blank box resets to the default. No markup, 200 characters each. Section titles other than "How it works" remain fixed.

## 15-12-2026
- **Instagram import** built (DECISIONS 024, `docs/instagram-import-plan.md`): admin Inventory > Import from Instagram; migration 0007; parser and DB unit tests; admin e2e with a fake export (photos, carousel, reel still frame, re-run skip, publish refused until reviewed).
- Home page: section titles "Shop by type", "New arrivals", "Shop by occasion" are now editable too.
- `scripts/launch-check.mjs` lint warnings fixed (documented rule exception for fixed source paths).
- **Restore drill on staging passed** (15-12-2026): D1 Time Travel restore to a timestamp removed a marker row, migrations intact (21 s). Export → scratch DB `sy-restore-test` → identical counts (36 tables, 18 triggers, 12 settings) → scratch DB deleted (14 s). Next drill: quarterly, on staging only (by design).
- `PHONE_HASH_KEY`: `deploy.sh` now creates it once per environment if missing (never printed or overwritten). Staging has its key; production gets one on its first deploy.
- CSP adds `media-src 'self' blob:` (admin reads reel files locally to take a still frame).
- **Security test on staging** (results in SECURITY.md): 74 black-box checks + OWASP ZAP baseline (0 fail) + manual code review. Fixed: unused HTTP methods now 405, personal pages `private, no-store`, orphaned return photos deleted, Access key rotation handled.

## Code audit and xBOM (15-12-2026)
- `docs/XBOM.md`: SBOM, CBOM, QBOM, SaaSBOM, OBOM, guard inventory.
- Fixed: double payment confirmation (migration 0008), production `PHONE_HASH_KEY` set on the wrong Worker by `deploy.sh`, return window counted from last update instead of delivery, production deploy now runs typecheck + lint + tests.
- Removed: duplicate CSRF/no-store guards, `/api/health`, dead exports, copied crypto helpers (now `packages/shared/src/crypto.ts`), `nodejs_compat`, committed generated types.
- 17-12-2026: production deployed (Coming soon). Owner staff row added to staging and production D1; PAYNOW_PROXY set on staging and production (test mode until the S$1 test). Owner added the Cloudflare rate-limit rule.
