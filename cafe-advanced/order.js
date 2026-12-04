/* DEMO pre-order. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   Same menu ids, pickup rules and card steps as order-system/ (Code.gs). Going live = a separate,
   reviewed step that happens in the client's own repo, never in this demo folder. */
(() => {
  const OPEN = 7, CLOSE = 16, PREP = 15, SLOT = 15, DAYS_AHEAD = 7, LEAD_MIN = 15;
  const MENU = [
    { id: "oliang",     name: "โอเลี้ยง",        price: 45 },
    { id: "icedcoffee", name: "กาแฟเย็นแก้วโหล", price: 55 },
    { id: "icedlatte",  name: "ลาเต้เย็น",        price: 65 },
    { id: "hotlatte",   name: "ลาเต้ร้อน",        price: 60 },
    { id: "americano",  name: "อเมริกาโน่",       price: 55 },
    { id: "thaitea",    name: "ชาไทย",           price: 50 },
  ];
  const $ = (id) => document.getElementById(id);
  const qty = {};
  let ver = "full", mode = "asap", orderNo = 11;

  /* ---- menu ---- */
  $("o-menu").innerHTML = MENU.map((m) => `
    <div class="o-item" id="row-${m.id}">
      <div><div class="nm">${m.name}</div><div class="price">${m.price} บาท</div></div>
      <div class="qty">
        <button type="button" data-id="${m.id}" data-step="-1" aria-label="ลด ${m.name}">−</button>
        <span class="n" id="n-${m.id}">0</span>
        <button type="button" data-id="${m.id}" data-step="1" aria-label="เพิ่ม ${m.name}">+</button>
      </div>
    </div>`).join("");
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
    $("total").textContent = it.reduce((s, m) => s + m.price * m.qty, 0);
    $("count").textContent = cups ? `${cups} แก้ว` : "ยังไม่ได้เลือก";
    $("send").disabled = cups === 0;
  }

  /* ---- pickup (Bangkok time) ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  function bangkokNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { today: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dayText = (d) => { const [y, m, dd] = d.split("-").map(Number); return `${TH_DAYS[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]} ${dd} ${TH_MONTHS[m - 1]}`; };
  function slotsFor(date, now) {
    let from = OPEN * 60;
    if (date === now.today) from = Math.max(from, Math.ceil((now.minutes + PREP) / SLOT) * SLOT);
    const out = []; for (let m = from; m <= CLOSE * 60; m += SLOT) out.push(hhmm(m)); return out;
  }
  function refreshPickup() {
    const now = bangkokNow();
    const asapOk = now.minutes >= OPEN * 60 && now.minutes + PREP <= CLOSE * 60;
    $("mode-asap").disabled = !asapOk;
    if (!asapOk && ver === "full") mode = "later";
    if (ver === "simple") mode = "asap";
    const keep = $("pdate").value, opts = [];
    for (let i = 0; i <= DAYS_AHEAD; i++) {
      const d = addDays(now.today, i);
      if (!slotsFor(d, now).length) continue;
      opts.push(`<option value="${d}">${i === 0 ? "วันนี้" : i === 1 ? "พรุ่งนี้" : dayText(d)}</option>`);
    }
    $("pdate").innerHTML = opts.join("");
    if (keep && $("pdate").querySelector(`option[value="${keep}"]`)) $("pdate").value = keep;
    fillTimes(now);
    const open = `${hhmm(OPEN * 60)}–${hhmm(CLOSE * 60)}`;
    $("pickup-hint").textContent = mode === "asap" ? `พร้อมรับประมาณ ${hhmm(now.minutes + PREP)} น.`
      : asapOk ? "" : `ร้านปิดอยู่ (เปิด ${open}) เลือกวันและเวลารับได้`;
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
      ? "แบบง่าย: ลูกค้ารับเลยอย่างเดียว ร้านกดแค่ \"พร้อมรับ\" แล้ว \"รับแล้ว\" เหมาะร้านเล็กที่ไม่รับล่วงหน้า"
      : "แบบเต็ม: ลูกค้าเลือกวันและเวลาได้ ร้านกด \"รับ\" ก่อน แล้ว \"พร้อมรับ\" แล้ว \"รับแล้ว\"";
    refreshPickup();
  }
  document.querySelector(".mode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setVer(b.dataset.ver); });

  /* ---- send (demo only) ---- */
  const err = (t) => { $("error").textContent = t; };
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    const name = $("name").value.trim(), phone = $("phone").value.replace(/\D/g, "");
    if ($("website").value) return;                               // spam trap, same as the real page
    if (!name) { err("กรุณาใส่ชื่อ"); return $("name").focus(); }
    if (phone.length < 9 || phone.length > 10) { err("เบอร์โทรไม่ถูกต้อง"); return $("phone").focus(); }
    const later = mode === "later";
    if (later && !$("ptime").value) return err("ไม่มีเวลาว่าง เลือกวันอื่น");
    const now = bangkokNow();
    const pickup = later ? `${dayText($("pdate").value)} ${$("ptime").value}` : `รับเลย ~${hhmm(now.minutes + PREP)}`;
    const items = chosen();
    const o = { id: ++orderNo, name, phone, items, total: items.reduce((s, m) => s + m.price * m.qty, 0),
      pickup, later, note: $("note").value.trim(), step: ver === "full" ? "accept" : "ready", started: !later };
    showDone(o); addCard(o);
  });

  function showDone(o) {
    $("form").hidden = true;
    const d = $("done"); d.hidden = false;
    d.innerHTML = `<p>ได้รับออเดอร์แล้ว</p><div class="big"></div><p></p><p class="small">โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้ในจอโทรศัพท์ด้านล่าง</p>
      <button class="btn" type="button" id="again">สั่งอีกครั้ง</button>`;
    d.querySelector(".big").textContent = "#" + o.id;
    d.querySelectorAll("p")[1].textContent = `ยอด ${o.total} บาท จ่ายตอนรับที่ร้าน · รับเวลา ${o.pickup}`;
    $("again").onclick = () => { d.hidden = true; $("form").hidden = false; $("order").scrollIntoView(); };
    document.getElementById("line").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  /* ---- LINE card (same fields and steps as orderCard in Code.gs) ---- */
  const STEPS = { accept: ["รับ / Accept", "ยืนยันแล้ว"], ready: ["พร้อมรับ / Ready", "พร้อมรับ"], picked: ["รับแล้ว / Picked up", "รับแล้ว"] };
  function addCard(o) {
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
    o.items.forEach((m) => add(bd, "div", "", `• ${m.name} x${m.qty}`));
    const t = add(bd, "div", "tot"); add(t, "span", "", "รวม / Total"); add(t, "span", "", `${o.total} บาท`);
    add(bd, "div", "cap", "รับเวลา / Pickup"); add(bd, "div", "", o.pickup).style.fontWeight = 700;
    if (o.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", o.note); }
    add(bd, "div", "cap", "การชำระเงิน / Payment"); add(bd, "div", "", "จ่ายตอนรับ / Pay at pickup");
    if (o.step === "done" || o.cancelled) return;
    const ft = add(el, "div", "ft");
    const locked = o.later && o.accepted && !o.started;           // later order: Ready unlocks LEAD_MIN before pickup
    if (locked) {
      add(bd, "div", "cap", `การ์ดใบที่ 2 พร้อมปุ่ม "พร้อมรับ" จะมา ${LEAD_MIN} นาทีก่อนเวลารับ`);
      const sim = add(ft, "button", "c", "จำลอง: ถึงเวลาเริ่มทำ"); sim.onclick = () => { o.started = true; note(`⏰ ใกล้เวลารับ #${o.id}`); render(o); };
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

  setVer("full");
  refreshPickup();
})();
