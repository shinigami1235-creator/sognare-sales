"use strict";
// Starts the app and switches screens.

const SCREENS = { sell: renderSell, day: renderDay, products: renderProducts, settings: renderSettings };
let tab = "sell";

const refresh = () => SCREENS[tab]();
function show(next) {
  if (next !== "sell" && Lock.pin && !Lock.open) return askPin(() => show(next));
  if (next === "sell") Lock.open = false;
  const wasSelling = tab === "sell";
  tab = next;
  for (const name of Object.keys(SCREENS)) $(name).hidden = name !== tab;
  for (const b of $("tabs").children) if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  if (tab !== "sell" && Scanner.stream) { Scanner.stop(); Scanner.resume = true; }
  if (tab === "sell" && !wasSelling && Scanner.resume) { Scanner.resume = false; startCamera(); }
  refresh();
}

(async () => {
  for (const b of $("tabs").children) b.addEventListener("click", () => show(b.dataset.tab));
  setUpSell();
  try { await store.start(); }
  catch (e) { scanNote(`This browser can't save sales: ${e.message}`, true); $("cam-start").disabled = true; return; }
  cart = await store.get("cart") || cart;
  Lock.pin = await store.get("pin") || null;
  show("sell");
  Sync.start();
  // The camera stops when the tablet sleeps, so it is started again on waking.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && Scanner.stream) { Scanner.stop(); Scanner.resume = true; }
    else if (!document.hidden && tab === "sell" && Scanner.resume) { Scanner.resume = false; startCamera(); }
    if (!document.hidden && !$("dialog").open) refresh();
  });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost") navigator.serviceWorker.register("service-worker.js");
})();
