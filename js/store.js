"use strict";
// Everything saved on this device goes through here (IndexedDB). Screens read the lists in `data`
// and change them only through `store`. Sales and stock entries are never erased or rewritten.

const data = { products: [], sales: [], moves: [], device: "" };

// Starting list from the Sognare website folder. Prices with a number came from the older website
// and are marked for checking. The rest can't be sold until a price is typed in.
const STARTER = [
  ["GOLDEN", "Golden", 49500], ["DARK80", "80% Dark", 28500], ["DARK72", "72% Dark", 28500], ["DARK65", "65% Dark", 28500],
  ["CARANDAS", "Dark Carrisa Carandas", 28500], ["MILK", "Milk Chocolate", 29500], ["HOJICHA", "Hōjicha", 29500],
  ["WHITE", "White Chocolate", null], ["MATCHA", "Matcha", null], ["PINEAPPLE", "Pineapple", null], ["BROWNRICE", "Brown Rice", null],
  ["KUNAFA", "Pistachio & Kaitafi Kunafa", null], ["GIANDUJA", "Golden Cashew Gianduja", null],
  ["SALAMI", "Chocolate Salami", null], ["TRUFFLES", "Artisanal Truffles", null]
];
const STARTER_DATE = "2026-12-24T00:00:00.000Z"; // old on purpose: an edit made on any device beats the starter copy

const store = {
  db: null,
  open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("sognare-sales", 1);
      req.onupgradeneeded = () => {
        for (const name of ["products", "sales", "moves"]) req.result.createObjectStore(name, { keyPath: "id" });
        req.result.createObjectStore("settings");
      };
      req.onsuccess = () => { store.db = req.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  },
  tx(names, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = store.db.transaction(names, mode);
      const out = fn(t);
      t.oncomplete = () => resolve(out && out.result);
      t.onerror = t.onabort = () => reject(t.error || new Error("Not saved"));
    });
  },
  get: key => store.tx("settings", "readonly", t => t.objectStore("settings").get(key)),
  set: (key, value) => store.tx("settings", "readwrite", t => { t.objectStore("settings").put(value, key); }),
  allRaw: name => store.tx(name, "readonly", t => t.objectStore(name).getAll()),
  // Writes records as they are, in one go: all of them are saved or none.
  putRaw: (name, list) => store.tx(name, "readwrite", t => { for (const r of list) t.objectStore(name).put(r); }),

  async load() {
    for (const name of ["products", "sales", "moves"]) data[name] = await store.allRaw(name);
    data.sales.sort((a, b) => (a.at < b.at ? -1 : 1));
    data.moves.sort((a, b) => (a.at < b.at ? -1 : 1));
  },
  async start() {
    await store.open();
    data.device = await store.get("device");
    if (!data.device) { data.device = crypto.randomUUID(); await store.set("device", data.device); }
    if (!await store.get("seeded")) {
      const have = new Set((await store.allRaw("products")).map(p => p.id));
      await store.putRaw("products", STARTER.map(([code, name, price]) => ({
        id: "p-" + code.toLowerCase(), code: "SOGNARE-" + code, name, price, check: price !== null, active: true, history: [], updatedAt: STARTER_DATE, dirty: true
      })).filter(p => !have.has(p.id)));
      await store.set("seeded", true);
    }
    await store.load();
  },

  async save(name, list) {
    for (const r of list) { r.updatedAt = new Date().toISOString(); r.dirty = true; }
    await store.putRaw(name, list);
    await store.load();
    Sync.soon();
  },
  // changes: { name, price, active }. A price change is kept in the product's history.
  async saveProduct(old, changes) {
    const p = old ? { ...old, history: [...old.history] } : { id: "p-" + crypto.randomUUID(), code: "SOGNARE-" + randomCode(6), history: [], active: true, price: null };
    if (changes.price !== undefined && changes.price !== p.price) p.history.push({ at: new Date().toISOString(), from: p.price, to: changes.price });
    Object.assign(p, changes, { check: false });
    await store.save("products", [p]);
    return p;
  },
  async addSale(lines, discountOn) {
    const now = new Date(), day = dayOf(now), t = priceSale(lines, discountOn);
    const sale = {
      id: crypto.randomUUID(), no: data.sales.filter(s => s.day === day && s.device === data.device).length + 1,
      day, at: now.toISOString(), device: data.device, lines, gross: t.gross, discount: t.discount, total: t.total, void: null
    };
    await store.save("sales", [sale]);
    return sale;
  },
  voidSale: (sale, reason) => store.save("sales", [{ ...sale, void: { at: new Date().toISOString(), reason } }]),
  // entries: [{ productId, type: "start" | "add" | "remove" | "end", qty, note }]
  addMoves: (day, entries) => store.save("moves", entries.map(e => ({ id: crypto.randomUUID(), day, at: new Date().toISOString(), device: data.device, note: "", ...e }))),

  async backup() {
    return { app: "sognare-sales", version: 1, madeAt: new Date().toISOString(), products: data.products, sales: data.sales, moves: data.moves };
  },
  // Adds what the backup has and this device doesn't. Nothing already here is replaced, except a product with a newer edit.
  async restore(b) {
    const text = v => typeof v === "string", whole = v => Number.isInteger(v) && v >= 0, date = v => text(v) && /^\d{4}-\d\d-\d\d/.test(v);
    const price = v => v === null || whole(v);
    const okProduct = p => text(p.id) && text(p.code) && text(p.name) && price(p.price) && date(p.updatedAt) && Array.isArray(p.history) && p.history.every(h => date(h.at) && price(h.from) && price(h.to));
    const okSale = s => text(s.id) && date(s.day) && date(s.at) && whole(s.no) && whole(s.gross) && whole(s.total) && Array.isArray(s.lines)
      && s.lines.every(l => text(l.productId) && text(l.name) && whole(l.price) && whole(l.qty))
      && (!s.discount || (text(s.discount.name) && whole(s.discount.amount))) && (!s.void || (date(s.void.at) && text(s.void.reason)));
    const okMove = m => text(m.id) && date(m.day) && date(m.at) && text(m.productId) && whole(m.qty) && ["start", "add", "remove", "end"].includes(m.type);
    if (!b || b.app !== "sognare-sales" || b.version !== 1 || !Array.isArray(b.products) || !Array.isArray(b.sales) || !Array.isArray(b.moves)
      || !b.products.every(okProduct) || !b.sales.every(okSale) || !b.moves.every(okMove)) throw new Error("This file is not a Sognare Sales backup.");
    const added = {};
    for (const name of ["products", "sales", "moves"]) {
      const have = new Map(data[name].map(r => [r.id, r]));
      const list = b[name].filter(r => {
        const mine = have.get(r.id);
        if (!mine) return true;
        if (name === "products") return r.updatedAt > mine.updatedAt;
        return name === "sales" && r.void && !mine.void;
      }).map(r => ({ ...r, dirty: true }));
      await store.putRaw(name, list);
      added[name] = list.length;
    }
    await store.load();
    Sync.soon();
    return added;
  }
};

function randomCode(length) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 letters, so % picks each one equally often
  return [...crypto.getRandomValues(new Uint8Array(length))].map(b => letters[b % 32]).join("");
}
