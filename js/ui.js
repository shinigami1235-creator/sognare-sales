"use strict";
// Pieces every screen uses.

const $ = id => document.getElementById(id);

// el("button", { class: "primary", onclick: fn }, "Save"). Text always goes in as text.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "value" || k === "checked") node[k] = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 3200);
}

// Opens the dialog with a form. `submit` returns an error text to keep it open, or nothing to close it.
function openDialog({ title, body, yes, submit, wide, danger, cancel = "Cancel" }) {
  const d = $("dialog"), error = el("p", { class: "error", role: "alert" });
  let saving = false;
  const form = el("form", { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    if (saving) return;
    saving = true;
    try {
      const problem = await submit();
      if (problem) error.textContent = problem; else if (d.contains(form)) d.close();
    } catch (err) { error.textContent = `Not saved: ${err.message}`; }
    saving = false;
  } }, el("h2", {}, title), body, error,
  el("div", { class: "buttons" }, yes && el("button", { type: "submit", class: danger ? "primary danger-fill" : "primary" }, yes), el("button", { type: "button", onclick: () => d.close() }, cancel)));
  d.className = wide ? "wide" : "";
  d.replaceChildren(form);
  if (!d.open) d.showModal();
}

function download(name, text, type) {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function printArea(...nodes) {
  $("print-area").replaceChildren(...nodes);
  window.print();
}

function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text, /^[0-9A-Z $%*+\-./:]+$/.test(text) ? "Alphanumeric" : "Byte");
  qr.make();
  const n = qr.getModuleCount(), NS = "http://www.w3.org/2000/svg";
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  const svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  svg.setAttribute("viewBox", `0 0 ${n + 8} ${n + 8}`); // 4 empty squares on each side, which scanners need
  svg.setAttribute("shape-rendering", "crispEdges");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}

const byName = (a, b) => a.name.localeCompare(b.name);
const activeProducts = () => data.products.filter(p => p.active).sort(byName);
const productName = id => (data.products.find(p => p.id === id) || { name: "Removed product" }).name;
const today = () => dayOf(new Date());
const clock = at => { const d = new Date(at); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const longDay = day => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" }); };
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
