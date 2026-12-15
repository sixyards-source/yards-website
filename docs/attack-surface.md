# Attack surface map (15-12-2026)

Every way in, who can reach it, and the controls on it. "Owner" items are free settings the owner turns on in Cloudflare.

## 1. Storefront Worker (`staging.sixyards.store`, later `sixyards.store`)
Anyone on the internet. Global controls on every request: only GET/HEAD/POST (others 405), prelaunch gate (`LAUNCHED=false` serves Coming soon only), Origin + Sec-Fetch-Site CSRF check on POST, security headers (CSP `default-src 'self'`, HSTS, COOP, CORP, nosniff, frame-ancestors none), personal pages `private, no-store`, generic errors with a request id.

| Entry point | Input | Risk | Controls |
|---|---|---|---|
| `/`, `/shop`, `/saree/[slug]`, `/stories/*`, content pages | query params, slug | XSS, SQL injection, data leaks | bound SQL, escaped output, whitelisted sort/filter values, leak test + crawler (no cost, floor price or PII) |
| `/sitemap.xml` | none | listing drafts | published items only |
| `/img/*` | R2 key in path | traversal, private file read | public bucket only; key pattern check; private bucket never served here |
| `/bag`, `/checkout` | name, phone, SG address, idempotency key | price tampering, stock hoarding, spam | server-side prices, zod `.strict()`, atomic hold (race-tested), idempotency key, per-IP order limit, max 2 unpaid web orders per phone |
| `/order/[id]`, `/order/[id]/pay` | 128-bit order id, "I have paid", return request + photos | guessing orders, alert spam, bad uploads | unguessable id (DECISIONS 015), rate limits, alert only on first "paid", WebP re-check, private R2, orphan photo cleanup |
| `/track` | order id + phone | enumeration | rate limit, same answer for wrong id or phone |
| `/enquiry`, `/subscribe` | text, email | spam, D1 write exhaustion | rate limits, length caps; owner: WAF rate-limit rule |
| `/api/auth/passkey/*` | WebAuthn JSON | account takeover, replay | single-use challenges, origin/RP id checks, rate limits, `login_failed` logging |
| `/api/auth/google/*` | OAuth code, state | login CSRF, token swap | state + nonce + PKCE, iss/aud/exp/email_verified checks |
| `/account/*`, `/api/wishlist` | session cookie | IDOR, session theft | `__Host-` HttpOnly Secure SameSite=Lax cookie, token stored hashed, every query scoped to the session's customer |
| `/account/recover` | recovery code | brute force | single-use, hashed, 15 min, rate limited, signs out old sessions |
| `/account/export`, delete | session | data leak | own data only, no-store |
| `/design` | none | internal page exposure | 404 in production |
| `/health` | none | info leak | returns `{ok:true}` only, no-store |
| Cron (every 5 min) | none from outside | — | not reachable over HTTP; releases holds, sends alerts, retention purge |

## 2. Admin Worker (`admin-staging.sixyards.store`, `admin.sixyards.store`)
Only people on the Access list. Every request needs a valid Cloudflare Access JWT (RS256, issuer, audience, expiry; keys refreshed on rotation) and an active team member; money, cost, settings, team and customer writes also need a TOTP step-up (5 tries per 15 min). Role checks via `can()` deny by default; authorisation matrix e2e covers every page × role. Refusals are logged (`admin_denied`, `stepup_failed`).

| Entry point | Risk | Controls |
|---|---|---|
| Inventory, CSV import, Instagram import | bad files, XSS in captions, mass publish | zod schemas, dictionary-only attributes, text output escaped, drafts flagged for review and blocked from publishing by a DB trigger |
| Photo upload | malicious files, storage cost | browser WebP re-encode, server RIFF/WEBP + size + dimension + EXIF check, 2 GB total cap |
| Orders, payments, refunds, reversals | fraud by staff | step-up, refunds capped by trigger, append-only payment/order events, hash-chained audit log |
| Exports (finance, subscribers) | data leak, CSV formula injection | role-limited, formulas neutralised |
| `/private/[...key]` | traversal | key pattern check, role check, private bucket |
| Customers | PII exposure | masked for Support role |

## 3. Data stores
- D1 (`sy-staging`, `sy-prod`): reached only through Worker bindings; no public endpoint. Daily Time Travel restore tested (`docs/runbooks/restore-drill.md`).
- R2 public bucket: sarees photos only. R2 private bucket: return photos, never public.
- Secrets (`PHONE_HASH_KEY`, Google client secret): Cloudflare secret store only; never in repo or logs.

## 4. Build and deploy
- GitHub repo: read-only workflow permissions, actions pinned to commit IDs, no `pull_request_target`, gitleaks, Semgrep, npm audit, osv-scanner, SBOM.
- Dependencies: exact pins, ≥ 14 days old, install scripts off.
- Deploy: staging from `main`; production only by manual run with reviewer approval; Workers Builds auto-deploy off.
- Cloudflare API tokens: scoped to one account/zone; setup token short-lived.
- Risk left: anyone with push to `main` changes staging. Branch protection is paid on private repos (DECISIONS 005); owner keeps the collaborator list short and 2FA on.

## 5. DNS, zone and third parties
- DNS/zone: HTTPS redirect on. Owner to do (free): DNSSEC on, check minimum TLS 1.2 and TLS 1.3, WAF rate-limit rule on `/api/auth/*`, `/checkout`, `/order/*`, CAA records.
- Google sign-in: only OIDC tokens checked server-side; no Google scripts on pages.
- Cloudflare Access: owner keeps the email list to staff only.
- No analytics, trackers, fonts or scripts from other sites (e2e fails on any external request).

## 6. People
- Phishing of admin staff: Access login + TOTP step-up; owner removes leavers from Access and the team page the same day.
- Customer account recovery: done by staff over WhatsApp with a one-time code, audited.
