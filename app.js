/* Re-Plxst web app — data is saved online in Supabase (see SETUP.md). Only the cart stays on this device. */
(function () {
  "use strict";
  const CFG = window.REPLXST_CONFIG, SEED = window.REPLXST_SEED;
  const EM = "#0E8A5F", TG = "#E8772E";
  const CART_KEY = "replxst_cart_v2";

  /* ---------------- state ---------------- */
  // S = this customer's data (their own rows only). A = admin data (everything).
  const S = {
    uid: null, email: "", user: { name: "", phone: "", area: "", address: "" },
    stampsEarned: 0, stampsUsed: 0, rewardsClaimed: 0,
    reports: [], pickups: [], orders: [], bookings: [], invites: [], team: [], artworks: [], payout: { method: "", number: "", name: "" },
    products: [], events: [], cart: [], cartUseStamp: false
  };
  const A = { on: false, reports: [], pickups: [], orders: [], bookings: [], invites: [], team: [], artworks: [], products: [], events: [] };
  try { const c = JSON.parse(localStorage.getItem(CART_KEY) || "{}"); if (Array.isArray(c.cart)) S.cart = c.cart; S.cartUseStamp = !!c.useStamp; } catch (e) { /* empty cart */ }
  function save() { // saves the cart on this device
    try { localStorage.setItem(CART_KEY, JSON.stringify({ cart: S.cart, useStamp: S.cartUseStamp })); } catch (e) { /* ignore */ }
    return true;
  }
  const rewardsInCart = () => S.cart.filter(c => c.reward).length;
  const stampsLeft = () => S.stampsEarned - S.stampsUsed - rewardsInCart() * CFG.stampsForReward;

  /* ---------------- database (Re-Plxst API: Express + Prisma + PostgreSQL) ---------------- */
  const API = String(CFG.apiUrl || "").replace(/\/+$/, "");
  const configured = /^https?:\/\/\S+$/.test(API);
  // Two separate logins on one device: the customer and the team (both email + password).
  const TOKEN_KEYS = { customer: "replxst_token", admin: "replxst_admin_token" };
  const tok = {
    get: k => { try { return localStorage.getItem(TOKEN_KEYS[k]) || ""; } catch (e) { return ""; } },
    set: (k, v) => { try { localStorage.setItem(TOKEN_KEYS[k], v); } catch (e) { /* ignore */ } },
    clear: k => { try { localStorage.removeItem(TOKEN_KEYS[k]); } catch (e) { /* ignore */ } },
  };
  class ApiError extends Error { constructor(m, status) { super(m); this.status = status; } }
  // Calls the Re-Plxst API. Errors carry a message that can be shown to the person.
  async function api(path, { method = "GET", body, as = "customer" } = {}) {
    const headers = {}, t = tok.get(as);
    if (t) headers.Authorization = "Bearer " + t;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let res;
    try { res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { throw new ApiError("Couldn't reach the server. Check your internet and try again.", 0); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && t) { tok.clear(as); loggedOut(as); }
    if (!res.ok) throw new ApiError(data.error || "Something went wrong. Please try again.", res.status);
    return data;
  }
  const adm = (path, opts = {}) => api(path, { ...opts, as: "admin" });
  const post = (path, body) => api(path, { method: "POST", body });
  // The login ended (expired, or the account was removed): go back to the login screen.
  function loggedOut(as) {
    if (as === "admin") { A.on = false; return; }
    if (S.uid) { resetCustomer(); setTimeout(() => { toast("Please log in again."); go("#login"); }, 0); }
  }
  const photoOf = u => (u ? API + u : "");

  function errMsg(e) {
    const m = String((e && e.message) || "");
    if (!navigator.onLine) return "Couldn't reach the server. Check your internet and try again.";
    return m && m.length < 200 ? m : "Something went wrong. Please try again.";
  }
  // Runs an online action, disabling the button meanwhile and showing any error.
  async function busy(btn, fn) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.textContent = "Please wait…"; }
    try { return await fn(); }
    catch (e) { toast(errMsg(e)); }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } }
  }

  const mapProduct = p => ({ id: p.id, name: p.name, cat: p.cat, price: p.price, color: p.color, icon: p.icon, desc: p.description, custom: p.custom, stock: p.stock });
  const mapEvent = e => ({ id: e.id, type: e.type, title: e.title, place: e.place, date: e.date, time: e.time, price: e.price, seats: e.seats, booked: e.booked, desc: e.description });
  const mapReport = r => ({ id: r.id, photoPath: r.photo_path, photo: photoOf(r.photo_url), lat: r.lat, lng: r.lng, area: r.area, note: r.note, status: r.status, created: r.created_at });
  const mapPickup = p => ({ id: p.id, items: p.items, weight: p.weight, photoPath: p.photo_path, photo: photoOf(p.photo_url), name: p.name, phone: p.phone, address: p.address, date: p.date, slot: p.slot, status: p.status, kg: p.kg === null ? null : Number(p.kg), keep: !!p.keep, created: p.created_at });
  const mapOrder = o => ({ id: o.id, items: o.items || [], sub: o.sub, disc: o.disc, delivery: o.delivery, total: o.total, name: o.name, phone: o.phone, address: o.address, pay: o.pay, status: o.status, created: o.created_at });
  const mapBooking = b => ({ id: b.id, eventId: b.event_id, title: b.title, place: b.place, date: b.date, seats: b.seats, name: b.name, phone: b.phone, status: b.status, amount: b.amount, method: b.pay_method, txn: b.txn_id, photoPath: b.proof_path, photo: photoOf(b.photo_url), note: b.review_note, created: b.created_at });
  const mapInvite = i => ({ id: i.id, school: i.school, contact: i.contact, phone: i.phone, students: i.students, date: i.date, status: i.status, created: i.created_at });
  const mapVolunteer = t => ({ id: t.id, roles: t.roles, days: t.days, name: t.name, phone: t.phone, area: t.area, why: t.why, status: t.status, created: t.created_at });
  const mapArtwork = a => ({ id: a.id, pickupId: a.pickup_id, title: a.title, from: a.made_from, keep: !!a.keep, status: a.status, price: a.price, productId: a.product_id, orderId: a.order_id, giver: a.giver_name, phone: a.giver_phone, share: a.share, sold: a.sold_price || 0, soldAt: a.sold_at, due: a.giver_amount || 0, paidAt: a.paid_at, paidBy: a.paid_method || "", ref: a.paid_ref || "", created: a.created_at, payTo: { method: (a.user || {}).payout_method || "", number: (a.user || {}).payout_number || "", name: (a.user || {}).payout_name || "" } });

  async function loadCatalog(into = S) {
    const d = await api("/catalog");
    into.products = d.products.map(mapProduct); into.events = d.events.map(mapEvent);
    // WhatsApp number and payment details come from the team's Settings tab (data.js only has fallbacks).
    if (d.settings) { CFG.whatsapp = d.settings.whatsapp; CFG.payments = d.settings.payments; }
  }
  async function loadMine() {
    const d = await api("/me"), prof = d.profile;
    S.uid = prof.id; S.email = prof.email;
    S.user = { name: prof.name, phone: prof.phone, area: prof.area, address: prof.address };
    S.stampsEarned = prof.stamps_earned; S.stampsUsed = prof.stamps_used; S.rewardsClaimed = prof.rewards_claimed;
    S.reports = d.reports.map(mapReport); S.pickups = d.pickups.map(mapPickup); S.orders = d.orders.map(mapOrder);
    S.bookings = d.bookings.map(mapBooking); S.invites = d.invites.map(mapInvite); S.team = d.volunteers.map(mapVolunteer);
    S.artworks = (d.artworks || []).map(mapArtwork); S.payout = { method: prof.payout_method || "", number: prof.payout_number || "", name: prof.payout_name || "" };
  }
  async function loadAdmin() {
    let d;
    try { d = await adm("/admin/all"); }
    catch (e) { if (e.status === 401 || e.status === 403) { tok.clear("admin"); A.on = false; } throw e; }
    await loadCatalog(A);
    A.reports = d.reports.map(mapReport); A.pickups = d.pickups.map(mapPickup); A.orders = d.orders.map(mapOrder);
    A.bookings = d.bookings.map(mapBooking); A.invites = d.invites.map(mapInvite); A.team = d.volunteers.map(mapVolunteer);
    A.artworks = (d.artworks || []).map(mapArtwork);
  }
  function saveProfile(fields) {
    Object.assign(S.user, fields);
    return api("/me", { method: "PATCH", body: fields }).catch(() => {});
  }
  async function uploadPhoto(dataUrl) {
    return (await post("/photos", { data: dataUrl })).path;
  }

  /* ---------------- helpers ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pkr = n => "PKR " + Number(n).toLocaleString("en-PK");
  const fmtDate = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const fmtShort = d => { const x = new Date(d); return { day: x.getDate(), mon: x.toLocaleString("en-GB", { month: "short" }) }; };
  const ago = d => { const m = Math.round((Date.now() - new Date(d)) / 60000); if (m < 1) return "just now"; if (m < 60) return m + " min ago"; const h = Math.round(m / 60); if (h < 24) return h + " h ago"; return fmtDate(d); };
  const initials = n => (n || "You").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  function confirmTap(btn, msg, fn) {
    if (btn.dataset.armed === "1") { btn.dataset.armed = ""; fn(); return; }
    const orig = btn.innerHTML; btn.dataset.armed = "1"; btn.textContent = msg;
    setTimeout(() => { if (btn.dataset.armed === "1") { btn.dataset.armed = ""; btn.innerHTML = orig; } }, 3500);
  }
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }

  /* ---------------- icons (brand line icons with a little heart) ---------------- */
  const hp = (x, y, s) => `M${x} ${y + 3 * s} C${x - 3 * s} ${y + 1 * s} ${x - 4 * s} ${y - 0.5 * s} ${x - 4 * s} ${y - 1.8 * s} A${2 * s} ${2 * s} 0 0 1 ${x} ${y - 2 * s} A${2 * s} ${2 * s} 0 0 1 ${x + 4 * s} ${y - 1.8 * s} C${x + 4 * s} ${y - 0.5 * s} ${x + 3 * s} ${y + 1 * s} ${x} ${y + 3 * s}Z`;
  const IC = {
    report: ["M4 8h3.2l1.8-2.6h6l1.8 2.6H20v11H4z M12 9.6a3.6 3.6 0 1 0 0.01 0", [12, 13.2, .5]],
    pickup: ["M2.5 7h10.5v9H2.5z M13 10h4l3.5 3.2V16H13z M6.3 15.7a1.8 1.8 0 1 0 0.01 0 M16.8 15.7a1.8 1.8 0 1 0 0.01 0", [7.7, 11.2, .62]],
    shop: ["M5 8h14l-1.2 12H6.2z M9 8V6.5a3 3 0 0 1 6 0V8", [12, 14, .75]],
    learn: ["M2 9.5l10-5 10 5-10 5z M6 11.5v4.2c1.5 1.6 3.6 2.4 6 2.4s4.5-.8 6-2.4v-4.2", [12, 9.4, .5]],
    team: ["M8.5 8.5a3 3 0 1 0 0.01 0 M3 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5 M16.5 9.5a2.4 2.4 0 1 0 0.01 0 M15 14.3c3.2-.6 6 1.3 6 4.2", [17.2, 5.2, .48]],
    track: ["M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h5", [17.5, 16.8, .5]],
    key: ["M11 11l9 9 M17.5 17.5l2.2-2.2 M14.5 14.5l2.2-2.2 M8 4a4 4 0 1 0 0.01 0", [8, 8.6, .62]],
    ring: ["M12 7a5.5 5.5 0 1 0 0.01 0 M9.5 4.5L12 2l2.5 2.5L12 7z", [12, 13, .7]],
    plant: ["M7 14h10l-1.5 7h-7z M12 14V8.5 M12 10.5c-3 0-4.5-2-4.5-4.5 3 0 4.5 2 4.5 4.5z M12 9.5c3 0 4.5-2 4.5-4.5-3 0-4.5 2-4.5 4.5z", [12, 17.4, .6]],
    pen: ["M4 20l3.5-1 11-11-2.5-2.5-11 11z M14.5 7l2.5 2.5", [8.5, 6, .55]],
    art: ["M3 4h18v14H3z M3 15l5-5 4 4 3-3 6 6", [16, 8.5, .6]],
    gift: ["M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7c-2-3-6-3-5 0 M12 7c2-3 6-3 5 0", [12, 15, .6]]
  };
  function icon(k, size = 28, fg = "#fff", acc = TG) {
    const d = IC[k]; if (!d) return "";
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${fg}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d[0]}"/><path d="${hp(...d[1])}" fill="${acc}" stroke="${fg}" stroke-width=".9"/></svg>`;
  }
  const UI = {
    back: '<path d="M15 5l-7 7 7 7"/>', home: '<path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    bag: '<path d="M5 8h14l-1.2 12H6.2z M9 8V6.5a3 3 0 0 1 6 0V8"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    cart: '<path d="M3 4h2.5l2.2 11h10.6l2-8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>', pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
    whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c.5 2.5 2.5 4.5 5 5l1.2-1.2-2-1-1 .8a5 5 0 0 1-2-2l.8-1-1-2z"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'
  };
  const ui = (k, s = 22, c = "currentColor", sw = 2) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI[k]}</svg>`;
  const ibox = (k, bg, size = 46, isz = 26) => `<div class="ibox" style="background:${bg};width:${size}px;height:${size}px">${icon(k, isz, "#fff", bg === EM ? TG : EM)}</div>`;

  /* ---------------- status helpers ---------------- */
  const REPORT_FLOW = ["Reported", "Verified", "Cleared"];
  const PICKUP_FLOW = ["Requested", "Confirmed", "On the way", "Collected"];
  const ORDER_FLOW = ["Placed", "Confirmed", "Delivered"];
  function pill(status) {
    const map = { "Being made": "orange", "To pay": "orange", Ordered: "orange", Ready: "green", "Handed over": "green", "For sale": "green", Sold: "green", Paid: "green", Reported: "orange", Requested: "orange", Placed: "orange", Pending: "orange", Verified: "green", Confirmed: "green", "On the way": "green", "Payment pending": "orange", Rejected: "red", Booked: "green", Cleared: "green", Collected: "green", Delivered: "green", Approved: "green", "Passed to city": "grey", Cancelled: "red", Declined: "red" };
    return `<span class="pill ${map[status] || "grey"}">${esc(status)}</span>`;
  }
  function timeline(flow, status) {
    const i = flow.indexOf(status);
    if (i < 0) return "";
    return `<div class="timeline">${flow.map((s, k) => `${k ? `<div class="bar ${k <= i ? "on" : ""}"></div>` : ""}<div class="dot ${k <= i ? "on" : ""}"></div>`).join("")}</div><div class="tl-labels">${flow.map(s => `<span>${s}</span>`).join("")}</div>`;
  }

  /* ---------------- layout ---------------- */
  function pagebar(title, back = "#home", right = "") {
    return `<header class="pagebar"><a class="iconbtn" href="${back}" aria-label="Back">${ui("back")}</a><h1>${esc(title)}</h1>${right}</header>`;
  }
  function cartBtn() {
    const n = S.cart.reduce((a, c) => a + c.qty, 0);
    return `<a class="iconbtn" href="#cart" aria-label="Cart">${ui("cart")}${n ? `<span class="badge">${n}</span>` : ""}</a>`;
  }
  function tabbar(route) {
    const active = { home: "home", requests: "requests", shop: "shop", product: "shop", cart: "shop", profile: "profile", earnings: "profile" }[route] || "";
    const open = S.pickups.filter(p => !["Collected", "Cancelled"].includes(p.status)).length + S.reports.filter(r => !r.demo && r.status === "Reported").length;
    const tabs = [["home", "Home", "home"], ["requests", "My requests", "list"], ["shop", "Shop", "bag"], ["profile", "Profile", "user"]];
    $("#tabbar").innerHTML = tabs.map(([r, t, i]) => `<a href="#${r}" class="${active === r ? "on" : ""}">${ui(i, 24)}${t}${r === "requests" && open ? `<span class="badge">${open}</span>` : ""}</a>`).join("");
    $("#tabbar").style.display = route === "admin" || AUTH_ROUTES.includes(route) ? "none" : "flex";
  }

  /* ---------------- form helpers ---------------- */
  function field(id, label, input, err = "This is required", hint = "") {
    return `<div class="field" data-f="${id}"><label for="${id}">${label}</label>${input}${hint ? `<div class="hint">${hint}</div>` : ""}<div class="err">${err}</div></div>`;
  }
  const inp = (id, v = "", type = "text", ph = "", extra = "") => `<input class="input" id="${id}" name="${id}" type="${type}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra}>`;
  function validate(form, rules) {
    let ok = true, first = null;
    for (const [id, test] of Object.entries(rules)) {
      const f = form.querySelector(`[data-f="${id}"]`); const el = form.querySelector(`#${id}`);
      const v = el ? el.value.trim() : "";
      const good = test(v, el);
      f && f.classList.toggle("invalid", !good);
      if (!good) { ok = false; first = first || f; }
    }
    if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    return ok;
  }
  const phoneOk = v => /^(\+?92|0)3\d{2}[- ]?\d{7}$/.test(v.replace(/\s/g, ""));
  const waNum = v => String(v).replace(/\D/g, "").replace(/^0/, "92"); // 0300… → 92300… for WhatsApp links
  function liveClear(form) { form.addEventListener("input", e => { const f = e.target.closest(".field"); f && f.classList.remove("invalid"); }); }
  function chipGroup(name, opts, multi, selected = []) {
    return `<div class="chips" data-chips="${name}" data-multi="${multi ? 1 : 0}">${opts.map(o => { const v = typeof o === "string" ? o : o.id; const l = typeof o === "string" ? o : o.label; return `<button type="button" class="chip ${selected.includes(v) ? "on" : ""}" data-v="${esc(v)}">${selected.includes(v) ? ui("check", 16) : ""}${esc(l)}</button>`; }).join("")}</div>`;
  }
  function wireChips(root) {
    $$("[data-chips]", root).forEach(g => g.addEventListener("click", e => {
      const b = e.target.closest(".chip"); if (!b) return;
      const multi = g.dataset.multi === "1";
      if (!multi) $$(".chip", g).forEach(c => { c.classList.remove("on"); c.innerHTML = c.textContent; });
      const on = multi ? !b.classList.contains("on") : true;
      b.classList.toggle("on", on); b.innerHTML = (on ? ui("check", 16) : "") + esc(b.textContent);
      const f = g.closest(".field"); f && f.classList.remove("invalid");
    }));
  }
  const chipVals = (root, name) => $$(`[data-chips="${name}"] .chip.on`, root).map(c => c.dataset.v);

  function compressImage(file, maxSide = 900, quality = .7) {
    return new Promise((res, rej) => {
      if (!file || !file.type.startsWith("image/")) return rej(new Error("Choose an image file."));
      const r = new FileReader();
      r.onload = () => { const img = new Image(); img.onload = () => { const k = Math.min(1, maxSide / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", quality)); }; img.onerror = () => rej(new Error("That image couldn't be read.")); img.src = r.result; };
      r.onerror = () => rej(new Error("That file couldn't be read.")); r.readAsDataURL(file);
    });
  }
  function photoField(id, label, required) {
    return field(id, label, `<label class="photo-drop" id="${id}-drop"><input type="file" id="${id}" accept="image/*" capture="environment"><div id="${id}-prev">${icon("report", 40, EM, TG)}<div style="font-weight:700;margin-top:8px">Tap to take or choose a photo</div><div class="hint">JPG or PNG</div></div></label>`, required ? "Add a photo" : "", required ? "" : "Optional");
  }
  function wirePhoto(root, id, store) {
    const el = $("#" + id, root);
    el.addEventListener("change", async () => {
      try { const data = await compressImage(el.files[0]); store.photo = data; $("#" + id + "-prev", root).innerHTML = `<img src="${data}" alt="Selected photo"><div class="hint mt8">Tap to change</div>`; el.closest(".field").classList.remove("invalid"); }
      catch (e) { toast(e.message); }
    });
  }

  /* ---------------- map ---------------- */
  const hasMap = () => typeof window.L !== "undefined";
  function pinIcon(color) { return L.divIcon({ className: "", html: `<div class="pin-marker" style="background:${color}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9] }); }
  function makeMap(el, center, zoom) {
    const m = L.map(el, { zoomControl: true, attributionControl: true }).setView(center, zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
    setTimeout(() => m.invalidateSize(), 60);
    return m;
  }

  /* ================= SCREENS ================= */
  const R = {};

  R.home = () => {
    const name = S.user.name ? S.user.name.split(" ")[0] : "";
    const left = stampsLeft(), n = CFG.stampsForReward, shown = Math.min(left, n);
    const active = S.pickups.filter(p => !["Collected", "Cancelled"].includes(p.status)).slice(-1)[0];
    const nextEv = S.events.filter(e => new Date(e.date) >= new Date(new Date().toDateString())).sort((a, b) => a.date.localeCompare(b.date))[0];
    const tiles = [["#report", "report", "Report a spot", "Snap a littered area", "em"], ["#pickup", "pickup", "Request pickup", `Free within ${CFG.freePickupKm} km`, "tg"], ["#shop", "shop", "Shop", "Upcycled gifts", "tg"], ["#events", "learn", "Workshops", "Learn and join stalls", "em"]];
    return `
    <div class="topbar"><img class="logo" src="assets/logo.png" alt="Re-Plxst"><a class="avatar" href="#profile" aria-label="Profile">${esc(initials(S.user.name))}</a></div>
    <div class="hello">Assalam o Alaikum${name ? ", " + esc(name) : ""} 👋</div>
    <div class="big-q">What would you like<br>to do today?</div>
    <div class="tiles">${tiles.map(([h, k, t, s, c]) => `<a class="tile ${c}" href="${h}" style="text-decoration:none;color:inherit"><div class="ibox">${icon(k, 32, "#fff", c === "em" ? TG : EM)}</div><div><b>${t}</b><small>${s}</small></div></a>`).join("")}</div>
    <a class="givecard" href="#pickup"><span class="pct">${CFG.giverShare}%</span><span class="grow"><b>Don't throw it. Give it to us.</b><small>We turn it into upcycled art. Keep it, or get ${CFG.giverShare}% when it sells.</small></span><span aria-hidden="true">›</span></a>
    <a class="stampcard" href="#profile" style="display:block;text-decoration:none">
      <div class="row"><b>Your stamps</b><span>${shown} / ${n}</span></div>
      <div class="stamps">${Array.from({ length: n }, (_, i) => `<span class="stamp ${i < shown ? "on" : ""}">${i < shown ? "♻" : i === n - 1 ? "🎁" : ""}</span>`).join("")}</div>
      <p>${left >= n ? "You've earned a free keychain! Tap to claim it." : `${n - left} more stamp${n - left === 1 ? "" : "s"} for a free keychain · 1 kg = 1 stamp`}</p>
    </a>
    ${active ? `<div class="section"><div class="card"><div class="row-between"><b>Your pickup</b>${pill(active.status)}</div><div class="small muted mt8">${fmtDate(active.date)} · ${esc(active.slot)}</div>${timeline(PICKUP_FLOW, active.status)}</div></div>` : ""}
    <div class="minirow">
      <a class="mini" href="#requests" style="text-decoration:none;color:inherit"><span class="ibox" style="background:${EM}">${icon("track", 22, "#fff", TG)}</span>My requests</a>
      <a class="mini" href="#join" style="text-decoration:none;color:inherit"><span class="ibox" style="background:${TG}">${icon("team", 22, "#fff", EM)}</span>Join the team</a>
    </div>
    ${nextEv ? `<div class="section"><div class="section-title">Next event <a href="#events">See all</a></div>${eventCard(nextEv)}</div>` : ""}
    <div class="section"><div class="notice">♻️ <b>${esc(CFG.tagline)}.</b> We give pre-loved items a new life, handmade in Karachi.</div></div>`;
  };

  /* ----- report a spot ----- */
  R.report = (root) => {
    const draft = { photo: "", lat: null, lng: null };
    root.innerHTML = `${pagebar("Report a spot")}
    <form class="form" id="f" novalidate>
      <div class="notice green" style="margin-bottom:16px">See a littered road or empty plot? Send us a photo and the location. We'll check it and clear it, or pass it to the city if it's too big for us.</div>
      ${photoField("photo", "Photo of the spot", true)}
      <div class="field" data-f="loc"><span class="label">Where is it?</span>
        <div id="map" class="map"></div>
        <div class="btnrow mt8"><button type="button" class="btn outline sm" id="locate">${ui("locate", 18)} Use my location</button><span class="hint" id="coords" style="align-self:center">Tap the map to drop a pin</span></div>
        <div class="err">Drop a pin on the map or use your location</div></div>
      ${field("area", "Area or landmark", inp("area", S.user.area, "text", "Gulshan-e-Iqbal, near Block 13 park"), "Tell us the area")}
      ${field("note", "Anything else? (optional)", `<textarea class="input" id="note" placeholder="How big is it? Is it blocking a drain?"></textarea>`, "")}
      <button class="btn primary" type="submit">${ui("check", 20)} Send report</button>
    </form>`;
    const form = $("#f", root); liveClear(form); wirePhoto(root, "photo", draft);
    let marker = null, map = null;
    const setPin = (lat, lng) => { draft.lat = lat; draft.lng = lng; $("#coords", root).textContent = `Pin set: ${lat.toFixed(4)}, ${lng.toFixed(4)}`; form.querySelector('[data-f="loc"]').classList.remove("invalid"); if (map) { if (marker) marker.setLatLng([lat, lng]); else marker = L.marker([lat, lng], { icon: pinIcon(TG) }).addTo(map); map.setView([lat, lng], Math.max(map.getZoom(), 15)); } };
    if (hasMap()) { map = makeMap($("#map", root), CFG.karachi, 12); map.on("click", e => setPin(e.latlng.lat, e.latlng.lng)); }
    else $("#map", root).outerHTML = `<div class="map-fallback">The map isn't available here. Describe the area below, with a nearby landmark.</div>`;
    $("#locate", root).onclick = () => {
      if (!navigator.geolocation) return toast("Location isn't available on this device.");
      toast("Finding your location…");
      navigator.geolocation.getCurrentPosition(p => setPin(p.coords.latitude, p.coords.longitude), () => toast("Couldn't get your location. Tap the map instead."), { enableHighAccuracy: true, timeout: 10000 });
    };
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { photo: () => !!draft.photo, loc: () => draft.lat !== null || !hasMap(), area: v => v.length > 1 })) return;
      busy(form.querySelector('[type="submit"]'), async () => {
        const photo_path = await uploadPhoto(draft.photo);
        await post("/me/reports", { photo_path, lat: draft.lat, lng: draft.lng, area: $("#area", root).value.trim(), note: $("#note", root).value.trim() });
        await loadMine().catch(() => {}); reqTab = "reports";
        done(root, "Thanks for reporting!", "We'll check this spot within 48 hours. You can follow it in My requests.", "#requests", "See my requests");
      });
    };
  };

  /* ----- request a pickup ----- */
  const WISHES = [{ id: "sell", label: `Sell it, I get ${CFG.giverShare}%` }, { id: "keep", label: "Make it for me to keep" }];
  R.pickup = (root) => {
    const draft = { photo: "" }, HINTS = { sell: `When a piece made from your items sells, ${CFG.giverShare}% of the sale is yours.`, keep: "We'll message you on WhatsApp about the design and any cost before we start." };
    const today = new Date(); const min = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
    root.innerHTML = `${pagebar("Request a pickup")}
    <form class="form" id="f" novalidate>
      <div class="notice" style="margin-bottom:16px">🚚 <b>Free pickup within ${CFG.freePickupKm} km</b> for 2 kg or more. Please rinse items and keep them dry. Every kg you give earns 1 stamp.</div>
      <div class="notice green" style="margin-bottom:16px">🎨 <b>We turn your old items into upcycled art.</b> Keep it, or let us sell it and get ${CFG.giverShare}% of the sale. Follow it any time in Profile → My art and earnings.</div>
      ${field("items", "What are you giving?", chipGroup("items", SEED.accepted, true), "Choose at least one")}
      <div class="hint" style="margin:-8px 0 16px">We can't take: ${SEED.notAccepted.map(esc).join(", ")}.</div>
      ${field("weight", "Roughly how much?", chipGroup("weight", SEED.weights, false), "Choose an amount")}
      ${field("wish", "What should we do with the art?", chipGroup("wish", WISHES, false), "Choose one", `<span id="wishhint">You can change your mind until it's finished. Just message us.</span>`)}
      ${photoField("photo", "Photo of your items", false)}
      ${field("name", "Your name", inp("name", S.user.name, "text", "Ilsa Imran", 'autocomplete="name"'), "Enter your name")}
      ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567", 'autocomplete="tel"'), "Enter a valid Pakistani mobile number")}
      ${field("address", "Pickup address", `<textarea class="input" id="address" placeholder="House 12, Street 4, Block 13, Gulshan-e-Iqbal">${esc(S.user.address)}</textarea>`, "Enter your address")}
      ${field("date", "Pickup day", inp("date", "", "date", "", `min="${min}"`), "Choose a day from tomorrow onwards")}
      ${field("slot", "Time", chipGroup("slot", SEED.timeSlots, false), "Choose a time")}
      <button class="btn orange" type="submit">${ui("check", 20)} Book my pickup</button>
    </form>`;
    const form = $("#f", root); liveClear(form); wireChips(root); wirePhoto(root, "photo", draft);
    $('[data-chips="wish"]', root).addEventListener("click", () => { const w = chipVals(root, "wish")[0]; if (w) $("#wishhint", root).textContent = HINTS[w]; });
    form.onsubmit = e => {
      e.preventDefault();
      const ok = validate(form, { items: () => chipVals(root, "items").length > 0, weight: () => chipVals(root, "weight").length > 0, wish: () => chipVals(root, "wish").length > 0, name: v => v.length > 1, phone: phoneOk, address: v => v.length > 5, date: v => v && v >= min, slot: () => chipVals(root, "slot").length > 0 });
      if (!ok) return;
      const p = { items: chipVals(root, "items"), weight: chipVals(root, "weight")[0], keep: chipVals(root, "wish")[0] === "keep", name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim(), address: $("#address", root).value.trim(), date: $("#date", root).value, slot: chipVals(root, "slot")[0] };
      busy(form.querySelector('[type="submit"]'), async () => {
        p.photo_path = draft.photo ? await uploadPhoto(draft.photo) : null;
        await post("/me/pickups", p);
        await saveProfile({ name: p.name, phone: p.phone, address: p.address });
        await loadMine().catch(() => {}); reqTab = "pickups";
        done(root, "Pickup booked!", `We'll confirm on WhatsApp before ${fmtDate(p.date)}. Keep your items rinsed and ready.`, "#requests", "Track my pickup");
      });
    };
  };

  /* ----- my requests ----- */
  let reqTab = "pickups";
  R.requests = (root) => {
    const tabs = [["pickups", "Pickups", S.pickups], ["reports", "Reports", S.reports.filter(r => !r.demo)], ["orders", "Orders", S.orders], ["events", "Events", S.bookings.concat(S.invites)]];
    const body = () => {
      if (reqTab === "pickups") return S.pickups.length ? S.pickups.slice().reverse().map(p => `<div class="card"><div class="row-between"><b>${esc(p.weight)} · ${p.items.length} type${p.items.length > 1 ? "s" : ""}</b>${pill(p.status)}</div>
        <div class="small muted mt8">${ui("calendar", 14)} ${fmtDate(p.date)} · ${esc(p.slot)}<br>${ui("pin", 14)} ${esc(p.address)}<br>🎨 ${p.keep ? "You're keeping the art" : `We sell the art, you get ${CFG.giverShare}%`}</div>
        ${p.status !== "Cancelled" ? timeline(PICKUP_FLOW, p.status) : ""}
        ${p.status === "Collected" ? `<div class="notice green mt12 small">Collected ${p.kg} kg · you earned ${stampsFor(p.kg)} stamp${stampsFor(p.kg) > 1 ? "s" : ""} ♻</div>` : ""}
        ${S.artworks.filter(a => a.pickupId === p.id).map(a => `<a class="notice mt12 small" style="display:block;color:inherit;text-decoration:none" href="#earnings">🎨 Artwork: <b>${esc(a.title)}</b> · ${esc(artStatus(a))} ›</a>`).join("")}
        ${["Requested", "Confirmed"].includes(p.status) ? `<button class="btn danger sm mt12" data-cancel="${p.id}">Cancel pickup</button>` : ""}</div>`).join("") : emptyState("pickup", "No pickups yet", "Book a free pickup and we'll collect from your door.", "#pickup", "Request a pickup");
      if (reqTab === "reports") { const list = S.reports.filter(r => !r.demo); return list.length ? list.slice().reverse().map(r => `<div class="card"><div style="display:flex;gap:12px">${r.photo ? `<img class="thumb" src="${esc(r.photo)}" alt="">` : `<div class="thumb"></div>`}<div style="flex:1;min-width:0"><div class="row-between"><b>${esc(r.area)}</b>${pill(r.status)}</div><div class="small muted mt8">${ago(r.created)}${r.note ? " · " + esc(r.note) : ""}</div></div></div>${r.status === "Passed to city" ? `<div class="notice small mt12">This spot was too big for us, so we passed it to the city's waste board.</div>` : timeline(REPORT_FLOW, r.status)}</div>`).join("") : emptyState("report", "No reports yet", "Spotted a littered area? Send us a photo.", "#report", "Report a spot"); }
      if (reqTab === "orders") return S.orders.length ? S.orders.slice().reverse().map(o => `<div class="card"><div class="row-between"><b>Order #${o.id.slice(-5).toUpperCase()}</b>${pill(o.status)}</div><div class="small muted mt8">${o.items.map(i => `${i.qty} × ${esc(i.name)}`).join(", ")}</div><div class="row-between mt8"><span class="small muted">${fmtDate(o.created)} · ${esc(o.pay)}</span><b class="price">${pkr(o.total)}</b></div>${timeline(ORDER_FLOW, o.status)}</div>`).join("") : emptyState("shop", "No orders yet", "Browse upcycled gifts made in Karachi.", "#shop", "Go to the shop");
      const evs = S.bookings.concat(S.invites);
      return evs.length ? evs.slice().reverse().map(b => b.school ? `<div class="card"><div class="row-between"><b>Invite: ${esc(b.school)}</b>${pill(b.status)}</div><div class="small muted mt8">${b.students} students · preferred ${fmtDate(b.date)}</div></div>` : `<div class="card"><div class="row-between"><b>${esc(b.title)}</b>${pill(b.status)}</div><div class="small muted mt8">${b.seats} seat${b.seats > 1 ? "s" : ""} · ${fmtDate(b.date)} · ${esc(b.place)}${b.amount ? `<br>Paid ${pkr(b.amount)} by ${esc(b.method || "")} · TID ${esc(b.txn || "")}` : ""}</div>${b.status === "Payment pending" ? `<div class="notice small mt12">We're checking your payment. Your seat is held.</div>` : b.status === "Rejected" ? `<div class="notice small mt12" style="background:#FBEAEA">Payment not accepted: ${esc(b.note)} Message us on WhatsApp if you think this is a mistake.</div>` : ""}</div>`).join("") : emptyState("learn", "No bookings yet", "Join a workshop or invite us to your school.", "#events", "See events");
    };
    root.innerHTML = `<header class="pagebar"><h1 style="padding-left:6px">My requests</h1></header>
      <div class="seg" role="tablist">${tabs.map(([k, t, l]) => `<button role="tab" data-t="${k}" class="${reqTab === k ? "on" : ""}">${t}${l.length ? ` (${l.length})` : ""}</button>`).join("")}</div>
      <div class="section" id="body">${body()}</div>`;
    $$(".seg button", root).forEach(b => b.onclick = () => { reqTab = b.dataset.t; R.requests(root); });
    root.onclick = e => { const c = e.target.closest("[data-cancel]"); if (!c) return; const p = S.pickups.find(x => x.id === c.dataset.cancel); if (p) confirmTap(c, "Tap again to cancel", () => busy(c, async () => { await post(`/me/pickups/${p.id}/cancel`); await loadMine(); toast("Pickup cancelled"); R.requests(root); tabbar("requests"); })); };
  };
  const todayStr = () => { const t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const stampsFor = kg => Math.max(1, Math.floor(kg || 0));
  function emptyState(k, t, s, href, cta) { return `<div class="empty"><div class="ibox">${icon(k, 36, EM, TG)}</div><b>${t}</b><p>${s}</p><a class="btn primary mt16" href="${href}">${cta}</a></div>`; }

  /* ----- shop ----- */
  let shopCat = "All";
  R.shop = (root) => {
    const cats = ["All", ...new Set(S.products.map(p => p.cat))];
    const list = S.products.filter(p => shopCat === "All" || p.cat === shopCat);
    root.innerHTML = `<header class="pagebar"><h1 style="padding-left:6px">Shop</h1>${cartBtn()}</header>
      <div class="filters">${cats.map(c => `<button class="chip ${c === shopCat ? "on" : ""}" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      <div class="pgrid">${list.map(prodCard).join("")}</div>
      <div class="section"><div class="notice small">Every piece is handmade from pre-loved materials, so colours vary a little. Delivery across Karachi, cash on delivery available.</div></div>`;
    $$(".filters .chip", root).forEach(b => b.onclick = () => { shopCat = b.dataset.c; R.shop(root); });
  };
  const prodArt = (p, size = 70) => `<div class="pimg" style="background:${p.color}">${icon(p.icon, size, "#fff", TG)}${p.stock < 1 ? '<span class="tag">Sold out</span>' : p.custom ? '<span class="tag">Customisable</span>' : ""}</div>`;
  const prodCard = p => `<a class="pcard" href="#product-${p.id}" style="text-decoration:none;color:inherit">${prodArt(p)}<div class="pbody"><b>${esc(p.name)}</b><span class="price">${pkr(p.price)}</span></div></a>`;

  R.product = (root, id) => {
    const p = S.products.find(x => x.id === id); if (!p) return go("#shop");
    let qty = 1;
    root.innerHTML = `${pagebar(p.cat, "#shop", cartBtn())}
      <div style="padding:0 0 0">${prodArt(p, 130)}</div>
      <div class="form"><h2 style="font-size:24px">${esc(p.name)}</h2><div class="price" style="font-size:20px;margin:4px 0 12px">${pkr(p.price)}</div>
      <p class="muted" style="line-height:1.55">${esc(p.desc)}</p>
      ${p.custom ? `<div class="field mt16"><label for="custom">Personalise it (optional)</label>${inp("custom", "", "text", "Name, initials or colours")}</div>` : ""}
      <div class="row-between mt16"><span class="label" style="margin:0">Quantity</span><div class="qty"><button type="button" id="m" aria-label="Less">−</button><span id="q">1</span><button type="button" id="p" aria-label="More">+</button></div></div>
      <button class="btn orange mt24" id="add" ${p.stock < 1 ? "disabled" : ""}>${ui("cart", 20)} ${p.stock < 1 ? "Sold out" : "Add to cart"}</button></div>`;
    $("#m", root).onclick = () => { qty = Math.max(1, qty - 1); $("#q", root).textContent = qty; };
    $("#p", root).onclick = () => { qty = Math.min(p.stock, qty + 1); $("#q", root).textContent = qty; };
    $("#add", root).onclick = () => {
      const custom = p.custom ? $("#custom", root).value.trim() : "";
      const ex = S.cart.find(c => c.id === p.id && c.custom === custom && !c.reward);
      if (ex) ex.qty += qty; else S.cart.push({ id: p.id, name: p.name, price: p.price, qty, custom });
      save(); toast(`Added ${qty} × ${p.name}`); R.product(root, id);
    };
  };

  R.cart = (root) => {
    const sub = S.cart.reduce((a, c) => a + c.price * c.qty, 0);
    const canStamp = stampsLeft() >= 1 && sub > 0;
    const useStamp = canStamp && S.cartUseStamp;
    const disc = useStamp ? Math.round(sub * .1) : 0;
    const delivery = sub > 0 && sub - disc < 2000 ? 150 : 0;
    const total = sub - disc + delivery;
    if (!S.cart.length) { root.innerHTML = `${pagebar("Your cart", "#shop")}${emptyState("shop", "Your cart is empty", "Find something made from pre-loved materials.", "#shop", "Browse the shop")}`; return; }
    root.innerHTML = `${pagebar("Your cart", "#shop")}
      <div class="section">${S.cart.map((c, i) => { const p = S.products.find(x => x.id === c.id) || { color: "#eee", icon: "gift" }; return `<div class="listitem" style="cursor:default"><div class="ibox" style="background:${p.color}">${icon(p.icon, 26, "#fff", TG)}</div><div class="grow"><b>${esc(c.name)}${c.reward ? " 🎁" : ""}</b><small>${c.custom ? "“" + esc(c.custom) + "” · " : ""}${c.reward ? "Free reward" : pkr(c.price)}</small></div><div class="qty" style="transform:scale(.85)"><button data-dec="${i}" aria-label="Less">−</button><span>${c.qty}</span><button data-inc="${i}" aria-label="More" ${c.reward ? "disabled" : ""}>+</button></div></div>`; }).join("")}</div>
      ${canStamp ? `<div class="section"><label class="card row-between" style="cursor:pointer"><span><b>Use 1 stamp for 10% off</b><br><span class="small muted">You have ${stampsLeft()} stamp${stampsLeft() > 1 ? "s" : ""}</span></span><input type="checkbox" id="usestamp" ${useStamp ? "checked" : ""} style="width:22px;height:22px;accent-color:${EM}"></label></div>` : ""}
      <div class="section"><div class="card">
        <div class="sumrow"><span>Subtotal</span><span>${pkr(sub)}</span></div>
        ${disc ? `<div class="sumrow" style="color:${EM}"><span>Stamp discount</span><span>− ${pkr(disc)}</span></div>` : ""}
        <div class="sumrow"><span>Delivery</span><span>${delivery ? pkr(delivery) : "Free"}</span></div>
        <div class="sumrow total"><span>Total</span><span>${pkr(total)}</span></div>
        ${delivery ? `<div class="hint">Free delivery on orders over PKR 2,000</div>` : ""}</div></div>
      <form class="form" id="f" novalidate>
        <div class="section-title" style="margin-top:8px">Delivery details</div>
        ${field("name", "Name", inp("name", S.user.name, "text", "Ilsa Imran"), "Enter your name")}
        ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567"), "Enter a valid Pakistani mobile number")}
        ${field("address", "Address", `<textarea class="input" id="address" placeholder="House, street, area">${esc(S.user.address)}</textarea>`, "Enter your address")}
        ${field("pay", "Payment", chipGroup("pay", ["Cash on delivery", "JazzCash", "Easypaisa"], false, ["Cash on delivery"]), "Choose a payment method")}
        <button class="btn orange" type="submit">Place order · ${pkr(total)}</button>
      </form>`;
    wireChips(root); const form = $("#f", root); liveClear(form);
    root.onclick = e => {
      const d = e.target.closest("[data-dec]"), u = e.target.closest("[data-inc]");
      if (d) { const c = S.cart[+d.dataset.dec]; c.qty--; if (c.qty < 1) S.cart.splice(+d.dataset.dec, 1); save(); R.cart(root); }
      if (u) { S.cart[+u.dataset.inc].qty++; save(); R.cart(root); }
    };
    const us = $("#usestamp", root); if (us) us.onchange = () => { S.cartUseStamp = us.checked; save(); R.cart(root); };
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { name: v => v.length > 1, phone: phoneOk, address: v => v.length > 5, pay: () => chipVals(root, "pay").length > 0 })) return;
      busy(form.querySelector('[type="submit"]'), async () => {
        // The server checks stock and stamps and works out the real prices and total.
        const o = mapOrder(await post("/me/orders", {
          items: S.cart.map(c => ({ id: c.id, qty: c.qty, custom: c.custom || "", reward: !!c.reward })),
          use_stamp: !!useStamp, name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim(),
          address: $("#address", root).value.trim(), pay: chipVals(root, "pay")[0]
        }));
        S.cart = []; S.cartUseStamp = false; save();
        await Promise.all([loadMine(), loadCatalog()]).catch(() => {});
        const msg = `Assalam o Alaikum Re-Plxst! I'd like to order:\n${o.items.map(i => `• ${i.qty} × ${i.name}${i.custom ? ` (“${i.custom}”)` : ""}`).join("\n")}\nTotal: ${pkr(o.total)} (${o.pay})\nName: ${o.name}\nPhone: ${o.phone}\nAddress: ${o.address}\nOrder #${o.id.slice(-5).toUpperCase()}`;
        reqTab = "orders";
        done(root, "Order placed!", `Order #${o.id.slice(-5).toUpperCase()} · ${pkr(o.total)}. Send it to us on WhatsApp so we can confirm delivery.`, "#requests", "See my orders",
          `<a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(msg)}">${ui("whatsapp", 20)} Send on WhatsApp</a>`);
      });
    };
  };

  /* ----- events & workshops ----- */
  function eventCard(e, withBtn = true) {
    const d = fmtShort(e.date), left = e.seats ? e.seats - e.booked : null;
    return `<div class="card ecard"><div class="edate" style="background:${e.type === "Workshop" ? EM : TG}"><b>${d.day}</b><small>${d.mon}</small></div>
      <div style="flex:1;min-width:0"><span class="pill ${e.type === "Workshop" ? "green" : "orange"}">${esc(e.type)}</span><b style="display:block;margin-top:6px;font-size:16px">${esc(e.title)}</b>
      <div class="small muted mt8">${ui("pin", 14)} ${esc(e.place)}<br>${esc(e.time)} · ${e.price ? pkr(e.price) : "Free entry"}${left !== null ? ` · ${left > 0 ? left + " seats left" : "Full"}` : ""}</div>
      ${withBtn ? `<a class="btn ${e.seats ? "primary" : "ghost"} sm mt12" href="#event-${e.id}">${e.seats ? "Book a seat" : "Details"}</a>` : ""}</div></div>`;
  }
  R.events = (root) => {
    const up = S.events.filter(e => e.date >= todayStr()).sort((a, b) => a.date.localeCompare(b.date));
    root.innerHTML = `${pagebar("Workshops and events")}
      <div class="section"><div class="notice green">Learn how to recollect and reimagine at our workshops, or visit our stalls at schools and exhibitions like Dachi.</div></div>
      <div class="section">${up.map(e => eventCard(e)).join("")}</div>
      <div class="section"><div class="card" style="background:var(--tg-50);border:none"><div style="display:flex;gap:12px;align-items:center">${ibox("learn", TG, 52, 30)}<div><b style="font-size:17px">Invite us to your school</b><div class="small muted">We bring a 2-hour hands-on workshop to your students.</div></div></div><a class="btn orange mt12" href="#invite">Invite Re-Plxst</a></div></div>
      <div class="section"><a class="listitem" href="#join" style="text-decoration:none;color:inherit">${ibox("team", EM)}<div class="grow"><b>Help run a stall</b><small>Volunteer at workshops and events</small></div>›</a></div>`;
  };
  /* ----- payment proof for paid workshops ----- */
  const PAY_METHODS = ["JazzCash", "Easypaisa", "Bank transfer"];
  function payDetails() {
    const P = CFG.payments || {}, rows = [];
    if (P.jazzcash && P.jazzcash.number) rows.push(`<div><b>JazzCash:</b> ${esc(P.jazzcash.number)}${P.jazzcash.name ? " · " + esc(P.jazzcash.name) : ""}</div>`);
    if (P.easypaisa && P.easypaisa.number) rows.push(`<div><b>Easypaisa:</b> ${esc(P.easypaisa.number)}${P.easypaisa.name ? " · " + esc(P.easypaisa.name) : ""}</div>`);
    if (P.bank && P.bank.iban) rows.push(`<div><b>Bank:</b> ${esc(P.bank.bank || "")} · ${esc(P.bank.title || "")}<br>IBAN ${esc(P.bank.iban)}</div>`);
    return rows.join("") || "<div>Ask us on WhatsApp for our payment details.</div>";
  }
  async function sha256Hex(file) {
    const buf = await file.arrayBuffer();
    const h = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  let ocrLoading = null;
  function loadOcr() {
    if (window.Tesseract) return Promise.resolve();
    if (!ocrLoading) ocrLoading = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      s.onload = res; s.onerror = () => { ocrLoading = null; rej(new Error("Couldn't check your screenshot. Check your internet and try again.")); };
      document.head.appendChild(s);
    });
    return ocrLoading;
  }
  // Reads the text in the screenshot. It must look like a payment receipt and show the same transaction ID and amount.
  async function checkReceipt(file, txn, amount) {
    await loadOcr();
    const worker = await window.Tesseract.createWorker("eng");
    let text = "";
    try { text = (await worker.recognize(file)).data.text || ""; } finally { worker.terminate(); }
    const low = text.toLowerCase();
    // Letters that OCR often mixes up with numbers are treated the same.
    const norm = s => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL|]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
    const looksLikeReceipt = /jazz\s*cash|easy\s*paisa|transaction|trx|\btid\b|transfer|sent|paid|success|payment|receipt|raast|iban|amount|rs\.?|pkr/.test(low);
    const hasTxn = norm(text).includes(norm(txn));
    const digits = text.replace(/[,\s]/g, "");
    const hasAmount = new RegExp("(^|\\D)" + amount + "(\\.00?)?(\\D|$)").test(digits);
    return { ok: looksLikeReceipt && hasTxn && hasAmount, looksLikeReceipt, hasTxn, hasAmount };
  }

  R.event = (root, id) => {
    const e = S.events.find(x => x.id === id); if (!e) return go("#events");
    const left = e.seats ? e.seats - e.booked : 0;
    const paid = e.price > 0;
    const proof = { file: null, photo: "" };
    root.innerHTML = `${pagebar(e.type, "#events")}<div class="section">${eventCard(e, false)}<p class="muted mt16" style="line-height:1.55">${esc(e.desc)}</p></div>
      ${e.seats ? (left > 0 ? `<form class="form" id="f" novalidate>
        ${field("name", "Your name", inp("name", S.user.name, "text", "Your name"), "Enter your name")}
        ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567"), "Enter a valid Pakistani mobile number")}
        ${field("seats", "How many seats?", `<select class="input" id="seats">${Array.from({ length: Math.min(5, left) }, (_, i) => `<option>${i + 1}</option>`).join("")}</select>`, "")}
        ${paid ? `
        <div class="card paybox"><div class="section-title" style="margin:0 0 6px">1. Pay first</div>
          <div>Send <b class="price" id="amt">${pkr(e.price)}</b> to:</div><div class="small mt8" style="line-height:1.6">${payDetails()}</div></div>
        <div class="section-title mt16">2. Show us your payment</div>
        ${field("method", "How did you pay?", chipGroup("method", PAY_METHODS, false), "Choose how you paid")}
        ${field("txn", "Transaction ID (TID)", inp("txn", "", "text", "e.g. 01234567891", 'autocomplete="off" autocapitalize="characters"'), "Enter the transaction ID from your receipt", "It's on your payment receipt or SMS.")}
        ${field("proof", "Screenshot of your payment receipt", `<label class="photo-drop" id="proof-drop"><input type="file" id="proof" accept="image/*"><div id="proof-prev">${icon("report", 40, EM, TG)}<div style="font-weight:700;margin-top:8px">Tap to upload the receipt screenshot</div><div class="hint">It must show the transaction ID and amount</div></div></label>`, "Upload the screenshot of your payment receipt")}
        <div class="notice small" style="margin-bottom:16px">🔒 We check every payment before confirming your seat. Other pictures, or a receipt already used, won't be accepted.</div>` : ""}
        <button class="btn primary" type="submit">${paid ? "Submit booking" : "Book · Free"}</button></form>` : `<div class="section"><div class="notice">This workshop is full. Follow us on Instagram for the next one.</div></div>`)
        : `<div class="section"><div class="notice">No booking needed, just drop by! Bring 1 kg of clean pre-loved items to collect a stamp.</div></div>`}`;
    const form = $("#f", root); if (!form) return; liveClear(form); wireChips(root);
    const seatsEl = $("#seats", root);
    if (paid) {
      seatsEl.onchange = () => { $("#amt", root).textContent = pkr(e.price * +seatsEl.value); };
      const pin = $("#proof", root);
      pin.addEventListener("change", async () => {
        const f = pin.files[0]; if (!f) return;
        if (!f.type.startsWith("image/")) { proof.file = null; return toast("Upload a picture (screenshot) of your receipt."); }
        if (f.size > 10 * 1024 * 1024) { proof.file = null; return toast("That picture is too big. Upload a normal screenshot."); }
        try { proof.photo = await compressImage(f, 1600, .85); proof.file = f; $("#proof-prev", root).innerHTML = `<img src="${proof.photo}" alt="Receipt"><div class="hint mt8">Tap to change</div>`; pin.closest(".field").classList.remove("invalid"); }
        catch (err) { proof.file = null; toast(err.message); }
      });
    }
    form.onsubmit = ev => {
      ev.preventDefault();
      const rules = { name: v => v.length > 1, phone: phoneOk };
      if (paid) Object.assign(rules, { method: () => chipVals(root, "method").length > 0, txn: v => /^[A-Za-z0-9]{6,30}$/.test(v.replace(/\s/g, "")), proof: () => !!proof.file });
      if (!validate(form, rules)) return;
      const seats = +seatsEl.value, amount = e.price * seats;
      const args = { event_id: e.id, seats, name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim() };
      const btn = form.querySelector('[type="submit"]');
      busy(btn, async () => {
        if (paid) {
          const txn = $("#txn", root).value.replace(/\s/g, "").toUpperCase();
          btn.textContent = "Checking your screenshot…";
          const r = await checkReceipt(proof.file, txn, amount);
          if (!r.ok) {
            const why = !r.looksLikeReceipt ? "This doesn't look like a payment receipt." : !r.hasTxn ? `We couldn't find transaction ID ${txn} in this screenshot.` : `We couldn't find the amount ${pkr(amount)} in this screenshot.`;
            $('[data-f="proof"]', root).classList.add("invalid");
            throw new Error(why + " Please upload a clear, full screenshot of your receipt.");
          }
          btn.textContent = "Uploading…";
          Object.assign(args, { method: chipVals(root, "method")[0], txn, proof_hash: await sha256Hex(proof.file), proof_path: await uploadPhoto(proof.photo) });
        }
        const b = await post("/me/bookings", args);
        await Promise.all([loadMine(), loadCatalog()]).catch(() => {}); reqTab = "events";
        if (b.status === "Payment pending") done(root, "Booking received!", `We're checking your payment of ${pkr(amount)}. Your ${seats} seat${seats > 1 ? "s are" : " is"} held and we'll confirm on WhatsApp soon.`, "#requests", "See my bookings");
        else done(root, "You're booked!", `${seats} seat${seats > 1 ? "s" : ""} for ${e.title} on ${fmtDate(e.date)}. We'll send a reminder on WhatsApp.`, "#requests", "See my bookings");
      });
    };
  };
  R.invite = (root) => {
    const min = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    root.innerHTML = `${pagebar("Invite us to your school", "#events")}
    <form class="form" id="f" novalidate>
      <div class="notice" style="margin-bottom:16px">A 2-hour \"Recollect · Reimagine · Recreate\" workshop. Students learn to sort and clean pre-loved items and make a keychain to take home. PKR 500 per student, materials included.</div>
      ${field("school", "School or university", inp("school", "", "text", "Bahria College, Karsaz"), "Enter the school name")}
      ${field("contact", "Your name and role", inp("contact", S.user.name, "text", "Ms. Sana, Science teacher"), "Enter your name")}
      ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567"), "Enter a valid Pakistani mobile number")}
      ${field("students", "How many students?", inp("students", "", "number", "30", 'min="5" max="200"'), "Enter between 5 and 200")}
      ${field("date", "Preferred date", inp("date", "", "date", "", `min="${min}"`), "Choose a date at least a week away")}
      <button class="btn orange" type="submit">Send invitation</button></form>`;
    const form = $("#f", root); liveClear(form);
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { school: v => v.length > 2, contact: v => v.length > 1, phone: phoneOk, students: v => +v >= 5 && +v <= 200, date: v => v && v >= min })) return;
      const inv = { school: $("#school", root).value.trim(), contact: $("#contact", root).value.trim(), phone: $("#phone", root).value.trim(), students: +$("#students", root).value, date: $("#date", root).value };
      busy(form.querySelector('[type="submit"]'), async () => {
        await post("/me/invites", inv);
        await loadMine().catch(() => {}); reqTab = "events";
        done(root, "Invitation sent!", "Thank you! We'll call you within 2 working days to plan the workshop.", "#requests", "See my requests");
      });
    };
  };

  /* ----- join the team ----- */
  R.join = (root) => {
    const roles = ["Collection helper", "Workshop volunteer", "Stall volunteer", "Student ambassador", "Social media helper"];
    root.innerHTML = `${pagebar("Join the team")}
    <form class="form" id="f" novalidate>
      <div class="card" style="background:var(--em);color:#fff;border:none;margin-bottom:18px"><b style="font-size:18px">Re-Plxst is better together 💚</b><p class="small" style="margin-top:6px;line-height:1.5">Help us collect, run workshops and stalls, and spread the word. Volunteers get a certificate and a free piece every month.</p></div>
      ${field("roles", "How would you like to help?", chipGroup("roles", roles, true), "Choose at least one")}
      ${field("name", "Your name", inp("name", S.user.name, "text", "Ilsa Imran"), "Enter your name")}
      ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567"), "Enter a valid Pakistani mobile number")}
      ${field("area", "Area", inp("area", S.user.area, "text", "Gulshan-e-Iqbal"), "Enter your area")}
      ${field("days", "When are you free?", chipGroup("days", ["Weekdays", "Saturdays", "Sundays", "Evenings"], true), "Choose at least one")}
      ${field("why", "Tell us a little about you (optional)", `<textarea class="input" id="why" placeholder="I'm a student at Bahria and love crafts"></textarea>`, "")}
      <button class="btn primary" type="submit">Send my application</button></form>`;
    const form = $("#f", root); liveClear(form); wireChips(root);
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { roles: () => chipVals(root, "roles").length > 0, name: v => v.length > 1, phone: phoneOk, area: v => v.length > 1, days: () => chipVals(root, "days").length > 0 })) return;
      const v = { roles: chipVals(root, "roles"), days: chipVals(root, "days"), name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim(), area: $("#area", root).value.trim(), why: $("#why", root).value.trim() };
      busy(form.querySelector('[type="submit"]'), async () => {
        await post("/me/volunteers", v);
        await saveProfile({ name: v.name, phone: v.phone, area: v.area });
        await loadMine().catch(() => {});
        done(root, "Welcome aboard!", "Thanks for wanting to help. We'll message you on WhatsApp about the next collection or event.", "#home", "Back to home");
      });
    };
  };

  /* ----- profile & points ----- */
  R.profile = (root) => {
    const n = CFG.stampsForReward, left = stampsLeft();
    const collected = S.pickups.filter(p => p.status === "Collected").reduce((a, p) => a + (p.kg || 0), 0);
    root.innerHTML = `<header class="pagebar"><h1 style="padding-left:6px">Profile</h1><a class="iconbtn" href="#admin" aria-label="Admin">${ui("lock", 20)}</a></header>
      <div class="section" style="display:flex;align-items:center;gap:14px"><span class="avatar" style="width:64px;height:64px;font-size:22px">${esc(initials(S.user.name))}</span><div><b style="font-size:20px">${esc(S.user.name || "Welcome!")}</b><div class="small muted">${esc(S.user.phone || "Add your details below")}</div></div></div>
      <div class="section"><div class="stats"><div class="stat"><b>${collected} kg</b><small>given a new life</small></div><div class="stat tg"><b>${left}</b><small>stamps to use</small></div><div class="stat tg"><b>${S.reports.filter(r => !r.demo).length}</b><small>spots reported</small></div><div class="stat"><b>${S.orders.length}</b><small>orders</small></div></div></div>
      <div class="stampcard"><div class="row"><b>Your stamps</b><span>${Math.min(left, n)} / ${n}</span></div>
        <div class="stamps">${Array.from({ length: n }, (_, i) => `<span class="stamp ${i < left ? "on" : ""}">${i < left ? "♻" : i === n - 1 ? "🎁" : ""}</span>`).join("")}</div>
        <p>1 kg of pre-loved items = 1 stamp. Use 1 stamp for 10% off, or ${n} for a free keychain.</p>
        <button class="btn white" id="claim" ${left < n ? "disabled" : ""}>${icon("gift", 20, EM, TG)} ${left < n ? `${n - left} more for a free keychain` : "Claim my free keychain"}</button></div>
      <form class="form" id="f" novalidate><div class="section-title mt8">Your details</div>
        ${field("name", "Name", inp("name", S.user.name, "text", "Ilsa Imran"), "Enter your name")}
        ${field("phone", "Phone (WhatsApp)", inp("phone", S.user.phone, "tel", "0300 1234567"), "Enter a valid Pakistani mobile number")}
        ${field("area", "Area", inp("area", S.user.area, "text", "Gulshan-e-Iqbal"), "")}
        ${field("address", "Default address", `<textarea class="input" id="address" placeholder="House, street, area">${esc(S.user.address)}</textarea>`, "")}
        <button class="btn primary" type="submit">Save details</button></form>
      <div class="section"><a class="listitem" href="#earnings" style="text-decoration:none;color:inherit">${ibox("art", TG)}<div class="grow"><b>My art and earnings</b><small>Made from your items: yours to keep, or ${CFG.giverShare}% of the sale</small></div>›</a><a class="listitem" href="#events" style="text-decoration:none;color:inherit">${ibox("learn", EM)}<div class="grow"><b>Workshops and events</b><small>Learn and join our stalls</small></div>›</a><a class="listitem" href="#join" style="text-decoration:none;color:inherit">${ibox("team", TG)}<div class="grow"><b>Join the team</b><small>Volunteer with Re-Plxst</small></div>›</a></div>
      <div class="section"><div class="card"><div class="small muted">Logged in as</div><b>${esc(S.email)}</b><p class="hint">Your pickups, orders and stamps are saved to your account, so you can log in on any phone.</p>
        <div class="btnrow mt12"><a class="btn outline sm" href="#newpassword">Change password</a><button class="btn outline sm" id="logout">Log out</button></div></div></div>`;
    $("#logout", root).onclick = e => confirmTap(e.currentTarget, "Tap again to log out", () => busy(e.currentTarget, logOut));
    const form = $("#f", root); liveClear(form);
    form.onsubmit = e => {
      e.preventDefault(); if (!validate(form, { name: v => v.length > 1, phone: phoneOk })) return;
      const fields = { name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim(), area: $("#area", root).value.trim(), address: $("#address", root).value.trim() };
      busy(form.querySelector('[type="submit"]'), async () => { await api("/me", { method: "PATCH", body: fields }); Object.assign(S.user, fields); toast("Details saved"); R.profile(root); });
    };
    $("#claim", root).onclick = () => { if (stampsLeft() < n) return; S.cart.push({ id: "p1", name: "Free bottle-cap keychain", price: 0, qty: 1, custom: "", reward: true }); save(); toast("Free keychain added to your cart 🎁"); go("#cart"); };
  };

  /* ----- my earnings: what we made from this person's items, and their share ----- */
  const PAYOUT = ["JazzCash", "Easypaisa", "Bank transfer", "Cash"];
  const ART_FLOW = ["Being made", "For sale", "Sold", "Paid"], KEEP_FLOW = ["Being made", "Ready", "Handed over"];
  const artStatus = a => a.paidAt ? "Paid" : a.status;
  R.earnings = (root) => {
    const sum = l => l.reduce((t, a) => t + a.due, 0), sold = S.artworks.filter(a => a.status === "Sold");
    const P = S.payout, draft = P.method || "";
    const card = a => `<div class="card"><div class="row-between"><b>${esc(a.title)}</b>${pill(artStatus(a))}</div>
      <div class="small muted mt8">Made from ${esc(a.from)}${a.status === "For sale" && a.price ? ` · for sale at ${pkr(a.price)}` : ""}</div>${timeline(a.keep ? KEEP_FLOW : ART_FLOW, artStatus(a))}
      ${a.keep ? `<div class="notice mt12 small">${a.status === "Handed over" ? "This one is yours. Enjoy it!" : a.status === "Ready" ? "It's ready! We'll message you on WhatsApp to get it to you." : "We're making this one for you to keep."}</div>` : ""}
      ${a.status === "Sold" ? `<div class="notice green mt12 small">Sold for ${pkr(a.sold)}. Your ${a.share}% is <b>${pkr(a.due)}</b>. ${a.paidAt ? `Paid by ${esc(a.paidBy)} on ${fmtDate(a.paidAt)}${a.ref ? ` · TID ${esc(a.ref)}` : ""}.` : "We'll message you on WhatsApp to pay you."}</div>` : ""}</div>`;
    root.innerHTML = `${pagebar("My art and earnings", "#profile")}
      <div class="section"><div class="stats"><div class="stat tg"><b>${pkr(sum(sold.filter(a => !a.paidAt)))}</b><small>on its way to you</small></div><div class="stat"><b>${pkr(sum(sold.filter(a => a.paidAt)))}</b><small>paid to you</small></div></div></div>
      <div class="section"><div class="section-title">Made from your items</div>${S.artworks.length ? S.artworks.slice().reverse().map(card).join("") : emptyState("art", "No artworks yet", `Give us something you'd throw away. If we make art from it, you can follow it here, and keep it or get ${CFG.giverShare}% when it sells.`, "#pickup", "Request a pickup")}</div>
      <form class="form" id="f" novalidate><div class="section-title mt8">How should we pay you?</div>
        ${field("pmethod", "Payment method", chipGroup("pmethod", PAYOUT, false, draft ? [draft] : []), "Choose one")}
        <div id="acct">${field("pnumber", "Account number", inp("pnumber", P.number, "text", "0300 1234567", 'autocomplete="off" maxlength="40"'), "Enter the account number", "Your JazzCash or Easypaisa number, or your bank IBAN.")}
        ${field("pname", "Name on the account", inp("pname", P.name, "text", "", 'autocomplete="off" maxlength="100"'), "Enter the name on the account")}</div>
        <button class="btn primary" type="submit">Save payment details</button><p class="hint mt8">Only you and the Re-Plxst team can see this.</p></form>`;
    const form = $("#f", root); liveClear(form); wireChips(root);
    const method = () => chipVals(root, "pmethod")[0] || "", sync = () => { $("#acct", root).hidden = method() === "Cash"; };
    $('[data-chips="pmethod"]', root).addEventListener("click", sync); sync();
    form.onsubmit = e => {
      e.preventDefault(); const cash = method() === "Cash";
      if (!validate(form, { pmethod: () => !!method(), pnumber: v => cash || (method() === "Bank transfer" ? v.replace(/\s/g, "").length >= 8 : phoneOk(v)), pname: v => cash || v.length > 1 })) return;
      const p = { method: method(), number: cash ? "" : $("#pnumber", root).value.trim(), name: cash ? "" : $("#pname", root).value.trim() };
      busy(form.querySelector('[type="submit"]'), async () => { await api("/me", { method: "PATCH", body: { payout_method: p.method, payout_number: p.number, payout_name: p.name } }); S.payout = p; toast("Payment details saved"); });
    };
  };

  /* ----- success screen ----- */
  function done(root, title, text, href, cta, extra = "") {
    root.innerHTML = `<div class="success"><div class="ibox">${ui("check", 48, EM, 2.5)}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>${extra ? extra + '<div class="mt12"></div>' : ""}<a class="btn ${extra ? "outline" : "primary"}" href="${href}">${cta}</a><a class="btn outline mt12" href="#home">Back to home</a></div>`;
    window.scrollTo(0, 0); tabbar("");
  }

  /* ================= ADMIN ================= */
  let adTab = "overview";
  let artFor = ""; // pickup chosen with "Record an artwork" in the Pickups tab
  const adminHead = (title, lock) => `<div class="admin-head"><a class="iconbtn" href="#profile" aria-label="Back">${ui("back")}</a><h1>${title}</h1>${lock ? `<button class="iconbtn" id="lock" aria-label="Sign out">${ui("lock", 20)}</button>` : ""}</div>`;

  R.admin = async (root) => {
    if (!A.on) {
      root.innerHTML = `${adminHead("Admin")}
        <form class="form" id="f" novalidate style="padding-top:32px"><div class="empty" style="padding-top:0"><div class="ibox">${ui("lock", 34, EM)}</div><b>Team only</b><p>Sign in with your admin email and password.</p></div>
        ${field("email", "Email", inp("email", "", "email", "you@example.com", 'autocomplete="username"'), "Enter your email")}
        ${field("password", "Password", inp("password", "", "password", "", 'autocomplete="current-password"'), "Enter your password")}
        <button class="btn primary" type="submit">Sign in</button></form>`;
      const form = $("#f", root); liveClear(form);
      form.onsubmit = e => {
        e.preventDefault();
        if (!validate(form, { email: v => /^\S+@\S+\.\S+$/.test(v), password: v => v.length > 0 })) return;
        busy(form.querySelector('[type="submit"]'), async () => {
          const r = await post("/auth/admin-login", { email: $("#email", root).value.trim(), password: $("#password", root).value });
          tok.set("admin", r.token); A.on = true;
          try { await loadAdmin(); } catch (err) { A.on = false; throw err; }
          adTab = "overview"; drawAdmin(root);
        });
      };
      return;
    }
    root.innerHTML = `${adminHead("Re-Plxst admin")}<div class="empty">Loading…</div>`;
    try { await loadAdmin(); }
    catch (e) {
      if (currentRoute() !== "admin") return;
      if (!A.on) return R.admin(root);
      root.innerHTML = `${adminHead("Re-Plxst admin")}<div class="empty"><b>Couldn't load</b><p>${esc(errMsg(e))}</p><button class="btn primary mt16" id="retry">Try again</button></div>`;
      $("#retry", root).onclick = () => R.admin(root);
      return;
    }
    if (currentRoute() === "admin") drawAdmin(root);
  };

  // Runs an admin change, then reloads everything and redraws.
  function adminDo(root, btn, fn, msg) {
    return busy(btn, async () => { await fn(); if (msg) toast(msg); await loadAdmin(); if (currentRoute() === "admin") drawAdmin(root); });
  }

  function drawAdmin(root) {
    const open = { reports: A.reports.filter(r => r.status === "Reported").length, pickups: A.pickups.filter(p => ["Requested", "Confirmed", "On the way"].includes(p.status)).length, orders: A.orders.filter(o => o.status !== "Delivered" && o.status !== "Cancelled").length, events: A.invites.filter(i => i.status === "Pending").length, team: A.team.filter(t => t.status === "Pending").length, payments: A.bookings.filter(b => b.status === "Payment pending").length, givers: A.artworks.filter(a => a.status === "Sold" && !a.paidAt).length };
    const tabs = [["overview", "Overview"], ["reports", "Reports"], ["pickups", "Pickups"], ["orders", "Orders"], ["givers", "Givers"], ["payments", "Payments"], ["events", "Events"], ["team", "Team"], ["products", "Products"], ["settings", "Settings"]];
    root.innerHTML = `${adminHead("Re-Plxst admin", true)}
      <div class="adtabs">${tabs.map(([k, t]) => `<button class="chip ${adTab === k ? "on" : ""}" data-t="${k}">${t}${open[k] ? ` <span class="badge" style="position:static">${open[k]}</span>` : ""}</button>`).join("")}</div>
      <div id="ad"></div>`;
    $$(".adtabs .chip", root).forEach(b => b.onclick = () => { adTab = b.dataset.t; drawAdmin(root); });
    const tabsEl = $(".adtabs", root), onTab = $(".chip.on", tabsEl); tabsEl.scrollLeft = onTab.offsetLeft - tabsEl.offsetLeft - 60; // keep the open tab in view
    $("#lock", root).onclick = async () => { tok.clear("admin"); A.on = false; toast("Signed out"); go("#profile"); };
    const ad = $("#ad", root);
    const sel = (id, flow, cur, extra = []) => `<select class="input" data-status="${id}" style="padding:9px 10px;font-size:14px;width:auto">${flow.concat(extra).map(s => `<option ${s === cur ? "selected" : ""}>${s}</option>`).join("")}</select>`;
    const setStatus = (table, msg) => $$("[data-status]", ad).forEach(s => s.onchange = () => adminDo(root, null, () => adm(`/admin/${table}/${s.dataset.status}/status`, { method: "PATCH", body: { status: s.value } }), msg));

    if (adTab === "settings") {
      const P = CFG.payments || {}, J = P.jazzcash || {}, E = P.easypaisa || {}, B = P.bank || {};
      const local = n => (String(n || "").startsWith("92") ? "0" + String(n).slice(2) : String(n || ""));
      const row = (id, label, val, ph, hint = "", extra = "") => field(id, label, inp(id, val, "text", ph, 'autocomplete="off" ' + extra), "", hint);
      ad.innerHTML = `<form class="form" id="sf" novalidate style="padding-top:8px">
        <div class="section-title">WhatsApp</div>
        ${field("swa", "WhatsApp number for orders and messages", inp("swa", local(CFG.whatsapp), "tel", "0300 1234567", 'autocomplete="off"'), "Enter a valid WhatsApp number", "Customers send their orders and questions here.")}
        <div class="section-title mt16">JazzCash</div>
        ${row("sjn", "JazzCash number", J.number || "", "0300 1234567", "Leave empty if you don't use JazzCash.")}
        ${row("sjname", "Account name", J.name || "", "Name on the JazzCash account")}
        <div class="section-title mt16">Easypaisa</div>
        ${row("sen", "Easypaisa number", E.number || "", "0300 1234567", "Leave empty if you don't use Easypaisa.")}
        ${row("sename", "Account name", E.name || "", "Name on the Easypaisa account")}
        <div class="section-title mt16">Bank account (optional)</div>
        ${row("sbank", "Bank", B.bank || "", "e.g. Meezan Bank")}
        ${row("stitle", "Account title", B.title || "", "e.g. Re-Plxst")}
        ${field("siban", "IBAN", inp("siban", B.iban || "", "text", "PK00XXXX0000000000000000", 'autocomplete="off" autocapitalize="characters"'), "Enter a valid IBAN (PK + 22 characters) or leave it empty")}
        <div class="notice small" style="margin-bottom:14px">Customers see these details when they book a paid workshop. Changes show in the app straight away.</div>
        <button class="btn primary" type="submit">Save settings</button></form>`;
      const sf = $("#sf", ad); liveClear(sf);
      sf.onsubmit = e => {
        e.preventDefault();
        const digits = v => v.replace(/\D/g, "");
        if (!validate(sf, { swa: v => /^(0|92)?3\d{9}$/.test(digits(v)) || /^\d{10,15}$/.test(digits(v)), siban: v => !v.trim() || /^PK\d{2}[A-Z0-9]{20}$/i.test(v.replace(/\s/g, "")) })) return;
        const v = id => $("#" + id, ad).value.trim();
        const body = { whatsapp: v("swa"), payments: { jazzcash: { number: v("sjn"), name: v("sjname") }, easypaisa: { number: v("sen"), name: v("sename") }, bank: { bank: v("sbank"), title: v("stitle"), iban: v("siban") } } };
        adminDo(root, sf.querySelector('[type="submit"]'), async () => {
          const saved = await adm("/admin/settings", { method: "PUT", body });
          CFG.whatsapp = saved.whatsapp; CFG.payments = saved.payments;
        }, "Settings saved");
      };
      return;
    }
    if (adTab === "overview") {
      const kg = A.pickups.filter(p => p.status === "Collected").reduce((a, p) => a + (p.kg || 0), 0);
      const rev = A.orders.filter(o => o.status !== "Cancelled").reduce((a, o) => a + o.total, 0);
      ad.innerHTML = `<div class="section"><div class="stats">
        <div class="stat"><b>${open.reports}</b><small>new reports</small></div><div class="stat tg"><b>${open.pickups}</b><small>open pickups</small></div>
        <div class="stat tg"><b>${open.orders}</b><small>orders to send</small></div><div class="stat"><b>${open.events + open.team}</b><small>invites and volunteers</small></div>
        <div class="stat"><b>${Math.round(kg * 10) / 10} kg</b><small>collected</small></div><div class="stat tg"><b>${pkr(rev)}</b><small>order value</small></div></div></div>
        <div class="section"><div class="section-title">All reported spots</div><div id="amap" class="map" style="height:300px"></div><div class="small muted mt8"><span style="color:${TG}">●</span> Reported &nbsp; <span style="color:${EM}">●</span> Verified or cleared &nbsp; <span style="color:#888">●</span> Passed to city</div></div>
        <div class="section"><div class="section-title">Help a customer who forgot their password</div><div class="card">
          <p class="small muted" style="margin-top:0">Check it's really them (e.g. their WhatsApp number matches their account), then make a temporary password and send it to them. They can change it in their profile.</p>
          <input class="input" id="rpemail" type="email" placeholder="Customer's email" autocomplete="off"><button class="btn outline sm mt12" id="rpgo">Make temporary password</button><div id="rpout" class="mt12"></div></div></div>`;
      $("#rpgo", ad).onclick = e => busy(e.currentTarget, async () => {
        const email = $("#rpemail", ad).value.trim(); if (!emailOk(email)) throw new Error("Enter the customer's email.");
        const r = await adm("/admin/reset-password", { method: "POST", body: { email } });
        $("#rpout", ad).innerHTML = `<div class="notice">Temporary password for <b>${esc(email)}</b>:<br><b style="font-size:18px;letter-spacing:.5px;user-select:all">${esc(r.password)}</b></div>`;
      });
      if (hasMap()) { const m = makeMap($("#amap", ad), CFG.karachi, 11); const pts = []; A.reports.filter(r => r.lat).forEach(r => { const c = r.status === "Reported" ? TG : r.status === "Passed to city" ? "#888" : EM; L.marker([r.lat, r.lng], { icon: pinIcon(c) }).addTo(m).bindPopup(`<b>${esc(r.area)}</b><br>${esc(r.status)}${r.note ? "<br>" + esc(r.note) : ""}`); pts.push([r.lat, r.lng]); }); if (pts.length > 1) m.fitBounds(pts, { padding: [30, 30] }); }
      else $("#amap", ad).outerHTML = `<div class="map-fallback">The map isn't available here. Use the Reports tab to see every spot.</div>`;
      return;
    }
    if (adTab === "givers") {
      const sold = A.artworks.filter(a => a.status === "Sold"), toPay = sold.filter(a => !a.paidAt), paid = sold.filter(a => a.paidAt).reverse();
      const given = A.artworks.filter(a => a.status === "Handed over").reverse(), working = A.artworks.filter(a => !["Sold", "Handed over"].includes(a.status)).reverse(), sum = l => l.reduce((t, a) => t + a.due, 0);
      const got = A.pickups.filter(p => p.status === "Collected").reverse(), used = new Set(A.artworks.map(a => a.pickupId));
      const waiting = got.filter(p => !used.has(p.id)).length;
      const who = a => `<dt>Given by</dt><dd><b>${esc(a.giver)}</b> · <a href="tel:${esc(a.phone)}">${esc(a.phone)}</a></dd><dt>Made from</dt><dd>${esc(a.from)}</dd>`;
      const wa = (a, text) => `<a class="btn outline sm" target="_blank" rel="noopener" href="https://wa.me/${waNum(a.phone)}?text=${encodeURIComponent(text)}">${ui("whatsapp", 16)} Tell ${esc(a.giver.split(" ")[0])}</a>`;
      const hi = a => `Assalam o Alaikum ${a.giver.split(" ")[0]}! This is Re-Plxst.`;
      const payCard = a => `<div class="card"><div class="row-between"><b>${esc(a.title)}</b>${pill("To pay")}</div>
        <dl class="kv">${who(a)}<dt>Sold for</dt><dd>${pkr(a.sold)} · ${fmtDate(a.soldAt)}${a.orderId ? ` · order #${a.orderId.slice(-5).toUpperCase()}` : ""}</dd><dt>Their ${a.share}%</dt><dd><b class="price">${pkr(a.due)}</b></dd><dt>Pay to</dt><dd>${a.payTo.method ? `${esc(a.payTo.method)}${a.payTo.number ? ` · <b style="user-select:all">${esc(a.payTo.number)}</b>` : ""}${a.payTo.name ? ` · ${esc(a.payTo.name)}` : ""}` : "Not added yet. Ask them on WhatsApp."}</dd></dl>
        <div class="mt12">${chipGroup("pm-" + a.id, PAYOUT, false, a.payTo.method ? [a.payTo.method] : [])}</div>
        <input class="input mt12" id="ref-${a.id}" placeholder="Transaction ID (optional)" maxlength="60" autocomplete="off" style="padding:9px 10px">
        <div class="btnrow mt12"><button class="btn primary sm" data-paid="${a.id}">Mark as paid</button>${wa(a, `${hi(a)} Good news: "${a.title}", made from what you gave us (${a.from}), sold for ${pkr(a.sold)}. Your ${a.share}% is ${pkr(a.due)}. ${a.payTo.method ? `We'll send it by ${a.payTo.method}.` : "How should we send it: JazzCash, Easypaisa, bank transfer or cash?"}`)}</div>
        ${a.orderId ? "" : `<button class="quietbtn mt12" data-undo="${a.id}">Not sold? Undo the sale</button>`}</div>`;
      const workCard = a => { const o = a.orderId && A.orders.find(x => x.id === a.orderId); return `<div class="card"><div class="row-between"><b>${esc(a.title)}</b>${pill(o ? "Ordered" : a.status)}</div>
        <dl class="kv">${who(a)}${a.price ? `<dt>Price</dt><dd>${pkr(a.price)}${a.productId ? " · in the shop" : ""}</dd>` : ""}</dl>
        ${o ? `<div class="notice small mt12">Ordered by ${esc(o.name)}. When you mark the order as Delivered, ${esc(a.giver)}'s ${a.share}% shows under "To pay".</div>`
          : a.keep ? `<div class="notice small mt12"><b>${esc(a.giver)} wants to keep this one.</b> ${a.status === "Ready" ? "It's ready to hand over." : "Agree the design and any cost with them, then make it."}</div><div class="btnrow mt12"><button class="btn primary sm" data-keepst="${a.id}" data-s="${a.status === "Ready" ? "Handed over" : "Ready"}">${a.status === "Ready" ? "Handed over" : "Mark as ready"}</button>${wa(a, a.status === "Ready" ? `${hi(a)} "${a.title}", made from what you gave us (${a.from}), is ready for you! When can we get it to you?` : `${hi(a)} We'd love to make "${a.title}" for you from what you gave us (${a.from}). Can we talk about the design?`)}</div>`
          : a.status === "Being made" ? `<input class="input mt12" type="number" min="1" id="price-${a.id}" placeholder="Price in PKR" style="padding:9px 10px"><div class="btnrow mt12"><button class="btn primary sm" data-list="${a.id}" data-shop="1">Finished: add to shop</button><button class="btn outline sm" data-list="${a.id}" data-shop="0">Sell elsewhere</button></div>`
          : `<div class="btnrow mt12"><input class="input" type="number" min="1" id="sold-${a.id}" value="${a.price || ""}" aria-label="Sold for (PKR)" style="padding:9px 10px"><button class="btn primary sm" data-sold="${a.id}">Sold for this</button></div><div class="hint mt8">For sales at a stall, on Instagram or WhatsApp. Shop orders are counted when you mark them Delivered.</div>`}
        ${!o && ["Being made", "Ready"].includes(a.status) ? `<button class="quietbtn mt12" data-choice="${a.id}" data-keep="${a.keep ? 0 : 1}">Changed their mind? ${a.keep ? "Sell it instead" : "They want to keep it"}</button>` : ""}
        ${o ? "" : `<button class="quietbtn mt12" data-delart="${a.id}">Delete this record</button>`}</div>`; };
      const paidCard = a => `<div class="card"><div class="row-between"><b>${esc(a.title)}</b>${pill("Paid")}</div><dl class="kv">${who(a)}<dt>Sold for</dt><dd>${pkr(a.sold)}</dd><dt>Paid</dt><dd><b>${pkr(a.due)}</b> · ${esc(a.paidBy)} · ${fmtDate(a.paidAt)}${a.ref ? `<br>TID ${esc(a.ref)}` : ""}</dd></dl>
        <div class="btnrow mt12">${wa(a, `${hi(a)} We've sent your ${pkr(a.due)} by ${a.paidBy} for "${a.title}".${a.ref ? ` Transaction ID: ${a.ref}.` : ""} Thank you for giving it to us!`)}</div><button class="quietbtn mt12" data-undo="${a.id}">Undo this payment</button></div>`;
      const label = i => (SEED.accepted.find(x => x.id === i) || {}).label || i;
      ad.innerHTML = `<div class="section"><div class="stats"><div class="stat tg"><b>${pkr(sum(toPay))}</b><small>to pay givers</small></div><div class="stat"><b>${pkr(sum(paid))}</b><small>paid to givers</small></div></div></div>
        <div class="section"><button class="btn primary" id="addArt" type="button">${ui("plus", 20)} Record an artwork</button>${waiting ? `<p class="hint mt8">${waiting} collected pickup${waiting > 1 ? "s have" : " has"} no artwork yet.</p>` : ""}</div>
        <form class="form" id="af" novalidate hidden><div class="section-title">New artwork</div>
          ${field("apickup", "Who gave the item?", `<select class="input" id="apickup"><option value="">Someone without a pickup (e.g. at a stall)</option>${got.map(p => `<option value="${p.id}">${esc(p.name)} · ${fmtDate(p.date)} · ${p.items.map(i => esc(label(i))).join(", ")}${p.keep ? " · wants to keep it" : ""}${used.has(p.id) ? " (has an artwork)" : ""}</option>`).join("")}</select>`, "")}
          <div id="byhand">${field("aname", "Giver's name", inp("aname", "", "text", "Full name", 'autocomplete="off"'), "Enter their name")}
          ${field("aphone", "Giver's phone (WhatsApp)", inp("aphone", "", "tel", "0300 1234567", 'autocomplete="off"'), "Enter a valid Pakistani mobile number")}
          ${field("aemail", "Their Re-Plxst account email (optional)", inp("aemail", "", "email", "", 'autocomplete="off"'), "Enter a valid email or leave it empty", "With it, they can follow the artwork in their own app.")}
          ${field("awish", "What do they want?", chipGroup("awish", [{ id: "sell", label: `Sell it, ${CFG.giverShare}% to them` }, { id: "keep", label: "Keep the art" }], false), "Choose one")}</div>
          ${field("afrom", "Made from", inp("afrom", "", "text", "e.g. two broken plates", 'maxlength="200"'), "Enter what they gave")}
          ${field("atitle", "Artwork name", inp("atitle", "", "text", "e.g. Plate mosaic heart", 'maxlength="100"'), "Enter a name")}
          <div class="btnrow"><button class="btn primary" type="submit">Save artwork</button><button class="btn outline" type="button" id="cancelArt">Cancel</button></div></form>
        <div class="section"><div class="section-title">To pay (${toPay.length})</div>${toPay.map(payCard).join("") || '<p class="muted small">Nobody is waiting for money. When an artwork sells, the giver shows here.</p>'}</div>
        <div class="section"><div class="section-title">In progress (${working.length})</div>${working.map(workCard).join("") || '<p class="muted small">No artworks yet. Tap "Record an artwork" above.</p>'}</div>
        <div class="section"><div class="section-title">Paid (${paid.length})</div>${paid.map(paidCard).join("") || '<p class="muted small">Payments you make will show here.</p>'}</div>
        ${given.length ? `<div class="section"><div class="section-title">Kept by the giver (${given.length})</div>${given.map(a => `<div class="card"><div class="row-between"><b>${esc(a.title)}</b>${pill(a.status)}</div><dl class="kv">${who(a)}</dl><button class="quietbtn mt12" data-undo="${a.id}">Not handed over? Undo</button></div>`).join("")}</div>` : ""}`;
      wireChips(ad);
      const af = $("#af", ad), addBtn = $("#addArt", ad), pk = $("#apickup", ad); liveClear(af);
      pk.onchange = () => { $("#byhand", ad).hidden = !!pk.value; };
      const openForm = id => { af.hidden = false; addBtn.hidden = true; pk.value = id || ""; pk.onchange(); };
      addBtn.onclick = () => openForm();
      $("#cancelArt", ad).onclick = () => { af.hidden = true; addBtn.hidden = false; };
      if (artFor) { openForm(artFor); artFor = ""; af.scrollIntoView({ block: "center" }); }
      const act = (path, body, method = "POST") => adm(`/admin/artworks${path}`, { method, body });
      af.onsubmit = e => {
        e.preventDefault(); const v = id => $("#" + id, ad).value.trim(), hand = !pk.value;
        if (!validate(af, { aname: x => !hand || x.length > 1, aphone: x => !hand || phoneOk(x), aemail: x => !hand || !x || emailOk(x), awish: () => !hand || chipVals(ad, "awish").length > 0, afrom: x => x.length > 1, atitle: x => x.length > 2 })) return;
        adminDo(root, af.querySelector('[type="submit"]'), () => act("", { title: v("atitle"), made_from: v("afrom"), ...(hand ? { giver_name: v("aname"), giver_phone: v("aphone"), giver_email: v("aemail"), keep: chipVals(ad, "awish")[0] === "keep" } : { pickup_id: pk.value }) }), "Artwork recorded");
      };
      const priceIn = id => { const n = Math.floor(+$("#" + id, ad).value); if (n > 0) return n; toast("Enter the price first"); return 0; };
      $$("[data-list]", ad).forEach(b => b.onclick = () => { const price = priceIn("price-" + b.dataset.list), shop = b.dataset.shop === "1"; if (price) adminDo(root, b, async () => { await act(`/${b.dataset.list}/list`, { price, in_shop: shop }); await loadCatalog().catch(() => {}); }, shop ? "Added to the shop" : "Marked for sale"); });
      $$("[data-sold]", ad).forEach(b => b.onclick = () => { const price = priceIn("sold-" + b.dataset.sold); if (price) confirmTap(b, "Tap again", () => adminDo(root, b, () => act(`/${b.dataset.sold}/sold`, { price }), `Sold · ${CFG.giverShare}% goes to the giver`)); });
      $$("[data-paid]", ad).forEach(b => b.onclick = () => { const id = b.dataset.paid, method = chipVals(ad, "pm-" + id)[0]; if (!method) return toast("Choose how you paid first"); confirmTap(b, "Tap again to confirm", () => adminDo(root, b, () => act(`/${id}/paid`, { method, ref: $("#ref-" + id, ad).value.trim() }), "Payment recorded")); });
      $$("[data-keepst]", ad).forEach(b => b.onclick = () => adminDo(root, b, () => act(`/${b.dataset.keepst}/keep-status`, { status: b.dataset.s }), b.dataset.s === "Ready" ? "Marked as ready" : "Handed over to the giver"));
      $$("[data-choice]", ad).forEach(b => b.onclick = () => confirmTap(b, "Tap again to change", () => adminDo(root, b, () => act(`/${b.dataset.choice}/choice`, { keep: b.dataset.keep === "1" }), "Choice changed")));
      $$("[data-undo]", ad).forEach(b => b.onclick = () => confirmTap(b, "Tap again to undo", () => adminDo(root, b, () => act(`/${b.dataset.undo}/undo`), "Undone")));
      $$("[data-delart]", ad).forEach(b => b.onclick = () => confirmTap(b, "Tap again to delete", () => adminDo(root, b, async () => { await act(`/${b.dataset.delart}`, undefined, "DELETE"); await loadCatalog().catch(() => {}); }, "Record deleted")));
      return;
    }
    if (adTab === "reports") {
      ad.innerHTML = `<div class="section">${A.reports.length ? A.reports.slice().reverse().map(r => `<div class="card"><div style="display:flex;gap:12px">${r.photo ? `<a href="${esc(r.photo)}" target="_blank" rel="noopener"><img class="thumb" src="${esc(r.photo)}" alt="" style="width:76px;height:76px"></a>` : `<div class="thumb" style="width:76px;height:76px"></div>`}<div style="flex:1;min-width:0"><b>${esc(r.area)}</b><div class="small muted">${ago(r.created)}${r.note ? " · " + esc(r.note) : ""}</div>${r.lat ? `<a class="small" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${r.lat},${r.lng}">Open in Google Maps</a>` : ""}</div></div><div class="row-between mt12"><span class="small muted">Status</span>${sel(r.id, REPORT_FLOW, r.status, ["Passed to city"])}</div></div>`).join("") : '<div class="empty">No reports yet.</div>'}</div>`;
      setStatus("reports", "Report updated");
      return;
    }
    if (adTab === "pickups") {
      ad.innerHTML = `<div class="section">${A.pickups.length ? A.pickups.slice().reverse().map(p => `<div class="card"><div class="row-between"><b>${esc(p.name)}</b>${pill(p.status)}</div>
        <dl class="kv"><dt>When</dt><dd>${fmtDate(p.date)} · ${esc(p.slot)}</dd><dt>Phone</dt><dd><a href="tel:${esc(p.phone)}">${esc(p.phone)}</a></dd><dt>Address</dt><dd>${esc(p.address)}</dd><dt>The art</dt><dd><b>${p.keep ? "Wants to keep it" : `Sell it, ${CFG.giverShare}% to them`}</b></dd><dt>Items</dt><dd>${p.items.map(i => esc((SEED.accepted.find(a => a.id === i) || {}).label || i)).join(", ")} · ${esc(p.weight)}</dd>${p.kg ? `<dt>Collected</dt><dd>${p.kg} kg</dd>` : ""}</dl>
        ${p.photo ? `<img src="${esc(p.photo)}" alt="" style="border-radius:12px;margin-top:10px;max-height:160px">` : ""}
        ${!["Collected", "Cancelled"].includes(p.status) ? `<div class="row-between mt12"><span class="small muted">Status</span>${sel(p.id, PICKUP_FLOW.slice(0, 3), p.status, ["Cancelled"])}</div><div class="btnrow mt12"><input class="input" type="number" min="0.5" step="0.5" placeholder="kg collected" id="kg-${p.id}" style="padding:9px 10px"><button class="btn primary sm" data-collect="${p.id}">Mark collected</button></div>` : ""}${p.status === "Collected" ? `${A.artworks.filter(a => a.pickupId === p.id).map(a => `<div class="notice small mt12">🎨 ${esc(a.title)} · ${esc(artStatus(a))}</div>`).join("")}<button class="btn outline sm mt12" data-art="${p.id}">Record an artwork</button>` : ""}</div>`).join("") : '<div class="empty">No pickups yet.</div>'}</div>`;
      setStatus("pickups", "Pickup updated");
      $$("[data-art]", ad).forEach(b => b.onclick = () => { artFor = b.dataset.art; adTab = "givers"; drawAdmin(root); });
      $$("[data-collect]", ad).forEach(b => b.onclick = () => {
        const id = b.dataset.collect, kg = parseFloat($("#kg-" + id, ad).value);
        if (!(kg > 0)) return toast("Enter the kg collected first");
        adminDo(root, b, () => adm(`/admin/pickups/${id}/collect`, { method: "POST", body: { kg } }), `Collected ${kg} kg · ${stampsFor(kg)} stamp${stampsFor(kg) > 1 ? "s" : ""} added`);
      });
      return;
    }
    if (adTab === "orders") {
      ad.innerHTML = `<div class="section">${A.orders.length ? A.orders.slice().reverse().map(o => `<div class="card"><div class="row-between"><b>#${o.id.slice(-5).toUpperCase()} · ${esc(o.name)}</b><b class="price">${pkr(o.total)}</b></div><div class="small muted mt8">${o.items.map(i => `${i.qty} × ${esc(i.name)}${i.custom ? ` (“${esc(i.custom)}”)` : ""}`).join("<br>")}</div><dl class="kv"><dt>Placed</dt><dd>${fmtDate(o.created)}</dd><dt>Phone</dt><dd><a href="tel:${esc(o.phone)}">${esc(o.phone)}</a></dd><dt>Address</dt><dd>${esc(o.address)}</dd><dt>Payment</dt><dd>${esc(o.pay)}</dd></dl>${A.artworks.filter(a => a.orderId === o.id).map(a => `<div class="notice small mt12">🎨 <b>${esc(a.title)}</b> was made from an item given by <b>${esc(a.giver)}</b>. ${a.paidAt ? `Their ${a.share}% is paid.` : a.status === "Sold" ? `Pay them ${pkr(a.due)} in the Givers tab.` : `${a.share}% goes to them once this is delivered.`}</div>`).join("")}<div class="row-between mt12"><span class="small muted">Status</span>${sel(o.id, ORDER_FLOW, o.status, ["Cancelled"])}</div></div>`).join("") : '<div class="empty">No orders yet.</div>'}</div>`;
      setStatus("orders", "Order updated");
      return;
    }
    if (adTab === "payments") {
      const pend = A.bookings.filter(b => b.status === "Payment pending").reverse();
      const checked = A.bookings.filter(b => b.amount > 0 && b.status !== "Payment pending").reverse().slice(0, 30);
      const payCard = (b, open) => `<div class="card"><div class="row-between"><b>${esc(b.name)}</b>${pill(b.status)}</div>
        <dl class="kv"><dt>Workshop</dt><dd>${esc(b.title)} · ${fmtDate(b.date)}</dd><dt>Seats</dt><dd>${b.seats}</dd><dt>Amount</dt><dd><b>${pkr(b.amount)}</b></dd><dt>Paid by</dt><dd>${esc(b.method || "")}</dd><dt>TID</dt><dd><b style="letter-spacing:.5px">${esc(b.txn || "")}</b></dd><dt>Phone</dt><dd><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a></dd><dt>Sent</dt><dd>${ago(b.created)}</dd>${b.note ? `<dt>Note</dt><dd>${esc(b.note)}</dd>` : ""}</dl>
        ${b.photo ? `<a href="${esc(b.photo)}" target="_blank" rel="noopener"><img src="${esc(b.photo)}" alt="Payment screenshot" style="border-radius:12px;margin-top:10px;max-height:260px;border:1px solid #E6ECE8"></a><div class="hint">Tap the screenshot to open it full size.</div>` : '<p class="small muted mt8">No screenshot found.</p>'}
        ${open ? `<div class="notice small mt12">Before approving, check your ${esc(b.method || "")} account: is there a payment of ${pkr(b.amount)} with TID ${esc(b.txn || "")}?</div>
        <input class="input mt12" id="note-${b.id}" placeholder="Reason if rejecting (optional)" style="padding:9px 10px">
        <div class="btnrow mt12"><button class="btn primary sm" data-pay="${b.id}" data-ok="1">Approve payment</button><button class="btn danger sm" data-pay="${b.id}" data-ok="0">Reject</button></div>` : ""}</div>`;
      ad.innerHTML = `<div class="section"><div class="section-title">Payments to check (${pend.length})</div>${pend.length ? pend.map(b => payCard(b, true)).join("") : '<p class="muted small">No payments waiting. New workshop payments will show here.</p>'}</div>
        <div class="section"><div class="section-title">Checked payments</div>${checked.length ? checked.map(b => payCard(b, false)).join("") : '<p class="muted small">Nothing yet.</p>'}</div>`;
      $$("[data-pay]", ad).forEach(b => b.onclick = () => {
        const ok = b.dataset.ok === "1", id = b.dataset.pay, note = ($("#note-" + id, ad).value || "").trim();
        confirmTap(b, ok ? "Tap again to approve" : "Tap again to reject", () => adminDo(root, b, () => adm(`/admin/bookings/${id}/review`, { method: "POST", body: { approve: ok, note } }), ok ? "Payment approved · seat confirmed" : "Payment rejected · seats freed"));
      });
      return;
    }
    if (adTab === "events") {
      const today = todayStr();
      const sorted = A.events.slice().sort((a, b) => a.date.localeCompare(b.date));
      const upcoming = sorted.filter(e => e.date >= today), past = sorted.filter(e => e.date < today).reverse();
      const evCard = (e, isPast) => { const bk = A.bookings.filter(b => b.eventId === e.id); return `<div class="card${isPast ? " pastcard" : ""}"><div class="row-between"><b>${esc(e.title)}</b><span class="pill ${e.type === "Workshop" ? "green" : "orange"}">${esc(e.type)}</span></div>
        <div class="small muted mt8">${ui("calendar", 14)} ${fmtDate(e.date)} · ${esc(e.time)}<br>${ui("pin", 14)} ${esc(e.place)}<br>${e.price ? pkr(e.price) : "Free"} · ${e.seats ? `${e.booked} / ${e.seats} seats booked` : "Stall · no booking"}</div>
        ${bk.length ? `<div class="small mt8"><b>Bookings</b>${bk.map(b => `<div>• ${esc(b.name)} · ${b.seats} seat${b.seats > 1 ? "s" : ""} · <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a> ${b.status !== "Booked" ? pill(b.status) : ""}</div>`).join("")}</div>` : ""}
        <button class="btn danger sm mt12" data-delev="${e.id}">${isPast ? "Delete from history" : "Remove event"}</button></div>`; };
      ad.innerHTML = `<div class="section"><button class="btn primary" id="addEv" type="button">${ui("plus", 20)} Add an event</button></div>
        <form class="form" id="ef" novalidate hidden><div class="section-title">New event</div>
          ${field("etitle", "Title", inp("etitle", "", "text", "Recycled jewellery workshop"), "Enter a title")}
          ${field("etype", "Type", chipGroup("etype", ["Workshop", "Stall"], false, ["Workshop"]), "")}
          ${field("eplace", "Place", inp("eplace", "", "text", "Dolmen Mall, Clifton"), "Enter a place")}
          ${field("edate", "Date", inp("edate", "", "date", "", `min="${today}"`), "Choose today or a later date")}
          ${field("etime", "Time", inp("etime", "", "text", "4:00 pm – 6:00 pm"), "Enter a time")}
          <div class="btnrow">${field("eprice", "Price (PKR)", inp("eprice", "0", "number", "500", 'min="0"'), "")}${field("eseats", "Seats (0 = no booking)", inp("eseats", "20", "number", "20", 'min="0"'), "")}</div>
          ${field("edesc", "Description", `<textarea class="input" id="edesc" placeholder="What will people do or learn?"></textarea>`, "Add a short description")}
          <div class="btnrow"><button class="btn primary" type="submit">Save event</button><button class="btn outline" type="button" id="cancelEv">Cancel</button></div></form>
        <div class="section"><div class="section-title">Upcoming events (${upcoming.length})</div>${upcoming.length ? upcoming.map(e => evCard(e, false)).join("") : '<p class="muted small">No upcoming events. Tap "Add an event" above.</p>'}</div>
        <div class="section"><div class="section-title">Event history (${past.length})</div>${past.length ? past.map(e => evCard(e, true)).join("") : '<p class="muted small">Past events will show here.</p>'}</div>
        <div class="section"><div class="section-title">School invitations</div>${A.invites.length ? A.invites.slice().reverse().map(i => `<div class="card"><div class="row-between"><b>${esc(i.school)}</b>${pill(i.status)}</div><dl class="kv"><dt>Contact</dt><dd>${esc(i.contact)} · ${esc(i.phone)}</dd><dt>Students</dt><dd>${i.students}</dd><dt>Date</dt><dd>${fmtDate(i.date)}</dd></dl>${i.status === "Pending" ? `<div class="btnrow mt12"><button class="btn primary sm" data-inv="${i.id}" data-s="Confirmed">Confirm</button><button class="btn danger sm" data-inv="${i.id}" data-s="Declined">Decline</button></div>` : ""}</div>`).join("") : '<p class="muted small">No invitations yet.</p>'}</div>`;
      wireChips(ad);
      const ef = $("#ef", ad), addBtn = $("#addEv", ad); liveClear(ef);
      addBtn.onclick = () => { ef.hidden = false; addBtn.hidden = true; $("#etitle", ad).focus(); };
      $("#cancelEv", ad).onclick = () => { ef.hidden = true; addBtn.hidden = false; };
      $$("[data-inv]", ad).forEach(b => b.onclick = () => adminDo(root, b, () => adm(`/admin/invites/${b.dataset.inv}/status`, { method: "PATCH", body: { status: b.dataset.s } }), "Invitation " + b.dataset.s.toLowerCase()));
      $$("[data-delev]", ad).forEach(b => b.onclick = () => confirmTap(b, "Tap again to delete", () => adminDo(root, b, () => adm(`/admin/events/${b.dataset.delev}`, { method: "DELETE" }), "Event deleted")));
      ef.onsubmit = e => {
        e.preventDefault();
        if (!validate(ef, { etitle: v => v.length > 2, eplace: v => v.length > 2, edate: v => !!v && v >= today, etime: v => v.length > 1, edesc: v => v.length > 4 })) return;
        const ev = { title: $("#etitle", ad).value.trim(), type: chipVals(ad, "etype")[0] || "Workshop", place: $("#eplace", ad).value.trim(), date: $("#edate", ad).value, time: $("#etime", ad).value.trim(), price: Math.max(0, Math.floor(+$("#eprice", ad).value || 0)), seats: Math.max(0, Math.floor(+$("#eseats", ad).value || 0)), description: $("#edesc", ad).value.trim() };
        adminDo(root, ef.querySelector('[type="submit"]'), () => adm("/admin/events", { method: "POST", body: ev }), "Event added");
      };
      return;
    }
    if (adTab === "team") {
      ad.innerHTML = `<div class="section">${A.team.length ? A.team.slice().reverse().map(t => `<div class="card"><div class="row-between"><b>${esc(t.name)}</b>${pill(t.status)}</div><dl class="kv"><dt>Roles</dt><dd>${t.roles.map(esc).join(", ")}</dd><dt>Free</dt><dd>${t.days.map(esc).join(", ")}</dd><dt>Area</dt><dd>${esc(t.area)}</dd><dt>Phone</dt><dd>${esc(t.phone)}</dd>${t.why ? `<dt>About</dt><dd>${esc(t.why)}</dd>` : ""}</dl>${t.status === "Pending" ? `<div class="btnrow mt12"><button class="btn primary sm" data-tm="${t.id}" data-s="Approved">Approve</button><button class="btn danger sm" data-tm="${t.id}" data-s="Declined">Decline</button></div>` : ""}</div>`).join("") : '<div class="empty">No volunteer applications yet.</div>'}</div>`;
      $$("[data-tm]", ad).forEach(b => b.onclick = () => adminDo(root, b, () => adm(`/admin/volunteers/${b.dataset.tm}/status`, { method: "PATCH", body: { status: b.dataset.s } }), "Volunteer " + b.dataset.s.toLowerCase()));
      return;
    }
    if (adTab === "products") {
      const cats = [...new Set(A.products.map(p => p.cat))];
      const ICONS = [{ id: "key", label: "Keychain" }, { id: "ring", label: "Jewellery" }, { id: "pen", label: "Pen" }, { id: "plant", label: "Plant / décor" }, { id: "art", label: "Art" }, { id: "gift", label: "Gift" }];
      const COLORS = [{ id: "#9CC3A6", label: "Green" }, { id: "#BFE0EC", label: "Blue" }, { id: "#F2C7B2", label: "Peach" }, { id: "#F7D98B", label: "Yellow" }, { id: "#E9D2AC", label: "Sand" }, { id: "#D2F1E4", label: "Mint" }];
      ad.innerHTML = `<div class="section"><button class="btn primary" id="addPr" type="button">${ui("plus", 20)} Add a product</button></div>
        <form class="form" id="pf" novalidate hidden><div class="section-title">New product</div>
          ${field("pname", "Product name", inp("pname", "", "text", "Upcycled photo frame"), "Enter a name")}
          ${field("pcat", "Category", inp("pcat", "", "text", "Home décor", 'list="pcats"') + `<datalist id="pcats">${cats.map(c => `<option value="${esc(c)}">`).join("")}</datalist>`, "Enter a category", "Pick an existing one or type a new one")}
          <div class="btnrow">${field("pprice", "Price (PKR)", inp("pprice", "", "number", "500", 'min="0"'), "Enter a price")}${field("pstock", "In stock", inp("pstock", "", "number", "10", 'min="0"'), "Enter a number")}</div>
          ${field("pdesc", "Description", `<textarea class="input" id="pdesc" placeholder="What is it made from? Size, colours…"></textarea>`, "Add a short description")}
          ${field("picon", "Picture", chipGroup("picon", ICONS, false, ["gift"]), "")}
          ${field("pcolor", "Background colour", chipGroup("pcolor", COLORS, false, ["#9CC3A6"]), "")}
          <label class="card row-between" style="cursor:pointer;margin-bottom:16px"><span><b>Customisable</b><br><span class="small muted">Customers can add a name, initials or colours</span></span><input type="checkbox" id="pcustom" style="width:22px;height:22px;accent-color:${EM}"></label>
          <div class="btnrow"><button class="btn primary" type="submit">Save product</button><button class="btn outline" type="button" id="cancelPr">Cancel</button></div></form>
        <div class="section"><div class="section-title">All products (${A.products.length})</div>${A.products.map(p => `<div class="listitem" style="cursor:default;align-items:flex-start"><div class="ibox" style="background:${esc(p.color)}">${icon(p.icon, 26, "#fff", TG)}</div><div class="grow"><b>${esc(p.name)}</b><small>${esc(p.cat)}${p.stock < 1 ? " · Sold out" : ""}</small><button class="btn danger sm mt8" data-delpr="${p.id}">${ui("trash", 14)} Delete</button></div><div style="display:flex;flex-direction:column;gap:6px;width:110px"><input class="input" type="number" min="0" value="${p.price}" data-price="${p.id}" aria-label="Price" style="padding:7px 8px;font-size:14px"><input class="input" type="number" min="0" value="${p.stock}" data-stock="${p.id}" aria-label="Stock" style="padding:7px 8px;font-size:14px"></div></div>`).join("") || '<p class="muted small">No products yet. Tap "Add a product" above.</p>'}<p class="hint mt8">Top box: price in PKR · bottom box: items in stock. Changes save automatically.</p></div>`;
      wireChips(ad);
      const pf = $("#pf", ad), addBtn = $("#addPr", ad); liveClear(pf);
      addBtn.onclick = () => { pf.hidden = false; addBtn.hidden = true; $("#pname", ad).focus(); };
      $("#cancelPr", ad).onclick = () => { pf.hidden = true; addBtn.hidden = false; };
      pf.onsubmit = e => {
        e.preventDefault();
        if (!validate(pf, { pname: v => v.length > 2, pcat: v => v.length > 1, pprice: v => v !== "" && +v >= 0, pstock: v => v !== "" && +v >= 0, pdesc: v => v.length > 4 })) return;
        const pr = { name: $("#pname", ad).value.trim(), cat: $("#pcat", ad).value.trim(), price: Math.floor(+$("#pprice", ad).value), stock: Math.floor(+$("#pstock", ad).value), description: $("#pdesc", ad).value.trim(), icon: chipVals(ad, "picon")[0] || "gift", color: chipVals(ad, "pcolor")[0] || "#9CC3A6", custom: $("#pcustom", ad).checked, sort: A.products.length + 1 };
        adminDo(root, pf.querySelector('[type="submit"]'), async () => { await adm("/admin/products", { method: "POST", body: pr }); await loadCatalog().catch(() => {}); }, "Product added");
      };
      $$("[data-delpr]", ad).forEach(b => b.onclick = () => confirmTap(b, "Tap again", () => adminDo(root, b, async () => { await adm(`/admin/products/${b.dataset.delpr}`, { method: "DELETE" }); await loadCatalog().catch(() => {}); }, "Product deleted")));
      const saveField = (input, col, msg) => busy(null, async () => { const v = Math.max(0, Math.floor(+input.value || 0)); await adm(`/admin/products/${input.dataset[col]}`, { method: "PATCH", body: { [col]: v } }); input.value = v; toast(msg); await loadCatalog().catch(() => {}); });
      $$("[data-price]", ad).forEach(i => i.onchange = () => saveField(i, "price", "Price saved"));
      $$("[data-stock]", ad).forEach(i => i.onchange = () => saveField(i, "stock", "Stock saved"));
    }
  }

  /* ================= ACCOUNTS: sign up, log in, forgot password ================= */
  const AUTH_ROUTES = ["login", "signup", "forgot", "newpassword"];
  const authHead = (title, sub) => `<div class="authhead"><img src="assets/logo.png" alt="Re-Plxst"><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>`;
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const pwInput = (id, ac) => inp(id, "", "password", "At least 8 characters", `autocomplete="${ac}" minlength="8"`);
  function showPw(root) {
    $$("[data-showpw]", root).forEach(c => c.onchange = () => $$('input[data-pw]', root).forEach(i => { i.type = c.checked ? "text" : "password"; }));
  }
  const showPwBox = `<label class="small showpw"><input type="checkbox" data-showpw> Show password</label>`;


  const SEEN_KEY = "replxst_has_account"; // only remembers which screen to show first, no personal data
  const seenBefore = () => { try { return localStorage.getItem(SEEN_KEY) === "1"; } catch (e) { return false; } };
  async function enterAs() {
    try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) { /* ignore */ }
    await Promise.all([loadCatalog(), loadMine()]);
  }
  function resetCustomer() {
    Object.assign(S, { uid: null, email: "", user: { name: "", phone: "", area: "", address: "" }, stampsEarned: 0, stampsUsed: 0, rewardsClaimed: 0, reports: [], pickups: [], orders: [], bookings: [], invites: [], team: [], artworks: [], payout: { method: "", number: "", name: "" }, cart: [], cartUseStamp: false });
    save(); reqTab = "pickups";
  }
  async function logOut() { tok.clear("customer"); resetCustomer(); toast("You're logged out"); go("#login"); }

  R.login = (root) => {
    root.innerHTML = `${authHead("Welcome to Re-Plxst", "Log in to book pickups, shop, and track your stamps.")}
      <form class="form" id="f" novalidate>
        ${field("email", "Email", inp("email", "", "email", "you@example.com", 'autocomplete="email"'), "Enter a valid email")}
        ${field("password", "Password", inp("password", "", "password", "Your password", 'autocomplete="current-password" data-pw'), "Enter your password")}
        ${showPwBox}
        <button class="btn primary mt16" type="submit">Log in</button>
        <a class="authlink" href="#forgot">Forgot your password?</a>
        <div class="authalt">New here? <a href="#signup">Create an account</a></div>
        <a class="authlink small muted" href="#admin">${ui("lock", 14)} Team login</a>
      </form>`;
    const form = $("#f", root); liveClear(form); showPw(root);
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { email: emailOk, password: v => v.length > 0 })) return;
      busy(form.querySelector('[type="submit"]'), async () => {
        const r = await post("/auth/login", { email: $("#email", root).value.trim(), password: $("#password", root).value });
        tok.set("customer", r.token); await enterAs();
        toast(`Welcome back${S.user.name ? ", " + S.user.name.split(" ")[0] : ""}!`); go("#home");
      });
    };
  };

  R.signup = (root) => {
    root.innerHTML = `${authHead("Create your account", "It's free. Your pickups, orders and stamps stay safe in your account.")}
      <form class="form" id="f" novalidate>
        ${field("name", "Full name", inp("name", "", "text", "Your name", 'autocomplete="name"'), "Enter your name")}
        ${field("phone", "Phone (WhatsApp)", inp("phone", "", "tel", "0300 1234567", 'autocomplete="tel"'), "Enter a valid Pakistani mobile number")}
        ${field("area", "Area (optional)", inp("area", "", "text", "Gulshan-e-Iqbal", 'autocomplete="address-level2"'), "")}
        ${field("email", "Email", inp("email", "", "email", "you@example.com", 'autocomplete="email"'), "Enter a valid email")}
        ${field("password", "Password", pwInput("password", "new-password").replace("<input", "<input data-pw"), "Use at least 8 characters")}
        ${field("password2", "Confirm password", pwInput("password2", "new-password").replace("<input", "<input data-pw"), "The passwords don't match")}
        ${showPwBox}
        <button class="btn orange mt16" type="submit">Create account</button>
        <div class="authalt">Already have an account? <a href="#login">Log in</a></div>
      </form>`;
    const form = $("#f", root); liveClear(form); showPw(root);
    form.onsubmit = e => {
      e.preventDefault();
      const pw = $("#password", root).value;
      if (!validate(form, { name: v => v.length > 1, phone: phoneOk, email: emailOk, password: v => v.length >= 8, password2: v => v === pw && v.length >= 8 })) return;
      const info = { name: $("#name", root).value.trim(), phone: $("#phone", root).value.trim(), area: $("#area", root).value.trim() };
      const email = $("#email", root).value.trim();
      busy(form.querySelector('[type="submit"]'), async () => {
        const r = await post("/auth/signup", { email, password: pw, ...info });
        tok.set("customer", r.token); await enterAs();
        toast(`Welcome to Re-Plxst, ${info.name.split(" ")[0]}!`); go("#home");
      });
    };
  };

  // No emails are sent: the team checks it's really them on WhatsApp and gives a temporary password.
  R.forgot = (root) => {
    root.innerHTML = `${authHead("Forgot your password?", "Send us a message on WhatsApp from the number on your account. We'll check it's you and send you a temporary password.")}
      <form class="form" id="f" novalidate>
        ${field("email", "Your account email", inp("email", "", "email", "you@example.com", 'autocomplete="email"'), "Enter a valid email")}
        <button class="btn primary" type="submit">Message us on WhatsApp</button>
        <div class="authalt"><a href="#login">Back to log in</a></div>
      </form>`;
    const form = $("#f", root); liveClear(form);
    form.onsubmit = e => {
      e.preventDefault();
      if (!validate(form, { email: emailOk })) return;
      const msg = `Assalam o Alaikum Re-Plxst! I forgot my password. My account email is ${$("#email", root).value.trim()}.`;
      window.open(`https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    };
  };

  // Change password (from the profile page). Also used after getting a temporary password from the team.
  R.newpassword = (root) => {
    if (!S.uid) return R.login(root);
    root.innerHTML = `${authHead("Change your password", "You'll use the new one to log in from now on.")}
      <form class="form" id="f" novalidate>
        ${field("current", "Current password", pwInput("current", "current-password").replace("<input", "<input data-pw"), "Enter your current password")}
        ${field("password", "New password", pwInput("password", "new-password").replace("<input", "<input data-pw"), "Use at least 8 characters")}
        ${field("password2", "Confirm new password", pwInput("password2", "new-password").replace("<input", "<input data-pw"), "The passwords don't match")}
        ${showPwBox}
        <button class="btn primary mt16" type="submit">Save new password</button>
        <div class="authalt"><a href="#profile">Cancel</a></div>
      </form>`;
    const form = $("#f", root); liveClear(form); showPw(root);
    form.onsubmit = e => {
      e.preventDefault();
      const pw = $("#password", root).value;
      if (!validate(form, { current: v => v.length > 0, password: v => v.length >= 8, password2: v => v === pw })) return;
      busy(form.querySelector('[type="submit"]'), async () => {
        await post("/auth/change-password", { current: $("#current", root).value, password: pw });
        toast("Password changed"); go("#profile");
      });
    };
  };

  /* ================= router ================= */
  // go() also redraws when the address is already the same (e.g. after logging in on #home).
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  const currentRoute = () => (location.hash.slice(1) || "home").replace(/^\//, "").split(/[-/]/)[0];
  let refreshing = false;
  // Quietly fetch the latest data (e.g. stamps the team added), then redraw if the person is still on that screen.
  async function refreshInBackground(route) {
    if (refreshing) return; refreshing = true;
    try { await Promise.all([loadMine(), loadCatalog()]); } catch (e) { /* keep showing what we have */ } finally { refreshing = false; }
    if (currentRoute() === route && !(document.activeElement && document.activeElement.matches("input, textarea"))) render(true);
  }
  function render(soft) {
    const h = (location.hash.slice(1) || "home").replace(/^\//, ""); let [route, ...rest] = h.split(/[-/]/); const arg = rest.join("-");
    // Customers must log in first; the team login (#admin) is separate.
    // New visitors see the sign-up page first; people who have had an account on this phone see log in.
    if (!S.uid && route !== "admin" && !["login", "signup", "forgot"].includes(route)) route = seenBefore() ? "login" : "signup";
    else if (S.uid && ["login", "signup", "forgot"].includes(route)) route = "home";
    const view = $("#view");
    view.onclick = null;
    const fn = R[route] || R.home;
    if (!soft) window.scrollTo(0, 0);
    const out = fn(view, arg);
    if (typeof out === "string") view.innerHTML = out;
    tabbar(route);
    if (!soft && ["home", "requests", "shop", "earnings"].includes(route)) refreshInBackground(route);
  }

  /* ================= start ================= */
  const screen = (title, text, btn = "") => `<div class="success"><img class="logo" src="assets/logo.png" alt="Re-Plxst" style="height:56px;margin-bottom:12px"><h2>${esc(title)}</h2><p>${text}</p>${btn}</div>`;
  async function start() {
    const view = $("#view");
    $("#tabbar").style.display = "none";
    if (!configured) { view.innerHTML = screen("Almost ready", "This app isn't connected to its server yet. Put the API address in <b>data.js</b> (<b>apiUrl</b>), see <b>SETUP.md</b>."); return; }
    view.innerHTML = screen("Re-Plxst", "Loading…");
    // The free server sleeps when nobody uses it; the first visit can take up to a minute to wake it.
    const slow = setTimeout(() => { view.innerHTML = screen("Re-Plxst", "Waking up the server, this can take up to a minute…"); }, 4000);
    try {
      if (tok.get("customer")) {
        try { await enterAs(); }
        catch (e) { if (e.status !== 401) throw e; } // login expired: show the login screen
      }
    } catch (e) {
      clearTimeout(slow);
      view.innerHTML = screen("Couldn't connect", esc(errMsg(e)), `<button class="btn primary" id="retry">Try again</button>`);
      $("#retry", view).onclick = start;
      return;
    }
    clearTimeout(slow);
    A.on = !!tok.get("admin");
    if (!started) { started = true; window.addEventListener("hashchange", () => render()); }
    render(true);
  }
  let started = false;
  start();
})();
