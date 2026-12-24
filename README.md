# Sognare Sales

Scan products on the shop tablet, total the sale and check the day's sales and stock.

**Now:** one Android tablet, with everything saved on it. **Likely next:** seeing the day from a phone. **Not planned:** card payments, official receipts, several shops.

**Built on:** plain HTML and JavaScript with no build step. Sales are stored on the device (IndexedDB) so selling works without internet. Sync through the Sognare Supabase project is written and switched off (`SYNC_ON` in `js/sync.js`, tables in `supabase/sales.sql`). The camera reads codes with jsQR 1.4.0 and codes are drawn with qrcode-generator 2.0.4, both in `vendor/`.

## Set up

1. Open https://shinigami1235-creator.github.io/sognare-sales/ in Chrome on the tablet. Press the menu (three dots) and choose **Install app** or **Add to Home screen**. Open it from that icon each time and allow the camera.
2. The product list is already in. In **Products**, press Edit to change a name or price. A product without a price can't be sold. Printed QR codes keep working after a name or price changes.
3. Press **Print QR codes** and type how many labels you need for each product. Print the 10% discount code from the same list and keep it at the counter.
4. In **Settings**, set a manager PIN. It locks Day, Products and Settings. Write down the recovery code it shows.

To look at it on the laptop first, open `index.html` in this folder with Chrome. That copy keeps its own sales.

## Each day

1. **Open:** in Day, press **Enter start count** and type how many of each product you have. The numbers already there are what was left the day before. Change only the ones that are wrong.
2. **Sell:** press Start camera, scan a product and tap how many you're selling. Scanning it again adds one more. Scan the 10% code to take 10% off one unit of the highest priced product in the sale. Check the total and press **Finish sale**. If a code won't scan, use **Tap a product instead**.
3. **New stock, damage or free taste:** press **Add or take out** and type the reason.
4. **Close:** press **Count what's left** and type what is on the shelf. Difference shows what is missing (-) or extra (+). Print the day or export it to Excel.

## Wrong sales

A finished sale can't be edited or erased. Press **Void** beside it in Day and type the reason. It leaves the totals, its products go back into stock and the sale stays on the list with the reason. Then ring up the right sale.

## Backups

**Back up** in Settings saves a .json file with everything. **Restore** adds what a tablet is missing. The tablet holds the only copy of your sales. Press Back up every week and send the file to Google Drive. The top of the screen says when a backup is due. Clearing Chrome's site data or resetting the tablet erases the sales, and only a backup brings them back.

## Changing the program

Bump `CACHE_VERSION` in `service-worker.js` and add new files to its list. Push to `main` and GitHub checks the app, then puts it live. `node --test test/logic.test.js` checks the sums. The files:

| File | Job |
|---|---|
| `js/logic.js` | Totals, discount and stock sums |
| `js/store.js` | Saving, starter products, backup |
| `js/sync.js` | Sync, switched off |
| `js/scan.js` | Camera |
| `js/sell.js`, `js/day.js`, `js/products.js`, `js/settings.js` | One screen each |
| `js/ui.js`, `js/app.js` | Shared pieces, start-up |
