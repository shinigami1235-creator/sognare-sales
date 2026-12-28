"use strict";
// Everything saved on this device goes through here (IndexedDB). Screens read the lists in `data`
// and change them only through `store`. Sales and stock entries are never erased or rewritten.

const data = { products: [], sales: [], moves: [], device: "" };

// Gid's product list of Dec 24 2026, prices of Dec 28 2026: [code, name, price in centavos]. null means the price is set later in the app.
// The code is what the printed QR label holds. Never change one: labels already on products would stop working.
const STARTER = [
  ["DARK80", "80% Dark Chocolate 100g", 30000], ["DARK72", "72% Dark Chocolate 100g", 30000], ["DARK65", "65% Dark Chocolate 100g", 30000],
  ["MILK", "Milk Chocolate 100g", 30000], ["WHITE", "White Chocolate", 40000],
  ["BONBONBOX", "Bonbons, box", 70000], ["BONBON", "Bonbon, piece", 12000],
  ["BEANS1KG", "Coffee Beans 1kg", 100000], ["BEANS250", "Coffee Beans 250g", 30000], ["GROUND250", "Ground Coffee 250g", 30000],
  ["DRIPJUTE", "Drip Coffee Jute Socks", 35000], ["DRIPSOLO", "Drip Coffee, solo", 3500], ["TABLEA250", "Tigbao Tablea 250g", 40000],
  ["MINI80", "Chocolate Minis 80% Dark, pack", 15000], ["MINI72", "Chocolate Minis 72% Dark, pack", 15000],
  ["MINI65", "Chocolate Minis 65% Dark, pack", 15000], ["MINIMILK", "Chocolate Minis Milk, pack", 15000],
  ["DRINKPOW100", "Chocolate Drink Powder 100g", 11500], ["DRINKPOW500", "Chocolate Drink Powder 500g", 45000],
  ["CACAO100", "Unsweetened Cacao Powder 100g", 14500], ["CACAO500", "Unsweetened Cacao Powder 500g", 62500],
  ["DRINKGINGER", "Drink: Ginger Chocolate", 26000], ["DRINK80", "Drink: 80% Dark Chocolate", 22000], ["DRINK72", "Drink: 72% Dark Chocolate", 22000],
  ["DRINK65", "Drink: 65% Dark Chocolate", 22000], ["DRINK100", "Drink: 100% Dark Chocolate", 28000], ["DRINKMILK", "Drink: Choco Milk", 15000],
  ["SALAMI", "Chocolate Salami", 39500], ["TRUFFLES", "Chocolate Truffles", 38000], ["TRIFECTA", "Coffee Trifecta", 32500], ["TRIO", "Cacao Trio", 70000],
  ["MATCHABEANS", "Cacao Bean with Genmaicha w/ Matcha Golden Chocolate Dragee", 53000], ["PASSION", "Passion Fruit Dragee", 35000],
  ["PISTACHIODRAGEE", "Pistachio White Chocolate and Strawberry Powdered Dragee", 45000], ["CASHEWDRAGEE", "Milk Chocolate Cashew Dragee", 39500],
  ["ORANGEDRAGEE", "Dark Chocolate Coated Orange Dragees", 90000],
  ["GENMAISTRAW", "Genmaicha with Strawberry and Pistachio", 40000], ["GENMAIMATCHA", "Genmaicha with Matcha 100g", 60000],
  ["BROWNRICE", "Brown Rice Chocolate 100g", 60000], ["UBE", "Ube Chocolate with Almonds", 74500], ["GOLDEN", "Golden Chocolate 100g", 49500]
];
const STARTER_VERSION = 8;
const STARTER_DATE = "2026-12-28T03:30:00.000Z"; // fixed, so an edit made on any device beats the starter copy
// Dates of earlier lists. When a name or price in STARTER changes, move STARTER_DATE here and give it a later one.
const OLD_DATES = ["2026-12-24T00:00:00.000Z", "2026-12-24T13:10:00.000Z", "2026-12-24T13:20:00.000Z", "2026-12-27T22:40:00.000Z", "2026-12-27T22:45:00.000Z"];
const untouched = p => OLD_DATES.includes(p.updatedAt);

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
    if (await store.get("seeded") !== STARTER_VERSION) { await store.addStarter(); await store.set("seeded", STARTER_VERSION); }
    await store.load();
  },

  // Brings the product list up to STARTER. Products edited or added on this device keep their name and price.
  async addStarter() {
    const have = await store.allRaw("products"), out = [];
    for (const [code, name, price] of STARTER) {
      const id = "p-" + code.toLowerCase(), full = "SOGNARE-" + code;
      const fresh = { id, code: full, name, price, active: true, history: [], updatedAt: STARTER_DATE, dirty: true };
      const mine = have.find(p => p.id === id || p.code === full);
      if (mine) { if (untouched(mine)) out.push(fresh); continue; }
      const typed = have.find(p => p.active && p.name.trim().toLowerCase() === name.toLowerCase());
      // Already typed in by hand: it takes the shared code, and labels printed with its first code still work.
      out.push(typed ? { ...typed, code: full, alsoCodes: [...(typed.alsoCodes || []), typed.code], updatedAt: new Date().toISOString(), dirty: true } : fresh);
    }
    const ids = new Set(out.map(p => p.id));
    for (const p of have) if (untouched(p) && !ids.has(p.id)) out.push({ ...p, active: false, updatedAt: STARTER_DATE, dirty: true });
    await store.putRaw("products", out);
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
    Object.assign(p, changes);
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
    const okProduct = p => text(p.id) && text(p.code) && text(p.name) && price(p.price) && date(p.updatedAt) && (p.alsoCodes === undefined || (Array.isArray(p.alsoCodes) && p.alsoCodes.every(text))) && Array.isArray(p.history) && p.history.every(h => date(h.at) && price(h.from) && price(h.to));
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
        if (name === "products" && untouched(r)) return false; // from an earlier starter list, since replaced
        const mine = have.get(r.id);
        if (!mine) return true;
        if (name === "products") return r.updatedAt > mine.updatedAt;
        return name === "sales" && r.void && !mine.void;
      }).map(r => ({ ...r, dirty: true }));
      if (name === "products") {
        // A product typed in by hand on the other device replaces the starter copy of it here, printed label included.
        for (const p of list.filter(r => r.active)) {
          const twin = data.products.find(x => x.id !== p.id && x.active && x.updatedAt === STARTER_DATE && (x.code === p.code || x.name.toLowerCase() === p.name.trim().toLowerCase()));
          if (!twin) continue;
          if (twin.code !== p.code) p.alsoCodes = [...(p.alsoCodes || []), twin.code];
          list.push({ ...twin, active: false, updatedAt: new Date().toISOString(), dirty: true });
        }
      }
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
