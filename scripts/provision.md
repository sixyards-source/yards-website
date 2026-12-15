# Provisioning checklist (Cloudflare, all free tier)

Do these once the owner has supplied the token, secrets and card. Nothing here is paid on the free plan. Anything marked **paid if exceeded** has a free allowance; the app caps usage below it.

## 1. Owner does (dashboard)
1. Add a card and a **billing alert at $0.01** (Billing > Notifications). Needed only because R2 requires a payment method; R2 free allowance is 10 GB, app caps photos at 2 GB. **Paid if exceeded.**
2. Workers & Pages > `yards-website` > Settings > Builds: **disconnect** auto-deploy, so pushes to `main` never change the live site.
3. Zero Trust > Access (free up to 50 users): create applications for `admin.sixyards.store` and `admin-staging.sixyards.store`, policy "emails in list" (owner + staff). Note the **team domain** and each app's **AUD tag**.
4. Email Routing: verify the owner alert address(es). Sending from Workers to **verified** addresses is free on Workers Free; sending to anyone else needs Workers Paid (not used).
5. Google Cloud (free): OAuth client, type Web, redirect URIs `https://sixyards.store/api/auth/google/callback` and `https://staging.sixyards.store/api/auth/google/callback`.
6. GitHub repo (owner account): secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; variables `D1_STAGING_ID`, `D1_PROD_ID`; environment `production` with the owner as required reviewer.

## 2. Builder does (CLI, with the token)
```bash
npx wrangler d1 create sy-staging --location apac
npx wrangler d1 create sy-prod --location apac
npx wrangler r2 bucket create sy-photos-staging
npx wrangler r2 bucket create sy-photos-prod
npx wrangler r2 bucket create sy-private-staging
npx wrangler r2 bucket create sy-private-prod
```
Put the two D1 ids in the GitHub variables (not in the repo). Secrets per environment (`--env production` for prod), for `apps/storefront`:
```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put PAYNOW_PROXY
```
`PHONE_HASH_KEY` is created automatically by `scripts/deploy.sh` on the first deploy of each environment (32 random bytes, never printed, never overwritten). Do not rotate it: guest order lookup by phone uses it. Staging has its own key since 15-12-2026. `PAYNOW_PROXY`: `mobile:+65XXXXXXXX` or `uen:XXXXXXXXX` from the owner's QR, decoded locally. Vars set in the dashboard (not the repo): `GOOGLE_CLIENT_ID`, `ALERT_TO`, `ALERT_FROM`, `ADMIN_URL`, and on admin `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`.

Owner alerts: add to `apps/storefront/wrangler.jsonc` at deploy time
`"send_email": [{ "name": "ALERTS", "allowed_destination_addresses": ["<owner address>"] }]` (keep the address out of git; patch it in `scripts/deploy.sh` from a repo variable if preferred).

## 3. Zone hardening (free)
DNSSEC on; CAA `letsencrypt.org`, `pki.goog`, `digicert.com` (Cloudflare's CAs); SSL Full (strict), min TLS 1.2, Always HTTPS, HSTS (max-age 1 year, includeSubDomains after staging check); Free Managed WAF ruleset; Bot Fight Mode; DNS `staging`, `admin`, `admin-staging` as Worker custom domains. Do not delete existing DNS records without asking the owner.

## 4. First deploy
Run CI on `main` (deploys staging). Check `curl -I https://staging.sixyards.store/health`. Production: Actions > deploy-prod > type `DEPLOY`. It stays Coming soon until `LAUNCHED` is set to `"true"` by the owner's launch decision.

## Hostnames and deploy-time settings (set once, then every deploy applies them)
Hostnames are in the wrangler configs: `staging.sixyards.store` (storefront), `admin-staging.sixyards.store` and `admin.sixyards.store` (admin). Wrangler creates the DNS records on deploy. The production storefront route is added at launch only, because the live Coming soon Worker still owns `sixyards.store`. Photos are served from the storefront itself at `/img/`, so no `img.` hostname is needed.
GitHub repository **Variables** read by the deploy (all optional until you have them; a missing one just leaves that feature off):
- `ALERT_TO`: the verified order-alert address. Adds the `ALERTS` email binding and sets the address. Email Routing must be on first.
- `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD_STAGING`, `ACCESS_AUD_PROD`: from Zero Trust. Without them the admin refuses everyone (safe).
- `SMOKE_URL`: e.g. `https://staging.sixyards.store`. After a staging deploy the pipeline calls `/health` there.
Launch: admin > Launch lists the owner wording and policies still to fill in; `node scripts/launch-check.mjs` checks the source.
