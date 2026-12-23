/* DEMO seat booking for a small longtail tour shop. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the shop's settings block: the boats and their seats, which trips run,
   one trip per boat per day (a boat out on a day trip cannot also do the sunset trip), the booking cut-off for each trip,
   hotel areas with pickup time and fee, kids' prices, private boats with a deposit, and the green-season weather rule.
   Existing bookings are SAMPLE data made from the date, so every day looks believable.
   The LINE card follows the order-system card (new, confirm, picked up, done). Seats picked here are held as
   "waiting" until the shop confirms, and freed again if the shop declines, the guest does not come, or the captain cancels for weather.
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the shop's settings (one block, edited per shop) ---- */
  const BOATS = [
    { id: "B1", en: "Nam Sai 1 (Captain Yod)", th: "น้ำใส 1 (กัปตันยอด)", seats: 8 },
    { id: "B2", en: "Nam Sai 2 (Captain Daeng)", th: "น้ำใส 2 (กัปตันแดง)", seats: 8 },
  ];
  const TRIPS = {
    "4islands": { en: "4 Islands", th: "4 เกาะ", start: 8 * 60 + 30, end: 15 * 60 + 30, adult: 900, child: 700, priv: 4500, cutoff: { daysBefore: 1, at: 18 * 60 } },
    hong:       { en: "Hong Islands", th: "หมู่เกาะห้อง", start: 8 * 60 + 30, end: 16 * 60, adult: 1300, child: 1000, priv: 4500, cutoff: { daysBefore: 1, at: 18 * 60 } },
    sunset:     { en: "Sunset and plankton", th: "พระอาทิตย์ตกและแพลงก์ตอน", start: 15 * 60 + 30, end: 20 * 60, adult: 1500, child: 1100, priv: 5500, cutoff: { daysBefore: 0, at: 12 * 60 } },
  };
  const AREAS = {
    aonang:     { en: "Ao Nang", th: "อ่าวนาง", before: 30, fee: 0 },
    nopparat:   { en: "Nopparat Thara", th: "หาดนพรัตน์ธารา", before: 40, fee: 0 },
    town:       { en: "Krabi Town", th: "ตัวเมืองกระบี่", before: 60, fee: 100 },
    klongmuang: { en: "Klong Muang / Tubkaek", th: "คลองม่วง / ทับแขก", before: 70, fee: 100 },
  };
  const DAYS_AHEAD = 30, MAX_GROUP = 8;                        // book up to 30 days ahead; 9 or more: two boats, by chat
  const DEPOSIT = 0.3;                                         // private boats pay 30% by Thai QR; shared seats pay at pickup
  const GREEN = [5, 6, 7, 8, 9, 10];                           // May–October: the captain may cancel for weather
  const CLOSED = { "2027-01-01": ["Boats off for New Year's Day (sample)", "หยุดวันขึ้นปีใหม่ (ตัวอย่าง)"] };
  const HOLD = 10;                                             // the van waits 10 minutes at a hotel

  const $ = (id) => document.getElementById(id);
  const T = (en, th) => I18N.t(en, th);
  const nm = (x) => T(x.en, x.th);
  const baht = (n) => Number(n).toLocaleString("en-US");
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

  /* ---- Thailand dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function thaiNow() {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
    const g = (t) => p.find((x) => x.type === t).value;
    return { date: `${g("year")}-${g("month")}-${g("day")}`, min: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
  }
  const parts = (d) => d.split("-").map(Number);
  const addDays = (d, n) => { const [y, m, dd] = parts(d); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = parts(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayNo = (d) => { const [y, m, dd] = parts(d); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };
  const dayText = (d) => { const [, m, dd] = parts(d); const w = dow(d); return T(`${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`, `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`); };
  const dayBoth = (d) => { const [, m, dd] = parts(d); const w = dow(d); return `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]} / ${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`; };
  const green = (d) => GREEN.includes(parts(d)[1]);

  /* Last moment to book a trip on day d: e.g. 18:00 the day before, or 12:00 the same day for the sunset trip */
  function openFor(d, k) {
    const now = thaiNow(), c = TRIPS[k].cutoff;
    const lastDay = addDays(d, -c.daysBefore);
    return now.date < lastDay || (now.date === lastDay && now.min < c.at);
  }

  /* ---- SAMPLE bookings: made up, fixed per date. Busier at weekends and in the dry season. ---- */
  const sampleCache = {};
  const NAMES = ["Emma", "Lukas", "Sofia", "Kenji", "Olivia", "Mateo", "Chloe", "Arjun", "Mia", "Noah", "Hana", "Liam", "Ploy", "Tom", "Yuki", "Ella"];
  const HOTELS = { aonang: ["Ao Nang Cliff View", "Sea Breeze Resort", "Beach Hut 7"], nopparat: ["Nopparat Inn", "Palm Garden"],
                   town: ["Krabi Town Hostel", "River View House"], klongmuang: ["Green Hill Villa", "Klong Muang Bay Resort"] };
  function sampleDay(d) {
    if (sampleCache[d]) return sampleCache[d];
    if (CLOSED[d]) return (sampleCache[d] = []);
    let seed = (dayNo(d) * 7919) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const ahead = Math.max(0, dayNo(d) - dayNo(thaiNow().date));   // trips further away have fewer bookings so far
    const busy = (dow(d) === 0 || dow(d) === 6 ? 1.2 : 1) * (green(d) ? 0.55 : 1) * Math.max(0.3, 0.75 - ahead * 0.035);
    const out = [];
    BOATS.forEach((b, i) => {
      if (rnd() > busy) return;                                     // some boats have nothing booked yet
      const r = rnd();
      const trip = i === 0 ? (r < 0.65 ? "4islands" : "sunset") : (r < 0.55 ? "hong" : r < 0.8 ? "4islands" : "sunset");
      if (rnd() < 0.12) {                                            // a private group
        out.push(mk(d, trip, true, 2 + Math.floor(rnd() * 5), b.id, rnd)); return;
      }
      let seats = 0;
      const groups = 1 + Math.floor(rnd() * 3);
      for (let g = 0; g < groups; g++) {
        const n = 1 + Math.floor(rnd() * 3);
        if (seats + n > b.seats) break;
        seats += n; out.push(mk(d, trip, false, n, b.id, rnd));
      }
    });
    return (sampleCache[d] = out);
  }
  function mk(d, trip, priv, n, boat, rnd) {
    const kids = n > 2 && rnd() < 0.4 ? 1 : 0;
    const r = rnd(), area = r < 0.5 ? "aonang" : r < 0.7 ? "nopparat" : r < 0.85 ? "town" : "klongmuang";   // most guests stay in Ao Nang
    const hs = HOTELS[area];
    return { date: d, trip, priv, adults: n - kids, kids, baby: 0, boat, area,
             hotel: hs[Math.floor(rnd() * hs.length)], name: NAMES[Math.floor(rnd() * NAMES.length)], kind: "sample" };
  }
  const bookings = [];                                           // made in this demo
  let bookingNo = 241;
  const seatsOf = (x) => x.adults + x.kids + x.baby;             // everyone has a seat and a life jacket, babies too
  function onDay(d) {
    const mine = bookings.filter((x) => x.date === d && !["declined", "noshow", "weather"].includes(x.state));
    return [...sampleDay(d), ...mine];
  }

  /* ---- One trip per boat per day. A boat's trip is set by its first booking; an empty boat can still go anywhere. ---- */
  function boatsOn(d) {
    const list = onDay(d);
    return BOATS.map((b) => {
      const on = list.filter((x) => x.boat === b.id);
      return { boat: b, trip: on[0] ? on[0].trip : null, priv: on.some((x) => x.priv), used: on.reduce((n, x) => n + seatsOf(x), 0), list: on };
    });
  }
  /* Where would this group go? Fill a boat already running this trip first, then an empty boat. Returns a boat or null. */
  function placeFor(d, k, priv, seats) {
    if (CLOSED[d] || !openFor(d, k)) return null;
    const bs = boatsOn(d);
    if (!priv) {
      const running = bs.filter((x) => x.trip === k && !x.priv && x.boat.seats - x.used >= seats).sort((a, b) => b.used - a.used)[0];
      if (running) return running.boat;
    }
    const empty = bs.find((x) => !x.trip);
    return empty && seats <= empty.boat.seats ? empty.boat : null;
  }
  /* What the day strip shows for a trip: seats left, a free boat, or why not */
  function dayInfo(d, k, priv, seats) {
    if (CLOSED[d]) return { ok: false, label: T("Closed", "หยุด") };
    if (!openFor(d, k)) return { ok: false, label: T("Closed for booking", "ปิดรับจอง") };
    const bs = boatsOn(d), empty = bs.filter((x) => !x.trip).length;
    const ok = !!placeFor(d, k, priv, seats);
    if (priv) return { ok, label: ok ? T(`${empty} boat${empty > 1 ? "s" : ""} free`, `ว่าง ${empty} ลำ`) : T("No boat", "ไม่มีเรือว่าง") };
    const left = bs.filter((x) => x.trip === k && !x.priv).reduce((n, x) => n + x.boat.seats - x.used, 0) + empty * 8;
    return { ok, label: !ok ? (left ? T(`${left} left`, `เหลือ ${left}`) : T("Full", "เต็ม")) : left <= 4 ? T(`${left} left`, `เหลือ ${left}`) : T(`${left} seats`, `${left} ที่`), few: ok && left <= 4 };
  }
  function price(k, priv, adults, kids, areaKey) {
    const t = TRIPS[k], fee = AREAS[areaKey].fee * (adults + kids);
    const tour = priv ? t.priv : adults * t.adult + kids * t.child;
    return { tour, fee, total: tour + fee, deposit: priv ? Math.round(tour * DEPOSIT / 10) * 10 : 0 };
  }

  /* ---- state of the form ---- */
  let trip = "4islands", priv = false, adults = 2, kids = 0, baby = 0, day = null, area = "aonang", lastBooking = null;
  const seats = () => adults + kids + baby;

  /* ---- step 1: trip + join or private ---- */
  function buildTrips() {
    $("b-trip").replaceChildren(...Object.entries(TRIPS).map(([k, t]) => {
      const l = document.createElement("label"); l.className = "opt" + (k === trip ? " on" : "");
      const i = document.createElement("input"); i.type = "radio"; i.name = "trip"; i.value = k; i.checked = k === trip;
      const a = document.createElement("span"); a.className = "nm"; a.textContent = nm(t);
      const b = document.createElement("span"); b.className = "mt";
      b.textContent = priv ? T(`${hhmm(t.start)}–${hhmm(t.end)} · ${baht(t.priv)} THB a boat`, `${hhmm(t.start)}–${hhmm(t.end)} · ลำละ ${baht(t.priv)} บาท`)
                           : T(`${hhmm(t.start)}–${hhmm(t.end)} · ${baht(t.adult)} adult, ${baht(t.child)} kid`, `${hhmm(t.start)}–${hhmm(t.end)} · ผู้ใหญ่ ${baht(t.adult)} เด็ก ${baht(t.child)}`);
      l.append(i, a, b); return l;
    }));
    [...$("b-kind").querySelectorAll("button")].forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.k === "private") === priv)));
  }
  $("b-trip").addEventListener("change", (e) => { trip = e.target.value; refresh(); });
  $("b-kind").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; priv = b.dataset.k === "private"; refresh(); });

  /* ---- step 2: who. Kids 4–11 pay the kids' price; under 4 free but need a seat ---- */
  function buildWho() {
    const rows = [["adults", T("Adults", "ผู้ใหญ่"), T("12 and over", "12 ปีขึ้นไป"), adults, 1],
                  ["kids", T("Kids", "เด็ก"), T("4 to 11", "4–11 ปี"), kids, 0],
                  ["baby", T("Little ones", "เด็กเล็ก"), T("under 4, free", "ต่ำกว่า 4 ปี ฟรี"), baby, 0]];
    $("b-who").replaceChildren(...rows.map(([key, label, sub, v, min]) => {
      const r = document.createElement("div"); r.className = "pre";
      const a = document.createElement("span"); a.className = "pn"; a.innerHTML = `<b></b><small></small>`;
      a.querySelector("b").textContent = label; a.querySelector("small").textContent = sub;
      const q = document.createElement("div"); q.className = "qty";
      const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.dataset.key = key; minus.dataset.d = -1; minus.disabled = v <= min;
      minus.setAttribute("aria-label", T(`One less: ${label}`, `ลด ${label}`));
      const n = document.createElement("output"); n.textContent = v; n.setAttribute("aria-label", `${label}: ${v}`);
      const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.dataset.key = key; plus.dataset.d = 1; plus.disabled = seats() >= MAX_GROUP;
      plus.setAttribute("aria-label", T(`One more: ${label}`, `เพิ่ม ${label}`));
      q.append(minus, n, plus); r.append(a, q); return r;
    }));
    const hint = $("who-hint"); hint.replaceChildren();
    if (seats() >= MAX_GROUP) {
      const a = document.createElement("a");
      a.href = "../line-demo/?text=" + encodeURIComponent("Group of 9+ / กลุ่ม 9 คนขึ้นไป\nTrip / ทริป: \nDay / วันที่: ");
      a.textContent = T("8 is one full boat. 9 or more: message us and we book both boats for you.", "8 คนคือเต็มลำ 9 คนขึ้นไปทักแชท เราจัดให้ 2 ลำ");
      hint.append(a);
    }
  }
  $("b-who").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-key]"); if (!b) return;
    const d = Number(b.dataset.d), k = b.dataset.key;
    if (k === "adults") adults = Math.max(1, adults + d); else if (k === "kids") kids = Math.max(0, kids + d); else baby = Math.max(0, baby + d);
    if (seats() > MAX_GROUP) { if (k === "adults") adults--; else if (k === "kids") kids--; else baby--; }
    refresh();
    $("b-who").querySelector(`button[data-key="${k}"][data-d="${b.dataset.d}"]`)?.focus();
  });

  /* ---- step 3: day. Every day shows seats left on that trip ---- */
  const days = () => { const t = thaiNow().date; return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(t, i)); };
  function buildDays() {
    const list = days();
    if (!day || !dayInfo(day, trip, priv, seats()).ok) day = list.find((d) => dayInfo(d, trip, priv, seats()).ok) || null;
    $("b-day").replaceChildren(...list.map((d) => {
      const info = dayInfo(d, trip, priv, seats()), btn = document.createElement("button");
      btn.type = "button"; btn.className = "day" + (info.few ? " few" : "") + (green(d) ? " wet" : ""); btn.dataset.d = d; btn.disabled = !info.ok;
      btn.setAttribute("aria-pressed", String(d === day));
      const [, , dd] = parts(d), w = dow(d);
      btn.innerHTML = `<span class="w"></span><span class="n"></span><span class="f"></span>`;
      btn.querySelector(".w").textContent = d === thaiNow().date ? T("Today", "วันนี้") : T(EN_DAYS[w], TH_DAYS[w]);
      btn.querySelector(".n").textContent = dd;
      btn.querySelector(".f").textContent = info.label;
      btn.setAttribute("aria-label", `${dayText(d)}, ${info.label}`);
      return btn;
    }));
    const t = TRIPS[trip];
    $("day-hint").textContent = !day ? T("Nothing free in the next 30 days for this choice. Try another trip, a shared seat, or message us.", "ไม่มีที่ว่างใน 30 วันข้างหน้า ลองทริปอื่น แบบจอยกับคนอื่น หรือทักแชท")
      : T(`${dayText(day)} · leaves ${hhmm(t.start)}, back ${hhmm(t.end)}. ${t.cutoff.daysBefore ? `Book by ${hhmm(t.cutoff.at)} the day before.` : `Same day until ${hhmm(t.cutoff.at)}.`}`,
          `${dayText(day)} · ออก ${hhmm(t.start)} กลับ ${hhmm(t.end)} ${t.cutoff.daysBefore ? `จองได้ถึง ${hhmm(t.cutoff.at)} ของวันก่อน` : `จองวันเดียวกันได้ถึง ${hhmm(t.cutoff.at)}`}`);
    $("wet-hint").textContent = day && green(day) ? T("Green season: the captain may cancel for rough sea. If he does, you get a new day or all your money back.", "หน้ามรสุม กัปตันอาจยกเลิกถ้าคลื่นแรง ถ้ายกเลิก เลื่อนวันหรือคืนเงินเต็มจำนวน") : "";
  }
  $("b-day").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || b.disabled) return; day = b.dataset.d; refresh(); });

  /* ---- step 4: pickup ---- */
  function buildAreas() {
    $("b-area").replaceChildren(...Object.entries(AREAS).map(([k, a]) => {
      const l = document.createElement("label"); l.className = "opt" + (k === area ? " on" : "");
      const i = document.createElement("input"); i.type = "radio"; i.name = "area"; i.value = k; i.checked = k === area;
      const s = document.createElement("span"); s.className = "nm"; s.textContent = nm(a);
      const m = document.createElement("span"); m.className = "mt";
      const p = TRIPS[trip].start - a.before;
      m.textContent = T(`Pickup ${hhmm(p)}–${hhmm(p + 15)} · ${a.fee ? `+${a.fee} a person` : "free"}`, `รับ ${hhmm(p)}–${hhmm(p + 15)} · ${a.fee ? `+${a.fee} ต่อคน` : "ฟรี"}`);
      l.append(i, s, m); return l;
    }));
  }
  $("b-area").addEventListener("change", (e) => { area = e.target.value; refresh(); });

  /* ---- summary + send ---- */
  function summary() {
    const el = $("b-sum");
    if (!day) { el.textContent = T("Pick a day to see the price", "เลือกวันเพื่อดูราคา"); $("send").disabled = true; return; }
    const p = price(trip, priv, adults, kids, area), t = TRIPS[trip];
    const who = T(`${adults} adult${adults > 1 ? "s" : ""}`, `ผู้ใหญ่ ${adults}`) + (kids ? T(`, ${kids} kid${kids > 1 ? "s" : ""}`, ` เด็ก ${kids}`) : "") + (baby ? T(`, ${baby} under 4`, ` เด็กเล็ก ${baby}`) : "");
    el.textContent = T(`${nm(t)}${priv ? " (private boat)" : ""} · ${dayText(day)} · ${who} · ${baht(p.total)} THB` + (p.fee ? ` incl. ${p.fee} pickup` : "") + (priv ? ` · deposit ${baht(p.deposit)}` : " · pay at pickup"),
                       `${nm(t)}${priv ? " (เหมาลำ)" : ""} · ${dayText(day)} · ${who} · ${baht(p.total)} บาท` + (p.fee ? ` รวมค่ารับ ${p.fee}` : "") + (priv ? ` · มัดจำ ${baht(p.deposit)}` : " · จ่ายตอนรับ"));
    $("send").disabled = false;
  }
  const err = (t) => { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); };   // the phone dock would hide it

  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                                  // honeypot: bots fill hidden fields
    const name = $("name").value.trim(), contact = $("contact").value.trim().replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50), hotel = $("hotel").value.trim();
    const digits = contact.replace(/\D/g, "");
    if (!day) return err(T("Pick a day first", "เลือกวันก่อน"));
    if (!hotel) { $("hotel").focus(); return err(T("Enter your hotel, so the van knows where to stop", "ใส่ชื่อโรงแรม รถจะได้ไปรับถูกที่")); }
    if (!name) { $("name").focus(); return err(T("Enter your name", "ใส่ชื่อของคุณ")); }
    if (!/^\+?[\d\s()-]+$/.test(contact) || digits.length < 9 || digits.length > 15) {
      $("contact").focus(); return err(T("Enter a WhatsApp or phone number, with the country code if it is not Thai (e.g. +44 7700 900123)", "ใส่เบอร์ WhatsApp หรือเบอร์โทร ถ้าไม่ใช่เบอร์ไทย ใส่รหัสประเทศด้วย (เช่น +44 7700 900123)"));
    }
    const boat = placeFor(day, trip, priv, seats());
    if (!boat) { refresh(); return err(T("Those seats were just taken. Pick another day", "ที่นั่งเพิ่งเต็ม เลือกวันอื่น")); }
    const p = price(trip, priv, adults, kids, area);
    const x = { id: ++bookingNo, date: day, trip, priv, adults, kids, baby, boat: boat.id, area, hotel, name, contact, note: $("note").value.trim(), price: p, state: "new", kind: "demo" };
    bookings.push(x); lastBooking = x;
    addCard(x); showDone(); refresh();
    if ([...$("list-day").options].some((o) => o.value === x.date)) $("list-day").value = x.date;
    drawList();
  });

  function showDone() {
    $("form").hidden = true; paintDone();
    $("done").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  /* Guest side after sending: status, number, pickup, and a WhatsApp button with an English message ready */
  function paintDone() {
    const x = lastBooking, d = $("done"); if (!x || !$("form").hidden) return;
    d.hidden = false; d.textContent = "";
    const add = (tag, cls, text, parent = d) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; parent.append(n); return n; };
    const t = TRIPS[x.trip], pick = t.start - AREAS[x.area].before;
    add("p", "", x.state === "declined" ? T("The shop could not take this one. Please pick another day.", "ร้านรับจองนี้ไม่ได้ ลองเลือกวันอื่น")
      : x.state === "weather" ? T("The captain cancelled this day for rough sea. Pick a new day or ask for a full refund.", "กัปตันยกเลิกวันนี้เพราะคลื่นแรง เลือกวันใหม่หรือขอคืนเงินเต็มจำนวน")
      : x.state === "new" ? T("Request sent. Waiting for the shop to confirm.", "ส่งคำขอแล้ว รอร้านยืนยัน") : T("The shop has confirmed your seats.", "ร้านยืนยันที่นั่งแล้ว"));
    add("div", "big", `#${x.id}`);
    add("p", "", `${nm(t)}${x.priv ? T(" (private)", " (เหมาลำ)") : ""} · ${dayText(x.date)} · ${seatsOf(x)} ${T(seatsOf(x) > 1 ? "people" : "person", "คน")}`);
    const box = add("div", "deposit", "");
    add("b", "", T(`Pickup about ${hhmm(pick)} at ${x.hotel} (${nm(AREAS[x.area])}). We confirm the exact time the evening before.`, `รับประมาณ ${hhmm(pick)} ที่ ${x.hotel} (${nm(AREAS[x.area])}) แจ้งเวลาแน่นอนตอนเย็นวันก่อน`), box);
    add("p", "small", x.priv ? T(`Total ${baht(x.price.total)} THB. Deposit ${baht(x.price.deposit)} THB by Thai QR after the shop confirms; the rest on the day.`, `รวม ${baht(x.price.total)} บาท มัดจำ ${baht(x.price.deposit)} บาท สแกน QR หลังร้านยืนยัน ที่เหลือจ่ายวันเดินทาง`)
                               : T(`Total ${baht(x.price.total)} THB, paid at pickup: cash, card or Thai QR. Park fee in cash at the park.`, `รวม ${baht(x.price.total)} บาท จ่ายตอนรับ เงินสด บัตร หรือ QR ค่าอุทยานจ่ายเงินสดที่อุทยาน`), box);
    const msg = `Hi Nam Sai Boats, this is ${x.name}. I just sent booking #${x.id}: ${t.en}${x.priv ? " (private boat)" : ""}, ${dayText(x.date)}, ${seatsOf(x)} people, pickup at ${x.hotel}. My WhatsApp: ${x.contact}`;
    const wa = add("a", "btn wa", T("Message the shop on WhatsApp", "ทัก WhatsApp ร้าน"));
    wa.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    add("p", "small", T("Demo mode: nothing was sent. The shop's card is on the phone below. A real shop answers on WhatsApp and sends the pickup time the evening before.", "โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้รับในจอโทรศัพท์ด้านล่าง ร้านจริงตอบทาง WhatsApp และแจ้งเวลารับตอนเย็นวันก่อน"));
    const again = add("button", "btn", T("Book another trip", "จองอีกทริป")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("book").scrollIntoView(); };
  }

  /* ---- the shop's LINE card: new → confirm (or decline) → picked up (or no-show) → done, or cancelled for weather. Thai first ---- */
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function addCard(x) {
    const chat = $("chat"); chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); x.el = el; render(x);
  }
  const STATUS = { new: "ใหม่ รอยืนยัน / New", ok: "ยืนยันแล้ว / Confirmed", here: "รับขึ้นรถแล้ว / Picked up", done: "จบทริป / Done", declined: "ปฏิเสธ / Declined",
                   noshow: "ไม่มา คืนที่นั่งแล้ว / No-show, seats freed", weather: "ยกเลิกเพราะคลื่นลม / Cancelled for weather" };
  function render(x) {
    const el = x.el; el.textContent = "";
    const t = TRIPS[x.trip], b = BOATS.find((y) => y.id === x.boat), pick = t.start - AREAS[x.area].before;
    const hd = add(el, "div", "hd"); add(hd, "b", "", `จอง #${x.id} / Booking #${x.id}`); add(hd, "span", "", STATUS[x.state]);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${x.name}  ${x.contact}`).style.fontWeight = 700;
    add(bd, "div", "cap", "ทริป / Trip");
    add(bd, "div", "", `${t.th}${x.priv ? " · เหมาลำ" : ""} (${t.en}${x.priv ? ", private" : ""})`).style.fontWeight = 700;
    add(bd, "div", "", `${dayBoth(x.date)} · ${hhmm(t.start)}–${hhmm(t.end)}`);
    add(bd, "div", "cap", "จำนวน และเรือ / People and boat");
    add(bd, "div", "", `ผู้ใหญ่ ${x.adults}${x.kids ? ` เด็ก ${x.kids}` : ""}${x.baby ? ` เด็กเล็ก ${x.baby}` : ""} · ${b.th}`);
    add(bd, "div", "cap", "รับที่ / Pickup");
    add(bd, "div", "", `${hhmm(pick)} · ${x.hotel} · ${AREAS[x.area].th}`);
    if (green(x.date)) add(bd, "div", "sun", "หน้ามรสุม: เช็กคลื่นลมเช้าวันเดินทาง / Green season: check the sea that morning");
    const tot = add(bd, "div", "tot"); add(tot, "span", "", x.priv ? "รวม / Total (มัดจำ 30%)" : "รวม / Total (จ่ายตอนรับ)");
    add(tot, "span", "", `${baht(x.price.total)} บาท${x.priv ? ` · มัดจำ ${baht(x.price.deposit)}` : ""}`);
    if (x.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", x.note); }
    if (["done", "declined", "noshow", "weather"].includes(x.state)) return;
    const ft = add(el, "div", "ft");
    const btn = (label, cls, fn) => { const k = add(ft, "button", cls, label); k.type = "button"; k.onclick = fn; return k; };
    if (x.state === "new") {
      btn("ยืนยัน / Confirm", "p", () => { x.state = "ok"; echo(`ยืนยัน #${x.id}`); update(x); });
      btn("ปฏิเสธ คืนที่นั่ง / Decline", "c", () => { x.state = "declined"; echo(`ปฏิเสธ #${x.id}`); update(x); });
      return;
    }
    const isDay = x.date === thaiNow().date || x.started;
    if (!isDay) {
      add(bd, "div", "cap", T(`"Picked up" unlocks on the day (${dayText(x.date)})`, `ปุ่ม "รับแล้ว" ใช้ได้ในวันเดินทาง (${dayText(x.date)})`));
      btn(T("Simulate: the day has come", "จำลอง: ถึงวันเดินทางแล้ว"), "c", () => { x.started = true; note(T(`⏰ Booking #${x.id}: pickup today at ${hhmm(pick)}`, `⏰ วันนี้รับ #${x.id} ${hhmm(pick)}`)); render(x); });
      btn("ยกเลิกเพราะคลื่นลม / Cancel for weather", "c", () => { x.state = "weather"; echo(`ยกเลิก (คลื่นลม) #${x.id}`); update(x); });
      return;
    }
    if (x.state === "ok") {
      btn("รับขึ้นรถแล้ว / Picked up", "p", () => { x.state = "here"; echo(`รับแล้ว #${x.id}`); update(x); });
      btn(`รอ ${HOLD} นาที ไม่มา / No-show`, "c", () => { x.state = "noshow"; echo(`ไม่มา #${x.id}`); update(x); });
      btn("ยกเลิกเพราะคลื่นลม / Cancel for weather", "c", () => { x.state = "weather"; echo(`ยกเลิก (คลื่นลม) #${x.id}`); update(x); });
    } else if (x.state === "here") btn("จบทริป / Done", "p", () => { x.state = "done"; echo(`จบทริป #${x.id}`); update(x); });
  }
  function update(x) { render(x); refresh(); drawList(); paintDone(); }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }

  /* ---- the day's boat list: each boat, its trip, seats, and the van's pickup order ---- */
  function buildListSelect() {
    const sel = $("list-day"), keep = sel.value, list = days().filter((d) => !CLOSED[d]).slice(0, 7);
    sel.innerHTML = list.map((d) => `<option value="${d}"></option>`).join("");
    [...sel.options].forEach((o) => { o.textContent = dayText(o.value); });
    sel.value = list.includes(keep) ? keep : list[0];
  }
  function drawList() {
    const d = $("list-day").value; if (!d) return;
    let guests = 0;
    $("boats").replaceChildren(...boatsOn(d).map((x) => {
      const box = document.createElement("article"); box.className = "boat";
      const h = document.createElement("h3"); h.textContent = nm(x.boat);
      const sub = document.createElement("p"); sub.className = "bsub";
      if (!x.trip) sub.textContent = T("Nothing booked yet: free for any trip or a private group", "ยังไม่มีจอง ว่างรับทริปไหนก็ได้ หรือเหมาลำ");
      else { const t = TRIPS[x.trip]; sub.textContent = `${nm(t)}${x.priv ? T(" · private", " · เหมาลำ") : ""} · ${hhmm(t.start)}–${hhmm(t.end)}`; }
      const bar = document.createElement("div"); bar.className = "seats"; bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", T(`${x.used} of ${x.boat.seats} seats taken`, `ใช้ ${x.used} จาก ${x.boat.seats} ที่`));
      for (let i = 0; i < x.boat.seats; i++) {
        const s = document.createElement("i");
        s.className = x.priv ? "priv" : i < x.used ? "on" : "";
        bar.append(s);
      }
      const cnt = document.createElement("p"); cnt.className = "bsub"; cnt.textContent = x.priv ? T("Whole boat", "ทั้งลำ") : T(`${x.used} / ${x.boat.seats} seats`, `${x.used} / ${x.boat.seats} ที่`);
      box.append(h, sub, bar, cnt);
      if (x.list.length) {
        const t = TRIPS[x.trip];
        const ol = document.createElement("ol"); ol.className = "pickups";
        [...x.list].sort((a, b) => AREAS[b.area].before - AREAS[a.area].before).forEach((y) => {
          guests += seatsOf(y);
          const li = document.createElement("li"); li.className = y.kind === "demo" ? (y.state === "new" ? "wait" : "mine") : "";
          const tm = document.createElement("time"); tm.textContent = hhmm(t.start - AREAS[y.area].before);
          const who = document.createElement("span");
          who.textContent = `${y.kind === "demo" ? `#${y.id} ` : ""}${y.name} · ${seatsOf(y)} · ${y.hotel} (${nm(AREAS[y.area])})`;
          li.append(tm, who); ol.append(li);
        });
        box.append(ol);
      }
      return box;
    }));
    const free = boatsOn(d).filter((x) => !x.trip).length;
    $("list-sum").textContent = T(`${dayText(d)} · ${guests} guests booked · ${free} boat${free === 1 ? "" : "s"} still free` + (green(d) ? " · green season: check the sea at 07:00" : ""),
                                  `${dayText(d)} · จองแล้ว ${guests} คน · เรือว่าง ${free} ลำ` + (green(d) ? " · หน้ามรสุม เช็กทะเล 07:00" : ""));
  }
  $("list-day").addEventListener("change", drawList);

  /* ---- the shop's rules, as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    fill($("rules-time"), [
      [T("Boats", "เรือ"), T("2 longtails, 8 guests each (babies count: everyone gets a seat and a life jacket)", "หางยาว 2 ลำ ลำละ 8 คน (เด็กเล็กนับด้วย ทุกคนมีที่นั่งและเสื้อชูชีพ)")],
      [T("One trip per boat per day", "เรือ 1 ลำ 1 ทริปต่อวัน"), T("A boat on a day trip is back too late for the sunset trip", "เรือที่ออกทริปกลางวัน กลับไม่ทันทริปพระอาทิตย์ตก")],
      [T("A boat's trip", "เรือไปทริปไหน"), T("set by its first booking; shared seats fill a running boat first", "ตามการจองแรกของลำนั้น จองจอยจะเติมลำที่มีคนแล้วก่อน")],
      [T("Book until", "จองได้ถึง"), T("day trips 18:00 the day before; sunset 12:00 the same day", "ทริปกลางวัน 18:00 ของวันก่อน ทริปพระอาทิตย์ตก 12:00 วันเดียวกัน")],
      [T("Book up to", "จองล่วงหน้าได้"), T(`${DAYS_AHEAD} days ahead`, `${DAYS_AHEAD} วัน`)],
      [T("Online", "จองออนไลน์"), T(`1–${MAX_GROUP} people; 9 or more by chat (both boats)`, `1–${MAX_GROUP} คน 9 คนขึ้นไปทักแชท (2 ลำ)`)],
      [T("Closed", "หยุด"), T("1 Jan (sample)", "1 ม.ค. (ตัวอย่าง)")]]);
    fill($("rules-tables"), [
      [T("Prices", "ราคา"), T("adult and kid (4–11) per trip; under 4 free", "ผู้ใหญ่และเด็ก (4–11 ปี) ต่อทริป ต่ำกว่า 4 ปีฟรี")],
      [T("Private boat", "เหมาลำ"), T(`4 Islands ${baht(TRIPS["4islands"].priv)}, Hong ${baht(TRIPS.hong.priv)}, Sunset ${baht(TRIPS.sunset.priv)}; ${DEPOSIT * 100}% deposit by Thai QR`, `4 เกาะ ${baht(TRIPS["4islands"].priv)} เกาะห้อง ${baht(TRIPS.hong.priv)} พระอาทิตย์ตก ${baht(TRIPS.sunset.priv)} มัดจำ ${DEPOSIT * 100}% สแกน QR`)],
      [T("Pickup", "รับส่ง"), T("Ao Nang and Nopparat free; Krabi Town, Klong Muang +100 a person; van waits 10 min", "อ่าวนาง นพรัตน์ฟรี ตัวเมือง คลองม่วง +100 ต่อคน รถรอ 10 นาที")],
      [T("Shared seats", "แบบจอย"), T("pay at pickup, no deposit", "จ่ายตอนรับ ไม่มีมัดจำ")],
      [T("Green season", "หน้ามรสุม"), T("May–Oct: captain checks the sea at 07:00; cancelled = new day or full refund", "พ.ค.–ต.ค. กัปตันเช็กทะเล 07:00 ถ้ายกเลิก เลื่อนวันหรือคืนเงินเต็ม")],
      [T("Park fee", "ค่าอุทยาน"), T("not in the price; cash at the park", "ไม่รวมในราคา จ่ายเงินสดที่อุทยาน")]]);
  }

  function refresh() { buildTrips(); buildWho(); buildDays(); buildAreas(); summary(); }

  /* ---- start ---- */
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  I18N.onChange(() => {
    refresh(); err(""); buildListSelect(); drawList(); renderRules(); paintDone(); bookings.forEach((x) => x.el && render(x));
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("No trips booked from this page yet<br>Book above and the card appears here", "ยังไม่มีการจองจากหน้านี้<br>จองด้านบนแล้วการ์ดจะขึ้นที่นี่");
  });
  let saved = "en"; try { saved = localStorage.getItem("tours-lang") === "th" ? "th" : "en"; } catch (e) {}
  I18N.set(saved);
})();
