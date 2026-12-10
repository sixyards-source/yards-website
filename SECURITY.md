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
