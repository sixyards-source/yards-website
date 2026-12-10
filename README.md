# Six Yards by Shraddha — website

Monorepo: `apps/storefront` (shop, Astro on Workers), `packages/shared` (money, pricing, states, policy, PayNow), `public/` + `worker/` (the live Coming soon page). See `docs/ARCHITECTURE.md`, `PROGRESS.md`, `SECURITY.md`, `DECISIONS.md`.

Checks: `npm ci && npm run check`. Storefront locally: `npm run build -w @sy/storefront && npm run preview -w @sy/storefront` (http://localhost:8787; the script passes `--local-upstream` so the local host stays localhost even though the config has a staging route).

Static "Coming soon" page (`public/`) plus a minimal Worker (`worker/`, `/health` only). Private repo. No secrets, IDs or tokens here.

## Edit
Change `public/index.html` or `public/style.css`. Preview with the Worker and headers: `npm ci && npm run dev` (http://localhost:8787). Brand master files live in `brand/` (not served).

## Deploy
Cloudflare Workers (static assets) is connected to this repo: production branch `main`, deploys on push. `wrangler.toml` serves `public/` and answers `/health`.
Manual deploy if ever needed: `npx wrangler deploy` (log in with `wrangler login`; nothing is stored in the repo).

## Roll back
Cloudflare dashboard > Workers & Pages > project > Deployments > pick an earlier one > Rollback. Or `git revert <commit>` and push to `main`.
