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
| @fontsource-variable/* (6) | storefront | Self-hosted fonts, no Google Fonts request (S30) | OFL-1.1 |
| @playwright/test | dev | End-to-end tests at 390 px and 1280 px | Apache-2.0 |
| @axe-core/playwright | dev | Accessibility checks in e2e | MPL-2.0 |
| @simplewebauthn/server 14.1.0, @simplewebauthn/browser 14.0.0 | storefront | Passkey (WebAuthn) sign-up and sign-in; well-audited, no own crypto | MIT |
| qrcode-generator 2.0.4 | shared | PayNow QR matrix, rendered as one SVG path (no innerHTML, no canvas) | MIT |
| @types/node | dev | Types for node:sqlite in the D1 test adapter | MIT |

Overrides: `ws@8.23.0` (fixes GHSA-37g9-w4hg-h9qr in local dev tooling).
`legacy-peer-deps=true` works around an npm 10 resolver crash on vitest's optional browser peer.

## Override: css-what 8.1.0 (13-12-2026)
Transitive (astro → svgo → css-select → css-what), build-time only. Fixes three advisories (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff) in 7.0.0. Version 8.1.0 was published 02-12-2026, 11 days before use: **an exception to the 14-day rule, approved by the owner on 13-12-2026** so CI and the staging deploy are unblocked. css-select declares `^7.0.0`; the override is exact and tested (`npm ci`, build, e2e).
