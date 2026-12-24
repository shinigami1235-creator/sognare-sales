"use strict";
// The Day screen: money, stock, every sale and every stock entry for one day.

let shownDay = null; // null means today, so a tablet left open rolls over at midnight
const theDay = () => shownDay || today();
function moveDay(by) {
  const [y, m, d] = theDay().split("-").map(Number), next = dayOf(new Date(y, m - 1, d + by));
  shownDay = next >= today() ? null : next;
  renderDay();
}
const TYPE = { start: "Start count", add: "Added", remove: "Taken out", end: "End count" };
const dash = v => (v === null ? "-" : String(v));
const signed = n => (n > 0 ? `+${n}` : String(n));
const itemsText = s => s.lines.map(l => `${l.qty} x ${l.name}`).join(", ");

function stockRows(day) {
  const stock = stockOn(day, data.products, data.sales, data.moves), money = dayTotals(day, data.sales).perProduct;
  return [...stock].map(([id, r]) => ({ id, name: productName(id), money: money.get(id) || 0, ...r }))
    .filter(r => data.products.some(p => p.id === r.id && p.active) || r.sold || r.start || r.counted !== null).sort(byName);
}
function stockTable(rows, t) {
  const head = ["Start", "Added", "Taken out", "Sold", "Should be left", "Counted", "Difference", "Sales before discount"];
  return el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Product"), head.map(h => el("th", { class: "n" }, h)))),
    el("tbody", {}, rows.map(r => el("tr", {},
      el("td", {}, r.name),
      el("td", { class: "n" }, dash(r.start), r.startGap !== 0 && el("small", { class: "warn" }, `${signed(r.startGap)} from the day before`)),
      el("td", { class: "n" }, r.added || ""), el("td", { class: "n" }, r.removed || ""), el("td", { class: "n" }, String(r.sold)),
      el("td", { class: "n" + (r.left < 0 ? " bad" : "") }, dash(r.left)),
      el("td", { class: "n" }, dash(r.counted), r.movedAfterCount && el("small", { class: "warn" }, "Stock moved after this count")),
      el("td", { class: "n " + (r.difference === null ? "" : r.difference === 0 ? "good" : "bad") }, r.difference === null ? "-" : r.difference === 0 ? "0" : signed(r.difference)),
      el("td", { class: "n" }, peso(r.money))))),
    el("tfoot", {}, el("tr", {}, el("td", {}, "All products"), el("td"), el("td", { class: "n" }, String(rows.reduce((n, r) => n + r.added, 0) || "")),
      el("td", { class: "n" }, String(rows.reduce((n, r) => n + r.removed, 0) || "")), el("td", { class: "n" }, String(t.items)), el("td"), el("td"), el("td"), el("td", { class: "n" }, peso(t.gross)))));
}
function figures(t) {
  const f = (value, label) => el("div", {}, el("b", {}, value), el("span", {}, label));
  return el("div", { class: "figures" }, f(peso(t.total), "Total sales"), f(String(t.items), "Items sold"), f(String(t.sales), "Sales"),
    f(peso(t.discounts), `Discounts, ${plural(t.discountCount, "sale")}`), f(peso(t.voidedTotal), `Voided, ${plural(t.voided, "sale")}`));
}
function salesTable(sales, withVoid) {
  const several = new Set(sales.map(s => s.device)).size > 1;
  return el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Sale"), el("th", {}, "Time"), el("th", {}, "Products"), el("th", { class: "n" }, "Discount"), el("th", { class: "n" }, "Total"), withVoid && el("th"))),
    el("tbody", {}, sales.map(s => el("tr", { class: s.void ? "void" : null },
      el("td", {}, String(s.no), several && el("small", {}, s.device === data.device ? "This device" : `Device ${s.device.slice(0, 4)}`)),
      el("td", {}, clock(s.at)),
      el("td", {}, el("span", { class: "strike" }, itemsText(s)), s.void && el("small", { class: "warn" }, `Voided ${s.void.at.slice(0, 10) === s.at.slice(0, 10) ? "" : dayOf(new Date(s.void.at)) + " "}${clock(s.void.at)}: ${s.void.reason}`)),
      el("td", { class: "n" }, s.discount ? [peso(-s.discount.amount), el("small", {}, s.discount.name)] : ""),
      el("td", { class: "n strike" }, peso(s.total)),
      withVoid && el("td", { class: "n" }, !s.void && el("button", { type: "button", class: "danger", onclick: () => askVoid(s) }, "Void"))))));
}

function renderDay() {
  const day = theDay(), t = dayTotals(day, data.sales), rows = stockRows(day);
  const sales = data.sales.filter(s => s.day === day).reverse(), moves = data.moves.filter(m => m.day === day).reverse();
  $("day").replaceChildren(
    el("div", { class: "bar" },
      el("button", { type: "button", "aria-label": "Day before", onclick: () => moveDay(-1) }, "<"),
      el("input", { type: "date", "aria-label": "Day", value: day, max: today(), onchange: e => { if (e.target.value) { shownDay = e.target.value >= today() ? null : e.target.value; renderDay(); } } }),
      el("button", { type: "button", "aria-label": "Day after", disabled: day === today(), onclick: () => moveDay(1) }, ">"),
      el("h2", {}, longDay(day)),
      el("button", { type: "button", class: "push", onclick: () => printDay(day) }, "Print"),
      el("button", { type: "button", onclick: () => exportDay(day) }, "Export to Excel")),
    figures(t),
    el("div", { class: "block" },
      el("div", { class: "bar" }, el("h2", {}, "Stock"),
        el("button", { type: "button", class: "push", onclick: () => askCounts(day, "start") }, "Enter start count"),
        el("button", { type: "button", onclick: () => askMove(day) }, "Add or take out"),
        el("button", { type: "button", class: "primary", onclick: () => askCounts(day, "end") }, "Count what's left")),
      el("div", { class: "scroll" }, stockTable(rows, t))),
    el("div", { class: "block" }, el("div", { class: "bar" }, el("h2", {}, "Sales")),
      el("div", { class: "scroll" }, sales.length ? salesTable(sales, true) : el("p", { class: "none-yet" }, "No sales on this day"))),
    el("div", { class: "block" }, el("div", { class: "bar" }, el("h2", {}, "Stock entries")),
      el("div", { class: "scroll" }, moves.length ? el("table", {},
        el("thead", {}, el("tr", {}, el("th", {}, "Time"), el("th", {}, "Product"), el("th", {}, "Entry"), el("th", { class: "n" }, "Number"), el("th", {}, "Note"))),
        el("tbody", {}, moves.map(m => el("tr", {}, el("td", {}, (dayOf(new Date(m.at)) === day ? "" : dayOf(new Date(m.at)) + " ") + clock(m.at)), el("td", {}, productName(m.productId)), el("td", {}, TYPE[m.type]), el("td", { class: "n" }, String(m.qty)), el("td", {}, m.note || "")))))
        : el("p", { class: "none-yet" }, "No stock entries on this day"))));
}

function askVoid(sale) {
  const reason = el("input", { id: "void-reason", maxlength: "120", placeholder: "Wrong product scanned" });
  openDialog({ title: `Void sale ${sale.no}, ${peso(sale.total)}?`, yes: "Void sale", danger: true,
    body: [el("p", {}, itemsText(sale)), el("label", {}, "Reason", reason)],
    submit: async () => {
      if (!reason.value.trim()) return "Type the reason.";
      await store.voidSale(sale, reason.value.trim());
      if (lastSale && lastSale.id === sale.id) lastSale = null;
      refresh();
    } });
}

// Start count and end count share one form. Only boxes that were changed or filled in are saved.
function askCounts(day, type) {
  const rows = stockRows(day).filter(r => data.products.some(p => p.id === r.id && p.active));
  const start = type === "start";
  const boxes = rows.map(r => {
    const was = start ? (r.start === null ? "" : String(r.start)) : "";
    return { id: r.id, was, input: el("input", { inputmode: "numeric", maxlength: "5", value: was, "aria-label": r.name }), r };
  });
  openDialog({ title: start ? "Start count" : "Count what's left", yes: "Save count", wide: true,
    body: [el("p", { class: "muted" }, start ? `Type how many of each product you had when the shop opened on ${longDay(day)}.` : "Type how many of each product are on the shelf now. Leave a box empty to skip it."),
      el("div", { class: "counts" }, el("table", { class: "mid" }, el("tbody", {}, boxes.map(b => el("tr", {}, el("td", {}, b.r.name), el("td", { class: "n" }, b.input))))))],
    submit: async () => {
      const entries = [];
      let wrong = false;
      for (const b of boxes) {
        const text = b.input.value.trim();
        b.input.classList.remove("wrong");
        if (text === "" || text === b.was) continue;
        const qty = parseCount(text);
        if (qty === null) { b.input.classList.add("wrong"); wrong = true; } else entries.push({ productId: b.id, type, qty });
      }
      if (wrong) return "Use whole numbers only.";
      if (!entries.length) return "No new numbers typed in.";
      await store.addMoves(day, entries);
      toast(`${plural(entries.length, "count")} saved`);
      refresh();
    } });
}
function askMove(day) {
  const product = el("select", {}, activeProducts().map(p => el("option", { value: p.id }, p.name)));
  const type = el("select", {}, el("option", { value: "add" }, "Add stock"), el("option", { value: "remove" }, "Take out"));
  const qty = el("input", { inputmode: "numeric", maxlength: "5" });
  const note = el("input", { maxlength: "120", placeholder: "New batch, damaged, free taste" });
  openDialog({ title: "Add or take out stock", yes: "Save",
    body: [el("label", {}, "Product", product), el("div", { class: "two" }, el("label", {}, "Entry", type), el("label", {}, "How many", qty)), el("label", {}, "Note", note)],
    submit: async () => {
      const n = parseCount(qty.value);
      if (!n) return "Type how many, as a whole number.";
      if (type.value === "remove" && !note.value.trim()) return "Type the reason in Note.";
      await store.addMoves(day, [{ productId: product.value, type: type.value, qty: n, note: note.value.trim() }]);
      refresh();
    } });
}

function printDay(day) {
  const t = dayTotals(day, data.sales), sales = data.sales.filter(s => s.day === day);
  printArea(el("h1", {}, "Sognare daily sales"), el("p", {}, longDay(day)), figures(t), el("h2", {}, "Stock"), stockTable(stockRows(day), t),
    ...(sales.length ? [el("h2", {}, "Sales"), salesTable(sales, false)] : []),
    el("div", { class: "sign" }, el("span", {}, "Counted by"), el("span", {}, "Checked by")));
}
const money = c => c / 100;
const SALE_HEAD = ["Date", "Time", "Sale", "Product", "Quantity", "Price", "Amount", "Discount on sale", "Sale total", "Voided", "Void reason", "Device"];
// One row per product in a sale. The sale's discount and total sit on its first row, so a column sum is right.
const saleRows = sales => sales.flatMap(s => s.lines.map((l, i) => [s.day, clock(s.at), s.no, l.name, l.qty, money(l.price), money(l.price * l.qty),
  i ? "" : money(s.discount ? s.discount.amount : 0), i ? "" : money(s.total), s.void ? "Yes" : "", s.void ? s.void.reason : "", s.device.slice(0, 4)]));
function exportDay(day) {
  const t = dayTotals(day, data.sales);
  download(`Sognare sales ${day}.csv`, csv([
    ["Sognare daily sales", day], ["Total sales", money(t.total)], ["Sales before discount", money(t.gross)], ["Discounts", money(t.discounts), plural(t.discountCount, "sale")],
    ["Items sold", t.items], ["Sales", t.sales], ["Voided", money(t.voidedTotal), plural(t.voided, "sale")], [],
    ["Product", "Start", "Added", "Taken out", "Sold", "Should be left", "Counted", "Difference", "Sales before discount"],
    ...stockRows(day).map(r => [r.name, r.start, r.added, r.removed, r.sold, r.left, r.counted, r.difference, money(r.money)]), [],
    SALE_HEAD, ...saleRows(data.sales.filter(s => s.day === day))
  ]), "text/csv");
}
