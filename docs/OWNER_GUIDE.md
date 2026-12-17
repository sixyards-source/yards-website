# Owner guide (admin)

Sign in at `admin.sixyards.store` with your Access email. Owner-only screens (cost, finance, settings, team, refunds, reversals) ask for your 6-digit authenticator code every 15 minutes.

## Daily
- **Dashboard**: pending payments, holds ending soon, new enquiries.
- **Orders > Pending payment**: match the PayNow reference and amount in your bank app, then **Confirm** (enter the bank reference). Wrong or missing payment: **Reject** (pieces go back on sale) or **Extend** the hold.
- **Ship**: mark Packed, print the slip, add courier and tracking link, mark Shipped, then Delivered.
- **Enquiries**: reply on WhatsApp, then mark Replied.

## Stock
- **Inventory > New**: new pieces start as Draft. Add up to 7 photos (resized on your device, location data removed). Publish when ready.
- India pieces show "Coming soon" with an enquiry button; they cannot be reserved until marked as in Singapore.
- **Cost and floor price** are only visible to you; the "lowest safe discount" helps on DMs.
- **CSV import**: always run the dry run first; nothing is saved until you confirm.
- **Import from Instagram** (Inventory > Import from Instagram): for older posts and reels. Request your Instagram export (Content only, JSON, High quality), unzip it, and pick the folder. Each post becomes a hidden draft marked "needs review", with its photos (reels: one still picture). Open each one, fix the SKU, price and details, press Save, then publish or withdraw it. Running it again skips posts already imported.

## Instagram / WhatsApp sales
- **Holds**: hold a piece for a DM customer (it disappears from the shop as Reserved).
- **Orders > New**: create the order; it takes over the hold and gives a PayNow page link to send.

## After-sale
- Returns: approve/decline, mark received, then **Refund** (full or partial). Credit notes number themselves.
- Reviews: publish or hide. Only verified buyers can write one.

## Stories
- **Stories**: write short articles (weaves, makers, care). Plain text: `## Heading`, `- bullet`, blank line between paragraphs. Save as Draft, then set Published. The Stories link appears on the site once one is published.

## Customer lost their passkey
- **Customers > Recovery code** (asks for your authenticator code). Check it is really them (WhatsApp from the number on their account), read the code out. It works once, for 15 minutes, at `/account/recover`; they then add a new passkey.

## Content and settings
- Banner, Instagram picks, and policy pages (Privacy, Terms, Shipping and returns): each publish creates a new version.
- Settings: hold time, shipping fee, self-collection, returns window, retention, shop theme (A Heritage, B Gallery, C Warm; changes show within a few minutes).

## Never
Share admin access outside Access; paste customer details into chats with tools; change prices on a reserved piece.
- Sign out: top right of every admin page. It ends the admin session and the Cloudflare Access login on that device.
- Reviewing many pieces: Inventory → Needs review. Fix price, type, fabric, colour and occasion right in the list (fields still "To confirm" or at S$1.00 are outlined), tick pieces (or Select all on this page), then Approve and publish, Approve (stays hidden), Coming soon, Re-read captions (after adding words to Attributes) or Hide (for posts that are not sarees; cannot be undone).
