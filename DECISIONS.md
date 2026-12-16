# Decisions (short ADRs)

| # | Date | Decision | Why |
|---|---|---|---|
| 001 | 04-12-2026 | Free tier only; anything paid needs the owner's yes first | CLAUDE.md hard rule |
| 002 | 04-12-2026 | TypeScript monorepo: Astro storefront + Hono API on Workers, React admin, D1, R2 | Master prompt §3; PDF §6 |
| 003 | 04-12-2026 | Photos in R2 with a card on file, billing alert at $0.01, app-side upload caps | Owner choice; R2 needs a payment method |
| 004 | 04-12-2026 | No customer email at launch; login by passkey + Google; owner alerts to verified addresses only | Cloudflare email to customers needs Workers Paid |
| 005 | 04-12-2026 | GitHub free: CI checks, not enforced branch protection | Branch protection on private repos is paid |
| 006 | 04-12-2026 | Build manual orders + DM holds, Buy now, recently viewed (device only), newsletter consent capture | Owner choice from the Nalli PDF |
| 007 | 04-12-2026 | Master prompt wins over PDF: photos only, no Sheet link, cron + outbox, no Workers Paid | Scope rule |
| 008 | 04-12-2026 | Production deploys only by manual workflow; Coming soon until `LAUNCHED=true` | Master prompt §1.4 |
| 009 | 04-12-2026 | Direct dependencies pinned to releases at least 14 days old; `ws` overridden to a patched version | Supply chain hygiene |
| 010 | 04-12-2026 | Admin is server-rendered Astro (not a React SPA) | No client framework to ship or patch; same headers, CSRF and guards as the storefront; fewer dependencies |
| 011 | 04-12-2026 | Owner-decision defaults (owner to confirm): D3 Turnstile off; D4 hold 120 min, owner/staff confirm payments; D5 returns text DRAFT, 7-day window; D6 shipping S$0, self-collect off; D7 retention 5 y orders / 2 y inactive accounts | Lets the build continue; all editable in admin Settings |
| 012 | 04-12-2026 | CSP without `upgrade-insecure-requests` | HSTS covers it; the directive breaks local http testing |
| 013 | 04-12-2026 | Photos served same-origin at `/img/` through the Worker + Cache API, not an `img.` subdomain | CSP stays `'self'`; no extra DNS; cache keeps CPU and R2 reads low |
| 014 | 04-12-2026 | Owner alerts via Email Routing `send_email` to verified addresses only, from the 5-minute cron outbox; ids only | Free on Workers Free; no customer data leaves Cloudflare |
| 015 | 04-12-2026 | Order page URL (128-bit random id) is the guest's access key; it shows status and items only, never address or phone | Guests need no account; tracking by order number + phone is rate limited |
| 016 | 04-12-2026 | Phone kept as an HMAC for lookup (plus plain on the order for delivery); IPs only as hashed rate-limit buckets | PDPA minimisation |
| 017 | 04-12-2026 | Return photos in a private R2 bucket; staff view them only through admin | Not public, not cacheable |
| 018 | 04-12-2026 | Deploys skip cleanly until secrets exist; D1 ids come from repo variables, not git | No IDs in the repo |
| 019 | 10-12-2026 | Newsletter signup on the home page stores email + interests + consent version; nothing is sent until a free email sender exists. Removal on request in admin; list and CSV visible to owner and staff only | Study of chitralooms.com; PDPA (consent proof, minimal data) |
| 020 | 10-12-2026 | Trust strip on product pages states only facts we can back (one of a kind, PayNow, shipping setting, WhatsApp help); no "certified" or "handloom" claims | Competitor page made an authenticity claim its own About page did not support |
| 021 | 10-12-2026 | Stories (blog) are plain text written in admin (## headings, - bullets), rendered by Astro; Stories link shows only once a post is published | No rich-text editor or HTML storage (S8); owner supplies content later |
| 022 | 10-12-2026 | Account recovery without email: staff issues a one-time code (12 chars, hashed, 15 min, step-up + audited) read out over WhatsApp; redeeming signs out all old sessions | No customer email at launch (DECISIONS 004) |

## 023 — Semgrep: pin actions, exclude three rules with reasons (10-12-2026)
Owner chose option A. All GitHub Actions are pinned to full commit IDs (checkout v4.3.1, setup-node v4.4.0, upload-artifact v4.6.2); Dependabot proposes updates after its 14-day cooldown. Three Semgrep rules are excluded in `ci.yml`, each with its reason there: `npm-missing-minimum-release-age` (needs npm 11.10+, we use npm 10; exact 14-day pins cover it), `js-open-redirect` in `account.ts` (only same-site paths are followed), `missing-integrity` on a `rel=canonical` link in `public/index.html` (nothing is fetched). The `npm audit` css-what advisory is NOT excepted: the owner chose to wait for css-what 8.1.0 (eligible 16-12-2026), so `check` stays red until then.

## 024 — Instagram backfill from the owner's data export (15-12-2026)
Older posts and reels are imported from Instagram's own "Export your information" (JSON) in the admin's browser, not through the Graph API (needs a Meta app, Business account and tokens for a one-time job) and not by scraping (against Instagram's terms). Each post becomes a draft marked "needs review"; a database trigger blocks publishing until the owner saves the details. Reels give one still picture; videos are not stored (photos only, keeps R2 small). Comments, messages and followers are never requested (other people's data). Free: no new service or dependency.

## 025 — Theme C (Warm), switchable in admin (16-12-2026)
Owner picked C · Warm (sand background, deep maroon, EB Garamond + DM Sans). The theme is a setting (`theme`, admin > Settings) so the owner can change it later; the shop sets `data-theme` on `<html>`. All six theme fonts stay self-hosted, and a browser downloads only the active theme's two. Instagram account confirmed: six.yard.stories (already the default).
