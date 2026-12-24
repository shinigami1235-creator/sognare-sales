"use strict";
// The Products screen: names, prices and QR codes.

function renderProducts() {
  const list = activeProducts(), missing = list.filter(p => p.price === null).length, check = list.filter(p => p.check).length;
  $("products").replaceChildren(
    el("div", { class: "bar" }, el("h2", {}, "Products and prices"),
      el("button", { type: "button", class: "push", onclick: askPrint }, "Print QR codes"),
      el("button", { type: "button", class: "primary", onclick: () => editProduct(null) }, "Add product")),
    missing + check ? el("p", { class: "warn", style: "margin-bottom:10px" }, [missing && `${plural(missing, "product")} without a price.`, check && `${plural(check, "price")} to check.`].filter(Boolean).join(" ")) : "",
    el("div", { class: "scroll" }, el("table", { class: "mid" },
      el("thead", {}, el("tr", {}, el("th", {}, "Product"), el("th", { class: "n" }, "Price"), el("th"))),
      el("tbody", {}, list.map(p => el("tr", {},
        el("td", {}, p.name),
        el("td", { class: "n" }, p.price === null ? el("span", { class: "warn" }, "No price") : peso(p.price), p.check && el("small", { class: "warn" }, "From the old website, check it")),
        el("td", { class: "n" }, el("button", { type: "button", onclick: () => editProduct(p) }, "Edit"))))))));
}

function editProduct(p) {
  const name = el("input", { id: "p-name", maxlength: "60", value: p ? p.name : "" });
  const price = el("input", { id: "p-price", inputmode: "decimal", maxlength: "12", value: p && p.price !== null ? (p.price / 100).toFixed(2) : "" });
  openDialog({ title: p ? "Edit product" : "New product", yes: "Save product",
    body: [el("label", {}, "Name", name), el("label", {}, "Price in pesos", price),
      p && el("div", { class: "qr" }, qrSvg(p.code)),
      p && p.history.length > 0 && el("div", {}, el("h3", {}, "Price changes"), p.history.slice(-8).reverse().map(h =>
        el("p", { class: "muted" }, `${dayOf(new Date(h.at))} ${clock(h.at)}: ${h.from === null ? "no price" : peso(h.from)} to ${peso(h.to)}`))),
      p && el("button", { type: "button", class: "danger", onclick: () => openDialog({ title: `Remove ${p.name}?`, yes: "Remove",
        body: el("p", {}, "Its QR code stops working. Past sales keep it."),
        submit: async () => { await store.saveProduct(p, { active: false }); refresh(); } }) }, "Remove product")],
    submit: async () => {
      const n = name.value.trim(), c = parsePeso(price.value);
      if (!n) return "Type a name.";
      if (activeProducts().some(x => x !== p && x.id !== (p && p.id) && x.name.toLowerCase() === n.toLowerCase())) return "Another product has this name.";
      if (!c) return "Type the price as a number, like 285 or 285.50.";
      await store.saveProduct(p, { name: n, price: c });
      refresh();
    } });
}

function askPrint() {
  const rows = [...activeProducts().map(p => ({ name: p.name, code: p.code })), { name: "10% off one item", code: DISCOUNT_CODE }]
    .map(x => ({ ...x, input: el("input", { inputmode: "numeric", maxlength: "3", value: "1", "aria-label": `Copies of ${x.name}` }) }));
  const setAll = n => rows.forEach(r => { r.input.value = n; });
  openDialog({ title: "Print QR codes", yes: "Print", wide: true,
    body: [el("p", { class: "muted" }, "Type how many labels to print for each product. 20 labels fit on an A4 page."),
      el("div", { class: "row" }, el("button", { type: "button", onclick: () => setAll(0) }, "Set all to 0"), el("button", { type: "button", onclick: () => setAll(1) }, "Set all to 1")),
      el("div", { class: "counts" }, el("table", { class: "mid" }, el("tbody", {}, rows.map(r => el("tr", {}, el("td", {}, r.name), el("td", { class: "n" }, r.input))))))],
    submit: async () => {
      const labels = [];
      for (const r of rows) {
        const n = parseCount(r.input.value || "0");
        if (n === null) return `Check the number for ${r.name}.`;
        for (let i = 0; i < n; i++) labels.push(el("div", { class: "label" }, qrSvg(r.code), r.name));
      }
      if (!labels.length) return "Every number is 0.";
      setTimeout(() => printArea(el("div", { class: "labels" }, labels)), 50); // after the dialog closes
    } });
}
