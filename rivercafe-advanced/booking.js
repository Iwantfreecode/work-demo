/* DEMO table booking for a riverside café. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the café's settings block: opening hours, how long a table is kept,
   which tables are in which area (river rail, roof, inside), which tables can be pushed together, sunset times
   (worked out per day by sun.js), the rail seats kept for walk-ins, and a minimum order at the rail around sunset.
   Existing bookings are SAMPLE data made from the date, so every day looks believable.
   The LINE card follows the order-system card (new, confirm, arrived, done). A table picked here is held as
   "waiting" until the café confirms it, and freed again if the café declines or the guest does not come.
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the café's settings (one block, edited per shop) ---- */
  const OPEN = 8 * 60, CLOSE = 20 * 60;                        // every day 08:00–20:00
  const STEP = 30, SEAT = 90, CLEAN = 10;                       // start times every 30 min; a table is yours for 90 min; 10 min to clear it
  const LAST = CLOSE - 60;                                      // last booking starts an hour before closing
  const LEAD = 30, DAYS_AHEAD = 14, MAX_PEOPLE = 8;             // book at least 30 min ahead; 9 or more: ask in chat
  const SUNSET_FROM = 60, SUNSET_TO = 15;                       // "sunset" start times: 60 to 15 min before the sun goes down
  const SUNSET_MIN_ORDER = 200;                                 // THB per person at the rail in sunset times
  const HOLD = 15;                                              // minutes a table is held for late guests
  const BLOCKED = { "2026-12-31": ["Closed for a private New Year's Eve party (sample)", "ปิดจัดงานส่วนตัวคืนสิ้นปี (ตัวอย่าง)"] };
  const AREAS = {
    rail:   { en: "River rail", th: "ริมราว ริมน้ำ", noteEn: "Roof, front row facing Wat Arun. Tables for 2, two can be pushed together.", noteTh: "แถวหน้าบนดาดฟ้า หันหน้าวัดอรุณ โต๊ะ 2 ที่ ต่อกันได้ 2 ตัว" },
    roof:   { en: "Roof terrace", th: "ดาดฟ้า", noteEn: "Open air behind the rail, half under a roof. Tables for 4.", noteTh: "ด้านหลังแถวริมราว มีหลังคาครึ่งหนึ่ง โต๊ะ 4 ที่" },
    inside: { en: "Inside, air-con", th: "ห้องแอร์ชั้นล่าง", noteEn: "Ground floor, cool and quiet, river through the window.", noteTh: "ชั้นล่าง เย็น เงียบ มองเห็นแม่น้ำผ่านกระจก" },
  };
  const TABLES = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `R${n}`, area: "rail", seats: 2, walkin: n > 6, en: `Rail ${n}`, th: `ริมราว ${n}` })),
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ id: `T${n}`, area: "roof", seats: 4, en: `Roof ${n}`, th: `ดาดฟ้า ${n}` })),
    ...[1, 2, 3, 4, 5].map((n) => ({ id: `I${n}`, area: "inside", seats: 4, en: `Inside ${n}`, th: `ข้างใน ${n}` })),
    { id: "I6", area: "inside", seats: 6, en: "Inside 6 (big)", th: "ข้างใน 6 (ใหญ่)" },
  ];
  /* Tables that can be pushed together (side by side). Rail 7 and 8 are kept for walk-ins. */
  const JOINS = [["R1", "R2"], ["R3", "R4"], ["R5", "R6"], ["T1", "T2"], ["T3", "T4"], ["T5", "T6"], ["I1", "I2"], ["I3", "I4"], ["I5", "I6"]];
  const MENU = [
    { id: "latte",  sec: "coffee", en: "Iced latte",                 th: "ลาเต้เย็น",          price: 100, tags: ["best"] },
    { id: "oliang", sec: "coffee", en: "Thai iced coffee (oliang)",  th: "โอเลี้ยง",            price: 80 },
    { id: "coco",   sec: "coffee", en: "Coconut iced coffee",        th: "กาแฟมะพร้าวน้ำหอม",   price: 130, tags: ["vegan"] },
    { id: "tonic",  sec: "coffee", en: "Espresso tonic with lime",   th: "เอสเปรสโซ่โทนิคมะนาว", price: 120, tags: ["vegan"] },
    { id: "thaitea", sec: "tea",   en: "Thai milk tea",              th: "ชาไทย",              price: 90 },
    { id: "matcha", sec: "tea",    en: "Iced matcha latte",          th: "มัทฉะลาเต้เย็น",      price: 120 },
    { id: "pea",    sec: "tea",    en: "Butterfly pea lemonade",     th: "น้ำอัญชันมะนาว",       price: 100, tags: ["vegan", "nocaf"] },
    { id: "mango",  sec: "sweet",  en: "Mango sticky rice",          th: "ข้าวเหนียวมะม่วง",     price: 150, tags: ["best", "vegan"] },
    { id: "toast",  sec: "sweet",  en: "Toast with pandan custard",  th: "ขนมปังสังขยาใบเตย",   price: 90 },
    { id: "crois",  sec: "sweet",  en: "Butter croissant",           th: "ครัวซองต์เนยสด",      price: 85 },
    { id: "icecream", sec: "sweet", en: "Coconut ice cream",         th: "ไอศกรีมกะทิ",         price: 80, tags: ["vegan", "nuts"] },
  ];
  const SECTIONS = { coffee: ["Coffee", "กาแฟ"], tea: ["Tea and more", "ชาและเครื่องดื่ม"], sweet: ["Sweet and small plates", "ของหวานและของว่าง"] };
  const TAGS = { best: ["Most ordered", "ขายดี"], vegan: ["Vegan", "วีแกน"], nuts: ["Nuts", "มีถั่ว"], nocaf: ["No caffeine", "ไม่มีคาเฟอีน"] };

  const $ = (id) => document.getElementById(id);
  const T = (en, th) => I18N.t(en, th);
  const nm = (x) => T(x.en, x.th);
  const hhmm = SUN.hhmm;
  const tableById = (id) => TABLES.find((x) => x.id === id);
  const menuById = (id) => MENU.find((x) => x.id === id);

  /* ---- Thailand dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function thaiNow() { const t = SUN.thaiToday(); return { date: `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`, min: t.min }; }
  const parts = (d) => d.split("-").map(Number);
  const addDays = (d, n) => { const [y, m, dd] = parts(d); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = parts(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayNo = (d) => { const [y, m, dd] = parts(d); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };
  const sunsetOf = (d) => { const [y, m, dd] = parts(d); return SUN.sunset(y, m, dd); };
  const dayText = (d) => { const [, m, dd] = parts(d); const w = dow(d); return T(`${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`, `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`); };
  const dayBoth = (d) => { const [, m, dd] = parts(d); const w = dow(d); return `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]} / ${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`; };
  const overlap = (a, b, c, e) => a < e && b > c;
  const endOf = (t) => Math.min(t + SEAT, CLOSE);
  const isSunset = (d, t) => { const s = sunsetOf(d); return t >= s - SUNSET_FROM && t <= s - SUNSET_TO; };

  /* ---- SAMPLE bookings: made up, fixed per date. Busier on the roof around sunset and inside at midday. ---- */
  const sampleCache = {};
  const NAMES = ["Emma", "Lukas", "Sofia", "Kenji", "Olivia", "Mateo", "Chloe", "Arjun", "Mia", "Noah", "Hana", "Liam", "Nok", "Ploy", "Tom"];
  function sampleDay(d) {
    if (sampleCache[d]) return sampleCache[d];
    if (BLOCKED[d]) return (sampleCache[d] = []);
    let seed = (dayNo(d) * 7919) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const set = sunsetOf(d), weekend = dow(d) === 0 || dow(d) === 6, out = [];
    TABLES.forEach((tb) => {
      if (tb.walkin) return;                                     // walk-in rail tables are never booked ahead
      for (let t = OPEN; t <= LAST;) {
        const nearSunset = t >= set - 90 && t <= set - 15;
        const midday = t >= 12 * 60 && t < 15 * 60;
        let p = tb.area === "inside" ? (midday ? 0.22 : 0.06) : nearSunset ? (tb.area === "rail" ? 0.3 : 0.22) : 0.04;
        if (weekend) p *= 1.3;
        if (rnd() < p) {
          const e = endOf(t) + CLEAN;
          const people = Math.max(1, Math.min(tb.seats, 1 + Math.floor(rnd() * tb.seats)));
          out.push({ s: t, e, tables: [tb.id], people, name: NAMES[Math.floor(rnd() * NAMES.length)], kind: "sample" });
          t = Math.ceil(e / STEP) * STEP;
        } else t += STEP;
      }
    });
    return (sampleCache[d] = out);
  }
  const bookings = [];                                           // made in this demo
  let bookingNo = 131;
  function taken(d) {
    const mine = bookings.filter((x) => x.date === d && !["declined", "noshow"].includes(x.state))
      .map((x) => ({ s: x.s, e: x.e, tables: x.tables, people: x.people, name: x.name, kind: "demo", x }));
    return [...sampleDay(d), ...mine];
  }
  const tableFree = (id, a, b, busy) => !busy.some((x) => x.tables.includes(id) && overlap(a, b, x.s, x.e));

  /* Table sets that can seat `people` in an area: single tables first, then two pushed together; least empty seats first. */
  function setsFor(area, people) {
    const singles = TABLES.filter((x) => x.area === area && !x.walkin && x.seats >= people).map((x) => [x.id]);
    const pairs = JOINS.filter((j) => tableById(j[0]).area === area && j.reduce((n, id) => n + tableById(id).seats, 0) >= people && Math.max(...j.map((id) => tableById(id).seats)) < people);
    const seats = (set) => set.reduce((n, id) => n + tableById(id).seats, 0);
    return [...singles, ...pairs].sort((a, b) => (seats(a) - people) - (seats(b) - people) || a.length - b.length);
  }
  const ORDER_ANY = ["roof", "inside", "rail"];                  // "anywhere": keep the rail for guests who ask for it

  /* Can `people` guests start at minute t on day d in this area? Returns { area, tables } or null. */
  function fit(d, people, area, t) {
    const now = thaiNow();
    if (BLOCKED[d] || t < OPEN || t > LAST) return null;
    if (d === now.date && t < now.min + LEAD) return null;
    const end = endOf(t) + CLEAN, busy = taken(d);
    for (const a of area === "any" ? ORDER_ANY : [area]) {
      const set = setsFor(a, people).find((s) => s.every((id) => tableFree(id, t, end, busy)));
      if (set) return { area: a, tables: set };
    }
    return null;
  }
  function freeStarts(d, people, area) {
    const out = [];
    for (let t = OPEN; t <= LAST; t += STEP) { const f = fit(d, people, area, t); if (f) out.push({ t, f }); }
    return out;
  }

  /* ---- state of the form ---- */
  let people = 2, area = "rail", day = null, start = null, lastBooking = null;
  const qty = {};                                                // drinks and sweets ready on arrival

  /* ---- menu board (top of the page), from the same list the pre-order uses ---- */
  function buildBoard() {
    const block = (sec) => {
      const h = document.createElement("h3"); h.textContent = T(...SECTIONS[sec]);
      return [h, ...MENU.filter((m) => m.sec === sec).map((m) => {
        const row = document.createElement("div"); row.className = "item";
        const name = document.createElement("span"); name.className = "name";
        const label = document.createElement("span"); label.textContent = nm(m); name.append(label);
        if (m.tags) { const tg = document.createElement("span"); tg.className = "tags"; m.tags.forEach((k) => { const b = document.createElement("span"); b.className = "tag " + k; b.textContent = T(...TAGS[k]); tg.append(b); }); name.append(tg); }
        const price = document.createElement("span"); price.className = "price"; price.textContent = m.price;
        row.append(name, price); return row;
      })];
    };
    const l = document.createElement("div"), r = document.createElement("div");
    l.append(...block("coffee"), ...block("tea")); r.append(...block("sweet"));
    $("menu-grid").replaceChildren(l, r);
  }

  /* ---- step 1: how many people ---- */
  function buildPeople() {
    $("b-people").replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip num"; b.dataset.n = n;
      b.textContent = n > MAX_PEOPLE ? T("9+", "9+") : n;
      b.setAttribute("aria-label", n > MAX_PEOPLE ? T("9 or more people", "9 คนขึ้นไป") : T(`${n} ${n > 1 ? "people" : "person"}`, `${n} คน`));
      b.setAttribute("aria-pressed", String(n === people));
      if (n > MAX_PEOPLE) { b.classList.add("muted"); b.setAttribute("aria-disabled", "true"); }
      return b;
    }));
    $("people-hint").textContent = "";
  }
  $("b-people").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.getAttribute("aria-disabled") === "true") {
      $("people-hint").replaceChildren();
      const a = document.createElement("a"); a.href = "../line-demo/?text=" + encodeURIComponent("Group table / จองโต๊ะกลุ่ม\nPeople / จำนวน: \nDay and time / วันเวลา: ");
      a.textContent = T("Groups of 9 or more: message us and we set up the inside room for you.", "มา 9 คนขึ้นไป ทักไลน์ ร้านจัดห้องข้างในให้");
      $("people-hint").append(a); return;
    }
    people = Number(b.dataset.n); start = null;
    if (area === "rail" && !setsFor("rail", people).length) area = "any";
    refresh();
  });

  /* ---- step 2: where. The rail is for up to 4 (two tables pushed together) ---- */
  function buildAreas() {
    const opts = [...Object.keys(AREAS), "any"];
    $("b-area").replaceChildren(...opts.map((k) => {
      const ok = k === "any" || setsFor(k, people).length > 0;
      const l = document.createElement("label"); l.className = "opt" + (k === area ? " on" : "") + (ok ? "" : " off");
      const i = document.createElement("input"); i.type = "radio"; i.name = "area"; i.value = k; i.checked = k === area; i.disabled = !ok;
      const a = document.createElement("span"); a.className = "nm"; a.textContent = k === "any" ? T("Anywhere", "ที่ไหนก็ได้") : nm(AREAS[k]);
      const b = document.createElement("span"); b.className = "mt";
      b.textContent = !ok ? T(`Up to 4 people at the rail. For ${people}, pick the roof or inside.`, `ริมราวนั่งได้ไม่เกิน 4 คน ${people} คนเลือกดาดฟ้าหรือข้างใน`)
        : k === "any" ? T("Roof first, then inside. Most free times.", "ดาดฟ้าก่อน แล้วข้างใน มีเวลาว่างมากที่สุด") : T(AREAS[k].noteEn, AREAS[k].noteTh);
      l.append(i, a, b); return l;
    }));
    const s = sunsetOf(day || thaiNow().date);
    $("area-hint").textContent = area === "rail"
      ? T(`At sunset times (${hhmm(s - SUNSET_FROM)}–${hhmm(s - SUNSET_TO)}) the rail has a minimum order of ${SUNSET_MIN_ORDER} THB per person. 2 rail tables are kept for walk-ins.`,
          `ช่วงพระอาทิตย์ตก (${hhmm(s - SUNSET_FROM)}–${hhmm(s - SUNSET_TO)}) ริมราวสั่งขั้นต่ำคนละ ${SUNSET_MIN_ORDER} บาท เก็บโต๊ะริมราว 2 ตัวไว้ให้ลูกค้า walk-in`)
      : "";
  }
  $("b-area").addEventListener("change", (e) => { area = e.target.value; start = null; refresh(); });

  /* ---- step 3: day ---- */
  function days() { const t = thaiNow().date; return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(t, i)); }
  function dayInfo(d) {
    if (BLOCKED[d]) return { ok: false, why: T("Closed", "ปิด") };
    const list = freeStarts(d, people, area), sun = list.filter((x) => isSunset(d, x.t)).length;
    if (!list.length) return { ok: false, why: T("Full", "เต็ม") };
    return { ok: true, why: sun ? T(`☀ ${hhmm(sunsetOf(d))}`, `☀ ${hhmm(sunsetOf(d))}`) : T("no sunset", "พลาดพระอาทิตย์ตก"), sun };
  }
  function buildDays() {
    const list = days();
    if (!day || !dayInfo(day).ok) day = list.find((d) => dayInfo(d).ok) || null;
    $("b-day").replaceChildren(...list.map((d) => {
      const info = dayInfo(d), btn = document.createElement("button");
      btn.type = "button"; btn.className = "day" + (info.ok && !info.sun ? " nosun" : ""); btn.dataset.d = d; btn.disabled = !info.ok;
      btn.setAttribute("aria-pressed", String(d === day));
      const [, , dd] = parts(d), w = dow(d);
      btn.innerHTML = `<span class="w"></span><span class="n"></span><span class="f"></span>`;
      btn.querySelector(".w").textContent = d === thaiNow().date ? T("Today", "วันนี้") : T(EN_DAYS[w], TH_DAYS[w]);
      btn.querySelector(".n").textContent = dd;
      btn.querySelector(".f").textContent = info.why;
      btn.setAttribute("aria-label", `${dayText(d)}, ${info.ok ? (info.sun ? T(`sunset seats free, sunset ${hhmm(sunsetOf(d))}`, `มีที่ช่วงพระอาทิตย์ตก ${hhmm(sunsetOf(d))}`) : T("free, but not at sunset", "ว่าง แต่ไม่ใช่ช่วงพระอาทิตย์ตก")) : info.why}`);
      return btn;
    }));
  }
  $("b-day").addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn || btn.disabled) return;
    day = btn.dataset.d; start = null; refresh();
  });

  /* ---- step 4: time. Only times with a free table are offered; sunset times are marked ---- */
  function buildTimes() {
    const box = $("b-time");
    if (!day) { box.replaceChildren(); $("time-hint").textContent = T("No free table in the next 14 days for this choice. Try “Anywhere”, or message us.", "ไม่มีโต๊ะว่างใน 14 วันข้างหน้า ลอง “ที่ไหนก็ได้” หรือทักไลน์"); return; }
    const list = freeStarts(day, people, area);
    if (start && !list.some((x) => x.t === start.t)) start = null;
    box.replaceChildren(...list.map((x) => {
      const b = document.createElement("button"); b.type = "button"; b.dataset.t = x.t;
      const sun = isSunset(day, x.t);
      b.className = "chip time" + (sun ? " sun" : "");
      b.textContent = hhmm(x.t) + (sun ? " ☀" : "");
      if (sun) b.setAttribute("aria-label", T(`${hhmm(x.t)}, sunset time`, `${hhmm(x.t)} ช่วงพระอาทิตย์ตก`));
      b.setAttribute("aria-pressed", String(!!start && start.t === x.t));
      return b;
    }));
    const s = sunsetOf(day);
    $("time-hint").textContent = T(`${dayText(day)} · sunset ${hhmm(s)} · ☀ = best start times for sunset. The table is yours for ${SEAT} min (until ${hhmm(CLOSE)} at the latest). Thailand time.`,
                                   `${dayText(day)} · พระอาทิตย์ตก ${hhmm(s)} · ☀ = เวลาเริ่มที่ดีที่สุดสำหรับดูพระอาทิตย์ตก นั่งได้ ${SEAT} นาที (ไม่เกิน ${hhmm(CLOSE)}) เวลาประเทศไทย`);
  }
  $("b-time").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const t = Number(b.dataset.t);
    start = { t, f: fit(day, people, area, t) };
    [...$("b-time").children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    summary();
  });

  /* ---- step 5: drinks ready when you arrive (optional) ---- */
  function buildPre() {
    $("b-pre").replaceChildren(...MENU.map((m) => {
      const row = document.createElement("div"); row.className = "pre";
      const a = document.createElement("span"); a.className = "pn"; a.textContent = nm(m);
      const p = document.createElement("span"); p.className = "pp"; p.textContent = `${m.price}`;
      const q = document.createElement("div"); q.className = "qty";
      const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.dataset.id = m.id; minus.dataset.d = -1;
      minus.setAttribute("aria-label", T(`One less ${m.en}`, `ลด ${m.th}`)); minus.disabled = !qty[m.id];
      const n = document.createElement("output"); n.textContent = qty[m.id] || 0; n.setAttribute("aria-label", T(`${m.en}: ${qty[m.id] || 0}`, `${m.th} ${qty[m.id] || 0}`));
      const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.dataset.id = m.id; plus.dataset.d = 1;
      plus.setAttribute("aria-label", T(`One more ${m.en}`, `เพิ่ม ${m.th}`)); plus.disabled = (qty[m.id] || 0) >= 10;
      q.append(minus, n, plus);
      row.append(a, p, q); return row;
    }));
    const total = preTotal();
    $("pre-total").textContent = total ? T(`Ready when you sit down: ${total.toLocaleString("en-US")} THB, paid at the café.`, `ทำรอไว้ตอนมาถึง ${total.toLocaleString("en-US")} บาท จ่ายที่ร้าน`) : T("Nothing chosen: order at the table as usual.", "ยังไม่ได้เลือก สั่งที่โต๊ะได้ตามปกติ");
  }
  const preTotal = () => Object.entries(qty).reduce((n, [id, q]) => n + menuById(id).price * q, 0);
  $("b-pre").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]"); if (!b) return;
    const id = b.dataset.id; qty[id] = Math.max(0, Math.min(10, (qty[id] || 0) + Number(b.dataset.d)));
    if (!qty[id]) delete qty[id];
    buildPre(); summary();
    $("b-pre").querySelector(`button[data-id="${id}"][data-d="${b.dataset.d}"]`)?.focus();
  });

  /* ---- summary line + send button ---- */
  function summary() {
    const el = $("b-sum");
    if (!start || !start.f) { el.textContent = T("Pick a time to see the summary", "เลือกเวลาเพื่อดูสรุป"); $("send").disabled = true; return; }
    const tb = start.f.tables.map((id) => nm(tableById(id))).join(" + ");
    const sun = start.f.area === "rail" && isSunset(day, start.t);
    const pre = preTotal();
    el.textContent = T(`${people} ${people > 1 ? "people" : "person"} · ${tb} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(endOf(start.t))}` + (sun ? ` · sunset at the rail, min. ${SUNSET_MIN_ORDER * people} THB` : "") + (pre ? ` · ${pre} THB ready on arrival` : ""),
                       `${people} คน · ${tb} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(endOf(start.t))}` + (sun ? ` · ริมราวช่วงพระอาทิตย์ตก ขั้นต่ำ ${SUNSET_MIN_ORDER * people} บาท` : "") + (pre ? ` · สั่งล่วงหน้า ${pre} บาท` : ""));
    $("send").disabled = false;
  }
  function err(t) { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); }   // the phone dock would hide it

  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                                   // honeypot: bots fill hidden fields
    const name = $("name").value.trim(), contact = $("contact").value.trim().replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50);
    const digits = contact.replace(/\D/g, "");
    if (!start) return err(T("Pick a time first", "เลือกเวลาก่อน"));
    if (!name) { $("name").focus(); return err(T("Enter your name", "ใส่ชื่อของคุณ")); }
    if (!/^\+?[\d\s()-]+$/.test(contact) || digits.length < 9 || digits.length > 15) {
      $("contact").focus(); return err(T("Enter a WhatsApp or phone number, with the country code if it is not Thai (e.g. +44 7700 900123)", "ใส่เบอร์ WhatsApp หรือเบอร์โทร ถ้าไม่ใช่เบอร์ไทย ใส่รหัสประเทศด้วย (เช่น +44 7700 900123)"));
    }
    const f = fit(day, people, area, start.t);
    if (!f) { refresh(); return err(T("That table was just taken. Pick another time", "โต๊ะนี้เพิ่งถูกจองไป เลือกเวลาอื่น")); }
    const x = { id: ++bookingNo, people, date: day, s: start.t, e: endOf(start.t) + CLEAN, area: f.area, tables: f.tables, name, contact,
      note: $("note").value.trim(), pre: { ...qty }, sunset: f.area === "rail" && isSunset(day, start.t), state: "new" };
    bookings.push(x); lastBooking = x;
    addCard(x); showDone();
    start = null; Object.keys(qty).forEach((k) => delete qty[k]);
    refresh();
    if ([...$("sched-day").options].some((o) => o.value === x.date)) $("sched-day").value = x.date;
    drawSchedule();
  });

  function showDone() {
    $("form").hidden = true; paintDone();
    $("done").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  /* Guest side after sending: status, number, and a WhatsApp button with an English message ready */
  function paintDone() {
    const x = lastBooking, d = $("done"); if (!x || !$("form").hidden) return;
    d.hidden = false; d.textContent = "";
    const add = (tag, cls, text, parent = d) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; parent.append(n); return n; };
    add("p", "", x.state === "declined" ? T("The café could not take this one. Please pick another time.", "ร้านรับจองนี้ไม่ได้ ลองเลือกเวลาอื่น")
      : x.state === "new" ? T("Request sent. Waiting for the café to confirm.", "ส่งคำขอแล้ว รอร้านยืนยัน") : T("The café has confirmed your table.", "ร้านยืนยันโต๊ะแล้ว"));
    add("div", "big", `#${x.id}`);
    add("p", "", `${x.people} × ${x.tables.map((id) => nm(tableById(id))).join(" + ")} · ${dayText(x.date)} ${hhmm(x.s)}–${hhmm(endOf(x.s))}`);
    const box = add("div", "deposit", "");
    add("b", "", x.sunset ? T(`Sunset at the rail: minimum order ${SUNSET_MIN_ORDER * x.people} THB, paid at the café. No deposit.`, `ริมราวช่วงพระอาทิตย์ตก สั่งขั้นต่ำ ${SUNSET_MIN_ORDER * x.people} บาท จ่ายที่ร้าน ไม่มีมัดจำ`)
                           : T("No deposit. Pay at the café: cash, Thai QR or card.", "ไม่มีมัดจำ จ่ายที่ร้าน เงินสด QR หรือบัตร"), box);
    add("p", "small", T(`We hold the table for ${HOLD} minutes. Show the driver: ร้านกาแฟขวัญน้ำ ซอยท่าเตียน`, `ร้านกันโต๊ะให้ ${HOLD} นาที`), box);
    const msg = `Hi Khwan Nam, this is ${x.name}. I just sent table request #${x.id}: ${x.people} people, ${dayText(x.date)} at ${hhmm(x.s)}. My WhatsApp: ${x.contact}`;
    const wa = add("a", "btn wa", T("Message the café on WhatsApp", "ทัก WhatsApp ร้าน"));
    wa.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    add("p", "small", T("Demo mode: nothing was sent. The café's card is on the phone below. A real café answers on WhatsApp and sends a reminder 2 hours before.", "โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้รับในจอโทรศัพท์ด้านล่าง ร้านจริงตอบทาง WhatsApp และเตือนก่อน 2 ชั่วโมง"));
    const again = add("button", "btn", T("Book another table", "จองอีกโต๊ะ")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("book").scrollIntoView(); };
  }

  /* ---- the café's LINE card: new → confirm (or decline) → arrived (or no-show) → done. Thai first: it is for the staff ---- */
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function addCard(x) {
    const chat = $("chat"); chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); x.el = el; render(x);
  }
  const STATUS = { new: "ใหม่ รอยืนยัน / New", ok: "ยืนยันแล้ว / Confirmed", here: "ลูกค้ามาแล้ว / Seated", done: "เสร็จ / Done", declined: "ปฏิเสธ / Declined", noshow: "ไม่มา คืนโต๊ะแล้ว / No-show, table freed" };
  function render(x) {
    const el = x.el; el.textContent = "";
    const hd = add(el, "div", "hd"); add(hd, "b", "", `โต๊ะ #${x.id} / Table #${x.id}`); add(hd, "span", "", STATUS[x.state]);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${x.name}  ${x.contact}`).style.fontWeight = 700;
    add(bd, "div", "cap", "วันเวลา / When"); add(bd, "div", "", `${dayBoth(x.date)} ${hhmm(x.s)}–${hhmm(endOf(x.s))}`).style.fontWeight = 700;
    add(bd, "div", "cap", "จำนวน และโต๊ะ / People and table");
    add(bd, "div", "", `${x.people} คน · ${x.tables.map((id) => tableById(id).th).join(" + ")}  (${x.tables.map((id) => tableById(id).en).join(" + ")})`);
    if (x.sunset) add(bd, "div", "sun", `☀ ช่วงพระอาทิตย์ตก ${hhmm(sunsetOf(x.date))} ขั้นต่ำ ${SUNSET_MIN_ORDER * x.people} บาท / Sunset, min. ${SUNSET_MIN_ORDER * x.people} THB`);
    const pre = Object.entries(x.pre);
    if (pre.length) {
      add(bd, "div", "cap", "ทำรอไว้ตอนลูกค้ามาถึง / Ready on arrival");
      pre.forEach(([id, q]) => add(bd, "div", "", `${q} × ${menuById(id).th} (${menuById(id).en})`));
      const t = add(bd, "div", "tot"); add(t, "span", "", "รวม / Total"); add(t, "span", "", `${pre.reduce((n, [id, q]) => n + menuById(id).price * q, 0).toLocaleString("en-US")} บาท`);
    }
    if (x.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", x.note); }
    if (["done", "declined", "noshow"].includes(x.state)) return;
    const ft = add(el, "div", "ft");
    const btn = (label, cls, fn) => { const k = add(ft, "button", cls, label); k.type = "button"; k.onclick = fn; return k; };
    if (x.state === "new") {
      btn("ยืนยันโต๊ะ / Confirm", "p", () => { x.state = "ok"; echo(`ยืนยัน #${x.id}`); update(x); });
      btn("ปฏิเสธ คืนโต๊ะ / Decline", "c", () => { x.state = "declined"; echo(`ปฏิเสธ #${x.id}`); update(x); });
      return;
    }
    const isDay = x.date === thaiNow().date || x.started;
    if (!isDay) {
      add(bd, "div", "cap", T(`"Seated" unlocks on the day (${dayText(x.date)})`, `ปุ่ม "ลูกค้ามาแล้ว" ใช้ได้ในวันนัด (${dayText(x.date)})`));
      btn(T("Simulate: the day has come", "จำลอง: ถึงวันนัดแล้ว"), "c", () => { x.started = true; note(T(`⏰ Table #${x.id} is today at ${hhmm(x.s)}`, `⏰ วันนี้มีจอง #${x.id} ${hhmm(x.s)}`)); render(x); });
      return;
    }
    if (x.state === "ok") {
      btn("ลูกค้ามาแล้ว / Seated", "p", () => { x.state = "here"; echo(`มาแล้ว #${x.id}`); update(x); });
      btn(`เกิน ${HOLD} นาที ไม่มา คืนโต๊ะ / No-show`, "c", () => { x.state = "noshow"; echo(`ไม่มา #${x.id}`); update(x); });
    } else if (x.state === "here") btn("ลูกค้ากลับแล้ว / Done", "p", () => { x.state = "done"; echo(`เสร็จ #${x.id}`); update(x); });
  }
  function update(x) { render(x); refresh(); drawSchedule(); paintDone(); }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }

  /* ---- the day's table plan: every table on one screen, with the sunset line ---- */
  function buildSchedSelect() {
    const sel = $("sched-day"), keep = sel.value, list = days().filter((d) => !BLOCKED[d]).slice(0, 7);
    sel.innerHTML = list.map((d) => `<option value="${d}"></option>`).join("");
    [...sel.options].forEach((o) => { o.textContent = dayText(o.value); });
    sel.value = list.includes(keep) ? keep : list[0];
  }
  function drawSchedule() {
    const d = $("sched-day").value; if (!d) return;
    const span = CLOSE - OPEN, pct = (m) => `${((m - OPEN) / span) * 100}%`;
    const hours = []; for (let h = OPEN; h <= CLOSE; h += 120) hours.push(h);
    $("sched-hours").replaceChildren(...hours.map((h) => { const s = document.createElement("span"); s.style.left = pct(h); s.textContent = hhmm(h); return s; }));
    const busy = taken(d), set = sunsetOf(d);
    let seats = 0;
    $("sched-rows").replaceChildren(...TABLES.map((tb, i) => {
      const row = document.createElement("div"); row.className = "srow" + (i && TABLES[i - 1].area !== tb.area ? " gap" : "");
      const who = document.createElement("div"); who.className = "swho"; who.textContent = nm(tb);
      if (tb.walkin) { const w = document.createElement("small"); w.textContent = T("walk-in", "walk-in"); who.append(w); }
      row.append(who);
      const lane = document.createElement("div"); lane.className = "lane" + (tb.walkin ? " walkin" : "");
      const line = document.createElement("i"); line.className = "sunline"; line.style.left = pct(set); lane.append(line);
      busy.filter((x) => x.tables.includes(tb.id)).forEach((x) => {
        const k = document.createElement("div");
        k.className = "blk " + (x.kind === "demo" ? (x.x.state === "new" ? "wait" : "mine") : "smp");
        k.style.left = pct(x.s); k.style.width = `calc(${((x.e - CLEAN - x.s) / span) * 100}% - 2px)`;
        k.textContent = x.kind === "demo" ? `#${x.x.id} ${x.name} · ${x.people}` : `${x.name} · ${x.people}`;
        k.title = `${hhmm(x.s)}–${hhmm(x.e - CLEAN)} · ${x.name} · ${x.people}`;
        lane.append(k);
      });
      row.append(lane); return row;
    }));
    const list = busy.filter((x, i, a) => a.indexOf(x) === i);
    list.forEach((x) => { seats += x.people; });
    const atSunset = list.filter((x) => overlap(x.s, x.e, set - 30, set + 10)).reduce((n, x) => n + x.people, 0);
    $("sched-sum").textContent = T(`${dayText(d)} · ${list.length} bookings, ${seats} guests · sunset ${hhmm(set)}: ${atSunset} booked guests around it`,
                                   `${dayText(d)} · ${list.length} การจอง ${seats} คน · พระอาทิตย์ตก ${hhmm(set)} มีลูกค้าจองช่วงนั้น ${atSunset} คน`);
  }
  $("sched-day").addEventListener("change", drawSchedule);

  /* ---- the café's rules, as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    fill($("rules-time"), [[T("Open", "เปิด"), T(`every day ${hhmm(OPEN)}–${hhmm(CLOSE)}`, `ทุกวัน ${hhmm(OPEN)}–${hhmm(CLOSE)}`)],
      [T("Last booking", "จองได้ช้าสุด"), hhmm(LAST)], [T("Start times every", "เวลาเริ่มทุก"), T(`${STEP} min`, `${STEP} นาที`)],
      [T("A table is kept for", "นั่งได้"), T(`${SEAT} min, then ${CLEAN} min to clear`, `${SEAT} นาที เก็บโต๊ะ ${CLEAN} นาที`)],
      [T("Book at least", "จองล่วงหน้าอย่างน้อย"), T(`${LEAD} min ahead`, `${LEAD} นาที`)], [T("Book up to", "จองได้ไกลสุด"), T(`${DAYS_AHEAD} days`, `${DAYS_AHEAD} วัน`)],
      [T("Held for late guests", "รอลูกค้าที่มาช้า"), T(`${HOLD} min, then freed`, `${HOLD} นาที แล้วคืนโต๊ะ`)],
      [T("Online booking", "จองออนไลน์"), T(`1–${MAX_PEOPLE} people; 9 or more by chat`, `1–${MAX_PEOPLE} คน 9 คนขึ้นไปทักแชท`)],
      [T("Closed", "ปิด"), T("31 Dec (sample private party)", "31 ธ.ค. (ตัวอย่าง งานส่วนตัว)")]]);
    fill($("rules-tables"), [
      [T("River rail", "ริมราว"), T("8 tables for 2; 1+2, 3+4, 5+6 push together; 7 and 8 walk-in only", "8 โต๊ะ โต๊ะละ 2 ที่ ต่อ 1+2, 3+4, 5+6 ได้ โต๊ะ 7, 8 เก็บไว้ walk-in")],
      [T("Sunset at the rail", "ริมราวช่วงพระอาทิตย์ตก"), T(`starts ${SUNSET_FROM}–${SUNSET_TO} min before sunset (changes daily); min. ${SUNSET_MIN_ORDER} THB per person`, `เริ่ม ${SUNSET_FROM}–${SUNSET_TO} นาทีก่อนพระอาทิตย์ตก (เปลี่ยนทุกวัน) ขั้นต่ำคนละ ${SUNSET_MIN_ORDER} บาท`)],
      [T("Roof terrace", "ดาดฟ้า"), T("6 tables for 4; 1+2, 3+4, 5+6 push together", "6 โต๊ะ โต๊ะละ 4 ที่ ต่อกันได้เป็นคู่")],
      [T("Inside, air-con", "ห้องแอร์"), T("5 tables for 4 + 1 for 6; 1+2, 3+4, 5+6 push together", "5 โต๊ะ 4 ที่ + 1 โต๊ะ 6 ที่ ต่อกันได้เป็นคู่")],
      [T("“Anywhere”", "“ที่ไหนก็ได้”"), T("roof first, then inside; the rail stays for guests who ask", "ดาดฟ้าก่อน แล้วข้างใน เก็บริมราวไว้ให้คนที่ขอ")],
      [T("Rain", "ฝนตก"), T("roof guests move inside; the café messages them", "ลูกค้าดาดฟ้าย้ายเข้าข้างใน ร้านทักแจ้ง")]]);
  }

  function refresh() { buildPeople(); buildDays(); buildAreas(); buildTimes(); summary(); }

  /* ---- start ---- */
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  I18N.onChange(() => {
    buildBoard(); refresh(); buildPre(); err("");
    buildSchedSelect(); drawSchedule(); renderRules(); paintDone(); bookings.forEach((x) => x.el && render(x));
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("No tables booked from this page yet<br>Book above and the card appears here", "ยังไม่มีการจองจากหน้านี้<br>จองด้านบนแล้วการ์ดจะขึ้นที่นี่");
  });
  let saved = "en"; try { saved = localStorage.getItem("rivercafe-lang") === "th" ? "th" : "en"; } catch (e) {}
  I18N.set(saved);
})();
