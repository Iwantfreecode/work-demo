/* DEMO booking for a hair salon. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the shop's settings block: opening hours, last start, clean-up time
   between customers, each barber's days off, breaks and skills, how far ahead to book, and the deposit for long
   services. Existing bookings are SAMPLE data made from the date, so every day looks believable.
   The LINE card follows the order-system card (new, confirm, arrived, paid). A time picked here is held as
   "waiting" until the shop confirms it, and freed again if the shop declines.
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the shop's settings (one block, edited per shop) ---- */
  const OPEN = 10 * 60, CLOSE = 20 * 60, LAST_START = 19 * 60;   // minutes from midnight
  const STEP = 30, CLEAN = 10;                                  // start times every 30 min; 10 min to sweep and reset the chair
  const LEAD = 60, DAYS_AHEAD = 14, BIG = 120;                  // book at least 1 hour ahead; 2-hour services from tomorrow
  const CLOSED_DOWS = [3];                                      // Wednesday
  const BLOCKED = { "2026-12-31": ["หยุดสิ้นปี", "Year-end break"], "2027-01-01": ["หยุดปีใหม่", "New Year"] };
  const DEPOSIT = 300;                                          // baht, for services of 2 hours or more
  const SERVICES = [
    { id: "men",    th: "ตัดผมชาย",              en: "Men's haircut",                  min: 40,  price: 200,  tag: "best" },
    { id: "menw",   th: "ตัดผมชาย สระ",          en: "Men's haircut and wash",         min: 60,  price: 280 },
    { id: "shave",  th: "โกนหนวดผ้าร้อน",        en: "Hot-towel shave",                min: 45,  price: 250 },
    { id: "kids",   th: "ตัดผมเด็ก ไม่เกิน 12 ปี", en: "Kids' haircut (under 12)",       min: 30,  price: 150 },
    { id: "women",  th: "ตัดผมหญิง สระ ไดร์",     en: "Women's cut, wash and blow-dry", min: 60,  price: 450 },
    { id: "blow",   th: "สระ ไดร์",              en: "Wash and blow-dry",              min: 45,  price: 250 },
    { id: "colour", th: "ทำสีทั้งหัว",            en: "Full colour",                    min: 150, price: 1500, from: true },
    { id: "perm",   th: "ดัดผม",                 en: "Perm",                           min: 180, price: 1800, from: true, tag: "new" },
  ];
  const BARBERS = [
    { id: "ton",  th: "พี่ต้น", en: "Ton",  can: ["men", "menw", "shave", "kids"],          off: [],  brk: [13 * 60, 14 * 60] },
    { id: "fon",  th: "พี่ฝน", en: "Fon",  can: ["women", "blow", "colour", "perm", "men"], off: [1], brk: [12 * 60 + 30, 13 * 60 + 30] },
    { id: "boss", th: "บอส",   en: "Boss", can: ["men", "menw", "kids", "shave"],          off: [0], brk: [14 * 60, 15 * 60] },
  ];

  const $ = (id) => document.getElementById(id);
  const T = (th, en) => I18N.t(th, en);
  const nm = (x) => T(x.th, x.en);
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const svcById = (id) => SERVICES.find((s) => s.id === id);
  const barberById = (id) => BARBERS.find((b) => b.id === id);
  const durText = (min) => { const h = Math.floor(min / 60), m = min % 60; return T([h ? `${h} ชม.` : "", m ? `${m} นาที` : ""].filter(Boolean).join(" "), [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ")); };

  /* ---- Bangkok dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function bangkokNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayNo = (d) => { const [y, m, dd] = d.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };
  const dayText = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return T(`${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`, `${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`); };
  const dayBoth = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]} / ${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`; };
  const shopClosed = (d) => CLOSED_DOWS.includes(dow(d)) || !!BLOCKED[d];
  const works = (b, d) => !shopClosed(d) && !b.off.includes(dow(d));

  /* ---- busy time: sample bookings (made up, fixed per date) + breaks + bookings made in this demo ---- */
  const sampleCache = {};
  function sampleBusy(d, bi) {
    const key = d + bi; if (sampleCache[key]) return sampleCache[key];
    let seed = (dayNo(d) * 31 + bi * 977) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const b = BARBERS[bi], out = [];
    const busyDay = dow(d) === 0 || dow(d) === 6 ? 0.5 : 0.35;       // weekends are fuller
    /* most days leave one longer gap (3.5 hours) somewhere, like a real book, so colour and perm can still fit */
    const n = dayNo(d) + bi, gap = n % 4 ? [10 * 60, 15 * 60, 15 * 60 + 30][n % 3] : -1, inGap = (a, e) => gap >= 0 && a < gap + 210 && e > gap;
    for (let t = OPEN; t <= LAST_START;) {
      if (t < b.brk[1] && t + STEP > b.brk[0]) { t = b.brk[1]; continue; }
      if (rnd() < busyDay) {
        const s = svcById(b.can[Math.floor(rnd() * b.can.length)]);
        const end = t + s.min + CLEAN;
        if (end > CLOSE || (t < b.brk[1] && end > b.brk[0]) || inGap(t, end)) { t += STEP; continue; }
        out.push({ s: t, e: end, svc: s.id, kind: "sample" });
        t = Math.ceil(end / STEP) * STEP;
      } else t += STEP;
    }
    return (sampleCache[key] = out);
  }
  const bookings = [];                                           // made in this demo
  let bookingNo = 57;
  function busy(d, bi) {
    const b = BARBERS[bi];
    const mine = bookings.filter((x) => x.date === d && x.b === b.id && x.state !== "declined").map((x) => ({ s: x.s, e: x.e, kind: "demo", x }));
    return [...sampleBusy(d, bi), { s: b.brk[0], e: b.brk[1], kind: "break" }, ...mine];
  }
  /* Can barber bi start service svc at minute t on day d? */
  function fits(d, bi, svc, t) {
    const b = BARBERS[bi], now = bangkokNow();
    if (!works(b, d) || !b.can.includes(svc.id)) return false;
    if (t < OPEN || t > LAST_START || t + svc.min > CLOSE) return false;
    if (d === now.date && t < now.min + LEAD) return false;
    const end = t + svc.min + CLEAN;
    return !busy(d, bi).some((x) => t < x.e && end > x.s);
  }
  function earliestDay(svc) {
    const now = bangkokNow();
    return svc.min >= BIG ? addDays(now.date, 1) : now.date;
  }
  /* Free start times for a service on a day: for one barber, or for "anyone" (the barber with the fewest bookings that day gets it) */
  function freeStarts(d, svc, who) {
    if (d < earliestDay(svc)) return [];
    const idx = who === "any" ? BARBERS.map((_, i) => i) : [BARBERS.findIndex((b) => b.id === who)];
    const load = (i) => busy(d, i).filter((x) => x.kind !== "break").length;
    const order = [...idx].sort((a, b) => load(a) - load(b));
    const out = [];
    for (let t = OPEN; t <= LAST_START; t += STEP) {
      const bi = order.find((i) => fits(d, i, svc, t));
      if (bi !== undefined) out.push({ t, bi });
    }
    return out;
  }

  /* ---- state of the form ---- */
  let svcId = "men", who = "any", day = null, start = null, lastBooking = null;

  /* ---- service board (top of the page) ---- */
  function buildBoard() {
    const half = Math.ceil(SERVICES.length / 2);
    $("menu-grid").replaceChildren(...[SERVICES.slice(0, half), SERVICES.slice(half)].map((list) => {
      const col = document.createElement("div");
      list.forEach((s) => {
        const row = document.createElement("div"); row.className = "item";
        const name = document.createElement("span"); name.className = "name"; name.textContent = nm(s);
        if (s.tag) { const b = document.createElement("span"); b.className = "hot"; b.textContent = s.tag === "best" ? T("ยอดนิยม", "Popular") : T("ใหม่", "New"); name.append(" ", b); }
        const dur = document.createElement("span"); dur.className = "dur"; dur.textContent = durText(s.min); name.append(dur);
        const price = document.createElement("span"); price.className = "price";
        if (s.from) { const sm = document.createElement("small"); sm.textContent = T("เริ่ม ", "from "); price.append(sm); }
        price.append(s.price.toLocaleString("en-US"));
        row.append(name, price); col.append(row);
      });
      return col;
    }));
  }

  /* ---- step 1: service ---- */
  function buildServices() {
    $("b-svc").replaceChildren(...SERVICES.map((s) => {
      const l = document.createElement("label"); l.className = "opt" + (s.id === svcId ? " on" : "");
      const i = document.createElement("input"); i.type = "radio"; i.name = "svc"; i.value = s.id; i.checked = s.id === svcId;
      const a = document.createElement("span"); a.className = "nm"; a.textContent = nm(s);
      const b = document.createElement("span"); b.className = "mt"; b.textContent = `${durText(s.min)} · ${s.from ? T("เริ่ม ", "from ") : ""}${s.price.toLocaleString("en-US")} ${T("บาท", "baht")}${s.min >= BIG ? T(` · มัดจำ ${DEPOSIT}`, ` · ${DEPOSIT} deposit`) : ""}`;
      l.append(i, a, b);
      return l;
    }));
  }
  $("b-svc").addEventListener("change", (e) => {
    svcId = e.target.value; start = null;
    const s = svcById(svcId);
    if (who !== "any" && !barberById(who).can.includes(s.id)) who = "any";
    buildServices(); buildBarbers(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 2: barber. One who does not do this service is greyed out, and tapping says why ---- */
  function buildBarbers() {
    const s = svcById(svcId);
    const opts = [{ id: "any", th: "ใครก็ได้ที่ว่าง", en: "Anyone free" }, ...BARBERS];
    $("b-who").replaceChildren(...opts.map((b) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "chip"; btn.dataset.id = b.id;
      const can = b.id === "any" || b.can.includes(s.id);
      btn.textContent = nm(b);
      btn.setAttribute("aria-pressed", String(b.id === who));
      if (!can) { btn.classList.add("muted"); btn.setAttribute("aria-disabled", "true"); }
      return btn;
    }));
    $("who-hint").textContent = "";
  }
  $("b-who").addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.getAttribute("aria-disabled") === "true") {
      const b = barberById(btn.dataset.id), s = svcById(svcId);
      const doers = BARBERS.filter((x) => x.can.includes(s.id)).map(nm).join(T(" หรือ ", " or "));
      $("who-hint").textContent = T(`${nm(b)} ไม่รับงาน “${s.th}” เลือก ${doers} หรือ “ใครก็ได้”`, `${nm(b)} does not do ${s.en.toLowerCase()}. Pick ${doers}, or “Anyone”.`);
      return;
    }
    who = btn.dataset.id; start = null; buildBarbers(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 3: day. Closed, day off and full days are shown but cannot be picked ---- */
  function days() { const t = bangkokNow().date; return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(t, i)); }
  function dayInfo(d) {
    const s = svcById(svcId);
    if (CLOSED_DOWS.includes(dow(d))) return { ok: false, why: T("ร้านปิด", "Closed") };
    if (BLOCKED[d]) return { ok: false, why: T(BLOCKED[d][0], BLOCKED[d][1]) };
    if (who !== "any" && !works(barberById(who), d)) return { ok: false, why: T("ช่างหยุด", "Day off") };
    if (d < earliestDay(s)) return { ok: false, why: T("จองล่วงหน้า", "Book ahead") };
    const n = freeStarts(d, s, who).length;
    return n ? { ok: true, n, why: T(`ว่าง ${n}`, `${n} free`) } : { ok: false, why: T("เต็ม", "Full") };
  }
  function buildDays() {
    const list = days();
    if (!day || !dayInfo(day).ok) day = list.find((d) => dayInfo(d).ok) || null;
    $("b-day").replaceChildren(...list.map((d) => {
      const info = dayInfo(d), btn = document.createElement("button");
      btn.type = "button"; btn.className = "day"; btn.dataset.d = d; btn.disabled = !info.ok;
      btn.setAttribute("aria-pressed", String(d === day));
      const [, m, dd] = d.split("-").map(Number), w = dow(d);
      btn.innerHTML = `<span class="w"></span><span class="n"></span><span class="f"></span>`;
      btn.querySelector(".w").textContent = d === bangkokNow().date ? T("วันนี้", "Today") : T(TH_DAYS[w], EN_DAYS[w]);
      btn.querySelector(".n").textContent = dd;
      btn.querySelector(".f").textContent = info.why;
      btn.setAttribute("aria-label", `${dayText(d)}, ${info.why}`);
      return btn;
    }));
  }
  $("b-day").addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn || btn.disabled) return;
    day = btn.dataset.d; start = null; buildDays(); buildTimes(); summary();
  });

  /* ---- step 4: start time. Only times that really fit are offered ---- */
  function buildTimes() {
    const box = $("b-time"), s = svcById(svcId);
    if (!day) { box.replaceChildren(); $("time-hint").textContent = T("ไม่มีวันว่างใน 14 วันข้างหน้า ลองเลือกช่างคนอื่น", "No free day in the next 14 days. Try another barber"); return; }
    const list = freeStarts(day, s, who);
    if (start && !list.some((x) => x.t === start.t)) start = null;
    box.replaceChildren(...list.map((x) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip time"; b.dataset.t = x.t; b.dataset.bi = x.bi;
      b.textContent = hhmm(x.t);
      b.setAttribute("aria-pressed", String(!!start && start.t === x.t));
      return b;
    }));
    $("time-hint").textContent = T(`${dayText(day)} · ใช้เวลา ${durText(s.min)} ร้านเปิด ${hhmm(OPEN)}–${hhmm(CLOSE)}`, `${dayText(day)} · takes ${durText(s.min)}. Open ${hhmm(OPEN)}–${hhmm(CLOSE)}`);
  }
  $("b-time").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    start = { t: Number(b.dataset.t), bi: Number(b.dataset.bi) };
    [...$("b-time").children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    summary();
  });

  /* ---- summary line + send button ---- */
  function summary() {
    const s = svcById(svcId), el = $("b-sum");
    if (!start) { el.textContent = T("เลือกเวลาเพื่อดูสรุป", "Pick a time to see the summary"); $("send").disabled = true; return; }
    const b = BARBERS[start.bi];
    el.textContent = T(`${s.th} กับ${b.th} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(start.t + s.min)} · ${s.from ? "เริ่ม " : ""}${s.price.toLocaleString("en-US")} บาท${s.min >= BIG ? ` · มัดจำ ${DEPOSIT} บาท` : ""}`,
      `${s.en} with ${b.en} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(start.t + s.min)} · ${s.from ? "from " : ""}${s.price.toLocaleString("en-US")} baht${s.min >= BIG ? ` · ${DEPOSIT} baht deposit` : ""}`);
    $("send").disabled = false;
  }
  // "+66 81 234 5678" (phone autofill) and Thai digits both become 0812345678
  const thaiPhone = (v) => v.replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50).replace(/\D/g, "").replace(/^(?:00)?660?(?=\d{8,9}$)/, "0");
  function err(t) { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); }   // the phone dock would hide it

  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                                   // honeypot: bots fill hidden fields
    const name = $("name").value.trim(), phone = thaiPhone($("phone").value), s = svcById(svcId);
    if (!start) return err(T("เลือกเวลาก่อน", "Pick a time first"));
    if (!name) { $("name").focus(); return err(T("ใส่ชื่อของคุณ", "Enter your name")); }
    if (!/^0\d{8,9}$/.test(phone)) { $("phone").focus(); return err(T("ใส่เบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0", "Enter a 9–10 digit phone number starting with 0")); }
    if (!fits(day, start.bi, s, start.t)) { buildDays(); buildTimes(); return err(T("เวลานี้เพิ่งถูกจองไป เลือกเวลาอื่น", "That time was just taken. Pick another")); }
    const x = { id: ++bookingNo, svc: s.id, b: BARBERS[start.bi].id, date: day, s: start.t, e: start.t + s.min + CLEAN, name, phone,
      note: $("note").value.trim(), deposit: s.min >= BIG ? DEPOSIT : 0, depPaid: false, state: "new" };
    bookings.push(x); lastBooking = x;
    addCard(x); showDone();
    start = null; buildDays(); buildTimes(); summary();
    if ([...$("sched-day").options].some((o) => o.value === x.date)) $("sched-day").value = x.date;   // show the booked day on the schedule
    drawSchedule();
  });

  function showDone() {
    $("form").hidden = true; paintDone();
    $("done").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function paintDone() {
    const x = lastBooking, d = $("done"); if (!x || !$("form").hidden) return;
    const s = svcById(x.svc), b = barberById(x.b);
    d.hidden = false; d.textContent = "";
    const add = (tag, cls, text, parent = d) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; parent.append(n); return n; };
    add("p", "", x.state === "declined" ? T("ร้านเลื่อนคิวนี้ไม่ได้ ลองเลือกเวลาอื่น", "The shop could not take this one. Please pick another time")
      : x.state === "new" ? T("ส่งคำขอจองแล้ว รอร้านยืนยัน", "Booking sent, waiting for the shop to confirm") : T("ร้านยืนยันคิวแล้ว", "The shop has confirmed your booking"));
    add("div", "big", `#${x.id}`);
    add("p", "", `${nm(s)} · ${nm(b)} · ${dayText(x.date)} ${hhmm(x.s)}–${hhmm(x.s + s.min)}`);
    if (x.deposit) {
      const dp = add("div", "deposit", "");
      add("b", "", T(`มัดจำ ${x.deposit} บาท หลังร้านยืนยัน หักจากราคาวันนัด`, `${x.deposit} baht deposit after the shop confirms, taken off the price on the day`), dp);
      add("p", "small", T("พร้อมเพย์ของร้าน: 08x-xxx-xxxx (ตัวอย่าง) ยกเลิกก่อน 1 วันได้มัดจำคืน", "Shop PromptPay: 08x-xxx-xxxx (sample). Cancel a day before to get it back."), dp);
    }
    add("p", "small", T("โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้รับในจอโทรศัพท์ด้านล่าง ร้านจริงส่งข้อความเตือนก่อนนัด 1 วัน", "Demo mode: nothing was sent. See the card the shop gets on the phone below. A real shop sends a reminder a day before."));
    const again = add("button", "btn", T("จองอีกคิว", "Book another")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("book").scrollIntoView(); };
  }

  /* ---- the shop's LINE card: new → confirm (or decline) → arrived → done and paid ---- */
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function addCard(x) {
    const chat = $("chat"); chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); x.el = el; render(x);
  }
  const STATUS = { new: "ใหม่ รอยืนยัน / New", ok: "ยืนยันแล้ว / Confirmed", here: "ลูกค้ามาแล้ว / Arrived", done: "เสร็จ รับเงินแล้ว / Done, paid", declined: "ปฏิเสธ / Declined", noshow: "ไม่มา / No-show" };
  function render(x) {
    const el = x.el; el.textContent = "";
    const s = svcById(x.svc), b = barberById(x.b);
    const hd = add(el, "div", "hd"); add(hd, "b", "", `คิว #${x.id} / Booking #${x.id}`); add(hd, "span", "", STATUS[x.state]);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${x.name}  ${x.phone.length === 10 ? x.phone.replace(/(\d{3})(\d{3})(\d+)/, "$1-$2-$3") : x.phone}`).style.fontWeight = 700;
    add(bd, "div", "", `${s.th} / ${s.en}`);
    add(bd, "div", "cap", "ช่าง / Barber"); add(bd, "div", "", `${b.th} / ${b.en}`);
    add(bd, "div", "cap", "วันเวลา / When"); add(bd, "div", "", `${dayBoth(x.date)} ${hhmm(x.s)}–${hhmm(x.s + s.min)}`).style.fontWeight = 700;
    if (x.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", x.note); }
    const t = add(bd, "div", "tot"); add(t, "span", "", "ราคา / Price"); add(t, "span", "", `${s.from ? "เริ่ม " : ""}${s.price.toLocaleString("en-US")} บาท`);
    if (x.deposit) { add(bd, "div", "cap", "มัดจำ / Deposit"); add(bd, "div", "", `${x.deposit} บาท · ${x.depPaid ? "ได้รับแล้ว / received" : "ยังไม่ได้รับ / not yet"}`); }
    if (["done", "declined", "noshow"].includes(x.state)) return;
    const ft = add(el, "div", "ft");
    const btn = (label, cls, fn) => { const k = add(ft, "button", cls, label); k.type = "button"; k.onclick = fn; return k; };
    if (x.state === "new") {
      btn("ยืนยันคิว / Confirm", "p", () => { x.state = "ok"; echo(`ยืนยัน #${x.id}`); update(x); });
      btn("ปฏิเสธ คืนเวลา / Decline", "c", () => { x.state = "declined"; echo(`ปฏิเสธ #${x.id}`); update(x); });
      return;
    }
    if (x.deposit && !x.depPaid) btn(`ได้รับมัดจำ ${x.deposit} / Deposit received`, "c", () => { x.depPaid = true; echo(`มัดจำ #${x.id}`); update(x); });
    const isDay = x.date === bangkokNow().date || x.started;
    if (!isDay) {
      add(bd, "div", "cap", T(`ปุ่ม "ลูกค้ามาแล้ว" ใช้ได้ในวันนัด (${dayText(x.date)})`, `"Arrived" unlocks on the day (${dayText(x.date)})`));
      btn(T("จำลอง: ถึงวันนัดแล้ว", "Simulate: the day has come"), "c", () => { x.started = true; note(T(`⏰ วันนี้มีนัด #${x.id} ${hhmm(x.s)}`, `⏰ Booking #${x.id} is today at ${hhmm(x.s)}`)); render(x); });
      return;
    }
    if (x.state === "ok") {
      btn("ลูกค้ามาแล้ว / Arrived", "p", () => { x.state = "here"; echo(`มาแล้ว #${x.id}`); update(x); });
      btn("ลูกค้าไม่มา / No-show", "c", () => { x.state = "noshow"; echo(`ไม่มา #${x.id}`); update(x); });
    } else if (x.state === "here") btn("เสร็จ รับเงินแล้ว / Done, paid", "p", () => { x.state = "done"; echo(`เสร็จ #${x.id}`); update(x); });
  }
  function update(x) { render(x); buildDays(); buildTimes(); summary(); drawSchedule(); paintDone(); }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }

  /* ---- the day's chair schedule (what the shop sees on a tablet in the morning) ---- */
  function schedDays() { return days().filter((d) => !shopClosed(d)).slice(0, 7); }
  function buildSchedSelect() {
    const sel = $("sched-day"), keep = sel.value, list = schedDays();
    sel.innerHTML = list.map((d) => `<option value="${d}"></option>`).join("");
    [...sel.options].forEach((o) => { o.textContent = dayText(o.value); });
    sel.value = list.includes(keep) ? keep : list[0];
  }
  function drawSchedule() {
    const d = $("sched-day").value; if (!d) return;
    const span = CLOSE - OPEN, pct = (m) => `${((m - OPEN) / span) * 100}%`;
    const hours = []; for (let h = OPEN; h <= CLOSE; h += 60) hours.push(h);
    $("sched-hours").replaceChildren(...hours.map((h) => { const s = document.createElement("span"); s.style.left = pct(h); s.textContent = hhmm(h); return s; }));
    let count = 0, booked = 0;
    $("sched-rows").replaceChildren(...BARBERS.map((b, bi) => {
      const row = document.createElement("div"); row.className = "srow";
      const who = document.createElement("div"); who.className = "swho"; who.textContent = nm(b); row.append(who);
      const lane = document.createElement("div"); lane.className = "lane";
      if (!works(b, d)) { const off = document.createElement("div"); off.className = "blk off"; off.style.left = "0"; off.style.width = "100%"; off.textContent = T("หยุด", "Day off"); lane.append(off); }
      else busy(d, bi).forEach((x) => {
        const k = document.createElement("div");
        const label = x.kind === "break" ? T("พัก", "Break") : x.kind === "demo" ? `#${x.x.id} ${x.x.name}` : nm(svcById(x.svc));
        k.className = "blk " + (x.kind === "demo" ? (x.x.state === "new" ? "wait" : "mine") : x.kind);
        k.style.left = pct(x.s); k.style.width = `calc(${((x.e - x.s) / span) * 100}% - 2px)`;
        k.textContent = label; k.title = `${hhmm(x.s)}–${hhmm(x.e - (x.kind === "break" ? 0 : CLEAN))} ${label}`;
        if (x.kind !== "break") { count++; booked += x.e - x.s; }
        lane.append(k);
      });
      row.append(lane); return row;
    }));
    const open = BARBERS.filter((b) => works(b, d)).length * (span - 60);
    $("sched-sum").textContent = T(`${dayText(d)} · ${count} คิว · เก้าอี้ถูกใช้ ${Math.round((booked / Math.max(open, 1)) * 100)}% ของเวลาทำงาน`, `${dayText(d)} · ${count} bookings · chairs busy ${Math.round((booked / Math.max(open, 1)) * 100)}% of working time`);
  }
  $("sched-day").addEventListener("change", drawSchedule);

  /* ---- the shop's rules, as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    fill($("rules-time"), [[T("เปิด", "Open"), `${hhmm(OPEN)}–${hhmm(CLOSE)}`], [T("คิวสุดท้าย", "Last start"), hhmm(LAST_START)], [T("เวลาเริ่มทุก", "Start times every"), durText(STEP)],
      [T("เก็บเก้าอี้หลังลูกค้าแต่ละคน", "Reset time after each customer"), durText(CLEAN)], [T("จองล่วงหน้าอย่างน้อย", "Book at least"), durText(LEAD)], [T("จองได้ไกลสุด", "Book up to"), T(`${DAYS_AHEAD} วัน`, `${DAYS_AHEAD} days`)],
      [T("ปิดประจำ", "Closed"), T("วันพุธ · 31 ธ.ค. · 1 ม.ค.", "Wednesday · 31 Dec · 1 Jan")], [T(`บริการ ${durText(BIG)} ขึ้นไป`, `Services of ${durText(BIG)} or more`), T(`จองก่อน 1 วัน มัดจำ ${DEPOSIT} บาท`, `a day ahead, ${DEPOSIT} baht deposit`)]]);
    fill($("rules-team"), BARBERS.map((b) => [nm(b), `${b.can.map((id) => nm(svcById(id))).join(", ")} · ${T("พัก", "break")} ${hhmm(b.brk[0])}–${hhmm(b.brk[1])}${b.off.length ? ` · ${T("หยุด", "off")} ${b.off.map((w) => T(TH_DAYS[w], EN_DAYS[w])).join(", ")}` : ""}`]));
  }

  /* ---- start ---- */
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  I18N.onChange(() => {
    buildBoard(); buildServices(); buildBarbers(); buildDays(); buildTimes(); summary(); err("");
    buildSchedSelect(); drawSchedule(); renderRules(); paintDone(); bookings.forEach((x) => x.el && render(x));
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("ยังไม่มีคิวจากหน้านี้<br>จองด้านบนแล้วการ์ดจะขึ้นที่นี่", "No bookings from this page yet<br>Book above and the card appears here");
  });
  let saved = "th"; try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
  I18N.set(saved);
})();
