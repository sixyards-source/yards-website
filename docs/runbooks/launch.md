# Launch runbook

Status as of 12-12-2026: **not ready to launch**. Nothing runs on Cloudflare except the Coming soon Worker (`yards-website`). The production database has no tables, and no `sy-*` Worker has been deployed.

## Go / no-go (all must be Done)
| # | Item | Who | Status |
|---|---|---|---|
| 1 | css-what 8.1.0 override so CI is green (eligible 16-12-2026) | Claude | Scheduled |
| 2 | First staging deploy works (routes, D1, R2, cron) | Claude | Blocked by 1 |
| 3 | Zero Trust on, both Access apps, team domain + AUD set as GitHub variables | Owner | Open |
| 4 | Secrets set on both Workers: `PHONE_HASH_KEY` (random 48 bytes), `PAYNOW_PROXY` | Claude + Owner | Open |
| 5 | PayNow QR/number (D2) and `PAYNOW_ENABLED=true` | Owner | Open |
| 6 | Real photos and listings entered in admin (prod shop is empty) | Owner | Open |
| 7 | Admin > Launch shows nothing "To do" (business details, delivery promise, DPO, story, 3 policies) | Owner | Open |
| 8 | Alert address verified and `ALERT_TO` variable set | Owner | Open |
| 9 | $0.01 billing alert | Owner | Open |
| 10 | Real S$1 PayNow test on staging: order, pay, confirm, refund | Owner + Claude | Open |
| 11 | Restore drill on staging (`restore-drill.md`) | Claude | Open |
| 12 | Independent security test, findings fixed | Third party | Open |
| 13 | Theme choice (Heritage is the default) | Owner | Open |

## Launch day, in order
1. Confirm every row above is Done and CI on `main` is green.
2. Run `node scripts/launch-check.mjs --force` (must print "Launch check passed").
3. Set the production storefront route to `sixyards.store` and `LAUNCHED` to `"true"` in `apps/storefront/wrangler.jsonc` (production env); commit to `main`.
4. In Cloudflare, remove the custom domain from the old `yards-website` Worker (or the route will conflict). Do not delete DNS records without asking.
5. Run the **deploy-prod** workflow (type DEPLOY). It tests, runs the launch check, applies migrations to `sy-prod`, builds and deploys both Workers.
6. Smoke test: `/health`, home, a saree page, bag, checkout to the PayNow page, admin login through Access, one test order, then cancel it.
7. Watch the admin dashboard banners (cron and alerts) for 15 minutes.

## Rollback
Set `LAUNCHED` back to `"false"` (the storefront serves Coming soon only) and run deploy-prod again. The old `yards-website` Worker stays until launch is confirmed stable.
