/* DEMO pre-order. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   Same menu ids, pickup rules and card steps as order-system/ (Code.gs). Going live = a separate,
   reviewed step that happens in the client's own repo, never in this demo folder. */
(() => {
  // Opening hours come from HOURS in hours.js, so closed days and short Saturdays are never offered
  const PREP = 15, SLOT = 15, DAYS_AHEAD = 7, LEAD_MIN = 15;
  const MENU = [
    { id: "oliang",     name: "โอเลี้ยง", en: "Oliang",        price: 45 },
    { id: "icedcoffee", name: "กาแฟเย็นแก้วโหล", en: "Iced coffee in a jar", price: 55 },
    { id: "icedlatte",  name: "ลาเต้เย็น", en: "Iced latte",        price: 65 },
    { id: "hotlatte",   name: "ลาเต้ร้อน", en: "Hot latte",        price: 60 },
    { id: "americano",  name: "อเมริกาโน่", en: "Americano",       price: 55 },
    { id: "thaitea",    name: "ชาไทย", en: "Thai tea",           price: 50 },
  ];
  const $ = (id) => document.getElementById(id);
  const T = (th, en) => I18N.t(th, en);
  const qty = {};
  let ver = "full", mode = "asap", orderNo = 11;

  /* ---- menu ---- */
  const nm = (m) => T(m.name, m.en);
  function buildMenu() {
    $("o-menu").innerHTML = MENU.map((m) => `
    <div class="o-item${qty[m.id] > 0 ? " on" : ""}" id="row-${m.id}">
      <div><div class="nm">${nm(m)}</div><div class="price">${m.price.toLocaleString("en-US")} ${T("บาท", "baht")}</div></div>
      <div class="qty">
        <button type="button" data-id="${m.id}" data-step="-1" aria-label="${T("ลด", "Less")} ${nm(m)}">−</button>
        <span class="n" id="n-${m.id}">${qty[m.id] || 0}</span>
        <button type="button" data-id="${m.id}" data-step="1" aria-label="${T("เพิ่ม", "More")} ${nm(m)}">+</button>
      </div>
    </div>`).join("");
  }
  buildMenu();
  $("o-menu").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.id;
    qty[id] = Math.min(20, Math.max(0, (qty[id] || 0) + Number(b.dataset.step)));
    $("n-" + id).textContent = qty[id];
    $("row-" + id).classList.toggle("on", qty[id] > 0);
    updateTotal();
  });
  const chosen = () => MENU.filter((m) => qty[m.id] > 0).map((m) => ({ ...m, qty: qty[m.id] }));
  function updateTotal() {
    const it = chosen(), cups = it.reduce((s, m) => s + m.qty, 0);
    $("total").textContent = (it.reduce((s, m) => s + m.price * m.qty, 0)).toLocaleString("en-US");
    $("count").textContent = cups ? `${cups} ${T("แก้ว", cups === 1 ? "cup" : "cups")}` : T("ยังไม่ได้เลือก", "None yet");
    $("send").disabled = cups === 0;
  }

  /* ---- pickup (Bangkok time) ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  function bangkokNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { today: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dayText = (d) => { const [y, m, dd] = d.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); return T(`${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`, `${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`); };
  const hoursOf = (date) => HOURS[new Date(date + "T00:00:00Z").getUTCDay()];
  function slotsFor(date, now) {
    const h = date && hoursOf(date); if (!h) return [];
    let from = h[0] * 60;
    if (date === now.today) from = Math.max(from, Math.ceil((now.minutes + PREP) / SLOT) * SLOT);
    const out = []; for (let m = from; m <= h[1] * 60; m += SLOT) out.push(hhmm(m)); return out;
  }
  function refreshPickup() {
    const now = bangkokNow();
    const h = hoursOf(now.today), asapOk = !!h && now.minutes >= h[0] * 60 && now.minutes + PREP <= h[1] * 60;
    $("mode-asap").disabled = !asapOk;
    if (!asapOk && ver === "full") mode = "later";
    if (ver === "simple") mode = "asap";
    const keep = $("pdate").value, opts = [];
    for (let i = 0; i <= DAYS_AHEAD; i++) {
      const d = addDays(now.today, i);
      if (!slotsFor(d, now).length) continue;
      opts.push(`<option value="${d}">${i === 0 ? T("วันนี้", "Today") : i === 1 ? T("พรุ่งนี้", "Tomorrow") : dayText(d)}</option>`);
    }
    $("pdate").innerHTML = opts.join("");
    if (keep && $("pdate").querySelector(`option[value="${keep}"]`)) $("pdate").value = keep;
    fillTimes(now);
    $("pickup-hint").textContent = mode === "asap" ? T(`พร้อมรับประมาณ ${hhmm(now.minutes + PREP)} น.`, `Ready in about ${PREP} min (~${hhmm(now.minutes + PREP)})`)
      : asapOk ? "" : T("ตอนนี้ร้านปิดอยู่ เลือกวันและเวลารับได้", "Closed right now. Pick a day and time.");
    $("mode-asap").setAttribute("aria-pressed", mode === "asap");
    $("mode-later").setAttribute("aria-pressed", mode === "later");
    $("later-fields").hidden = mode !== "later";
  }
  function fillTimes(now) {
    const keep = $("ptime").value, s = slotsFor($("pdate").value, now || bangkokNow());
    $("ptime").innerHTML = s.map((t) => `<option>${t}</option>`).join("");
    if (s.includes(keep)) $("ptime").value = keep;
  }
  document.querySelector(".seg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    mode = b.dataset.mode; refreshPickup();
  });
  $("pdate").addEventListener("change", () => fillTimes());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshPickup(); });

  /* ---- the two versions ---- */
  function setVer(v) {
    ver = v;
    document.querySelectorAll(".mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ver === v));
    $("mode-later").hidden = v === "simple";
    document.querySelector(".seg").style.gridTemplateColumns = v === "simple" ? "1fr" : "1fr 1fr";
    $("ver-note").textContent = v === "simple"
      ? T("แบบง่าย: ลูกค้ารับเลยอย่างเดียว ร้านกดแค่ \"พร้อมรับ\" แล้ว \"รับแล้ว\" เหมาะร้านเล็กที่ไม่รับล่วงหน้า", "Simple: customers pick up ASAP only. The shop taps just \"Ready\" and \"Picked up\". Good for a small shop that takes no pre-orders.")
      : T("แบบเต็ม: ลูกค้าเลือกวันและเวลาได้ ร้านกด \"รับ\" ก่อน แล้ว \"พร้อมรับ\" แล้ว \"รับแล้ว\"", "Full: customers can pick a day and time. The shop taps \"Accept\", then \"Ready\", then \"Picked up\".");
    refreshPickup();
  }
  document.querySelector(".mode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setVer(b.dataset.ver); });

  /* ---- send (demo only) ---- */
  // "+66 81 234 5678" (phone autofill) and Thai digits both become 0812345678
  const thaiPhone = (v) => v.replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50).replace(/\D/g, "").replace(/^(?:00)?660?(?=\d{8,9}$)/, "0");
  const err = (t) => { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); };   // the phone dock would hide it
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    const name = $("name").value.trim(), phone = thaiPhone($("phone").value);
    if ($("website").value) return;                               // spam trap, same as the real page
    if (!name) { err(T("กรุณาใส่ชื่อ", "Please enter your name")); return $("name").focus(); }
    if (!/^0\d{8,9}$/.test(phone)) { err(T("ใส่เบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0", "Enter a 9–10 digit phone number starting with 0")); return $("phone").focus(); }
    const later = mode === "later";
    if (later && !$("ptime").value) return err(T("ไม่มีเวลาว่าง เลือกวันอื่น", "No time left, pick another day"));
    const now = bangkokNow();
    const date = $("pdate").value, time = $("ptime").value, at = hhmm(now.minutes + PREP);
    const pickup = () => later ? `${dayText(date)} ${time}` : T(`รับเลย ~${at}`, `ASAP ~${at}`);
    const items = chosen();
    const o = { id: ++orderNo, name, phone, items, total: items.reduce((s, m) => s + m.price * m.qty, 0),
      pickup, later, note: $("note").value.trim(), step: ver === "full" ? "accept" : "ready", started: !later };
    showDone(o); addCard(o);
  });

  let lastOrder = null;
  function showDone(o) {
    lastOrder = o; $("form").hidden = true; paintDone();
    document.getElementById("line").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function paintDone() {
    const o = lastOrder, d = $("done"); if (!o || $("form").hidden === false) return;
    d.hidden = false;
    d.innerHTML = `<p>${T("ได้รับออเดอร์แล้ว", "Order received")}</p><div class="big"></div><p></p><p class="small">${T("โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้ในจอโทรศัพท์ด้านล่าง", "Demo mode: nothing was sent. See the shop's card on the phone below.")}</p>
      <button class="btn" type="button" id="again">${T("สั่งอีกครั้ง", "Order again")}</button>`;
    d.querySelector(".big").textContent = "#" + o.id;
    d.querySelectorAll("p")[1].textContent = T(`ยอด ${o.total.toLocaleString("en-US")} บาท จ่ายตอนรับที่ร้าน · รับเวลา ${o.pickup()}`, `Total ${o.total.toLocaleString("en-US")} baht, pay at pickup · pickup ${o.pickup()}`);
    $("again").onclick = () => { d.hidden = true; $("form").hidden = false; $("order").scrollIntoView(); };
  }

  /* ---- LINE card (same fields and steps as orderCard in Code.gs) ---- */
  const STEPS = { accept: ["รับ / Accept", "ยืนยันแล้ว"], ready: ["พร้อมรับ / Ready", "พร้อมรับ"], picked: ["รับแล้ว / Picked up", "รับแล้ว"] };
  let addCard = function (o) {
    const chat = $("chat");
    if (chat.querySelector(".empty")) chat.innerHTML = "";
    const el = document.createElement("div"); el.className = "card";
    chat.appendChild(el); o.el = el; render(o);
    el.scrollIntoView({ block: "nearest" });
  }
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function render(o) {
    const el = o.el; el.textContent = "";
    const status = o.step === "accept" ? "ใหม่ / New" : o.step === "ready" ? (o.accepted ? "ยืนยันแล้ว / Accepted" : "ใหม่ / New")
      : o.step === "picked" ? "พร้อมรับ / Ready" : o.cancelled ? "ยกเลิก / Cancelled" : "รับแล้ว / Picked up";
    const hd = add(el, "div", "hd"); add(hd, "b", "", `ออเดอร์ #${o.id} / Order #${o.id}`); add(hd, "span", "", status);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${o.name}  ${o.phone.length === 10 ? o.phone.replace(/(\d{3})(\d{3})(\d+)/, "$1-$2-$3") : o.phone}`).style.fontWeight = 700;
    o.items.forEach((m) => add(bd, "div", "", `• ${nm(m)} x${m.qty}`));
    const t = add(bd, "div", "tot"); add(t, "span", "", "รวม / Total"); add(t, "span", "", `${o.total.toLocaleString("en-US")} บาท`);
    add(bd, "div", "cap", "รับเวลา / Pickup"); add(bd, "div", "", o.pickup()).style.fontWeight = 700;
    if (o.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", o.note); }
    add(bd, "div", "cap", "การชำระเงิน / Payment"); add(bd, "div", "", "จ่ายตอนรับ / Pay at pickup");
    if (o.step === "done" || o.cancelled) return;
    const ft = add(el, "div", "ft");
    const locked = o.later && o.accepted && !o.started;           // later order: Ready unlocks LEAD_MIN before pickup
    if (locked) {
      add(bd, "div", "cap", T(`การ์ดใบที่ 2 พร้อมปุ่ม "พร้อมรับ" จะมา ${LEAD_MIN} นาทีก่อนเวลารับ`, `A 2nd card with the "Ready" button comes ${LEAD_MIN} min before pickup`));
      const sim = add(ft, "button", "c", T("จำลอง: ถึงเวลาเริ่มทำ", "Simulate: start time reached")); sim.onclick = () => { o.started = true; note(T(`⏰ ใกล้เวลารับ #${o.id}`, `⏰ Pickup soon #${o.id}`)); render(o); };
    } else {
      const [label] = STEPS[o.step];
      const go = add(ft, "button", "p", label);
      go.onclick = () => advance(o);
    }
    const c = add(ft, "button", "c", "ยกเลิก / Cancel");
    c.onclick = () => { o.cancelled = true; echo(`ยกเลิก #${o.id}`); render(o); };
  }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }
  function advance(o) {
    if (o.step === "accept") { o.accepted = true; o.step = "ready"; echo(`รับ #${o.id}`); }
    else if (o.step === "ready") { o.step = "picked"; echo(`พร้อมรับ #${o.id}`); }
    else { o.step = "done"; echo(`รับแล้ว #${o.id}`); }
    render(o);
  }

  const orders = [];
  const _add = addCard; // keep a list so cards can be redrawn in the other language
  addCard = (o) => { orders.push(o); _add(o); };
  I18N.onChange(() => { const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("ยังไม่มีออเดอร์<br>สั่งด้านบนแล้วการ์ดจะขึ้นที่นี่", "No orders yet<br>Order above and the card appears here");
    buildMenu(); updateTotal(); setVer(ver); err(""); paintDone(); orders.forEach(render); });
  setVer("full");
  refreshPickup();
  updateTotal();
  I18N.apply();
})();
