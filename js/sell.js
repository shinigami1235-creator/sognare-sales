"use strict";
// The Sell screen. `cart` is the sale being rung up. It is saved after every change, so a reload keeps it.

let cart = { items: [], discount: false, picked: null }; // items: [{ productId, qty }]
let lastSale = null, finishing = false;

const cartLines = () => cart.items.map(i => {
  const p = data.products.find(p => p.id === i.productId);
  return { productId: p.id, name: p.name, price: p.price, qty: i.qty };
});
function cartChanged() {
  store.set("cart", cart).catch(() => toast("This tablet isn't saving. Free up some storage."));
  renderSell();
}
function scanNote(text, bad) {
  $("scan-note").textContent = text;
  $("scan-note").classList.toggle("bad", !!bad);
}

function onScan(text) {
  if ($("dialog").open) return;
  if (text === DISCOUNT_CODE) {
    Beep.play(true);
    scanNote(cart.discount ? "The 10% discount is already on this sale" : "10% discount added");
    cart.discount = true;
    return cartChanged();
  }
  const p = data.products.find(p => (p.code === text || (p.alsoCodes || []).includes(text)) && p.active);
  if (!p) { Beep.play(false); return scanNote("This QR code isn't in the product list", true); }
  addToCart(p);
}
function addToCart(p) {
  if (p.price === null) { Beep.play(false); return scanNote(`${p.name} has no price. Set it in Products`, true); }
  const item = cart.items.find(i => i.productId === p.id);
  if (item) item.qty += 1; else cart.items.push({ productId: p.id, qty: 1 });
  cart.picked = p.id;
  Beep.play(true);
  scanNote(`${p.name}, ${peso(p.price)}`);
  cartChanged();
}
function setQty(productId, qty) {
  if (qty < 1) {
    cart.items = cart.items.filter(i => i.productId !== productId);
    if (cart.picked === productId) cart.picked = null;
    if (!cart.items.length) cart.discount = false;
  } else {
    cart.items.find(i => i.productId === productId).qty = qty;
    cart.picked = productId;
  }
  cartChanged();
}
function emptyCart() {
  cart = { items: [], discount: false, picked: null };
  cartChanged();
}
async function finishSale() {
  if (finishing || !cart.items.length) return;
  finishing = true;
  try {
    lastSale = await store.addSale(cartLines(), cart.discount);
    emptyCart();
    scanNote("Scan a product's QR code");
  } catch (e) { toast(`The sale was not saved: ${e.message}`); }
  finishing = false;
}

function renderSell() {
  // A product removed, or left without a price, on another device drops out of the open sale.
  cart.items = cart.items.filter(i => data.products.some(p => p.id === i.productId && p.active && p.price !== null));
  const lines = cartLines(), t = priceSale(lines, cart.discount), stock = stockOn(today(), data.products, data.sales, data.moves);
  const left = id => { const r = stock.get(id); return r ? r.onShelf : null; };

  $("cart").replaceChildren(...(lines.length ? lines.map(l => {
    const have = left(l.productId);
    return el("div", { class: "item" + (l.productId === cart.picked ? " last" : "") },
      el("div", {}, el("div", { class: "name" }, l.name), el("div", { class: "sub" }, `${peso(l.price)} each`),
        have !== null && l.qty > have && el("div", { class: "sub warn" }, `The stock count says ${Math.max(0, have)} left`)),
      el("div", { class: "step" },
        el("button", { type: "button", "aria-label": `One less ${l.name}`, onclick: () => setQty(l.productId, l.qty - 1) }, "-"),
        el("b", {}, String(l.qty)),
        el("button", { type: "button", "aria-label": `One more ${l.name}`, onclick: () => setQty(l.productId, l.qty + 1) }, "+")),
      el("div", { class: "sum" }, peso(l.price * l.qty)));
  }) : [el("div", { class: "none" }, lastSale
    ? [el("p", {}, `Sale ${lastSale.no} saved`), el("p", { class: "total" }, peso(lastSale.total)), el("p", {}, lastSale.lines.map(l => `${l.qty} x ${l.name}`).join(", "))]
    : "No products scanned")]));
  const picked = $("cart").querySelector(".last");
  if (picked) picked.scrollIntoView({ block: "nearest" });

  $("bill").replaceChildren(...[
    el("div", { class: "line" }, el("span", {}, `Subtotal, ${plural(t.items, "item")}`), el("span", {}, peso(t.gross))),
    cart.discount && el("div", { class: "line off" },
      el("span", {}, t.discount ? `10% off one ${t.discount.name}` : "10% off, waiting for a product"),
      el("span", { class: "row" }, t.discount ? peso(-t.discount.amount) : "",
        el("button", { type: "button", onclick: () => { cart.discount = false; cartChanged(); } }, "Remove"))),
    el("div", { class: "line total" }, el("span", {}, "Total"), el("span", { id: "total" }, peso(t.total))),
    el("div", { class: "actions" },
      el("button", { type: "button", disabled: !lines.length && !cart.discount, onclick: () => openDialog({ title: "Clear this sale?", yes: "Clear", submit: async () => emptyCart() }) }, "Clear"),
      el("button", { type: "button", id: "finish", class: "primary big", disabled: !lines.length, onclick: finishSale }, "Finish sale"))
  ].filter(Boolean));

  const now = lines.find(l => l.productId === cart.picked);
  $("how-many").hidden = !now;
  if (now) {
    const other = el("input", { id: "other-qty", inputmode: "numeric", maxlength: "4", "aria-label": "Other quantity", placeholder: "Other" });
    const useOther = () => { const q = parseCount(other.value); if (q) setQty(now.productId, q); else other.classList.add("wrong"); };
    other.addEventListener("keydown", e => { if (e.key === "Enter") useOther(); });
    $("how-many").replaceChildren(el("h3", {}, `How many ${now.name}?`),
      el("div", { class: "nums" }, Array.from({ length: 12 }, (_, i) => el("button", { type: "button", "aria-pressed": String(now.qty === i + 1), onclick: () => setQty(now.productId, i + 1) }, String(i + 1)))),
      el("div", { class: "other" }, other, el("button", { type: "button", onclick: useOther }, "Set")));
  }

  $("tiles").replaceChildren(...activeProducts().map(p => el("button", { type: "button", onclick: () => addToCart(p) }, el("span", {}, p.name),
    el("small", {}, (p.price === null ? "No price" : peso(p.price)) + (left(p.id) === null ? "" : `, ${left(p.id)} left`)))),
  el("button", { type: "button", onclick: () => onScan(DISCOUNT_CODE) }, "10% discount", el("small", {}, "One highest priced item")));
}

async function startCamera() {
  Beep.unlock();
  $("cam-start").disabled = true;
  try {
    await Scanner.start();
    $("cam-start").hidden = true;
    $("cam-flip").hidden = false;
    if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(() => {}); // low battery can refuse it
  } catch (e) {
    $("cam-start").hidden = false;
    scanNote(e.name === "NotAllowedError" ? "Allow the camera for this app in the tablet's settings" : `The camera didn't start: ${e.message}`, true);
  }
  $("cam-start").disabled = false;
}
function setUpSell() {
  Scanner.onCode = onScan;
  $("cam-start").addEventListener("click", startCamera);
  $("cam-flip").addEventListener("click", () => { Scanner.facing = Scanner.facing === "user" ? "environment" : "user"; startCamera(); });
}
