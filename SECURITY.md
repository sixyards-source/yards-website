# Security controls (status)

Legend: done, partial, todo. Control ids follow the master prompt §4.

| Id | Control | Status | Notes |
|---|---|---|---|
| S5 | Roles + `can()` deny by default | done | `packages/shared/src/policy.ts`; every admin page guarded; e2e authorisation matrix (`apps/admin/e2e/authz.spec.ts`) |
| S6 | Admin identity | done | Cloudflare Access JWT (RS256, aud/iss/exp) + TOTP step-up for money, cost, settings, team; dev bypass only on localhost with `ENVIRONMENT=dev` |
| S7 | Strict schemas, bound SQL only | done | zod `.strict()` on every input; constant SQL; lint bans interpolated SQL |
| S8 | No HTML from strings, no eval | done | ESLint bans; QR is an SVG path attribute |
| S9 | Security headers | done | CSP `default-src 'self'`, HSTS, nosniff, frame-ancestors none, Referrer/Permissions-Policy on both apps |
| S10 | Generic errors with request id | done | API `onError`; no stack traces to clients |
| S11 | CSRF | done | Origin + Sec-Fetch-Site check in worker and middleware; Astro `checkOrigin`; e2e checks cross-site POST = 403 |
| S12 | Idempotency keys | done | checkout key, unique in D1 |
| S13 | Rate limits | done | D1 buckets keyed by hashed IP: checkout, tracking, enquiries, newsletter, order actions, auth |
| S14 | Money in integer cents, server pricing | done | prices read from D1 at order time; DB CHECK on totals |
| S15 | Append-only tables | done | triggers on audit, order/stock events, payments; hash-chained audit |
| S16 | Leak test | done | DB column test + e2e crawler for cost/floor/PII markers |
| S17 | Sessions | done | `__Host-` cookies on HTTPS, HttpOnly, SameSite=Lax, token stored only as SHA-256; single-use auth challenges; recovery codes single-use, hashed, 15 min, rate limited, sign out all old sessions |
| S18 | Uploads | done | browser re-encode to WebP; server checks RIFF/WEBP, size, dimensions, rejects EXIF/XMP; private bucket for returns |
| S19 | Secrets only in Cloudflare/GitHub stores | done | none in repo; gitleaks in CI; deploy reads D1 ids from repo variables |
| S20 | 2FA, branch protection | partial | branch protection is paid on private repos (DECISIONS 005) |
| S21 | DNSSEC, CAA, WAF | todo | needs zone edit token (`scripts/provision.md` §3) |
| S22 | Supply chain | done | exact pins ≥ 14 days, `ignore-scripts`, audit, osv-scanner, Semgrep (3 documented exclusions in ci.yml, owner-approved 10-12-2026), GitHub Actions pinned to commit IDs, SBOM artifact |
| S23 | DAST | done | ZAP baseline in CI; full scan + independent pentest before launch |
| S24 | PDPA | done | export, delete, consents, daily retention purge with tests (`docs/PDPA.md`) |
| S30 | No trackers | done | e2e fails on any external request |
| S31 | Prelaunch gate | done | `LAUNCHED=false` serves only Coming soon; e2e covers it |
| S32 | Accessibility | done | axe (WCAG 2.2 AA) on every page at 390/1280 px |

Accepted risks: guest order page is reachable by anyone holding its link (DECISIONS 015); local dev bypass for admin (localhost + dev only).

## Security test, 15-12-2026 (staging, black-box and code review)
Scope: `staging.sixyards.store`, `admin-staging.sixyards.store`, production `sixyards.store` (Coming soon), plus a manual review of admin authentication, customer order and return pages, and the new Instagram import. Our own site, non-destructive, low request volume.

| Area | Result |
|---|---|
| Security headers (CSP without inline script, HSTS, nosniff, referrer, permissions, frame-ancestors) on 9 pages | pass |
| Admin without Access token, forged token header/cookie, `/dev-login`, exports, private files, forged-token POST | all refused (401) |
| CSRF: cross-site and Origin-less POSTs to subscribe, logout, enquiry, wishlist | all 403 |
| XSS/SQL probes in search, sort, page, track, saree and story paths | no reflection, no 500, no database errors (search text is escaped inside attributes) |
| Path traversal and file leaks (`/img/..`, encoded, private `r/` keys, `.git`, `.env`, `wrangler.jsonc`, `package.json`, build output) | all 400/404 |
| Source maps | none served |
| Open redirects (Google start, account, recover, `//host`) | none |
| Forwarded-host injection | not reflected |
| Cookies | `__Host-`, Secure, HttpOnly, SameSite |
| Unknown and malformed order ids | 404/400 |
| HTTP → HTTPS | 301 on all three hosts |
| Production | Coming soon only; `/shop`, `/api`, `/checkout`, `/design` 404 |
| OWASP ZAP 2.16.1 baseline (passive) on staging | 0 fail, 52 pass, 6 warnings (below) |
| `npm audit` | 0 vulnerabilities; gitleaks, Semgrep, osv-scanner run in CI |

Fixed from this test:
1. PUT/DELETE/PATCH were answered with 200. Both Workers now refuse every method except GET, HEAD and POST (405). e2e test.
2. Account, checkout, bag and order pages had no cache header. Storefront pages without their own header now get `private, no-store`. e2e test.
3. Return photos were stored before the return was accepted; a refused request left them in the private bucket. They are now deleted when the request fails.
4. Admin sign-in after Cloudflare rotates its Access signing key: an unknown key id now refreshes the key list (at most every 5 minutes) instead of failing for up to an hour. Unit test.

ZAP warnings reviewed, no change needed: user-controlled attribute (search/filter values, escaped); no anti-CSRF tokens (Origin + Sec-Fetch-Site check and SameSite cookies instead, tested above); cache-control on public pages (intended `public, max-age=60`); a comment word in a bundled script; "modern web application"; ZAP version notice.

Not verified / recommended (owner, all free):
- Rate limits are per IP and work (unit tests); a spread-out attack from many IPs could still use up the free D1 daily writes. Add Cloudflare's free rate-limiting rule on `/api/auth/*`, `/checkout`, `/order/*` (Security > WAF > Rate limiting rules).
- DNSSEC is off for `sixyards.store`: turn it on (DNS > Settings) and add the DS record at the registrar.
- Zone TLS settings (minimum TLS 1.2, TLS 1.3) could not be read with the current token; check SSL/TLS > Edge Certificates.
- An automated code-scanning pass (Claude Security) could not run in this session (the workflow feature is off); an independent pentest is still on the launch list.

### OWASP Top 10:2025 mapping (15-12-2026)
Every entry point and its controls: `docs/attack-surface.md`.

| Category | What was tested / reviewed | Result |
|---|---|---|
| A01 Broken Access Control | Admin route × role matrix (e2e), forged/none/empty Access tokens, private files, exports; customer writes scoped by customer id (addresses, passkeys, wishlist, sessions); unknown order ids; return photos private bucket | pass |
| A02 Security Misconfiguration | Headers on all pages (CSP, HSTS, COOP, CORP, nosniff, frame-ancestors), no source maps or config files served, no CORS, staging noindex, HTTP→HTTPS, unused methods 405, personal pages no-store | fixed 2 (methods, cache) |
| A03 Software Supply Chain Failures | Exact pins ≥14 days, install scripts off, lockfile, Actions pinned to commit IDs, read-only workflow permissions, no `pull_request_target`, secrets only on main, manual + reviewed production deploy, Dependabot cooldown, npm audit/osv/gitleaks/Semgrep in CI, SBOM | pass; CI no longer cancels a deploy halfway |
| A04 Cryptographic Failures | TLS via Cloudflare, HSTS, `__Host-` Secure cookies, session and recovery tokens stored as SHA-256, phone numbers as HMAC-SHA-256, WebAuthn, RS256 Access JWT, crypto RNG only | pass; zone TLS minimum not readable with current token |
| A05 Injection | All SQL prepared/bound (no SQL built from input), no `innerHTML`/`eval` (lint), JSON-LD escaped, XSS/SQL probes, CSV formula neutralising | fixed 1 (CSV `-1+…`) |
| A06 Insecure Design | Server-side prices, atomic holds (50-way race test), refunds capped by trigger, Instagram drafts blocked from publishing until reviewed, stock hoarding | fixed 1 (unpaid-order caps) |
| A07 Authentication Failures | Passkeys, Google OIDC (state, nonce, PKCE), session rotation and revoke-all, recovery codes single-use + rate limited, admin Access + TOTP step-up | fixed 2 (step-up attempt limit, Access key rotation) |
| A08 Software or Data Integrity Failures | Hash-chained audit log, uploads re-checked as clean WebP, no deserialization of untrusted objects, no third-party scripts | pass |
| A09 Security Logging and Alerting Failures | Audit log of admin actions, cron/alert status banner | fixed 1 (security events to Workers Logs); owner alerts still off until alert address is set |
| A10 Mishandling of Exceptional Conditions | Malformed JSON/forms/multipart, oversized fields, junk OAuth callbacks, fake ids, long and odd paths, OPTIONS/CORS, `alg=none` and empty admin tokens; fail-closed JWT fetch; orphaned upload cleanup | 29 live probes, fixed 1 (broken multipart body gave 500 on every form; now parsed safely via `readForm`, e2e covers it) |

Also covered: OWASP API Security Top 10 (2023) — object/function-level authorization (A01 rows), mass assignment (zod `.strict()` schemas), excessive data exposure (leak test and leak crawler: no cost, floor price or PII in public responses), rate limiting (per-IP limits on every public write).
