# Sognare Sales

Scan products on the shop tablet, total the sale and check the day's sales and stock.

**Now:** tablets and phones in one shop that share the same sales, stock and prices. **Likely next:** counting website orders in the stock. **Not planned:** card payments, official receipts, several shops.

**Built on:** plain HTML and JavaScript with no build step. Sales are stored on the device (IndexedDB) so selling works without internet. Approved devices sync through the Sognare Supabase project (`js/sync.js`, tables in `supabase/sales.sql`). The camera reads codes with jsQR 1.4.0 and codes are drawn with qrcode-generator 2.0.4, both in `vendor/`.

## Set up

1. Open https://sales.sognarechocolates.com in Chrome on the tablet. Press the menu (three dots) and choose **Install app** or **Add to Home screen**. Open it from that icon each time and allow the camera.
2. The product list is already in. In **Products**, press Edit to change a name or price. A product without a price can't be sold. Printed QR codes keep working after a name or price changes.
3. Press **Print QR codes** and type how many labels you need for each product. Print the 10% discount code from the same list and keep it at the counter.
4. In **Settings**, set a manager PIN. It locks Day, Products and Settings. Write down the recovery code it shows.
5. In **Settings**, name the device and press **Register this device**. It shows a 4-letter code. On the supervisor's phone, open the Log Book, press Sync, find the code and press Approve. Do this once on each device.

To look at it on the laptop first, open `index.html` in this folder with Chrome. That copy keeps its own sales.

## Each day

1. **Open:** in Day, press **Enter start count** and type how many of each product you have. The numbers already there are what was left the day before. Change only the ones that are wrong.
2. **Sell:** press Start camera, scan a product and tap how many you're selling. Scanning it again adds one more. Scan the 10% code to take 10% off one unit of the highest priced product in the sale. Check the total and press **Finish sale**. If a code won't scan, use **Tap a product instead**.
3. **New stock, damage or free taste:** press **Add or take out** and type the reason.
4. **Close:** press **Count what's left** and type what is on the shelf. Difference shows what is missing (-) or extra (+). Print the day or export it to Excel.

## Several devices

Registered devices show the same sales, stock and prices within about 30 seconds. A device without internet keeps selling and sends its sales when it's back online. The top of the screen shows when it last synced and how many entries are waiting. Each device numbers its own sales and Day shows which device made each one. Enter the start count on one device only.

## Prices from the costing

Change a selling price at https://costing.sognarechocolates.com on a supervisor device and registered tablets get it in about a minute (`supabase/costing-price.sql`). Costs never cross over. If a price changes in both places, the newest change wins. A price typed in Products doesn't go back to the costing. A blank price in the costing leaves the scanner's price as it is. Past sales keep the price they were sold at. A product added in the costing has to be added in Products too, with a label of its own.

## Wrong sales

A finished sale can't be edited or erased. Press **Void** beside it in Day and type the reason. It leaves the totals, its products go back into stock and the sale stays on the list with the reason. Then ring up the right sale.

## Backups

**Back up** in Settings saves a .json file with everything. **Restore** adds what a tablet is missing. Press Back up every month and send the file to Google Drive. A device that isn't registered holds the only copy of its sales. Back that one up every week. The top of its screen says when a backup is due.

## Changing the program

Bump `CACHE_VERSION` in `service-worker.js` and add new files to its list. Push to `main` and GitHub checks the app, then puts it live. `node --test test/logic.test.js` checks the sums. The files:

| File | Job |
|---|---|
| `js/logic.js` | Totals, discount and stock sums |
| `js/store.js` | Saving, starter products, backup |
| `js/sync.js` | Sync between devices |
| `js/scan.js` | Camera |
| `js/sell.js`, `js/day.js`, `js/products.js`, `js/settings.js` | One screen each |
| `js/ui.js`, `js/app.js` | Shared pieces, start-up |
