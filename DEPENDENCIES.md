# Dependencies

Rule: every direct dependency is justified here, pinned exactly, released at least 14 days before it was added. Install scripts are disabled (`.npmrc`).

| Package | Where | Purpose | Licence |
|---|---|---|---|
| astro | storefront | Server-rendered pages, minimal client JS | MIT |
| @astrojs/cloudflare | storefront | Astro adapter for Workers | MIT |
| hono | storefront (later admin) | Small router for the JSON API | MIT |
| zod | shared | Strict input validation (S7) | MIT |
| wrangler | dev | Cloudflare build, dev, deploy | MIT/Apache-2.0 |
| typescript | dev | Strict typing | Apache-2.0 |
| vitest | dev | Unit and Workers tests | MIT |
| eslint, @eslint/js, typescript-eslint, eslint-plugin-security | dev | Lint and security bans (S8) | MIT/Apache-2.0 |
| prettier | dev | Formatting | MIT |
| @astrojs/check | dev | Type-check .astro files | MIT |

Overrides: `ws@8.23.0` (fixes GHSA-37g9-w4hg-h9qr in local dev tooling).
`legacy-peer-deps=true` works around an npm 10 resolver crash on vitest's optional browser peer.
