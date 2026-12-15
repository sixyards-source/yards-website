# Instagram import of older posts and reels (built 15-12-2026)

Goal: the owner does not re-upload old photos one by one. Older posts become draft listings that the owner reviews, assigns a SKU and publishes. New pieces keep the normal admin upload.

## Source: Instagram's own data export (free, no API, no scraping)
- Owner requests it in Instagram: Accounts Center > Your information and permissions > Export your information > Export to device > choose the shop account > Customise information: only **Content** (posts, reels) > Date range: All time > Format **JSON** > Media quality **High**.
- Instagram emails a link (usually within a day or two). The owner downloads the ZIP and unzips it on their computer.
- Do not select comments, messages or followers: they hold other people's data (PDPA) and are not needed.
- Why not the API: the Instagram Graph API needs a Meta developer app, a Business/Creator account and access tokens. That adds setup and secrets for a one-time job. Scraping breaks Instagram's terms. The export gives the full-size originals, captions and dates in one go.

## How the import works (admin page "Import from Instagram")
1. Owner opens Admin > Inventory > Import from Instagram and picks the unzipped folder (browser folder picker). Nothing is uploaded until step 4.
2. The browser reads the posts and reels JSON: caption, date, and the list of media files per post (a carousel becomes one listing with up to 7 photos).
3. Each post becomes a draft card:
   - Photos are resized to WebP in the browser (existing `toWebp`, EXIF and location removed).
   - Reels: the browser takes one still frame as the cover photo. The video file itself is not uploaded (photos only, and it keeps R2 storage small). The export does not include post links, so there is no automatic "Watch on Instagram" link.
   - Caption hints are filled in where they can be read: price ("$98" → S$98), fabric and weave words matched against the attribute lists, and an SKU if the caption contains one.
4. Owner ticks the posts to import and presses Import. Each becomes a **draft** saree (hidden from the shop), marked "needs review". Photos go to the R2 photo bucket through the normal photo upload (same checks).
5. Review queue (Admin > Inventory, "Added from: Instagram import", "Needs review only"): owner sets SKU, title, price and attributes and presses Save. Publish buttons stay hidden, and a database trigger refuses publishing, until that save. Then publish, or Withdraw to hide it. Cost and floor price are entered by the owner; they never come from Instagram. Required fields the caption did not give show "Choose…".
6. Re-running the import skips posts already imported (keyed by the post's media file names and date), so it is safe to run twice.

## Limits and safeguards
- Storage: about 150–300 KB per WebP photo. The existing 2 GB cap allows several thousand photos; the page shows the space used before importing.
- Nothing is published automatically. Old sold pieces can be imported as Sold (shows as a sold archive) or skipped.
- Posts with several sarees: the owner splits them in review or skips them.
- Captions are stored only as an internal note on the draft, not shown publicly until the owner writes the description.
- Free tier only: the export, browser processing, R2 within its free 10 GB and D1 writes are all free.

## What was built
- Migration `0007_instagram_import.sql`: `sarees.source`, `sarees.needs_review`, admin-only `sarees.import_note` (original caption), table `ig_imports`, trigger `trg_sarees_review_before_publish`.
- `packages/shared/src/instagram.ts`: export parser (posts, carousels, reels, IGTV; repairs Instagram's escaped UTF-8; rejects `..` paths), caption hints. Unit tests.
- `packages/db` `createIgDraft`, `importedPostKeys`; inventory filters `source` and `review`. Unit tests (dedupe, SKU from caption or generated `SY-IG-…`, publish blocked until saved).
- Admin `/inventory/instagram` (inventory.write) and `scripts/instagram.ts`. e2e test with a fake export folder (photos, carousel, reel frame, re-run skips).
- Not built: a "Sold archive" status for old sold pieces (needs an owner decision; today they can be withdrawn), bulk status changes.

## Needed from the owner
- Confirm the shop account is the one to export (six.yard.stories).
- Request the export (steps above) and keep the ZIP private (it is personal data of the account).
- Tell us whether captions carry an SKU or code we can match on.
- Decide: import old sold pieces as a "Sold" archive, or skip them.
- The admin must be reachable first (Cloudflare Access setup), and the import should go into the production catalogue (production admin deploy, storefront stays Coming soon).
