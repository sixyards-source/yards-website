# Security controls (status)

Legend: done, partial, todo, n/a. Control ids follow the master prompt §4.

| Id | Control | Status | Notes |
|---|---|---|---|
| S7 | Strict schemas, bound SQL only | partial | zod installed; lint bans interpolated `prepare`/`exec` |
| S8 | No HTML from strings, no eval | done | ESLint bans |
| S9 | Security headers | done | Coming soon (`public/_headers`, worker) and storefront wrapper (`apps/storefront/src/server/security.ts`) |
| S10 | Generic errors with request id | done | API `onError` |
| S12 | Idempotency keys | todo | Step 4 |
| S14 | Money in integer cents, server pricing | partial | `packages/shared/src/money.ts`, `pricing.ts` |
| S5 | Roles + `can()` deny by default | partial | `packages/shared/src/policy.ts` + tests; routes in Step 2 |
| S15 | Append-only tables | todo | Step 2 migrations |
| S16 | Leak test | todo | Step 2 |
| S19 | Secrets only in Cloudflare/GitHub stores | done | none in repo; gitleaks in CI |
| S20 | 2FA, branch protection | partial | branch protection is paid on private repos (DECISIONS 005) |
| S21 | DNSSEC, CAA, WAF | todo | needs DNS/zone edit token |
| S22 | Supply chain | done | lockfile, `npm ci`, audit, osv-scanner, gitleaks, Semgrep, Dependabot |
| S30 | No trackers | done | no third-party requests; e2e fails on any external request |
| S31 | Prelaunch gate | done | `LAUNCHED=false` serves only Coming soon; e2e covers it |
| S32 | Accessibility | partial | axe in e2e (WCAG 2.2 AA, serious/critical fail) |

Accepted risks: none yet.
