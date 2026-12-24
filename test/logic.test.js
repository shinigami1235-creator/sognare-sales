// node --test test/logic.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/logic.js");

const line = (productId, price, qty) => ({ productId, name: productId, price, qty });
let n = 0;
const move = (day, time, type, qty, productId = "a") => ({ id: "m" + String(++n).padStart(4, "0"), day, at: `${day}T${time}:00.000Z`, type, qty, productId });
const sale = (day, time, qty, extra = {}, productId = "a") => {
  const lines = [line(productId, 10000, qty)];
  const t = L.priceSale(lines, extra.off);
  return { id: "s" + ++n, day, at: `${day}T${time}:00.000Z`, lines, gross: t.gross, discount: t.discount, total: t.total, void: extra.void || null };
};
const P = [{ id: "a" }, { id: "b" }];

test("total and 10% off one unit of the highest priced product", () => {
  const t = L.priceSale([line("dark", 28500, 4), line("golden", 49500, 3)], true);
  assert.equal(t.items, 7);
  assert.equal(t.gross, 28500 * 4 + 49500 * 3);
  assert.deepEqual(t.discount, { productId: "golden", name: "golden", rate: 10, amount: 4950 });
  assert.equal(t.total, t.gross - 4950);
});
test("no discount without the code, none on an empty sale, half centavo rounds up", () => {
  assert.equal(L.priceSale([line("a", 100, 1)], false).discount, null);
  assert.equal(L.priceSale([], true).discount, null);
  assert.equal(L.priceSale([line("a", 28555, 1)], true).discount.amount, 2856);
});
test("a day: start, add, take out, sell, count", () => {
  const m = [move("2026-01-01", "01:00", "start", 20), move("2026-01-01", "03:00", "add", 10), move("2026-01-01", "04:00", "remove", 1), move("2026-01-01", "10:00", "end", 23)];
  const s = [sale("2026-01-01", "02:00", 3), sale("2026-01-01", "05:00", 2), sale("2026-01-01", "06:00", 4, { void: { at: "x", reason: "r" } })];
  const r = L.stockOn("2026-01-01", P, s, m).get("a");
  assert.deepEqual([r.start, r.added, r.removed, r.sold, r.left, r.counted, r.difference], [20, 10, 1, 5, 24, 23, -1]);
});
test("the count carries to the next day, and a sale after the count comes off it", () => {
  const m = [move("2026-01-01", "01:00", "start", 20), move("2026-01-01", "10:00", "end", 17)];
  const s = [sale("2026-01-01", "02:00", 2), sale("2026-01-01", "11:00", 1), sale("2026-01-03", "02:00", 4)];
  const d1 = L.stockOn("2026-01-01", P, s, m).get("a");
  assert.equal(d1.difference, -1);
  assert.equal(d1.movedAfterCount, true);
  assert.equal(d1.onShelf, 16);
  const d3 = L.stockOn("2026-01-03", P, s, m).get("a");
  assert.deepEqual([d3.start, d3.sold, d3.left], [16, 4, 12]);
});
test("a start count typed in after the first sale still means the number at opening", () => {
  const r = L.stockOn("2026-01-01", P, [sale("2026-01-01", "01:00", 2)], [move("2026-01-01", "05:00", "start", 10)]).get("a");
  assert.equal(r.left, 8);
});
test("a start count that differs from last night is shown as a gap", () => {
  const m = [move("2026-01-01", "01:00", "start", 10), move("2026-01-02", "01:00", "start", 8)];
  assert.equal(L.stockOn("2026-01-02", P, [], m).get("a").startGap, -2);
});
test("the newest correction of a count wins", () => {
  const m = [move("2026-01-01", "01:00", "start", 10), move("2026-01-01", "01:05", "start", 12)];
  assert.equal(L.stockOn("2026-01-01", P, [], m).get("a").start, 12);
});
test("never counted: sold is known, left is not", () => {
  const r = L.stockOn("2026-01-01", P, [sale("2026-01-01", "01:00", 2)], []).get("a");
  assert.deepEqual([r.start, r.sold, r.left], [null, 2, null]);
});
test("day money: voided sales stay out of the total and are reported apart", () => {
  const s = [sale("2026-01-01", "01:00", 2, { off: true }), sale("2026-01-01", "02:00", 1), sale("2026-01-01", "03:00", 5, { void: { at: "x", reason: "r" } }), sale("2026-01-02", "03:00", 5)];
  const t = L.dayTotals("2026-01-01", s);
  assert.deepEqual([t.sales, t.items, t.gross, t.discounts, t.discountCount, t.total, t.voided, t.voidedTotal], [2, 3, 30000, 1000, 1, 29000, 1, 50000]);
  assert.equal(t.perProduct.get("a"), 30000);
});
test("prices, counts and spreadsheet cells", () => {
  assert.equal(L.parsePeso("₱1,250.50"), 125050);
  for (const bad of ["", "-5", "abc", "1.234", "1e5"]) assert.equal(L.parsePeso(bad), null);
  assert.equal(L.parseCount("12"), 12);
  for (const bad of ["", "-1", "1.5", "x"]) assert.equal(L.parseCount(bad), null);
  assert.equal(L.peso(143550), "₱1,435.50");
  assert.equal(L.csv([["=1+1", 'a"b', -5]]), "\uFEFF'=1+1,\"a\"\"b\",-5\r\n");
});
