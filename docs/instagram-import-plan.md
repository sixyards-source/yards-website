# Plan: import older Instagram posts and reels into the catalogue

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
   - Reels: the browser takes one still frame as the cover photo. The video file itself is not uploaded (photos only, and it keeps R2 storage small). The listing keeps a "Watch on Instagram" link to the original reel (plain link, no Instagram scripts).
   - Caption hints are filled in where they can be read: price ("$98" → S$98), fabric and weave words matched against the attribute lists, and an SKU if the caption contains one.
4. Owner ticks the posts to import and presses Import. Each becomes a **draft** saree (hidden from the shop). Photos go to the R2 photo bucket.
5. Review queue (Admin > Inventory, filter "From Instagram"): owner sets SKU, title, price, attributes and status (Available / Sold / Hidden), then publishes. Cost and floor price are entered here by the owner; they never come from Instagram.
6. Re-running the import skips posts already imported (keyed by the post's media file names and date), so it is safe to run twice.

## Limits and safeguards
- Storage: about 150–300 KB per WebP photo. The existing 2 GB cap allows several thousand photos; the page shows the space used before importing.
- Nothing is published automatically. Old sold pieces can be imported as Sold (shows as a sold archive) or skipped.
- Posts with several sarees: the owner splits them in review or skips them.
- Captions are stored only as an internal note on the draft, not shown publicly until the owner writes the description.
- Free tier only: the export, browser processing, R2 within its free 10 GB and D1 writes are all free.

## Build steps (code)
1. Migration: `instagram_imports` (post key, saree id, imported_at) and a `source` column on sarees (`instagram` / `manual`).
2. Admin page with folder picker, JSON parser (export format), caption hint parser and video still-frame capture. Unit tests on sample export JSON.
3. Upload through the existing photo upload route, in batches with progress and resume.
4. Inventory filter "From Instagram" and a bulk "Mark as sold / Hidden" action.
5. e2e test with a small fake export folder.

## Needed from the owner
- Confirm the shop account is the one to export (six.yard.stories).
- Request the export (steps above) and keep the ZIP private (it is personal data of the account).
- Tell us whether captions carry an SKU or code we can match on.
- Decide: import old sold pieces as a "Sold" archive, or skip them.
- The admin must be reachable first (Cloudflare Access setup), and the import should go into the production catalogue (production admin deploy, storefront stays Coming soon).
