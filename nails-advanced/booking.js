/* DEMO booking for a nail studio. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the studio's settings block: opening hours, tool-cleaning time between
   customers, each tech's days off, breaks and skills (only some do extensions or full art), the 2 pedicure chairs,
   extra time for the design and for taking old gel or extensions off, how far ahead to book, and the deposit for
   extension sets. Prices are STARTING prices, so the page shows an estimate and the tech confirms on the day.
   Existing bookings are SAMPLE data made from the date, so every day looks believable.
   The LINE card follows the order-system card (new, confirm, arrived, paid). A time picked here is held as
   "waiting" until the studio confirms it, and freed again if the studio declines.
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the studio's settings (one block, edited per shop) ---- */
  const OPEN = 10 * 60, CLOSE = 20 * 60;                        // minutes from midnight; every set must finish by closing
  const STEP = 30, CLEAN = 10;                                  // start times every 30 min; 10 min to clean tools and the table
  const LEAD = 60, DAYS_AHEAD = 14;                             // book at least 1 hour ahead
  const CLOSED_DOWS = [2];                                      // Tuesday
  const BLOCKED = { "2026-12-31": ["หยุดสิ้นปี", "Year-end break"], "2027-01-01": ["หยุดปีใหม่", "New Year"] };
  const DEPOSIT = 300;                                          // baht, for extension sets (booked from tomorrow)
  const CHAIRS = 2;                                             // pedicure chairs with foot basins
  const SERVICES = [
    { id: "gel",    th: "ทาสีเจลมือ",                en: "Gel colour, hands",             min: 60,  price: 350,  art: true, tag: "best" },
    { id: "gelft",  th: "ทาสีเจลเท้า",               en: "Gel colour, feet",              min: 60,  price: 400,  art: true, chair: true },
    { id: "both",   th: "ทาสีเจลมือและเท้า",          en: "Gel colour, hands and feet",    min: 120, price: 700,  art: true, chair: true },
    { id: "pvc",    th: "ต่อเล็บ PVC พร้อมทาสีเจล",    en: "PVC extensions with gel colour", min: 120, price: 800,  art: true, ext: true },
    { id: "gelx",   th: "ต่อเล็บเจล",                en: "Gel extensions",                min: 150, price: 1200, art: true, ext: true },
    { id: "trim",   th: "ตัดแต่งเล็บ ดูแลหนัง",        en: "Nail trim and cuticle care",    min: 30,  price: 200 },
    { id: "hspa",   th: "สปามือ",                    en: "Hand spa",                      min: 45,  price: 350 },
    { id: "fspa",   th: "สปาเท้า",                    en: "Foot spa",                      min: 60,  price: 450,  chair: true, tag: "new" },
  ];
  /* design levels and old nails to take off: extra minutes and a starting add-on price */
  const ARTS = [{ id: 0, th: "สีพื้น", en: "Plain", min: 0, price: 0 }, { id: 1, th: "ลายเรียบ", en: "Simple", min: 15, price: 150 },
    { id: 2, th: "ลายกลาง", en: "Medium", min: 30, price: 300 }, { id: 3, th: "ลายเต็ม", en: "Full art", min: 60, price: 500 }];
  const OFFS = [{ id: "none", th: "เล็บเปล่า", en: "Bare nails", min: 0, price: 0 }, { id: "gel", th: "เจลเก่า", en: "Old gel", min: 20, price: 100 },
    { id: "ext", th: "เล็บต่อเก่า", en: "Old extensions", min: 30, price: 200 }];
  const BARBERS = [   // the nail techs (the name BARBERS is kept from the shared booking code)
    { id: "nan",  th: "พี่แนน", en: "Nan",  can: ["gel", "gelft", "both", "trim", "hspa", "pvc"],        art: 3, off: [],  brk: [13 * 60, 14 * 60] },
    { id: "mew",  th: "พี่มิว", en: "Mew",  can: ["gel", "pvc", "gelx", "trim"],                         art: 3, off: [1], brk: [12 * 60 + 30, 13 * 60 + 30] },
    { id: "toey", th: "ใบเตย", en: "Toey", can: ["gel", "gelft", "both", "trim", "hspa", "fspa"],        art: 1, off: [4], brk: [14 * 60, 15 * 60] },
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

  /* ---- the current choice: service + design + old nails ---- */
  let artId = 0, offId = "none";
  const artOf = (s) => (s.art ? ARTS[artId] : ARTS[0]);
  const offOf = (s) => (s.id === "trim" || s.id === "fspa" ? OFFS[0] : OFFS.find((o) => o.id === offId));
  const total = (s) => s.min + artOf(s).min + offOf(s).min;
  const estimate = (s) => s.price + artOf(s).price + offOf(s).price;

  /* ---- busy time: sample bookings (made up, fixed per date) + breaks + bookings made in this demo ---- */
  const sampleCache = {};
  function sampleBusy(d, bi) {
    const key = d + bi; if (sampleCache[key]) return sampleCache[key];
    let seed = (dayNo(d) * 31 + bi * 977) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const b = BARBERS[bi], out = [];
    const busyDay = dow(d) === 0 || dow(d) === 6 ? 0.5 : 0.35;       // weekends are fuller
    /* most days leave one longer gap (4.5 hours) somewhere, like a real book, so a long extension set can still fit */
    const n = dayNo(d) + bi, gap = n % 4 ? [10 * 60, 15 * 60, 15 * 60 + 30][n % 3] : -1, inGap = (a, e) => gap >= 0 && a < gap + 270 && e > gap;   // 4.5 hours: room for a long extension set
    for (let t = OPEN; t < CLOSE;) {
      if (t < b.brk[1] && t + STEP > b.brk[0]) { t = b.brk[1]; continue; }
      if (rnd() < busyDay) {
        const s = svcById(b.can[Math.floor(rnd() * b.can.length)]);
        const end = t + s.min + CLEAN;
        if (end > CLOSE || (t < b.brk[1] && end > b.brk[0]) || inGap(t, end)) { t += STEP; continue; }
        out.push({ s: t, e: end, svc: s.id, kind: "sample", chair: !!s.chair });
        t = Math.ceil(end / STEP) * STEP;
      } else t += STEP;
    }
    return (sampleCache[key] = out);
  }
  const bookings = [];                                           // made in this demo
  let bookingNo = 57;
  function busy(d, bi) {
    const b = BARBERS[bi];
    const mine = bookings.filter((x) => x.date === d && x.b === b.id && x.state !== "declined").map((x) => ({ s: x.s, e: x.e, kind: "demo", x, chair: !!svcById(x.svc).chair }));
    return [...sampleBusy(d, bi), { s: b.brk[0], e: b.brk[1], kind: "break" }, ...mine];
  }
  /* Can tech bi do it? (the skill, and full art only for techs who paint it) */
  const able = (b, svc) => b.can.includes(svc.id) && artOf(svc).id <= b.art;
  /* Pedicure chairs in use at some point between a and e, by every tech */
  const chairsBusy = (d, a, e) => BARBERS.reduce((n, _, i) => n + busy(d, i).filter((x) => x.chair && a < x.e && e > x.s).length, 0);
  /* Can tech bi start service svc (with the chosen design and removal) at minute t on day d? */
  function fits(d, bi, svc, t, len = total(svc)) {
    const b = BARBERS[bi], now = bangkokNow();
    if (!works(b, d) || !able(b, svc)) return false;
    if (t < OPEN || t + len > CLOSE) return false;
    if (d === now.date && t < now.min + LEAD) return false;
    const end = t + len + CLEAN;
    if (busy(d, bi).some((x) => t < x.e && end > x.s)) return false;
    return !svc.chair || chairsBusy(d, t, end) < CHAIRS;
  }
  function earliestDay(svc) {
    const now = bangkokNow();
    return svc.ext ? addDays(now.date, 1) : now.date;
  }
  /* Free start times for a service on a day: for one barber, or for "anyone" (the barber with the fewest bookings that day gets it) */
  function freeStarts(d, svc, who) {
    if (d < earliestDay(svc)) return [];
    const idx = who === "any" ? BARBERS.map((_, i) => i) : [BARBERS.findIndex((b) => b.id === who)];
    const load = (i) => busy(d, i).filter((x) => x.kind !== "break").length;
    const order = [...idx].sort((a, b) => load(a) - load(b));
    const out = [];
    for (let t = OPEN; t < CLOSE; t += STEP) {
      const bi = order.find((i) => fits(d, i, svc, t));
      if (bi !== undefined) out.push({ t, bi });
    }
    return out;
  }

  /* ---- state of the form ---- */
  let svcId = "gel", who = "any", day = null, start = null, lastBooking = null;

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
        { const sm = document.createElement("small"); sm.textContent = T("เริ่ม ", "from "); price.append(sm); }   // every nail price is a starting price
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
      const b = document.createElement("span"); b.className = "mt"; b.textContent = `${durText(s.min)} · ${T("เริ่ม ", "from ")}${s.price.toLocaleString("en-US")} ${T("บาท", "baht")}${s.ext ? T(` · มัดจำ ${DEPOSIT}`, ` · ${DEPOSIT} deposit`) : ""}${s.chair ? T(" · เก้าอี้เท้า", " · pedicure chair") : ""}`;
      l.append(i, a, b);
      return l;
    }));
  }
  $("b-svc").addEventListener("change", (e) => {
    svcId = e.target.value; start = null;
    const s = svcById(svcId);
    if (who !== "any" && !able(barberById(who), s)) who = "any";
    buildServices(); buildExtras(); buildBarbers(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 2: design level and old nails. Each adds time, so the free times change ---- */
  function chipRow(el, list, current, enabled) {
    el.replaceChildren(...list.map((o) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "chip"; btn.dataset.id = o.id;
      btn.textContent = `${nm(o)}${o.price ? ` +${o.price}` : ""}`;
      btn.setAttribute("aria-pressed", String(String(o.id) === String(current)));
      if (!enabled) { btn.classList.add("muted"); btn.setAttribute("aria-disabled", "true"); }
      return btn;
    }));
  }
  function buildExtras() {
    const s = svcById(svcId), a = artOf(s), o = offOf(s);
    chipRow($("b-art"), ARTS, a.id, !!s.art);
    chipRow($("b-off"), OFFS, o.id, !(s.id === "trim" || s.id === "fspa"));
    const extra = a.min + o.min;
    $("art-hint").textContent = !s.art ? T(`${s.th} ไม่มีลาย`, `No design on ${s.en.toLowerCase()}`)
      : extra ? T(`เพิ่มเวลา ${durText(extra)} รวม ${durText(total(s))}`, `Adds ${durText(extra)}, ${durText(total(s))} in all`) : T(`รวม ${durText(total(s))}`, `${durText(total(s))} in all`);
  }
  function pick(list, key) {
    return (e) => {
      const btn = e.target.closest("button"); if (!btn || btn.getAttribute("aria-disabled") === "true") return;
      if (key === "art") artId = Number(btn.dataset.id); else offId = btn.dataset.id;
      const s = svcById(svcId); start = null;
      if (who !== "any" && !able(barberById(who), s)) who = "any";
      buildExtras(); buildBarbers(); buildDays(); buildTimes(); summary();
    };
  }
  $("b-art").addEventListener("click", pick(ARTS, "art"));
  $("b-off").addEventListener("click", pick(OFFS, "off"));

  /* ---- step 2: barber. One who does not do this service is greyed out, and tapping says why ---- */
  function buildBarbers() {
    const s = svcById(svcId);
    const opts = [{ id: "any", th: "ใครก็ได้ที่ว่าง", en: "Anyone free" }, ...BARBERS];
    $("b-who").replaceChildren(...opts.map((b) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "chip"; btn.dataset.id = b.id;
      const can = b.id === "any" || able(b, s);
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
      const doers = BARBERS.filter((x) => able(x, s)).map(nm).join(T(" หรือ ", " or "));
      const what = b.can.includes(s.id) ? T(`ลาย “${artOf(s).th}”`, `${artOf(s).en.toLowerCase()} designs`) : T(`งาน “${s.th}”`, s.en.toLowerCase());
      $("who-hint").textContent = T(`${nm(b)} ไม่รับ${what} เลือก ${doers} หรือ “ใครก็ได้”`, `${nm(b)} does not do ${what}. Pick ${doers}, or “Anyone”.`);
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
    if (who === "any" && !BARBERS.some((b) => works(b, d) && able(b, s))) return { ok: false, why: T("ช่างหยุด", "Day off") };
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
    if (!day) { box.replaceChildren(); $("time-hint").textContent = T("ไม่มีวันว่างใน 14 วันข้างหน้า ลองเลือกช่างคนอื่นหรือลายที่สั้นกว่า", "No free day in the next 14 days. Try another tech or a simpler design"); return; }
    const list = freeStarts(day, s, who);
    if (start && !list.some((x) => x.t === start.t)) start = null;
    box.replaceChildren(...list.map((x) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip time"; b.dataset.t = x.t; b.dataset.bi = x.bi;
      b.textContent = hhmm(x.t);
      b.setAttribute("aria-pressed", String(!!start && start.t === x.t));
      return b;
    }));
    $("time-hint").textContent = T(`${dayText(day)} · ใช้เวลา ${durText(total(s))} ต้องเสร็จก่อน ${hhmm(CLOSE)}${s.chair ? " · ใช้เก้าอี้ทำเล็บเท้า (มี 2 ตัว)" : ""}`, `${dayText(day)} · takes ${durText(total(s))}, must finish by ${hhmm(CLOSE)}${s.chair ? " · uses a pedicure chair (2 in the studio)" : ""}`);
  }
  $("b-time").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    start = { t: Number(b.dataset.t), bi: Number(b.dataset.bi) };
    [...$("b-time").children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    summary();
  });

  /* ---- the colour or lookbook set picked at the top of the page (picker.js), both languages ---- */
  const lookNow = () => (typeof window.NailLook === "function" ? window.NailLook() : null);

  /* ---- summary line + send button ---- */
  function summary() {
    const s = svcById(svcId), el = $("b-sum");
    if (!start) { el.textContent = T("เลือกเวลาเพื่อดูสรุป", "Pick a time to see the summary"); $("send").disabled = true; return; }
    const b = BARBERS[start.bi], end = start.t + total(s), est = estimate(s).toLocaleString("en-US");
    el.textContent = T(`${s.th}${s.art ? ` ${artOf(s).th}` : ""} กับ${b.th} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(end)} · ประมาณ ${est} บาทขึ้นไป${s.ext ? ` · มัดจำ ${DEPOSIT} บาท` : ""}`,
      `${s.en}${s.art ? `, ${artOf(s).en.toLowerCase()}` : ""} with ${b.en} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(end)} · about ${est} baht and up${s.ext ? ` · ${DEPOSIT} baht deposit` : ""}`);
    const lk = lookNow();
    if (lk) { const c = document.createElement("span"); c.className = "est"; c.textContent = T(`สี/ลาย: ${lk.th}`, `Colour/set: ${lk.en}`); el.append(c); }
    const n = document.createElement("span"); n.className = "est";
    n.textContent = T("ราคาประมาณจากราคาเริ่มต้น ช่างดูเล็บและรูปลายของคุณ แล้วแจ้งราคาจริงก่อนเริ่มทำ", "An estimate from starting prices. Your tech checks your nails and design photo, then confirms the real price before starting.");
    el.append(n);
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
    const x = { id: ++bookingNo, svc: s.id, art: artOf(s).id, off: offOf(s).id, len: total(s), est: estimate(s), b: BARBERS[start.bi].id, date: day, s: start.t, e: start.t + total(s) + CLEAN, name, phone,
      note: $("note").value.trim(), look: lookNow(), deposit: s.ext ? DEPOSIT : 0, depPaid: false, state: "new" };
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
    add("p", "", `${nm(s)}${s.art ? ` · ${nm(ARTS[x.art])}` : ""} · ${nm(b)} · ${dayText(x.date)} ${hhmm(x.s)}–${hhmm(x.s + x.len)}`);
    if (x.look) add("p", "", T(`สี/ลาย: ${x.look.th}`, `Colour/set: ${x.look.en}`));
    add("p", "small", T(`ราคาประมาณ ${x.est.toLocaleString("en-US")} บาทขึ้นไป ช่างแจ้งราคาจริงก่อนเริ่มทำ ส่งรูปลายที่ชอบในไลน์ได้เลย`, `About ${x.est.toLocaleString("en-US")} baht and up; your tech confirms before starting. Send your design photo in LINE.`));
    if (x.deposit) {
      const dp = add("div", "deposit", "");
      add("b", "", T(`งานต่อเล็บมัดจำ ${x.deposit} บาท หลังร้านยืนยัน หักจากราคาวันนัด`, `Extension sets: ${x.deposit} baht deposit after the studio confirms, taken off the price on the day`), dp);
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
    if (s.art) add(bd, "div", "", `ลาย / Design: ${ARTS[x.art].th} / ${ARTS[x.art].en}`);
    if (x.look) add(bd, "div", "", `สี / Colour: ${x.look.th} / ${x.look.en}`);
    if (x.off !== "none") { const o = OFFS.find((k) => k.id === x.off); add(bd, "div", "", `ถอด / Remove: ${o.th} / ${o.en}`); }
    add(bd, "div", "cap", "ช่าง / Nail tech"); add(bd, "div", "", `${b.th} / ${b.en}${s.chair ? " · เก้าอี้เท้า / pedicure chair" : ""}`);
    add(bd, "div", "cap", "วันเวลา / When"); add(bd, "div", "", `${dayBoth(x.date)} ${hhmm(x.s)}–${hhmm(x.s + x.len)}`).style.fontWeight = 700;
    if (x.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", x.note); }
    const t = add(bd, "div", "tot"); add(t, "span", "", "ประมาณ / Estimate"); add(t, "span", "", `${x.est.toLocaleString("en-US")}+ บาท`);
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
        k.className = "blk " + (x.kind === "demo" ? (x.x.state === "new" ? "wait" : "mine") : x.kind) + (x.chair ? " chair" : "");
        k.style.left = pct(x.s); k.style.width = `calc(${((x.e - x.s) / span) * 100}% - 2px)`;
        k.textContent = label; k.title = `${hhmm(x.s)}–${hhmm(x.e - (x.kind === "break" ? 0 : CLEAN))} ${label}`;
        if (x.kind !== "break") { count++; booked += x.e - x.s; }
        lane.append(k);
      });
      row.append(lane); return row;
    }));
    const open = BARBERS.filter((b) => works(b, d)).length * (span - 60);
    $("sched-sum").textContent = T(`${dayText(d)} · ${count} คิว · ช่างไม่ว่าง ${Math.round((booked / Math.max(open, 1)) * 100)}% ของเวลาทำงาน`, `${dayText(d)} · ${count} bookings · techs busy ${Math.round((booked / Math.max(open, 1)) * 100)}% of working time`);
  }
  $("sched-day").addEventListener("change", drawSchedule);

  /* ---- the shop's rules, as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    fill($("rules-time"), [[T("เปิด", "Open"), `${hhmm(OPEN)}–${hhmm(CLOSE)}`], [T("ต้องทำเสร็จก่อน", "Every set finishes by"), hhmm(CLOSE)], [T("เวลาเริ่มทุก", "Start times every"), durText(STEP)],
      [T("ล้างอุปกรณ์หลังลูกค้าแต่ละคน", "Tool cleaning after each customer"), durText(CLEAN)], [T("เก้าอี้ทำเล็บเท้า", "Pedicure chairs"), String(CHAIRS)],
      [T("ลาย เรียบ / กลาง / เต็ม", "Design simple / medium / full"), T(`+${ARTS[1].min} / ${ARTS[2].min} / ${ARTS[3].min} นาที`, `+${ARTS[1].min} / ${ARTS[2].min} / ${ARTS[3].min} min`)],
      [T("ถอดเจลเก่า / เล็บต่อเก่า", "Remove old gel / extensions"), T(`+${OFFS[1].min} / ${OFFS[2].min} นาที`, `+${OFFS[1].min} / ${OFFS[2].min} min`)],
      [T("จองล่วงหน้าอย่างน้อย", "Book at least"), durText(LEAD)], [T("จองได้ไกลสุด", "Book up to"), T(`${DAYS_AHEAD} วัน`, `${DAYS_AHEAD} days`)],
      [T("ปิดประจำ", "Closed"), T("วันอังคาร · 31 ธ.ค. · 1 ม.ค.", "Tuesday · 31 Dec · 1 Jan")], [T("งานต่อเล็บ", "Extension sets"), T(`จองก่อน 1 วัน มัดจำ ${DEPOSIT} บาท`, `a day ahead, ${DEPOSIT} baht deposit`)],
      [T("ราคา", "Prices"), T("ราคาเริ่มต้น ช่างแจ้งราคาจริงก่อนเริ่ม", "Starting prices; the tech confirms before starting")]]);
    fill($("rules-team"), BARBERS.map((b) => [nm(b), `${b.can.map((id) => nm(svcById(id))).join(", ")} · ${T("ลายได้ถึง", "designs up to")} ${nm(ARTS[b.art])} · ${T("พัก", "break")} ${hhmm(b.brk[0])}–${hhmm(b.brk[1])}${b.off.length ? ` · ${T("หยุด", "off")} ${b.off.map((w) => T(TH_DAYS[w], EN_DAYS[w])).join(", ")}` : ""}`]));
  }

  /* ---- called by picker.js ---- */
  window.NailBook = {
    setArt(id) {
      if (!ARTS.some((a) => a.id === id)) return;
      if (!svcById(svcId).art) svcId = "gel";
      artId = id; start = null;
      if (who !== "any" && !able(barberById(who), svcById(svcId))) who = "any";
      buildServices(); buildExtras(); buildBarbers(); buildDays(); buildTimes(); summary();
    },
    refresh: () => summary(),
  };

  /* ---- start ---- */
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  I18N.onChange(() => {
    buildBoard(); buildServices(); buildExtras(); buildBarbers(); buildDays(); buildTimes(); summary(); err("");
    buildSchedSelect(); drawSchedule(); renderRules(); paintDone(); bookings.forEach((x) => x.el && render(x));
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("ยังไม่มีคิวจากหน้านี้<br>จองด้านบนแล้วการ์ดจะขึ้นที่นี่", "No bookings from this page yet<br>Book above and the card appears here");
  });
  let saved = "th"; try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
  I18N.set(saved);
})();
