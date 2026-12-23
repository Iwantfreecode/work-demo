/* DEMO pre-order for a lunch box shop. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the shop's settings block: order cut-off time, closed weekdays, blocked dates
   and a daily limit of boxes. The LINE card follows the real order-system card (accept, ready, handed over, paid).
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the shop's settings (one block, edited per shop) ---- */
  const OPEN = 11, CLOSE = 14, SLOT = 30, DAYS_AHEAD = 30;      // delivery or pickup windows 11:00 to 13:30
  const CUTOFF = 15, BIG_ORDER = 10;                            // order before 15:00 for the next working day; 10+ boxes: 2 days ahead
  const CLOSED_DOWS = [0, 6];                                   // Sunday, Saturday
  const BLOCKED = { "2026-12-10": ["วันรัฐธรรมนูญ", "Constitution Day"], "2026-12-31": ["หยุดปีใหม่", "New Year break"], "2027-01-01": ["หยุดปีใหม่", "New Year break"] };
  const CAP = 60;                                               // boxes cooked per day
  const MENU = [
    { id: "chicken", th: "ข้าวมันไก่",                    en: "Chicken rice (khao man gai)",              price: 60, kind: "box", tag: "best" },
    { id: "stirfry", th: "ไก่ผัดผักราดข้าว",              en: "Stir-fried chicken and vegetables on rice", price: 65, kind: "box" },
    { id: "prawn",   th: "ข้าวผัดกุ้ง",                   en: "Prawn fried rice",                          price: 75, kind: "box" },
    { id: "egg",     th: "ข้าวไข่ดาว กับข้าวประจำวัน",    en: "Fried egg rice with today's side",          price: 55, kind: "box" },
    { id: "three",   th: "ชุดกับข้าว 3 อย่าง แบ่งช่อง",   en: "Three-dish box",                            price: 85, kind: "box", tag: "best" },
    { id: "soup",    th: "ชุดซุป ข้าว ผักลวก",            en: "Soup, rice and blanched vegetables",        price: 70, kind: "box", tag: "new" },
    { id: "fruit",   th: "ชุดผลไม้ตามฤดู ถ้วยเล็ก",       en: "Seasonal fruit cup",                        price: 30, kind: "add" },
    { id: "water",   th: "น้ำดื่ม",                       en: "Drinking water",                            price: 10, kind: "add" },
    { id: "curry",   th: "ชุดแกงเขียวหวานไก่",            en: "Green curry chicken set",                   price: 80, kind: "box", out: true },
  ];

  const $ = (id) => document.getElementById(id);
  const T = (th, en) => I18N.t(th, en);
  const nm = (m) => T(m.th, m.en);
  const orderable = MENU.filter((m) => !m.out);
  const qty = {};
  let orderNo = 41, lastOrder = null;
  const placed = {};                                            // date -> boxes counted from orders the shop accepted in this demo

  /* ---- Bangkok dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  function bangkokNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayText = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return T(`${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`, `${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`); };
  const dayNo = (d) => { const [y, m, dd] = d.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };
  const closedDay = (d) => CLOSED_DOWS.includes(dow(d)) || !!BLOCKED[d];

  /* ---- capacity: sample bookings (made up, fixed per date) plus orders the shop accepted in this demo ---- */
  const SAMPLE_BOXES = [12, 40, 25, 60, 33, 8, 50, 20, 45];
  const SPLIT = [["chicken", .30], ["stirfry", .20], ["prawn", .15], ["egg", .10], ["three", .25]];   // how the sample boxes divide by dish
  const sampleUsed = (d) => SAMPLE_BOXES[(dayNo(d) * 5) % SAMPLE_BOXES.length];
  const used = (d) => sampleUsed(d) + (placed[d] || 0);
  function sampleSplit(d) {
    const n = sampleUsed(d), out = {}; let left = n;
    SPLIT.forEach(([id, share]) => { out[id] = Math.floor(n * share); left -= out[id]; });
    out.chicken += left; return out;
  }
  function cart() {
    const items = orderable.filter((m) => qty[m.id] > 0).map((m) => ({ ...m, qty: qty[m.id] }));
    const boxes = items.filter((m) => m.kind === "box").reduce((s, m) => s + m.qty, 0);
    const adds = items.filter((m) => m.kind === "add").reduce((s, m) => s + m.qty, 0);
    return { items, boxes, adds, total: items.reduce((s, m) => s + m.price * m.qty, 0) };
  }
  /* lead: 1 working day (2 for 10+ boxes), one more day once today's cut-off has passed. Counts working days, so a Saturday order for 1 box is a Monday day. */
  function firstDay(c) {
    let lead = (c.boxes >= BIG_ORDER ? 2 : 1) + (bangkokNow().hour >= CUTOFF ? 1 : 0), d = bangkokNow().date;
    while (lead > 0) { d = addDays(d, 1); if (!closedDay(d)) lead--; }
    return d;
  }
  function dayState(d, c) {
    if (CLOSED_DOWS.includes(dow(d))) return { ok: false, why: T("ปิด", "closed") };
    if (BLOCKED[d]) return { ok: false, why: T(BLOCKED[d][0], BLOCKED[d][1]) };
    const left = CAP - used(d);
    if (c.boxes > left) return { ok: false, why: T("เต็ม", "full"), left };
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
      r.querySelector(".price").textContent = `${m.price.toLocaleString("en-US")} ${T("บาท ต่อ" + (m.kind === "box" ? "กล่อง" : "ชิ้น"), "baht each")}`;
      const [less, more] = r.querySelectorAll("button");
      less.textContent = "−"; more.textContent = "+";
      less.setAttribute("aria-label", `${T("ลด", "Less")} ${nm(m)}`); more.setAttribute("aria-label", `${T("เพิ่ม", "More")} ${nm(m)}`);
    });
  }
  $("o-menu").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.id;
    qty[id] = Math.min(200, Math.max(0, (qty[id] || 0) + Number(b.dataset.step)));
    $("n-" + id).textContent = qty[id];
    $("row-" + id).classList.toggle("on", qty[id] > 0);
    updateTotal(); refreshDates();
  });
  function updateTotal() {
    const c = cart();
    $("total").textContent = c.total.toLocaleString("en-US");
    $("count").textContent = c.boxes + c.adds ? `${c.boxes} ${T("กล่อง", "boxes")}${c.adds ? ` + ${c.adds} ${T("ชิ้นเสริม", "extras")}` : ""} · ${T("จ่ายโอนหรือเงินสด", "transfer or cash")}` : T("ยังไม่ได้เลือก", "None yet");
    $("send").disabled = c.boxes === 0;
  }

  /* ---- day and time ---- */
  function refreshDates() {
    const c = cart(), start = firstDay(c), keep = $("pdate").value, opts = [];
    for (let i = 0; i <= DAYS_AHEAD; i++) {
      const d = addDays(start, i), s = dayState(d, c);
      opts.push(`<option value="${d}"${s.ok ? "" : " disabled"}>${dayText(d)}${s.ok ? "" : " · " + s.why}</option>`);
    }
    $("pdate").innerHTML = opts.join("");
    const first = [...$("pdate").options].find((o) => !o.disabled);
    const k = $("pdate").querySelector(`option[value="${keep}"]:not([disabled])`);
    $("pdate").value = k ? keep : first ? first.value : "";
    const late = bangkokNow().hour >= CUTOFF;
    $("pickup-hint").textContent = c.boxes >= BIG_ORDER
      ? T(`${BIG_ORDER} กล่องขึ้นไปสั่งล่วงหน้า 2 วันทำการ`, `${BIG_ORDER} boxes or more need 2 working days`)
      : T(`สั่งก่อน ${CUTOFF}:00 รับวันทำการถัดไป${late ? " (ตอนนี้เลยเวลาแล้ว จึงเริ่มวันถัดไปอีกวัน)" : ""}`,
          `Order before ${CUTOFF}:00 for the next working day${late ? " (it is past that time now, so one day later)" : ""}`);
    fillTimes();
  }
  function fillTimes() {
    const d = $("pdate").value, keep = $("ptime").value, out = [];
    for (let m = OPEN * 60; m < CLOSE * 60; m += SLOT) out.push(hhmm(m));
    $("ptime").innerHTML = d ? out.map((t) => `<option>${t}</option>`).join("") : "";
    if (out.includes(keep)) $("ptime").value = keep;
    const line = $("slotline"); line.textContent = "";
    if (!d) { line.textContent = T("ไม่มีวันว่างสำหรับจำนวนที่เลือก", "No free day for that many boxes"); return; }
    const s = document.createElement("span"); s.textContent = `${T("กล่องที่เหลือ", "Boxes left")}: ${Math.max(0, CAP - used(d) - cart().boxes)} / ${CAP}`; line.append(s);
  }
  $("pdate").addEventListener("change", fillTimes);
  function modeChange() { $("spot-wrap").hidden = $("mode").value !== "deliver"; }
  $("mode").addEventListener("change", modeChange);

  /* ---- send (demo only) ---- */
  // "+66 81 234 5678" (phone autofill) and Thai digits both become 0812345678
  const thaiPhone = (v) => v.replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50).replace(/\D/g, "").replace(/^(?:00)?660?(?=\d{8,9}$)/, "0");
  const err = (t) => { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); };   // the phone dock would hide it
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                              // spam trap, same as the real page
    const c = cart(), name = $("name").value.trim(), phone = thaiPhone($("phone").value);
    if (!c.boxes) return err(T("เลือกข้าวกล่องก่อน", "Choose at least one lunch box first"));
    if (!name) { err(T("กรุณาใส่ชื่อ", "Please enter your name")); return $("name").focus(); }
    if (!/^0\d{8,9}$/.test(phone)) { err(T("ใส่เบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0", "Enter a 9–10 digit phone number starting with 0")); return $("phone").focus(); }
    const deliver = $("mode").value === "deliver", spot = $("spot").value.trim();
    if (deliver && !spot) { err(T("กรุณาใส่ตึกและชั้นที่ให้ส่ง", "Please enter the building and floor")); return $("spot").focus(); }
    const date = $("pdate").value, time = $("ptime").value;
    if (!date || !time) return err(T("ไม่มีวันว่าง ลองลดจำนวนกล่อง", "No free day. Try fewer boxes"));
    if (!dayState(date, c).ok) { refreshDates(); return err(T("วันนั้นเต็มพอดี เลือกวันอื่น", "That day just filled up. Pick another day")); }
    const o = { id: ++orderNo, name, phone, items: c.items, boxes: c.boxes, total: c.total, date, time, deliver, spot: deliver ? spot : "", pay: $("pay").value,
      note: $("note").value.trim(), step: "accept", started: false, cancelled: false, counted: false };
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
    add("p", "", T(`${o.deliver ? "ส่ง" : "รับ"}วัน ${dayText(o.date)} เวลา ${o.time} น. · ${o.boxes} กล่อง · ยอด ${o.total.toLocaleString("en-US")} บาท`, `${o.deliver ? "Delivery" : "Pickup"} ${dayText(o.date)} at ${o.time} · ${o.boxes} boxes · total ${o.total.toLocaleString("en-US")} baht`));
    const dp = add("div", "deposit", "");
    if (o.pay === "transfer") {
      add("b", "", T(`โอน ${o.total.toLocaleString("en-US")} บาท ก่อนวันส่ง หรือส่งสลิปในแชท`, `Transfer ${o.total.toLocaleString("en-US")} baht before the day, or send the slip in the chat`), dp);
      add("p", "small", T("พร้อมเพย์ของร้าน: 08x-xxx-xxxx (ตัวอย่าง) ร้านจะยืนยันวันในไลน์ก่อน แล้วจึงโอน", "Shop PromptPay: 08x-xxx-xxxx (sample). The shop confirms the day in LINE first, then you transfer."), dp);
      add("div", "qrbox", T("QR ตามยอด: ส่วนเสริม ฿500 ยังไม่ได้สร้างในตัวอย่างนี้", "QR with the exact amount: ฿500 add-on, not built in this demo"), dp);
    } else add("b", "", T(`จ่ายเงินสด ${o.total.toLocaleString("en-US")} บาท ตอนรับกล่อง`, `Pay ${o.total.toLocaleString("en-US")} baht in cash when you receive the boxes`), dp);
    add("p", "small", T("โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้ในจอโทรศัพท์ด้านล่าง", "Demo mode: nothing was sent. See the shop's card on the phone below."));
    const again = add("button", "btn", T("สั่งอีกครั้ง", "Order again")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("order").scrollIntoView(); };
  }

  /* ---- LINE card (same fields and steps as the shop's real card: accept, ready, handed over, paid) ---- */
  const STEPS = { accept: "รับ / Accept", ready: "พร้อมส่ง / Ready", handed: "ส่งมอบแล้ว / Handed over", paid: "รับเงินแล้ว / Paid" };
  const ORDER = ["accept", "ready", "handed", "paid", "done"];
  const orders = [];
  function addCard(o) {
    const chat = $("chat");
    chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); o.el = el; orders.push(o); render(o);
    el.scrollIntoView({ block: "nearest" });
    renderSummary();
  }
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function count(o, sign) {
    placed[o.date] = (placed[o.date] || 0) + sign * o.boxes; o.counted = sign > 0; refreshDates(); renderRules(); renderSummary();
  }
  function render(o) {
    const el = o.el; el.textContent = "";
    const status = o.cancelled ? "ยกเลิก / Cancelled" : o.step === "accept" ? "ใหม่ / New" : o.step === "ready" ? "รับแล้ว / Accepted"
      : o.step === "handed" ? "พร้อมส่ง / Ready" : o.step === "paid" ? "ส่งมอบแล้ว / Handed over" : "จ่ายแล้ว / Paid";
    const hd = add(el, "div", "hd"); add(hd, "b", "", `ออเดอร์ #${o.id} / Order #${o.id}`); add(hd, "span", "", status);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${o.name}  ${o.phone.length === 10 ? o.phone.replace(/(\d{3})(\d{3})(\d+)/, "$1-$2-$3") : o.phone}`).style.fontWeight = 700;
    o.items.forEach((m) => add(bd, "div", "", `• ${m.th} / ${m.en} x${m.qty}`));
    const t = add(bd, "div", "tot"); add(t, "span", "", "รวม / Total"); add(t, "span", "", `${o.total.toLocaleString("en-US")} บาท`);
    add(bd, "div", "cap", o.deliver ? "วันส่ง / Delivery" : "วันรับ / Pickup"); add(bd, "div", "", `${dayText(o.date)} ${o.time}`).style.fontWeight = 700;
    if (o.deliver) { add(bd, "div", "cap", "จุดส่ง / Deliver to"); add(bd, "div", "", o.spot); }
    if (o.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", o.note); }
    add(bd, "div", "cap", "การจ่ายเงิน / Payment");
    const paidNow = o.step === "done";
    add(bd, "div", "", `${o.pay === "transfer" ? "โอน / transfer" : "เงินสด / cash"} · ${paidNow ? "ได้รับแล้ว / received" : "ยังไม่ได้รับ / not yet"}`);
    if (o.step === "done" || o.cancelled) return;
    const ft = add(el, "div", "ft");
    const locked = o.step === "ready" && !o.started;             // Ready unlocks on the delivery day
    if (locked) {
      add(bd, "div", "cap", T(`ปุ่ม "พร้อมส่ง" จะปลดล็อกในวันส่ง (${dayText(o.date)})`, `The "Ready" button unlocks on the day (${dayText(o.date)})`));
      const sim = add(ft, "button", "c", T("จำลอง: ถึงวันส่งแล้ว", "Simulate: the day has come"));
      sim.onclick = () => { o.started = true; note(T(`⏰ ถึงวันส่งของออเดอร์ #${o.id} แล้ว`, `⏰ The day of order #${o.id} has come`)); render(o); };
    } else {
      const go = add(ft, "button", "p", STEPS[o.step]);
      go.onclick = () => advance(o);
    }
    const c = add(ft, "button", "c", "ยกเลิก / Cancel");
    c.onclick = () => { if (o.counted) count(o, -1); o.cancelled = true; echo(`ยกเลิก #${o.id}`); render(o); renderSummary(); };
  }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }
  function advance(o) {
    if (o.step === "accept") { o.step = "ready"; count(o, 1); echo(`รับ #${o.id}`); }
    else if (o.step === "ready") { o.step = "handed"; echo(`พร้อมส่ง #${o.id}`); }
    else if (o.step === "handed") { o.step = "paid"; echo(`ส่งมอบแล้ว #${o.id}`); }
    else { o.step = "done"; echo(`รับเงินแล้ว #${o.id}`); }
    render(o); renderSummary();
  }

  /* ---- daily summary: the LINE message (same wording as the real one) and the cook list for one day ---- */
  function sumDays() {
    const today = bangkokNow().date, out = []; let i = 1;
    while (out.length < 8 && i < 40) { const d = addDays(today, i++); if (!closedDay(d)) out.push(d); }
    return out;
  }
  function buildSumSelect() {
    const sel = $("sumday"), keep = sel.value, days = sumDays();
    sel.innerHTML = days.map((d) => `<option value="${d}">${dayText(d)}</option>`).join("");
    sel.value = days.includes(keep) ? keep : days[0];
  }
  function renderSummary() {
    const d = $("sumday").value; if (!d) return;
    const live = orders.filter((o) => o.date === d && !o.cancelled);
    const accepted = live.filter((o) => o.step !== "accept");
    const paid = accepted.filter((o) => o.step === "done");
    const pending = accepted.filter((o) => o.step !== "done");
    const sales = paid.reduce((s, o) => s + o.total, 0);
    const line = [
      `📊 สรุป / Summary ${dayText(d)} (ครัวมะลิ)`,
      `ออเดอร์ที่รับในตัวอย่างนี้ / Orders accepted here: ${accepted.length}`,
      `ยอดขาย / Sales: ${sales.toLocaleString()} บาท (เฉพาะที่ส่งมอบและรับเงินแล้ว / handed over and paid only)`,
      pending.length ? `ยังค้าง / Pending: ${pending.map((o) => "#" + o.id).join(" ")}` : "ไม่มีออเดอร์ค้าง / Nothing pending ✓",
    ].join("\n");
    $("sum-line").textContent = line;

    const base = sampleSplit(d), mine = {};
    accepted.forEach((o) => o.items.forEach((m) => { mine[m.id] = (mine[m.id] || 0) + m.qty; }));
    const ids = [...new Set([...SPLIT.map((s) => s[0]), ...Object.keys(mine)])];
    const rows = ids.map((id) => ({ m: MENU.find((x) => x.id === id), a: base[id] || 0, b: mine[id] || 0 }));
    const tbl = $("cook-rows"); tbl.replaceChildren();
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      [nm(r.m), r.a, r.b, r.a + r.b].forEach((v, i) => { const td = document.createElement(i ? "td" : "th"); if (!i) td.scope = "row"; td.textContent = v; tr.append(td); });
      tbl.append(tr);
    });
    const boxes = rows.filter((r) => r.m.kind === "box").reduce((s, r) => s + r.a + r.b, 0);
    $("cook-total").textContent = `${T("ต้องทำรวม", "Boxes to cook")}: ${boxes} / ${CAP}`;
    const run = $("cook-run"); run.replaceChildren();
    if (!accepted.length) run.textContent = T("ยังไม่มีออเดอร์จากหน้านี้ที่ร้านรับแล้ว รับออเดอร์ในจอโทรศัพท์ด้านบนแล้วรายการจะขึ้นที่นี่", "No order from this page has been accepted yet. Accept one on the phone above and it shows up here.");
    [...accepted].sort((a, b) => a.time.localeCompare(b.time)).forEach((o) => {
      const li = document.createElement("div"); li.className = "row";
      const a = document.createElement("span"), b = document.createElement("b");
      a.textContent = `${o.time}  ${o.name}${o.deliver ? " · " + o.spot : T(" · มารับเอง", " · pickup")}`; b.textContent = `${o.boxes} ${T("กล่อง", "boxes")}`; li.append(a, b); run.append(li);
    });
  }
  $("sumday").addEventListener("change", renderSummary);

  /* ---- the shop's rules, shown as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => {
      el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    };
    fill($("rules-lead"), [[T("เวลาตัดรอบสั่ง", "Order cut-off"), `${CUTOFF}:00`], [T("สั่งก่อนตัดรอบ รับได้", "Ordered before cut-off"), T("วันทำการถัดไป", "next working day")],
      [T(`${BIG_ORDER} กล่องขึ้นไป`, `${BIG_ORDER} boxes or more`), T("ล่วงหน้า 2 วันทำการ", "2 working days ahead")],
      [T("วันปิดประจำ", "Closed weekdays"), T("เสาร์ อาทิตย์", "Sat, Sun")], [T("วันงดรับ", "Blocked dates"), T("10 ธ.ค. · 31 ธ.ค. · 1 ม.ค.", "10 Dec · 31 Dec · 1 Jan")]]);
    const next = sumDays()[3], pl = placed[next] || 0;
    fill($("rules-cap"), [[T("กล่องต่อวัน", "Boxes per day"), String(CAP)],
      [T(`ตัวอย่าง ${dayText(next)}: จองแล้ว`, `Example ${dayText(next)}: booked`), `${sampleUsed(next) + pl} / ${CAP}`],
      [T("ในนั้นที่ร้านรับในตัวอย่างนี้", "of which accepted in this demo"), String(pl)], [T("เวลาส่ง/รับ", "Delivery or pickup windows"), `${hhmm(OPEN * 60)}–${hhmm(CLOSE * 60)}`],
      [T("สรุปส่งใน LINE", "Summary sent in LINE"), "21:00"]]);
  }

  /* ---- start ---- */
  I18N.onChange(() => { buildBoard(); buildMenu(); updateTotal(); refreshDates(); modeChange(); buildSumSelect(); renderRules(); renderSummary(); err(""); paintDone(); orders.forEach(render);
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("ยังไม่มีออเดอร์<br>สั่งด้านบนแล้วการ์ดจะขึ้นที่นี่", "No orders yet<br>Order above and the card appears here"); });
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  let saved = "th"; try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
  I18N.set(saved);
})();
