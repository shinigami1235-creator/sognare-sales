"use strict";
// The Settings screen (sync, PIN, backup) and the manager PIN that locks Day, Products and Settings.

const Lock = {
  pin: null, open: false, wrong: 0, waitUntil: 0, // pin: { salt, hash, recovery }
  async hash(text, salt) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(text), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 300000, salt: new TextEncoder().encode(salt) }, key, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
  },
  // Returns the recovery code, which is shown once.
  async set(pin) {
    const salt = randomCode(16), code = randomCode(8);
    this.pin = { salt, hash: await this.hash(pin, salt), recovery: await this.hash(code, salt) };
    await store.set("pin", this.pin);
    return code;
  },
  async clear() { this.pin = null; await store.set("pin", null); },
  async check(text) {
    if (Date.now() < this.waitUntil) return `Too many tries. Wait ${Math.ceil((this.waitUntil - Date.now()) / 1000)} seconds.`;
    const h = await this.hash(text.trim().toUpperCase(), this.pin.salt);
    if (h === this.pin.hash || h === this.pin.recovery) { this.wrong = 0; this.open = true; return ""; }
    if (++this.wrong % 5 === 0) this.waitUntil = Date.now() + 30000;
    return "Wrong PIN.";
  }
};
function askPin(then) {
  const pin = el("input", { type: "password", autocomplete: "off", maxlength: "8", "aria-label": "Manager PIN" });
  openDialog({ title: "Manager PIN", yes: "Open", body: [pin, el("p", { class: "muted" }, "Forgot it? Type the recovery code.")],
    submit: async () => { const problem = await Lock.check(pin.value); if (problem) { pin.value = ""; return problem; } then(); } });
  pin.focus();
}

async function showSync() {
  const s = await Sync.status();
  $("sync").textContent = s.text;
  $("sync").classList.toggle("ok", s.ok);
  renderSyncPanel(s);
}
// Drawn apart from the rest of Settings, since it changes by itself while someone may be typing.
function renderSyncPanel(status) {
  const panel = $("sync-panel"), typing = $("dev-name");
  if (!panel || !SYNC_ON || (typing && typing.value && !Sync.session)) return;
  const s = Sync.session;
  const name = el("input", { id: "dev-name", maxlength: "40", placeholder: "Shop tablet", "aria-label": "Device name" });
  const register = async e => {
    if (!name.value.trim()) return toast("Type a name for this device");
    e.target.disabled = true;
    try { await Sync.register(name.value.trim()); } catch (err) { toast(`Couldn't register: ${err.message}`); }
    e.target.disabled = false;
    showSync();
  };
  const asking = s && Sync.member === false && Sync.known;
  panel.replaceChildren(el("h2", {}, "Sync"), el("p", {}, status.text),
    ...[!s || (Sync.member === false && !Sync.known) ? [el("p", { class: "muted" }, "Register the tablet and your phone to see the same sales on both."), el("div", { class: "row" }, name, el("button", { type: "button", class: "primary", onclick: register }, "Register this device"))]
      : asking ? [el("p", { class: "code" }, s.code || ""), el("p", {}, "On the supervisor's phone, open the Log Book, press Sync, find this code and press Approve."), el("div", {}, el("button", { type: "button", onclick: () => Sync.run() }, "Check again"))]
        : el("div", {}, el("button", { type: "button", onclick: () => Sync.run() }, "Sync now"))].flat());
}

function renderSettings() {
  const newPin = el("input", { type: "password", inputmode: "numeric", maxlength: "6", autocomplete: "new-password", placeholder: "4 to 6 numbers", "aria-label": "New PIN" });
  const file = el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: () => restoreFile(file) });

  $("settings").replaceChildren(
    el("div", { class: "panel", id: "sync-panel", hidden: !SYNC_ON }),
    el("div", { class: "panel" }, el("h2", {}, "Manager PIN"),
      el("p", { class: "muted" }, "The PIN locks Day, Products and Settings on this device. Staff can sell without it."),
      el("div", { class: "row" }, newPin, el("button", { type: "button", onclick: async () => {
        if (!/^\d{4,6}$/.test(newPin.value)) return toast("Use 4 to 6 numbers");
        const code = await Lock.set(newPin.value);
        Lock.open = true;
        renderSettings();
        openDialog({ title: "PIN saved", cancel: "Done", body: [el("p", {}, "Write down this recovery code. It opens the app if you forget the PIN."), el("p", { class: "code" }, code)], submit: async () => {} });
      } }, Lock.pin ? "Change PIN" : "Set PIN"),
      Lock.pin && el("button", { type: "button", class: "danger", onclick: async () => { await Lock.clear(); renderSettings(); toast("PIN removed"); } }, "Remove PIN"))),
    el("div", { class: "panel" }, el("h2", {}, "Backup"),
      el("p", { class: "muted" }, "A backup holds every product, sale and stock entry. Restoring one adds what this device is missing."),
      el("div", { class: "row" },
        el("button", { type: "button", onclick: async () => {
          download(`Sognare sales backup ${today()}.json`, JSON.stringify(await store.backup()), "application/json");
          await store.set("backedUp", new Date().toISOString());
          showSync();
        } }, "Back up"),
        el("button", { type: "button", onclick: () => file.click() }, "Restore"), file,
        el("button", { type: "button", onclick: () => download(`Sognare all sales to ${today()}.csv`, csv([SALE_HEAD, ...saleRows(data.sales)]), "text/csv") }, "Export all sales to Excel"))));
  showSync();
}
async function restoreFile(input) {
  if (!input.files[0]) return;
  try {
    const added = await store.restore(JSON.parse(await input.files[0].text()));
    toast(`Restored ${plural(added.sales, "sale")}, ${plural(added.products, "product")} and ${added.moves} stock entries`);
    refresh();
  } catch (e) { toast(e instanceof SyntaxError ? "This file is not a Sognare Sales backup." : e.message); }
  input.value = "";
}
