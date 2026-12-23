/* DEMO pre-order for a home bakery. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   Pickup rules mirror what a real job puts in the shop's settings block: lead time per item, closed weekdays,
   blocked dates and a daily limit. Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the baker's settings (one block, edited per shop) ---- */
  const OPEN = 10, CLOSE = 18, SLOT = 30, DAYS_AHEAD = 45, DEPOSIT = 0.5;
  const CLOSED_DOWS = [1, 2];                                   // Monday, Tuesday
  const BLOCKED = { "2026-12-31": ["พักปีใหม่", "New Year break"], "2027-01-01": ["พักปีใหม่", "New Year break"], "2027-01-02": ["พักปีใหม่", "New Year break"] };
  const CAP = { cake: 4, box: 10 };                             // per day: cakes and tarts, boxes of small bakes
  const MENU = [
    { id: "tart",    th: "ทาร์ตผลไม้รวม 6 นิ้ว",          en: "Mixed fruit tart, 6 in",          price: 590,  lead: 3, kind: "cake", tag: "best" },
    { id: "butter",  th: "เค้กเนยสด 1 ปอนด์",              en: "Butter cake, 1 lb",               price: 390,  lead: 3, kind: "cake" },
    { id: "rainbow", th: "เค้กเลเยอร์สีรุ้ง 2 ปอนด์",      en: "Rainbow layer cake, 2 lb",        price: 890,  lead: 3, kind: "cake", tag: "new" },
    { id: "custom1", th: "เค้กวันเกิดตามแบบ 1 ปอนด์",      en: "Custom birthday cake, 1 lb",      price: 790,  lead: 5, kind: "cake" },
    { id: "custom2", th: "เค้กวันเกิดตามแบบ 2 ปอนด์",      en: "Custom birthday cake, 2 lb",      price: 1290, lead: 5, kind: "cake" },
    { id: "cupcake", th: "คัพเค้กช็อกโกแลต กล่อง 6 ชิ้น",  en: "Chocolate cupcakes, box of 6",    price: 360,  lead: 2, kind: "box" },
    { id: "brownie", th: "บราวนี่หน้านิ่ม กล่อง 9 ชิ้น",   en: "Fudgy brownies, box of 9",        price: 320,  lead: 2, kind: "box" },
    { id: "cookie",  th: "คุกกี้ช็อกชิป กล่อง 12 ชิ้น",    en: "Choc-chip cookies, box of 12",    price: 280,  lead: 2, kind: "box" },
    { id: "coconut", th: "เค้กมะพร้าวอ่อน 1 ปอนด์",        en: "Young coconut cake, 1 lb",        price: 420,  lead: 3, kind: "cake", out: true },
  ];
  const FLAVOURS = [["ช็อกโกแลต", "Chocolate"], ["วานิลลา", "Vanilla"], ["ใบเตย", "Pandan"], ["ส้ม", "Orange"], ["ชาไทย", "Thai tea"]];

  const $ = (id) => document.getElementById(id);
  const T = (th, en) => I18N.t(th, en);
  const nm = (m) => T(m.th, m.en);
  const orderable = MENU.filter((m) => !m.out);
  const qty = {};
  let orderNo = 11, lastOrder = null;
  const placed = {};                                            // date -> { cake, box } counted from accepted demo orders

  /* ---- Bangkok dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  function bangkokToday() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayText = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return T(`${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`, `${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`); };
  const dayNo = (d) => { const [y, m, dd] = d.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };

  /* ---- capacity: sample bookings (made up, fixed per date) plus orders the shop accepted in this demo ---- */
  const SAMPLE_CAKES = [0, 2, 4, 1, 3, 4, 0, 2, 1];
  const SAMPLE_BOXES = [3, 8, 2, 10, 5, 1, 9, 4];
  function used(d) {
    const n = dayNo(d), p = placed[d] || { cake: 0, box: 0 };
    return { cake: SAMPLE_CAKES[(n * 7) % SAMPLE_CAKES.length] + p.cake, box: SAMPLE_BOXES[(n * 5) % SAMPLE_BOXES.length] + p.box };
  }
  function cart() {
    const items = orderable.filter((m) => qty[m.id] > 0).map((m) => ({ ...m, qty: qty[m.id] }));
    const sum = (k) => items.filter((m) => m.kind === k).reduce((s, m) => s + m.qty, 0);
    return { items, cake: sum("cake"), box: sum("box"), lead: items.reduce((l, m) => Math.max(l, m.lead), 2),
      total: items.reduce((s, m) => s + m.price * m.qty, 0), custom: items.some((m) => m.id.startsWith("custom")) };
  }
  function dayState(d, c) {
    if (CLOSED_DOWS.includes(dow(d))) return { ok: false, why: T("ปิด", "closed") };
    if (BLOCKED[d]) return { ok: false, why: T(BLOCKED[d][0], BLOCKED[d][1]) };
    const u = used(d), left = { cake: CAP.cake - u.cake, box: CAP.box - u.box };
    if (c.cake > left.cake || c.box > left.box) return { ok: false, why: T("เต็ม", "full"), left };
    return { ok: true, left };
  }

  /* ---- menu board + order list ---- */
  function buildBoard() {
    const half = Math.ceil(MENU.length / 2), cols = [MENU.slice(0, half), MENU.slice(half)];
    $("menu-grid").replaceChildren(...cols.map((list) => {
      const col = document.createElement("div");
      list.forEach((m) => {
        const row = document.createElement("div"); row.className = "item" + (m.out ? " out" : "");
        const n = document.createElement("span"); n.className = "name"; n.textContent = nm(m); row.append(n);
        const badge = m.out ? [T("หมด", "Sold out"), " out"] : m.tag === "best" ? [T("ขายดี", "Best seller"), ""] : m.tag === "new" ? [T("ใหม่", "New"), ""] : null;
        if (badge) { const b = document.createElement("span"); b.className = "hot" + badge[1]; b.textContent = badge[0]; row.append(b); }
        if (!m.out) { const l = document.createElement("span"); l.className = "lead"; l.textContent = T(`ล่วงหน้า ${m.lead} วัน`, `${m.lead} days ahead`); row.append(l); }
        const p = document.createElement("span"); p.className = "price"; p.textContent = m.price; row.append(p);
        col.append(row);
      });
      return col;
    }));
  }
  function buildMenu() {
    $("o-menu").innerHTML = orderable.map((m) => `
    <div class="o-item${qty[m.id] > 0 ? " on" : ""}" id="row-${m.id}">
      <div><div class="nm"></div><div class="price"></div></div>
      <div class="qty">
        <button type="button" data-id="${m.id}" data-step="-1"></button>
        <span class="n" id="n-${m.id}">${qty[m.id] || 0}</span>
        <button type="button" data-id="${m.id}" data-step="1"></button>
      </div>
    </div>`).join("");
    orderable.forEach((m) => {
      const r = $("row-" + m.id);
      r.querySelector(".nm").textContent = nm(m);
      r.querySelector(".price").textContent = `${m.price.toLocaleString("en-US")} ${T("บาท", "baht")} · ${T(`ล่วงหน้า ${m.lead} วัน`, `${m.lead} days ahead`)}`;
      const [less, more] = r.querySelectorAll("button");
      less.textContent = "−"; more.textContent = "+";
      less.setAttribute("aria-label", `${T("ลด", "Less")} ${nm(m)}`); more.setAttribute("aria-label", `${T("เพิ่ม", "More")} ${nm(m)}`);
    });
  }
  $("o-menu").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.id;
    qty[id] = Math.min(10, Math.max(0, (qty[id] || 0) + Number(b.dataset.step)));
    $("n-" + id).textContent = qty[id];
    $("row-" + id).classList.toggle("on", qty[id] > 0);
    updateTotal(); refreshDates();
  });
  const depositOf = (total) => Math.ceil((total * DEPOSIT) / 10) * 10;
  function updateTotal() {
    const c = cart();
    $("total").textContent = c.total.toLocaleString("en-US");
    const n = c.cake + c.box;
    $("count").textContent = n ? `${T("มัดจำ", "Deposit")} ${depositOf(c.total).toLocaleString("en-US")} ${T("บาท", "baht")} · ${T("จ่ายตอนรับ", "at pickup")} ${(c.total - depositOf(c.total)).toLocaleString("en-US")}` : T("ยังไม่ได้เลือก", "None yet");
    $("send").disabled = n === 0;
    $("cakeopts").hidden = c.cake === 0;
  }
  function buildFlavours() {
    const keep = $("flavour").selectedIndex;
    $("flavour").innerHTML = FLAVOURS.map((f) => `<option>${T(f[0], f[1])}</option>`).join("");
    $("flavour").selectedIndex = Math.max(0, keep);
  }

  /* ---- pickup day and time ---- */
  function refreshDates() {
    const c = cart(), today = bangkokToday(), keep = $("pdate").value, opts = [];
    for (let i = c.lead; i <= c.lead + DAYS_AHEAD; i++) {
      const d = addDays(today, i), s = dayState(d, c);
      opts.push(`<option value="${d}"${s.ok ? "" : " disabled"}>${dayText(d)}${s.ok ? "" : " · " + s.why}</option>`);
    }
    $("pdate").innerHTML = opts.join("");
    const first = [...$("pdate").options].find((o) => !o.disabled);
    const k = $("pdate").querySelector(`option[value="${keep}"]:not([disabled])`);
    $("pdate").value = k ? keep : first ? first.value : "";
    $("pickup-hint").textContent = T(`สั่งล่วงหน้า ${c.lead} วันสำหรับของที่เลือก${c.custom ? " (เค้กตามแบบต้องใช้เวลา)" : ""}`,
      `${c.lead} days ahead for what you chose${c.custom ? " (custom designs take longer)" : ""}`);
    fillTimes();
  }
  function fillTimes() {
    const d = $("pdate").value, keep = $("ptime").value, out = [];
    for (let m = OPEN * 60; m < CLOSE * 60; m += SLOT) out.push(hhmm(m));
    $("ptime").innerHTML = d ? out.map((t) => `<option>${t}</option>`).join("") : "";
    if (out.includes(keep)) $("ptime").value = keep;
    const line = $("slotline"); line.textContent = "";
    if (!d) { line.textContent = T("ไม่มีวันว่างสำหรับของที่เลือก", "No free day for what you chose"); return; }
    const u = used(d), c = cart();
    [[T("เค้ก/ทาร์ต ว่าง", "Cakes left"), CAP.cake - u.cake - c.cake], [T("กล่องขนม ว่าง", "Boxes left"), CAP.box - u.box - c.box]].forEach(([l, n]) => {
      const s = document.createElement("span"); s.textContent = `${l}: ${Math.max(0, n)}`; line.append(s);
    });
  }
  $("pdate").addEventListener("change", fillTimes);

  /* ---- send (demo only) ---- */
  // "+66 81 234 5678" (phone autofill) and Thai digits both become 0812345678
  const thaiPhone = (v) => v.replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50).replace(/\D/g, "").replace(/^(?:00)?660?(?=\d{8,9}$)/, "0");
  const err = (t) => { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); };   // the phone dock would hide it
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                              // spam trap, same as the real page
    const c = cart(), name = $("name").value.trim(), phone = thaiPhone($("phone").value);
    if (!c.items.length) return err(T("เลือกของก่อน", "Choose something first"));
    if (!name) { err(T("กรุณาใส่ชื่อ", "Please enter your name")); return $("name").focus(); }
    if (!/^0\d{8,9}$/.test(phone)) { err(T("ใส่เบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0", "Enter a 9–10 digit phone number starting with 0")); return $("phone").focus(); }
    const ref = $("cref").value.trim();
    if (c.cake && ref && !/^https?:\/\/\S+$/i.test(ref)) { err(T("ลิงก์รูปต้องขึ้นต้นด้วย https://", "The picture link must start with https://")); return $("cref").focus(); }
    const date = $("pdate").value, time = $("ptime").value;
    if (!date || !time) return err(T("ไม่มีวันว่าง ลองลดจำนวนหรือเลือกของอย่างอื่น", "No free day. Try fewer items or something else"));
    if (!dayState(date, c).ok) { refreshDates(); return err(T("วันนั้นเต็มพอดี เลือกวันอื่น", "That day just filled up. Pick another day")); }
    const dep = depositOf(c.total);
    const o = { id: ++orderNo, name, phone, items: c.items, cake: c.cake, box: c.box, total: c.total, dep, rest: c.total - dep, date, time,
      flavour: c.cake ? $("flavour").selectedIndex : -1, ctext: c.cake ? $("ctext").value.trim() : "", cref: c.cake ? ref : "",
      note: $("note").value.trim(), step: "accept", accepted: false, started: false, cancelled: false, counted: false };
    showDone(o); addCard(o);
  });

  function showDone(o) {
    lastOrder = o; $("form").hidden = true; paintDone();
    $("line").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function paintDone() {
    const o = lastOrder, d = $("done"); if (!o || $("form").hidden === false) return;
    d.hidden = false; d.textContent = "";
    const add = (tag, cls, text, parent = d) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; parent.append(n); return n; };
    add("p", "", T("ได้รับออเดอร์แล้ว", "Order received"));
    add("div", "big", "#" + o.id);
    add("p", "", T(`รับวัน ${dayText(o.date)} เวลา ${o.time} น. · ยอด ${o.total.toLocaleString("en-US")} บาท`, `Pickup ${dayText(o.date)} at ${o.time} · total ${o.total.toLocaleString("en-US")} baht`));
    const dp = add("div", "deposit", "");
    add("b", "", T(`โอนมัดจำ ${o.dep.toLocaleString("en-US")} บาท เพื่อจองวัน (ที่เหลือ ${o.rest.toLocaleString("en-US")} บาท จ่ายตอนรับ)`, `Pay a ${o.dep.toLocaleString("en-US")} baht deposit to hold the day (${o.rest.toLocaleString("en-US")} baht more at pickup)`), dp);
    add("p", "small", T("พร้อมเพย์ของร้าน: 08x-xxx-xxxx (ตัวอย่าง) ร้านจะยืนยันวันรับในไลน์ก่อน แล้วจึงโอน", "Shop PromptPay: 08x-xxx-xxxx (sample). The shop confirms the day in LINE first, then you transfer."), dp);
    add("div", "qrbox", T("QR ตามยอด: ส่วนเสริม ฿500 ยังไม่ได้สร้างในตัวอย่างนี้", "QR with the exact amount: ฿500 add-on, not built in this demo"), dp);
    add("p", "small", T("โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้ในจอโทรศัพท์ด้านล่าง", "Demo mode: nothing was sent. See the shop's card on the phone below."));
    const again = add("button", "btn", T("สั่งอีกครั้ง", "Order again")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("order").scrollIntoView(); };
  }

  /* ---- LINE card (same fields and steps as the shop's real card: accept, deposit, ready, picked up) ---- */
  const STEPS = { accept: "รับ / Accept", deposit: "ได้รับมัดจำ / Deposit received", ready: "พร้อมรับ / Ready", picked: "รับแล้ว / Picked up" };
  const orders = [];
  function addCard(o) {
    const chat = $("chat");
    chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); o.el = el; orders.push(o); render(o);
    el.scrollIntoView({ block: "nearest" });
  }
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function count(o, sign) {
    const p = placed[o.date] || (placed[o.date] = { cake: 0, box: 0 });
    p.cake += sign * o.cake; p.box += sign * o.box; o.counted = sign > 0; refreshDates(); renderRules();
  }
  function render(o) {
    const el = o.el; el.textContent = "";
    const status = o.cancelled ? "ยกเลิก / Cancelled" : o.step === "accept" ? "ใหม่ / New" : o.step === "deposit" ? "ยืนยันวันแล้ว / Day confirmed"
      : o.step === "ready" ? "มัดจำแล้ว / Deposit paid" : o.step === "picked" ? "พร้อมรับ / Ready" : "รับแล้ว / Picked up";
    const hd = add(el, "div", "hd"); add(hd, "b", "", `ออเดอร์ #${o.id} / Order #${o.id}`); add(hd, "span", "", status);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${o.name}  ${o.phone.length === 10 ? o.phone.replace(/(\d{3})(\d{3})(\d+)/, "$1-$2-$3") : o.phone}`).style.fontWeight = 700;
    o.items.forEach((m) => add(bd, "div", "", `• ${m.th} / ${m.en} x${m.qty}`));
    const t = add(bd, "div", "tot"); add(t, "span", "", "รวม / Total"); add(t, "span", "", `${o.total.toLocaleString("en-US")} บาท`);
    add(bd, "div", "cap", "วันรับ / Pickup"); add(bd, "div", "", `${dayText(o.date)} ${o.time}`).style.fontWeight = 700;
    if (o.flavour >= 0) { add(bd, "div", "cap", "รสชาติ / Flavour"); add(bd, "div", "", `${FLAVOURS[o.flavour][0]} / ${FLAVOURS[o.flavour][1]}`); }
    if (o.ctext) { add(bd, "div", "cap", "ข้อความบนเค้ก / Text on cake"); add(bd, "div", "", o.ctext).style.fontWeight = 700; }
    if (o.cref) { add(bd, "div", "cap", "ลิงก์แบบ / Design link"); add(bd, "div", "", o.cref).style.wordBreak = "break-all"; }
    if (o.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", o.note); }
    add(bd, "div", "cap", "มัดจำ / Deposit");
    const paid = o.step === "ready" || o.step === "picked" || o.step === "done";
    add(bd, "div", "", `${o.dep.toLocaleString("en-US")} บาท · ${paid ? "ได้รับแล้ว / received" : "รอโอน / waiting"} · ค้าง ${o.rest.toLocaleString("en-US")} บาท / balance ${o.rest.toLocaleString("en-US")}`);
    if (o.step === "done" || o.cancelled) return;
    const ft = add(el, "div", "ft");
    const locked = o.step === "ready" && !o.started;             // Ready unlocks on the pickup day
    if (locked) {
      add(bd, "div", "cap", T(`ปุ่ม "พร้อมรับ" จะปลดล็อกในวันรับ (${dayText(o.date)})`, `The "Ready" button unlocks on the pickup day (${dayText(o.date)})`));
      const sim = add(ft, "button", "c", T("จำลอง: ถึงวันรับแล้ว", "Simulate: pickup day reached"));
      sim.onclick = () => { o.started = true; note(T(`⏰ ถึงวันรับของออเดอร์ #${o.id} แล้ว`, `⏰ Pickup day of order #${o.id} has come`)); render(o); };
    } else {
      const go = add(ft, "button", "p", STEPS[o.step === "ready" ? "ready" : o.step]);
      go.onclick = () => advance(o);
    }
    const c = add(ft, "button", "c", "ยกเลิก / Cancel");
    c.onclick = () => { if (o.counted) count(o, -1); o.cancelled = true; echo(`ยกเลิก #${o.id}`); render(o); };
  }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }
  function advance(o) {
    if (o.step === "accept") { o.accepted = true; o.step = "deposit"; count(o, 1); echo(`รับ #${o.id}`); }
    else if (o.step === "deposit") { o.step = "ready"; echo(`ได้รับมัดจำ #${o.id}`); }
    else if (o.step === "ready") { o.step = "picked"; echo(`พร้อมรับ #${o.id}`); }
    else { o.step = "done"; echo(`รับแล้ว #${o.id}`); }
    render(o);
  }

  /* ---- the baker's rules, shown as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => {
      el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    };
    const lead = {}; orderable.forEach((m) => (lead[m.lead] = lead[m.lead] || []).push(nm(m)));
    fill($("rules-lead"), [[T("คุกกี้ คัพเค้ก บราวนี่", "Cookies, cupcakes, brownies"), T("ล่วงหน้า 2 วัน", "2 days ahead")], [T("เค้ก ทาร์ต", "Cakes and tarts"), T("ล่วงหน้า 3 วัน", "3 days ahead")],
      [T("เค้กวันเกิดตามแบบ", "Custom birthday cakes"), T("ล่วงหน้า 5 วัน", "5 days ahead")],
      [T("วันปิดประจำ", "Closed weekdays"), T("จันทร์ อังคาร", "Mon, Tue")], [T("วันงดรับ", "Blocked dates"), T("31 ธ.ค. – 2 ม.ค.", "31 Dec – 2 Jan")]]);
    let next = addDays(bangkokToday(), 5); while (CLOSED_DOWS.includes(dow(next)) || BLOCKED[next]) next = addDays(next, 1);   // an open day
    const u = used(next), pl = placed[next] || { cake: 0, box: 0 };
    fill($("rules-cap"), [[T("เค้ก/ทาร์ต ต่อวัน", "Cakes and tarts per day"), String(CAP.cake)], [T("กล่องขนม ต่อวัน", "Boxes per day"), String(CAP.box)],
      [T(`ตัวอย่าง ${dayText(next)}: เค้กจองแล้ว`, `Example ${dayText(next)}: cakes booked`), `${u.cake} / ${CAP.cake}`],
      [T("ในนั้นที่ร้านรับในตัวอย่างนี้", "of which accepted in this demo"), String(pl.cake)], [T("มัดจำ", "Deposit"), `${DEPOSIT * 100}%`]]);
  }

  /* ---- start ---- */
  I18N.onChange(() => { buildBoard(); buildMenu(); buildFlavours(); updateTotal(); refreshDates(); renderRules(); err(""); paintDone(); orders.forEach(render);
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("ยังไม่มีออเดอร์<br>สั่งด้านบนแล้วการ์ดจะขึ้นที่นี่", "No orders yet<br>Order above and the card appears here"); });
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  let saved = "th"; try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
  I18N.set(saved);
})();
