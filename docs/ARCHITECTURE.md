# Architecture

```
Customers ──► Cloudflare edge (TLS, WAF, rate limits, cache)
                 │
                 ├─► sy-storefront-{staging,prod}  Astro pages + Hono /api + /health
                 │        └─ D1 (apac), R2 public images (img.), R2 private
                 └─► sy-admin-{staging,prod}       Astro (server-rendered) admin (behind Access)
```

- `packages/shared`: rules used by both Workers (money, pricing, state machines, policy, PayNow).
- `LAUNCHED=false` in production: only the Coming soon page, `/health`, icons and robots are served.
- The legacy Worker `yards-website` (root `wrangler.toml`, `public/`) keeps serving the live Coming soon page until production moves to `sy-storefront-prod`.
- Same-origin API: no CORS. All responses get the security headers in `src/server/security.ts`.
