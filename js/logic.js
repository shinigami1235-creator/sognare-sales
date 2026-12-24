"use strict";
// The sums: sale totals, the 10% discount and each day's stock. No screen or storage code here,
// so test/logic.test.js can check it on its own. Money is whole centavos.

const DISCOUNT_CODE = "SOGNARE-10OFF";
const DISCOUNT_RATE = 10; // percent, off one unit of the highest priced product in the sale

// lines: [{ productId, name, price, qty }]
function priceSale(lines, discountOn) {
  const gross = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const items = lines.reduce((sum, l) => sum + l.qty, 0);
  let discount = null;
  if (discountOn && lines.length) {
    const top = lines.reduce((best, l) => (l.price > best.price ? l : best));
    discount = { productId: top.productId, name: top.name, rate: DISCOUNT_RATE, amount: Math.round(top.price * DISCOUNT_RATE / 100) };
  }
  return { items, gross, discount, total: gross - (discount ? discount.amount : 0) };
}

const newest = (a, b) => (!a || b.at > a.at || (b.at === a.at && b.id > a.id) ? b : a);

// One product on one day.
// carry: what the day before left on the shelf, or null when this product was never counted.
// A start count is the number at opening, whatever time it was typed in.
// An end count is the number on the shelf at the moment it was typed in.
function productDay(carry, moves, sold) {
  let startCount = null, endCount = null;
  for (const m of moves) {
    if (m.type === "start") startCount = newest(startCount, m);
    if (m.type === "end") endCount = newest(endCount, m);
  }
  const total = (type, test) => moves.filter(m => m.type === type && test(m)).reduce((n, m) => n + m.qty, 0);
  const soldQty = test => sold.filter(test).reduce((n, s) => n + s.qty, 0);
  const any = () => true;
  const added = total("add", any), removed = total("remove", any), soldAll = soldQty(any);
  let start = startCount ? startCount.qty : carry;
  if (start === null && added) start = 0;

  const row = {
    start, added, removed, sold: soldAll,
    startGap: startCount && carry !== null ? startCount.qty - carry : 0,
    left: start === null ? null : start + added - removed - soldAll,
    counted: null, difference: null, movedAfterCount: false
  };
  row.onShelf = row.left;
  if (endCount) {
    const before = x => x.at <= endCount.at, after = x => x.at > endCount.at;
    row.counted = endCount.qty;
    if (start !== null) row.difference = endCount.qty - (start + total("add", before) - total("remove", before) - soldQty(before));
    const change = total("add", after) - total("remove", after) - soldQty(after);
    row.onShelf = endCount.qty + change;
    row.movedAfterCount = [...moves.filter(m => m.type === "add" || m.type === "remove"), ...sold].some(after);
  }
  return row;
}

// Stock for every product on `day`, carried forward from all earlier days.
// Returns Map(productId -> row). Voided sales count as never sold.
function stockOn(day, products, sales, moves) {
  const byDay = new Map(); // day -> productId -> { moves, sold }
  const slot = (d, id) => {
    if (!byDay.has(d)) byDay.set(d, new Map());
    const m = byDay.get(d);
    if (!m.has(id)) m.set(id, { moves: [], sold: [] });
    return m.get(id);
  };
  for (const m of moves) if (m.day <= day) slot(m.day, m.productId).moves.push(m);
  for (const s of sales) if (s.day <= day && !s.void) for (const l of s.lines) slot(s.day, l.productId).sold.push({ at: s.at, qty: l.qty });

  const carry = new Map();
  for (const d of [...byDay.keys()].filter(d => d < day).sort()) {
    for (const [id, x] of byDay.get(d)) carry.set(id, productDay(carry.has(id) ? carry.get(id) : null, x.moves, x.sold).onShelf);
  }
  const today = byDay.get(day) || new Map();
  const ids = new Set([...products.map(p => p.id), ...today.keys()]);
  const out = new Map();
  for (const id of ids) {
    const x = today.get(id) || { moves: [], sold: [] };
    out.set(id, productDay(carry.has(id) ? carry.get(id) : null, x.moves, x.sold));
  }
  return out;
}

// Money for one day. Each product's figure is before the discount; `discounts` is taken off once.
function dayTotals(day, sales) {
  const all = sales.filter(s => s.day === day), good = all.filter(s => !s.void), voided = all.filter(s => s.void);
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  const perProduct = new Map();
  for (const s of good) for (const l of s.lines) perProduct.set(l.productId, (perProduct.get(l.productId) || 0) + l.price * l.qty);
  const discounted = good.filter(s => s.discount);
  return {
    sales: good.length, items: sum(good, s => sum(s.lines, l => l.qty)),
    gross: sum(good, s => s.gross), total: sum(good, s => s.total),
    discounts: sum(discounted, s => s.discount.amount), discountCount: discounted.length,
    voided: voided.length, voidedTotal: sum(voided, s => s.total), perProduct
  };
}

function peso(centavos) {
  const n = Math.abs(centavos) / 100;
  return (centavos < 0 ? "-" : "") + "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
// "1,250.50" -> 125050. Returns null for anything that isn't a price.
function parsePeso(text) {
  const t = String(text).replace(/[₱,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
function parseCount(text) {
  const t = String(text).trim();
  return /^\d{1,5}$/.test(t) ? Number(t) : null;
}

const pad2 = n => String(n).padStart(2, "0");
const dayOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// One spreadsheet cell. A leading = + - @ is quoted so Excel doesn't run it as a formula.
function csvCell(v) {
  let s = String(v ?? "");
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csv = rows => "\uFEFF" + rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

if (typeof module !== "undefined") module.exports = { priceSale, productDay, stockOn, dayTotals, peso, parsePeso, parseCount, dayOf, csv, DISCOUNT_CODE };
