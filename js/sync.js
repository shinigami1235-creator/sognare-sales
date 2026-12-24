"use strict";
// Sends products, sales and stock entries to the Sognare Supabase project and brings back what the
// other devices sent, so the day can be checked from a phone. Uses the Log Book's device approval
// (lb_devices), with a sign-in of its own: sharing the Log Book's would sign one of the two out.

// On since Dec 24 2026. A device that hasn't been registered in Settings keeps everything to itself.
const SYNC_ON = true;

const SB_URL = "https://ihtktxfeuxivwaupeadd.supabase.co";
const SB_KEY = "sb_publishable_wlRKANLLN-mJ6di3ooDAIg_rTzd92y1"; // publishable key: the database rules do the guarding
const SESSION_KEY = "sognare-sales-session";

const TABLES = [
  { store: "products", name: "sl_products",
    toRow: p => ({ id: p.id, code: p.code, name: p.name, price: p.price, also_codes: p.alsoCodes || [], active: p.active, history: p.history, client_updated_at: p.updatedAt }),
    fromRow: r => ({ id: r.id, code: r.code, name: r.name, price: r.price, alsoCodes: r.also_codes, active: r.active, history: r.history }) },
  { store: "sales", name: "sl_sales",
    toRow: s => ({ id: s.id, no: s.no, day: s.day, at: s.at, device: s.device, lines: s.lines, gross: s.gross, discount: s.discount, total: s.total, void: s.void, client_updated_at: s.updatedAt }),
    fromRow: r => ({ id: r.id, no: r.no, day: r.day, at: iso(r.at), device: r.device, lines: r.lines, gross: r.gross, discount: r.discount, total: r.total, void: r.void }) },
  { store: "moves", name: "sl_moves",
    toRow: m => ({ id: m.id, day: m.day, at: m.at, device: m.device, product_id: m.productId, type: m.type, qty: m.qty, note: m.note || "", client_updated_at: m.updatedAt }),
    fromRow: r => ({ id: r.id, day: r.day, at: iso(r.at), device: r.device, productId: r.product_id, type: r.type, qty: r.qty, note: r.note }) }
];
const iso = t => new Date(t).toISOString();

const Sync = {
  session: null, member: null, known: true, busy: false, again: false, lastOk: null, problem: "", timer: 0,

  start() {
    if (!SYNC_ON) return showSync();
    try { this.session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { this.session = null; }
    addEventListener("online", () => this.run());
    addEventListener("offline", () => showSync());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.run(); });
    setInterval(() => { if (!document.hidden) this.run(); }, 30000);
    this.run();
  },
  keep(session) {
    this.session = session;
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session)); else localStorage.removeItem(SESSION_KEY);
  },
  soon() { if (!this.session) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), 800); },

  async call(path, { method = "GET", body, token, prefer } = {}) {
    const res = await fetch(SB_URL + path, {
      method, signal: AbortSignal.timeout(15000), body: body ? JSON.stringify(body) : undefined,
      headers: { apikey: SB_KEY, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...(prefer ? { Prefer: prefer } : {}) }
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON: the status below still tells */ }
    if (!res.ok) throw Object.assign(new Error((json && (json.message || json.msg || json.error_description)) || `Error ${res.status}`), { status: res.status, code: json && json.code });
    return json;
  },
  signedIn(j) {
    this.keep({ ...this.session, access_token: j.access_token, refresh_token: j.refresh_token, uid: j.user ? j.user.id : this.session.uid,
      expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600) });
  },
  async rest(path, options = {}) {
    if (this.session.expires_at * 1000 - Date.now() < 120000) {
      try { this.signedIn(await this.call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: this.session.refresh_token } })); }
      catch (e) { if (e.status === 400 || e.status === 401) this.keep(null); throw e; }
    }
    return this.call("/rest/v1/" + path, { ...options, token: this.session.access_token });
  },
  // The device gets an anonymous account and asks to join. The supervisor's phone approves it in the Log Book.
  async register(name) {
    if (!this.session) this.signedIn(await this.call("/auth/v1/signup", { method: "POST", body: { data: { device: name } } }));
    const code = randomCode(4);
    await this.rest("lb_devices", { method: "POST", prefer: "return=minimal", body: { name, code } });
    this.keep({ ...this.session, name, code });
    this.known = true;
    await this.run();
  },

  async run() {
    if (!this.session || !navigator.onLine) return showSync();
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    let changed = false;
    try {
      this.member = await this.rest("rpc/lb_is_member", { method: "POST", body: {} }) === true;
      if (this.member) {
        for (const T of TABLES) { await this.push(T); changed = await this.pull(T) || changed; }
        this.lastOk = new Date();
      } else {
        const mine = await this.rest(`lb_devices?select=code&user_id=eq.${this.session.uid}`);
        this.known = mine.length > 0;
      }
      this.problem = "";
    } catch (e) {
      this.problem = e.status === 404 ? "The sales tables aren't on the server yet" : !this.session ? "Signed out. Register this device again" : "Sync problem, trying again in 30 seconds";
    }
    this.busy = false;
    if (changed) { await store.load(); refresh(); }
    showSync();
    if (this.again) { this.again = false; this.soon(); }
  },
  async push(T) {
    const dirty = (await store.allRaw(T.store)).filter(r => r.dirty);
    for (let i = 0; i < dirty.length; i += 500) {
      const part = dirty.slice(i, i + 500);
      await this.rest(`${T.name}?on_conflict=id`, { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: part.map(T.toRow) });
      await store.tx(T.store, "readwrite", t => {
        const s = t.objectStore(T.store);
        for (const sent of part) {
          const req = s.get(sent.id);
          req.onsuccess = () => { if (req.result && req.result.updatedAt === sent.updatedAt) s.put({ ...req.result, dirty: false }); };
        }
      });
    }
  },
  async pull(T) {
    const key = "pulled:" + T.store, since = await store.get(key) || "1970-01-01T00:00:00.000Z";
    const from = iso(new Date(since).getTime() - 60000); // overlap, so a write that was still landing last time isn't missed
    let last = since, changed = false;
    for (let offset = 0; ; offset += 1000) {
      const rows = await this.rest(`${T.name}?select=*&synced_at=gt.${encodeURIComponent(from)}&order=synced_at.asc,id.asc&limit=1000&offset=${offset}`);
      await store.tx(T.store, "readwrite", t => {
        const s = t.objectStore(T.store);
        for (const r of rows) {
          const theirs = { ...T.fromRow(r), updatedAt: iso(r.client_updated_at), dirty: false };
          if (iso(r.synced_at) > last) last = iso(r.synced_at);
          const req = s.get(r.id);
          req.onsuccess = () => {
            const mine = req.result;
            if (mine && (mine.dirty || mine.updatedAt === theirs.updatedAt)) return; // ours goes up next time
            s.put(theirs);
            changed = true;
          };
        }
      });
      if (rows.length < 1000) break;
    }
    await store.set(key, last);
    return changed;
  },
  async waiting() {
    let n = 0;
    for (const T of TABLES) n += (await store.allRaw(T.store)).filter(r => r.dirty).length;
    return n;
  },
  async status() {
    if (!SYNC_ON || (!this.session && !this.problem)) {
      const last = await store.get("backedUp"), first = data.sales[0];
      const due = first && Date.now() - new Date(last || first.at).getTime() > 7 * 86400000;
      return { ok: !due, text: due ? "Backup due. Press Back up in Settings" : "Saved on this device" };
    }
    if (!this.session) return { ok: false, text: this.problem };
    const n = await this.waiting(), wait = n ? `, ${n} waiting` : "";
    if (!navigator.onLine) return { ok: false, text: "Offline" + wait };
    if (this.problem) return { ok: false, text: this.problem };
    if (this.member === false) return { ok: false, text: this.known ? `Waiting for approval, code ${this.session.code}` : "This device was removed" };
    if (!this.lastOk) return { ok: false, text: "Syncing" };
    return { ok: !n, text: `Synced ${pad2(this.lastOk.getHours())}:${pad2(this.lastOk.getMinutes())}${wait}` };
  }
};
