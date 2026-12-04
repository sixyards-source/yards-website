# Restore drill (do quarterly, and once before launch)

Free tools only: D1 Time Travel (free plan keeps 7 days) and `wrangler d1 export`.

1. Weekly backup (manual until a free scheduled export exists): `npx wrangler d1 export sy-prod --remote --output sy-prod-YYYYMMDD.sql`. Store encrypted, off-repo (owner's drive). It contains personal data: treat under the PDPA pack.
2. Drill on staging, never prod:
   - Note the time T. Make a test change in staging admin (e.g. edit a demo saree title).
   - `npx wrangler d1 time-travel info sy-staging` then `npx wrangler d1 time-travel restore sy-staging --timestamp=<T in RFC3339>`.
   - Confirm the change is gone and the audit chain verifies (admin > Audit shows "Chain intact").
3. Restore from export into a scratch DB: `npx wrangler d1 create sy-restore-test`, `npx wrangler d1 execute sy-restore-test --remote --file sy-prod-YYYYMMDD.sql`, spot-check counts, then `npx wrangler d1 delete sy-restore-test`.
4. R2 photos: originals are kept by the owner; R2 objects can be re-uploaded from admin. Private return photos are not backed up (short retention by design).
5. Record date, duration and result in PROGRESS.md.
