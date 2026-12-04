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
