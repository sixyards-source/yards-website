# PDPA pack (Singapore) — draft, owner to confirm

## What personal data we hold, and why
| Data | Where | Purpose | Kept |
|---|---|---|---|
| Name, mobile, delivery address | `orders` | Deliver the order, contact about it | 5 years (accounting), then anonymised (D7 default) |
| Phone HMAC | `orders.phone_hash` | Order tracking without searching by phone | With the order |
| Account: name, phone, email (Google only), passkeys, addresses | `customers`, `passkeys`, `addresses` | Sign-in, faster checkout | Until deleted, or 2 years inactive (D7 default) |
| Consents (version, time) | `consents` | Prove consent (terms, newsletter) | With the account |
| Enquiries: name, phone, message | `enquiries` | Reply to the question | 1 year (owner to confirm) |
| Return photos | private R2 `r/…` | Assess a return | Until the return closes + 90 days |
| Newsletter: email, interests, consent version | `subscribers` | News the person asked for (nothing sent yet) | Until they ask to be removed; unsubscribed rows deleted after 30 days |
| Recovery codes (hash only) | `recovery_codes` | Let a customer who lost their passkey back in | Expire in 15 minutes; deleted on next issue |
| Hashed IP buckets | `rate_limits` | Abuse protection | Expire within the hour |
Retention is enforced by a daily cron purge (`packages/db/src/retention.ts`, 03:00 SGT): finished orders older than the order period are anonymised (invoices, payments and the audit log stay), accounts inactive past the limit are deleted unless they have open orders, answered enquiries older than 1 year are deleted, and return photos are deleted 90 days after the decision. Periods are the owner-editable settings (defaults above).

No card data (PayNow only). No analytics, ad trackers or third-party scripts. Logs carry ids only, never names, phones or addresses.

## Customer rights
- Access/portability: Account > Privacy > Download my data (JSON).
- Deletion: Account > Privacy > Delete (refused while orders are open; then anonymised, invoices kept as the law requires).
- Correction: account profile and addresses; or ask on WhatsApp.
- Withdraw newsletter consent: Account > Privacy.

## Data Protection Officer
Owner to name (D7). Contact published on `/privacy`.

## Breach runbook
1. Contain: revoke the Cloudflare token, rotate `PHONE_HASH_KEY`-independent secrets, sign out all customer sessions (`DELETE FROM sessions`), disable the affected route.
2. Assess within 30 days of awareness. If significant harm likely or ≥ 500 people affected: notify PDPC **within 3 calendar days** of that assessment, and affected people as soon as practicable.
3. Record facts, timeline, decisions in a private incident note (not in the repo).

## Processors
Cloudflare (hosting, D1, R2, email to owner), Google (sign-in only, if the customer chooses it). Data region: D1 `apac` hint.
