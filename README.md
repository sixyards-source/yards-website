# Six Yards by Shraddha — website

Static "Coming soon" page (`public/`) plus a minimal Worker (`worker/`, `/health` only). Private repo. No secrets, IDs or tokens here.

## Edit
Change `public/index.html` or `public/style.css`. Preview: `cd public && python3 -m http.server 8000`.

## Deploy
Cloudflare Pages is connected to this repo: production branch `main`, no build command, output directory `public`. Merge to `main` and it deploys.
Worker: `npx wrangler deploy` (log in with `wrangler login`; nothing is stored in the repo).

## Roll back
Cloudflare dashboard > Workers & Pages > project > Deployments > pick an earlier one > Rollback. Or `git revert <commit>` and push to `main`.
