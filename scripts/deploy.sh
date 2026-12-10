#!/usr/bin/env bash
# Deploy storefront + admin to one environment. Used by GitHub Actions; safe to run by hand.
# Needs: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, D1_ID (the environment's D1 database id, from repo variables).
# Without them it exits 0 and says so, so CI stays green before Cloudflare is provisioned.
set -euo pipefail
target="${1:?staging|production}"
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" || -z "${CLOUDFLARE_ACCOUNT_ID:-}" || -z "${D1_ID:-}" ]]; then
  echo "::notice::Deploy skipped: Cloudflare token, account or D1 id not set (see scripts/provision.md)."; exit 0
fi
[[ "$D1_ID" =~ ^[0-9a-f-]{36}$ ]] || { echo "D1_ID is not a UUID"; exit 1; }
name=$([[ "$target" == production ]] && echo sy-prod || echo sy-staging)
envflag=$([[ "$target" == production ]] && echo "--env production" || echo "")
for app in storefront admin; do
  sed -i "s/\"database_name\": \"$name\", \"database_id\": \"00000000-0000-0000-0000-000000000000\"/\"database_name\": \"$name\", \"database_id\": \"$D1_ID\"/" "apps/$app/wrangler.jsonc"
  grep -q "\"database_name\": \"$name\", \"database_id\": \"$D1_ID\"" "apps/$app/wrangler.jsonc" || { echo "D1 id was not injected into apps/$app/wrangler.jsonc"; exit 1; }
done
( cd apps/storefront && npx wrangler d1 migrations apply DB --remote $envflag )
for app in storefront admin; do
  CLOUDFLARE_ENV=$([[ "$target" == production ]] && echo production || echo "") npm run build -w "@sy/$app"
  ( cd "apps/$app" && npx wrangler deploy )
done

# Smoke test: the deployed storefront must answer /health. Set SMOKE_URL (e.g. https://staging.sixyards.store) in CI once DNS exists.
if [[ -n "${SMOKE_URL:-}" ]]; then
  curl --fail --silent --show-error --max-time 20 "$SMOKE_URL/health" | grep -q OK || { echo "Smoke test failed: $SMOKE_URL/health"; exit 1; }
  echo "Smoke test passed."
fi
