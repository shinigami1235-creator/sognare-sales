# Sognare Sales
- One file per screen in `js/`. Shared pieces go in `js/ui.js`, sums in `js/logic.js`.
- Only `js/store.js` (and the sync session in `js/sync.js`) touches storage.
- Money is whole centavos. Sales and stock entries are never edited: void a sale, or add a new entry.
- Text goes on the page through `el()`, never `innerHTML`.
- Scripts are plain (no modules), so `index.html` also opens from a folder.
- Other apps on the same GitHub Pages address share its storage: keep cache names starting with `sales-`.
- The codes in `STARTER` (`js/store.js`) are on printed labels. Never change one. To change the list for every device, raise `STARTER_VERSION` and move `STARTER_DATE` on (see `OLD_DATES`).
- Sync uses the Sognare Supabase project (`supabase/sales.sql`, `sl_` tables) and the Log Book's approved devices. Test it on a local database, never with made-up sales on the live one.
- Bump `CACHE_VERSION` in `service-worker.js` on every change.
