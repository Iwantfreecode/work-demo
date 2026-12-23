/* DEMO booking for a Thai massage shop. Nothing is sent anywhere: there is no fetch() and no script URL in this file.
   The rules mirror what a real job puts in the shop's settings block: opening hours, how long each massage takes,
   where it happens (mat, foot chair or oil room), which therapist does which massage, breaks and days off, the
   reset time between guests, and couples (two therapists and two places at the same time, the couple room for oil).
   Existing bookings are SAMPLE data made from the date, so every day looks believable.
   The LINE card follows the order-system card (new, confirm, arrived, paid). A time picked here is held as
   "waiting" until the shop confirms it, and freed again if the shop declines.
   Going live = a separate, reviewed step in the client's own repo, never in this demo folder. */
(() => {
  /* ---- the shop's settings (one block, edited per shop) ---- */
  const OPEN = 10 * 60, CLOSE = 22 * 60;                       // every day; a massage must end by closing
  const STEP = 30, CLEAN = 10;                                  // start times every 30 min; 10 min to change towels and sheets
  const LEAD = 30, DAYS_AHEAD = 14, MAX_PEOPLE = 2;             // book at least 30 min ahead; 3 or more people: ask in LINE
  const CLOSED_DOWS = [];                                       // open every day
  const BLOCKED = { "2026-12-31": ["Closes 18:00 for New Year's Eve (demo: whole day)", "ปิด 18:00 คืนสิ้นปี (ตัวอย่าง: ปิดทั้งวัน)"] };
  const SERVICES = [
    { id: "thai60",  en: "Thai massage",                  th: "นวดไทย",                 min: 60,  price: 300, at: "mat",   skill: "thai" },
    { id: "thai90",  en: "Thai massage",                  th: "นวดไทย",                 min: 90,  price: 450, at: "mat",   skill: "thai", tag: "best" },
    { id: "thai120", en: "Thai massage",                  th: "นวดไทย",                 min: 120, price: 600, at: "mat",   skill: "thai" },
    { id: "foot",    en: "Foot massage with a warm soak", th: "นวดเท้า แช่เท้าน้ำอุ่น",      min: 60,  price: 300, at: "chair", skill: "foot" },
    { id: "neck",    en: "Neck, back and shoulders",      th: "นวดคอ บ่า ไหล่ หลัง",       min: 60,  price: 350, at: "chair", skill: "neck" },
    { id: "combo",   en: "Thai and foot combo",           th: "นวดไทยและนวดเท้า",         min: 120, price: 550, at: "mat",   skill: "thai" },
    { id: "oil",     en: "Oil massage",                   th: "นวดน้ำมัน",               min: 60,  price: 450, at: "room",  skill: "oil" },
    { id: "aroma",   en: "Aroma oil massage",             th: "นวดน้ำมันอโรมา",           min: 90,  price: 700, at: "room",  skill: "oil" },
    { id: "herbal",  en: "Herbal compress",               th: "นวดประคบสมุนไพร",         min: 90,  price: 750, at: "mat",   skill: "herbal", tag: "new" },
  ];
  /* Places: 5 mats in the main room, 4 foot chairs by the window, oil room A (1 bed) and the couple room (2 beds) */
  const PLACES = [
    ...[1, 2, 3, 4, 5].map((n) => ({ id: `m${n}`, type: "mat", en: `Mat ${n}`, th: `เสื่อ ${n}` })),
    ...[1, 2, 3, 4].map((n) => ({ id: `f${n}`, type: "chair", en: `Foot ${n}`, th: `เก้าอี้ ${n}` })),
    { id: "ra", type: "room", en: "Room A", th: "ห้อง A" },
    { id: "c1", type: "room", couple: true, en: "Couple 1", th: "ห้องคู่ 1" },
    { id: "c2", type: "room", couple: true, en: "Couple 2", th: "ห้องคู่ 2" },
  ];
  const H = (h, m = 0) => h * 60 + m;
  const STAFF = [
    { id: "nuan", en: "Pa Nuan", th: "ป้านวล", f: true,  can: ["thai", "herbal", "foot", "neck"], off: [2], brk: [H(14), H(15)] },
    { id: "kaew", en: "Kaew",    th: "แก้ว",   f: true,  can: ["thai", "oil", "foot", "neck"],    off: [3], brk: [H(13), H(14)] },
    { id: "porn", en: "Porn",    th: "พร",     f: true,  can: ["thai", "foot", "neck", "herbal"], off: [1], brk: [H(15), H(16)] },
    { id: "lek",  en: "Lek",     th: "เล็ก",    f: false, can: ["thai", "foot", "neck"],           off: [4], brk: [H(16), H(17)] },
    { id: "noi",  en: "Noi",     th: "น้อย",    f: true,  can: ["thai", "oil", "herbal", "foot"],  off: [5], brk: [H(12), H(13)] },
    { id: "ploy", en: "Ploy",    th: "พลอย",   f: true,  can: ["oil", "foot", "neck", "thai"],    off: [1], brk: [H(17), H(18)] },
    { id: "fah",  en: "Fah",     th: "ฟ้า",     f: true,  can: ["foot", "neck", "thai", "oil"],    off: [2], brk: [H(18), H(19)] },
  ];

  const $ = (id) => document.getElementById(id);
  const T = (en, th) => I18N.t(en, th);
  const nm = (x) => T(x.en, x.th);
  const both = (x) => `${x.en} / ${x.th}`;
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const svcById = (id) => SERVICES.find((s) => s.id === id);
  const staffById = (id) => STAFF.find((b) => b.id === id);
  const placeById = (id) => PLACES.find((p) => p.id === id);
  const svcName = (s) => T(`${s.en}, ${s.min} min`, `${s.th} ${s.min} นาที`);
  const AT = { mat: ["on a mat", "บนเสื่อ"], chair: ["in a foot chair", "เก้าอี้นวดเท้า"], room: ["in an oil room", "ห้องนวดน้ำมัน"] };

  /* ---- Thailand dates ---- */
  const TH_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function thaiNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const dow = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
  const dayNo = (d) => { const [y, m, dd] = d.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 86400000); };
  const dayText = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return T(`${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]}`, `${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`); };
  const dayBoth = (d) => { const [, m, dd] = d.split("-").map(Number); const w = dow(d); return `${EN_DAYS[w]} ${dd} ${EN_MONTHS[m - 1]} / ${TH_DAYS[w]} ${dd} ${TH_MONTHS[m - 1]}`; };
  const shopClosed = (d) => CLOSED_DOWS.includes(dow(d)) || !!BLOCKED[d];
  const works = (st, d) => !shopClosed(d) && !st.off.includes(dow(d));
  const overlap = (a, b, c, e) => a < e && b > c;

  /* ---- SAMPLE bookings: made up, fixed per date. Each takes a therapist AND a place. ---- */
  const sampleCache = {};
  function sampleDay(d) {
    if (sampleCache[d]) return sampleCache[d];
    let seed = (dayNo(d) * 7919) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const out = [];
    const weekend = dow(d) === 0 || dow(d) === 6;
    STAFF.forEach((st) => {
      if (!works(st, d)) return;
      for (let t = OPEN; t < CLOSE;) {
        if (overlap(t, t + STEP, st.brk[0], st.brk[1])) { t = st.brk[1]; continue; }
        const busyness = t >= H(17) ? 0.3 : weekend ? 0.16 : 0.1;    // evenings are the rush
        if (rnd() < busyness) {
          const list = SERVICES.filter((s) => st.can.includes(s.skill));
          const s = list[Math.floor(rnd() * list.length)];
          const end = t + s.min + CLEAN;
          /* sample guests never take couple bed 2 on their own, so the couple room is free whenever bed 1 is */
          const pl = PLACES.find((p) => p.type === s.at && p.id !== "c2" && !out.some((x) => x.pl === p.id && overlap(t, end, x.s, x.e)));
          if (end - CLEAN > CLOSE || overlap(t, end, st.brk[0], st.brk[1]) || !pl) { t += STEP; continue; }
          out.push({ s: t, e: end, svc: s.id, st: st.id, pl: pl.id, kind: "sample" });
          t = Math.ceil(end / STEP) * STEP;
        } else t += STEP;
      }
    });
    return (sampleCache[d] = out);
  }
  const bookings = [];                                           // made in this demo (one row per guest)
  let bookingNo = 131;
  function taken(d) {
    const mine = bookings.filter((x) => x.date === d && x.state !== "declined")
      .flatMap((x) => x.guests.map((g) => ({ s: x.s, e: x.e, st: g.st, pl: g.pl, svc: x.svc, kind: "demo", x })));
    return [...sampleDay(d), ...mine];
  }
  const staffFree = (d, st, a, b, busy) => works(st, d) && !overlap(a, b, st.brk[0], st.brk[1]) && !busy.some((x) => x.st === st.id && overlap(a, b, x.s, x.e));
  const placeFree = (pl, a, b, busy) => !busy.some((x) => x.pl === pl.id && overlap(a, b, x.s, x.e));

  /* Can `people` guests start massage svc at minute t on day d, with this therapist wish?
     Returns the therapists and places it would use, or null. */
  function fit(d, svc, people, wish, t) {
    const now = thaiNow();
    if (t < OPEN || t + svc.min > CLOSE) return null;
    if (d === now.date && t < now.min + LEAD) return null;
    const end = t + svc.min + CLEAN, busy = taken(d);
    const load = (st) => busy.filter((x) => x.st === st.id).length;
    let free = STAFF.filter((st) => st.can.includes(svc.skill) && staffFree(d, st, t, end, busy));
    if (wish === "female") free = free.filter((st) => st.f);
    free.sort((a, b) => load(a) - load(b));                          // "anyone": the least busy therapist gets it
    let team;
    if (wish !== "any" && wish !== "female") {
      const me = free.find((st) => st.id === wish);
      if (!me) return null;
      team = [me, ...free.filter((st) => st !== me)].slice(0, people);
    } else team = free.slice(0, people);
    if (team.length < people) return null;
    let spots = PLACES.filter((p) => p.type === svc.at && placeFree(p, t, end, busy));
    if (svc.at === "room") spots = people === 2 ? spots.filter((p) => p.couple) : [...spots.filter((p) => !p.couple), ...spots.filter((p) => p.couple)];
    if (spots.length < people) return null;
    return { team, spots: spots.slice(0, people) };
  }
  function freeStarts(d, svc, people, wish) {
    const out = [];
    for (let t = OPEN; t + svc.min <= CLOSE; t += STEP) { const f = fit(d, svc, people, wish, t); if (f) out.push({ t, f }); }
    return out;
  }

  /* ---- state of the form ---- */
  let svcId = "thai90", people = 1, wish = "any", day = null, start = null, lastBooking = null;

  /* ---- price board (top of the page), from the same list the booking uses ---- */
  function buildBoard() {
    const half = Math.ceil(SERVICES.length / 2);
    $("menu-grid").replaceChildren(...[SERVICES.slice(0, half), SERVICES.slice(half)].map((list) => {
      const col = document.createElement("div");
      list.forEach((s) => {
        const row = document.createElement("div"); row.className = "item";
        const name = document.createElement("span"); name.className = "name"; name.textContent = nm(s);
        if (s.tag) { const b = document.createElement("span"); b.className = "hot"; b.textContent = s.tag === "best" ? T("Most booked", "ลูกค้าจองบ่อย") : T("New", "ใหม่"); name.append(" ", b); }
        const dur = document.createElement("span"); dur.className = "dur"; dur.textContent = T(`${s.min} min, ${AT[s.at][0]}`, `${s.min} นาที ${AT[s.at][1]}`); name.append(dur);
        const price = document.createElement("span"); price.className = "price"; price.textContent = s.price.toLocaleString("en-US");
        row.append(name, price); col.append(row);
      });
      return col;
    }));
  }

  /* ---- step 1: massage ---- */
  function buildServices() {
    $("b-svc").replaceChildren(...SERVICES.map((s) => {
      const l = document.createElement("label"); l.className = "opt" + (s.id === svcId ? " on" : "");
      const i = document.createElement("input"); i.type = "radio"; i.name = "svc"; i.value = s.id; i.checked = s.id === svcId;
      const a = document.createElement("span"); a.className = "nm"; a.textContent = nm(s);
      const b = document.createElement("span"); b.className = "mt"; b.textContent = T(`${s.min} min · ${s.price} THB · ${AT[s.at][0]}`, `${s.min} นาที · ${s.price} บาท · ${AT[s.at][1]}`);
      l.append(i, a, b);
      return l;
    }));
  }
  $("b-svc").addEventListener("change", (e) => {
    svcId = e.target.value; start = null;
    const s = svcById(svcId);
    if (staffById(wish) && !staffById(wish).can.includes(s.skill)) wish = "any";
    buildServices(); buildPeople(); buildStaff(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 2: how many people. 3 or more is a LINE chat, because it takes most of the shop ---- */
  function buildPeople() {
    $("b-people").replaceChildren(...[1, 2, 3].map((n) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.dataset.n = n;
      b.textContent = n === 3 ? T("3 or more", "3 คนขึ้นไป") : n === 1 ? T("Just me", "1 คน") : T("2, side by side", "2 คน นวดพร้อมกัน");
      b.setAttribute("aria-pressed", String(n === people));
      if (n > MAX_PEOPLE) { b.classList.add("muted"); b.setAttribute("aria-disabled", "true"); }
      return b;
    }));
    const s = svcById(svcId);
    $("people-hint").textContent = people === 2 ? (s.at === "room" ? T("Oil for two happens in the couple room.", "นวดน้ำมันสองคนใช้ห้องคู่")
      : T("Two therapists start at the same time, on places next to each other.", "หมอนวดสองคนเริ่มพร้อมกัน ที่นั่งติดกัน")) : "";
  }
  $("b-people").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.getAttribute("aria-disabled") === "true") {
      $("people-hint").innerHTML = "";
      const a = document.createElement("a"); a.href = "../line-demo/?text=" + encodeURIComponent("Group booking / จองเป็นกลุ่ม\nPeople / จำนวน: \nDay and time / วันเวลา: ");
      a.textContent = T("Groups of 3 or more: send us a LINE message and we plan the mats and therapists for you.", "มา 3 คนขึ้นไป ทักไลน์ ร้านจัดเสื่อและหมอนวดให้");
      $("people-hint").append(a); return;
    }
    people = Number(b.dataset.n); start = null; buildPeople(); buildStaff(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 3: therapist. One who does not do this massage is greyed, and tapping says who does ---- */
  function buildStaff() {
    const s = svcById(svcId);
    const opts = [{ id: "any", en: "Anyone free", th: "ใครก็ได้ที่ว่าง" }, { id: "female", en: "Female therapist", th: "หมอนวดผู้หญิง" }, ...STAFF];
    $("b-who").replaceChildren(...opts.map((o) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "chip"; btn.dataset.id = o.id;
      const st = staffById(o.id), can = !st || st.can.includes(s.skill);
      btn.textContent = nm(o);
      btn.setAttribute("aria-pressed", String(o.id === wish));
      if (!can) { btn.classList.add("muted"); btn.setAttribute("aria-disabled", "true"); }
      return btn;
    }));
    $("who-hint").textContent = people === 2 && staffById(wish) ? T(`${nm(staffById(wish))} and the least busy free therapist.`, `${nm(staffById(wish))} กับหมอนวดอีกคนที่ว่าง`) : "";
  }
  $("b-who").addEventListener("click", (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.getAttribute("aria-disabled") === "true") {
      const st = staffById(btn.dataset.id), s = svcById(svcId);
      const doers = STAFF.filter((x) => x.can.includes(s.skill)).map(nm).join(", ");
      $("who-hint").textContent = T(`${nm(st)} does not do ${s.en.toLowerCase()}. Pick ${doers}, or “Anyone free”.`, `${nm(st)} ไม่ได้ทำ${s.th} เลือก ${doers} หรือ “ใครก็ได้ที่ว่าง”`);
      return;
    }
    wish = btn.dataset.id; start = null; buildStaff(); buildDays(); buildTimes(); summary();
  });

  /* ---- step 4: day. Day off and full days are shown but cannot be picked ---- */
  function days() { const t = thaiNow().date; return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(t, i)); }
  function dayInfo(d) {
    const s = svcById(svcId);
    if (BLOCKED[d]) return { ok: false, why: T("Closed", "ปิด") };
    if (staffById(wish) && !works(staffById(wish), d)) return { ok: false, why: T("Day off", "หยุด") };
    const n = freeStarts(d, s, people, wish).length;
    return n ? { ok: true, n, why: T(`${n} free`, `ว่าง ${n}`) } : { ok: false, why: T("Full", "เต็ม") };
  }
  function buildDays() {
    const list = days();
    if (!day || !dayInfo(day).ok) day = list.find((d) => dayInfo(d).ok) || null;
    $("b-day").replaceChildren(...list.map((d) => {
      const info = dayInfo(d), btn = document.createElement("button");
      btn.type = "button"; btn.className = "day"; btn.dataset.d = d; btn.disabled = !info.ok;
      btn.setAttribute("aria-pressed", String(d === day));
      const [, , dd] = d.split("-").map(Number), w = dow(d);
      btn.innerHTML = `<span class="w"></span><span class="n"></span><span class="f"></span>`;
      btn.querySelector(".w").textContent = d === thaiNow().date ? T("Today", "วันนี้") : T(EN_DAYS[w], TH_DAYS[w]);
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

  /* ---- step 5: start time. Only times that really fit are offered ---- */
  function buildTimes() {
    const box = $("b-time"), s = svcById(svcId);
    if (!day) { box.replaceChildren(); $("time-hint").textContent = T("No free day in the next 14 days. Try “Anyone free”, or send us a LINE message.", "ไม่มีวันว่างใน 14 วันข้างหน้า ลอง “ใครก็ได้ที่ว่าง” หรือทักไลน์"); return; }
    const list = freeStarts(day, s, people, wish);
    if (start && !list.some((x) => x.t === start.t)) start = null;
    box.replaceChildren(...list.map((x) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip time"; b.dataset.t = x.t;
      b.textContent = hhmm(x.t);
      b.setAttribute("aria-pressed", String(!!start && start.t === x.t));
      return b;
    }));
    $("time-hint").textContent = T(`${dayText(day)} · ${s.min} min, ends by ${hhmm(CLOSE)} at the latest. Times in Thailand time.`,
                                   `${dayText(day)} · ${s.min} นาที ต้องเสร็จก่อน ${hhmm(CLOSE)} เวลาประเทศไทย`);
  }
  $("b-time").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const t = Number(b.dataset.t);
    start = { t, f: fit(day, svcById(svcId), people, wish, t) };
    [...$("b-time").children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    summary();
  });

  /* ---- summary line + send button ---- */
  function summary() {
    const s = svcById(svcId), el = $("b-sum");
    if (!start || !start.f) { el.textContent = T("Pick a time to see the summary", "เลือกเวลาเพื่อดูสรุป"); $("send").disabled = true; return; }
    const who = start.f.team.map(nm).join(T(" and ", " และ "));
    const total = (s.price * people).toLocaleString("en-US");
    el.textContent = T(`${s.en} ${s.min} min × ${people} · with ${who} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(start.t + s.min)} · ${total} THB, paid at the shop`,
                       `${s.th} ${s.min} นาที × ${people} · กับ${who} · ${dayText(day)} ${hhmm(start.t)}–${hhmm(start.t + s.min)} · ${total} บาท จ่ายที่ร้าน`);
    $("send").disabled = false;
  }
  function err(t) { $("error").textContent = t; if (t) requestAnimationFrame(() => $("error").scrollIntoView({ block: "center" })); }   // the phone dock would hide it

  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); err("");
    if ($("website").value) return;                                   // honeypot: bots fill hidden fields
    const name = $("name").value.trim(), contact = $("contact").value.trim().replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0xE50), s = svcById(svcId);
    const digits = contact.replace(/\D/g, "");
    if (!start) return err(T("Pick a time first", "เลือกเวลาก่อน"));
    if (!name) { $("name").focus(); return err(T("Enter your name", "ใส่ชื่อของคุณ")); }
    if (!/^\+?[\d\s()-]+$/.test(contact) || digits.length < 9 || digits.length > 15) {
      $("contact").focus(); return err(T("Enter a phone or WhatsApp number, with the country code if it is not Thai (e.g. +44 7700 900123)", "ใส่เบอร์โทรหรือ WhatsApp ถ้าไม่ใช่เบอร์ไทย ใส่รหัสประเทศด้วย (เช่น +44 7700 900123)"));
    }
    const f = fit(day, s, people, wish, start.t);
    if (!f) { buildDays(); buildTimes(); summary(); return err(T("That time was just taken. Pick another", "เวลานี้เพิ่งถูกจองไป เลือกเวลาอื่น")); }
    const x = { id: ++bookingNo, svc: s.id, people, date: day, s: start.t, e: start.t + s.min + CLEAN, name, contact,
      hotel: $("hotel").value.trim(), note: $("note").value.trim(), wish, state: "new",
      guests: f.team.map((st, i) => ({ st: st.id, pl: f.spots[i].id })) };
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
    const s = svcById(x.svc);
    d.hidden = false; d.textContent = "";
    const add = (tag, cls, text, parent = d) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; parent.append(n); return n; };
    add("p", "", x.state === "declined" ? T("The shop could not take this one. Please pick another time.", "ร้านรับคิวนี้ไม่ได้ ลองเลือกเวลาอื่น")
      : x.state === "new" ? T("Booking sent. Waiting for the shop to confirm.", "ส่งคำขอจองแล้ว รอร้านยืนยัน") : T("The shop has confirmed your booking.", "ร้านยืนยันคิวแล้ว"));
    add("div", "big", `#${x.id}`);
    add("p", "", `${svcName(s)} × ${x.people} · ${x.guests.map((g) => nm(staffById(g.st))).join(" + ")} · ${dayText(x.date)} ${hhmm(x.s)}–${hhmm(x.s + s.min)}`);
    const dp = add("div", "deposit", "");
    add("b", "", T(`${(s.price * x.people).toLocaleString("en-US")} THB, paid at the shop. Cash, Thai QR or card.`, `${(s.price * x.people).toLocaleString("en-US")} บาท จ่ายที่ร้าน เงินสด QR หรือบัตร`), dp);
    add("p", "small", T("Running late? Message us: we hold your place for 15 minutes. Show the driver: ร้านนวดเรือนสบาย ถนนราชดำเนิน ซอย 5", "มาช้าทักบอกได้ ร้านรอให้ 15 นาที"), dp);
    add("p", "small", T("Demo mode: nothing was sent. See the card the shop gets on the phone below. A real shop replies on WhatsApp or LINE and sends a reminder 2 hours before.", "โหมดตัวอย่าง ยังไม่ได้ส่งไปที่ไหน ดูการ์ดที่ร้านได้รับในจอโทรศัพท์ด้านล่าง ร้านจริงตอบทาง WhatsApp หรือไลน์ และเตือนก่อนนัด 2 ชั่วโมง"));
    const again = add("button", "btn", T("Book another", "จองอีกคิว")); again.type = "button";
    again.onclick = () => { d.hidden = true; $("form").hidden = false; $("book").scrollIntoView(); };
  }

  /* ---- the shop's LINE card: new → confirm (or decline) → arrived → done and paid. Thai first: it is for the front desk ---- */
  function add(el, tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; el.appendChild(n); return n; }
  function addCard(x) {
    const chat = $("chat"); chat.querySelector(".empty")?.remove();
    const el = document.createElement("div"); el.className = "card"; chat.appendChild(el); x.el = el; render(x);
  }
  const STATUS = { new: "ใหม่ รอยืนยัน / New", ok: "ยืนยันแล้ว / Confirmed", here: "ลูกค้ามาแล้ว / Arrived", done: "เสร็จ รับเงินแล้ว / Done, paid", declined: "ปฏิเสธ / Declined", noshow: "ไม่มา / No-show" };
  function render(x) {
    const el = x.el; el.textContent = "";
    const s = svcById(x.svc);
    const hd = add(el, "div", "hd"); add(hd, "b", "", `คิว #${x.id} / Booking #${x.id}`); add(hd, "span", "", STATUS[x.state]);
    const bd = add(el, "div", "bd");
    add(bd, "div", "", `${x.name}  ${x.contact}`).style.fontWeight = 700;
    add(bd, "div", "", `${s.th} ${s.min} นาที / ${s.en} ${s.min} min`);
    add(bd, "div", "cap", "จำนวน / People"); add(bd, "div", "", x.people === 2 ? "2 คน พร้อมกัน / 2, side by side" : "1");
    add(bd, "div", "cap", "หมอนวดและที่ / Therapist and place");
    x.guests.forEach((g) => add(bd, "div", "", `${staffById(g.st).th} · ${placeById(g.pl).th}  (${staffById(g.st).en} · ${placeById(g.pl).en})`));
    if (x.wish === "female") add(bd, "div", "", "ลูกค้าขอหมอนวดผู้หญิง / Asked for a female therapist");
    add(bd, "div", "cap", "วันเวลา / When"); add(bd, "div", "", `${dayBoth(x.date)} ${hhmm(x.s)}–${hhmm(x.s + s.min)}`).style.fontWeight = 700;
    if (x.hotel) { add(bd, "div", "cap", "โรงแรม / Hotel"); add(bd, "div", "", x.hotel); }
    if (x.note) { add(bd, "div", "cap", "หมายเหตุ / Note"); add(bd, "div", "", x.note); }
    const t = add(bd, "div", "tot"); add(t, "span", "", "ราคา / Price"); add(t, "span", "", `${(s.price * x.people).toLocaleString("en-US")} บาท`);
    if (["done", "declined", "noshow"].includes(x.state)) return;
    const ft = add(el, "div", "ft");
    const btn = (label, cls, fn) => { const k = add(ft, "button", cls, label); k.type = "button"; k.onclick = fn; return k; };
    if (x.state === "new") {
      btn("ยืนยันคิว / Confirm", "p", () => { x.state = "ok"; echo(`ยืนยัน #${x.id}`); update(x); });
      btn("ปฏิเสธ คืนเวลา / Decline", "c", () => { x.state = "declined"; echo(`ปฏิเสธ #${x.id}`); update(x); });
      return;
    }
    const isDay = x.date === thaiNow().date || x.started;
    if (!isDay) {
      add(bd, "div", "cap", T(`"Arrived" unlocks on the day (${dayText(x.date)})`, `ปุ่ม "ลูกค้ามาแล้ว" ใช้ได้ในวันนัด (${dayText(x.date)})`));
      btn(T("Simulate: the day has come", "จำลอง: ถึงวันนัดแล้ว"), "c", () => { x.started = true; note(T(`⏰ Booking #${x.id} is today at ${hhmm(x.s)}`, `⏰ วันนี้มีนัด #${x.id} ${hhmm(x.s)}`)); render(x); });
      return;
    }
    if (x.state === "ok") {
      btn("ลูกค้ามาแล้ว / Arrived", "p", () => { x.state = "here"; echo(`มาแล้ว #${x.id}`); update(x); });
      btn("ลูกค้าไม่มา คืนที่ / No-show", "c", () => { x.state = "noshow"; echo(`ไม่มา #${x.id}`); update(x); });
    } else if (x.state === "here") btn("เสร็จ รับเงินแล้ว / Done, paid", "p", () => { x.state = "done"; echo(`เสร็จ #${x.id}`); update(x); });
  }
  function update(x) { render(x); buildDays(); buildTimes(); summary(); drawSchedule(); paintDone(); }
  function echo(t) { const e = document.createElement("div"); e.className = "echo"; e.textContent = "✓ " + t; $("chat").appendChild(e); }
  function note(t) { const e = document.createElement("div"); e.className = "sysnote"; e.textContent = t; $("chat").appendChild(e); }

  /* ---- the day's room schedule: every mat, foot chair and oil bed on one screen ---- */
  function buildSchedSelect() {
    const sel = $("sched-day"), keep = sel.value, list = days().filter((d) => !shopClosed(d)).slice(0, 7);
    sel.innerHTML = list.map((d) => `<option value="${d}"></option>`).join("");
    [...sel.options].forEach((o) => { o.textContent = dayText(o.value); });
    sel.value = list.includes(keep) ? keep : list[0];
  }
  function drawSchedule() {
    const d = $("sched-day").value; if (!d) return;
    const span = CLOSE - OPEN, pct = (m) => `${((m - OPEN) / span) * 100}%`;
    const hours = []; for (let h = OPEN; h <= CLOSE; h += 120) hours.push(h);
    $("sched-hours").replaceChildren(...hours.map((h) => { const s = document.createElement("span"); s.style.left = pct(h); s.textContent = hhmm(h); return s; }));
    const busy = taken(d);
    let used = 0;
    $("sched-rows").replaceChildren(...PLACES.map((p, i) => {
      const row = document.createElement("div"); row.className = "srow" + (i && PLACES[i - 1].type !== p.type ? " gap" : "");
      const who = document.createElement("div"); who.className = "swho"; who.textContent = nm(p); row.append(who);
      const lane = document.createElement("div"); lane.className = "lane";
      busy.filter((x) => x.pl === p.id).forEach((x) => {
        const k = document.createElement("div");
        const st = staffById(x.st);
        const label = x.kind === "demo" ? `#${x.x.id} ${x.x.name} · ${nm(st)}` : nm(st);
        k.className = "blk " + (x.kind === "demo" ? (x.x.state === "new" ? "wait" : "mine") : "sample");
        k.style.left = pct(x.s); k.style.width = `calc(${((x.e - x.s) / span) * 100}% - 2px)`;
        k.textContent = label; k.title = `${hhmm(x.s)}–${hhmm(x.e - CLEAN)} ${nm(svcById(x.svc))} · ${nm(st)}`;
        used += x.e - x.s;
        lane.append(k);
      });
      row.append(lane); return row;
    }));
    const on = STAFF.filter((st) => works(st, d));
    const count = new Set(busy.map((x) => (x.kind === "demo" ? "d" + x.x.id : `${x.st}${x.s}`))).size;
    $("sched-sum").textContent = T(`${dayText(d)} · ${count} bookings · places busy ${Math.round((used / (span * PLACES.length)) * 100)}% of opening hours`,
                                   `${dayText(d)} · ${count} คิว · ที่นวดถูกใช้ ${Math.round((used / (span * PLACES.length)) * 100)}% ของเวลาเปิด`);
    $("sched-staff").textContent = T(`Working: ${on.map((st) => `${st.en} (break ${hhmm(st.brk[0])})`).join(", ")}. Off: ${STAFF.filter((st) => !works(st, d)).map(nm).join(", ") || "nobody"}.`,
                                     `ทำงาน: ${on.map((st) => `${st.th} (พัก ${hhmm(st.brk[0])})`).join(", ")} หยุด: ${STAFF.filter((st) => !works(st, d)).map(nm).join(", ") || "ไม่มี"}`);
  }
  $("sched-day").addEventListener("change", drawSchedule);

  /* ---- the shop's rules, as a plain list ---- */
  function renderRules() {
    const fill = (el, rows) => el.replaceChildren(...rows.map(([l, v]) => { const r = document.createElement("div"); r.className = "row"; const a = document.createElement("span"), b = document.createElement("b"); a.textContent = l; b.textContent = v; r.append(a, b); return r; }));
    const skill = { thai: ["Thai", "นวดไทย"], herbal: ["herbal", "ประคบ"], foot: ["foot", "เท้า"], neck: ["neck", "คอบ่าไหล่"], oil: ["oil", "น้ำมัน"] };
    fill($("rules-time"), [[T("Open", "เปิด"), T(`every day ${hhmm(OPEN)}–${hhmm(CLOSE)}`, `ทุกวัน ${hhmm(OPEN)}–${hhmm(CLOSE)}`)], [T("Massage must end by", "ต้องนวดเสร็จก่อน"), hhmm(CLOSE)],
      [T("Start times every", "เวลาเริ่มทุก"), T(`${STEP} min`, `${STEP} นาที`)], [T("Reset after each guest", "เปลี่ยนผ้าหลังลูกค้าแต่ละคน"), T(`${CLEAN} min`, `${CLEAN} นาที`)],
      [T("Book at least", "จองล่วงหน้าอย่างน้อย"), T(`${LEAD} min ahead`, `${LEAD} นาที`)], [T("Book up to", "จองได้ไกลสุด"), T(`${DAYS_AHEAD} days`, `${DAYS_AHEAD} วัน`)],
      [T("Places", "ที่นวด"), T("5 mats · 4 foot chairs · oil room A · couple room (2 beds)", "เสื่อ 5 · เก้าอี้นวดเท้า 4 · ห้องน้ำมัน A · ห้องคู่ (2 เตียง)")],
      [T("Online booking", "จองออนไลน์"), T("1 or 2 people; 3 or more by LINE", "1–2 คน 3 คนขึ้นไปทักไลน์")],
      [T("Closed", "ปิด"), T("31 Dec (sample blocked date)", "31 ธ.ค. (ตัวอย่างวันปิด)")]]);
    fill($("rules-team"), STAFF.map((st) => [nm(st) + (st.f ? "" : T(" (male)", " (ชาย)")),
      `${st.can.map((k) => T(skill[k][0], skill[k][1])).join(", ")} · ${T("break", "พัก")} ${hhmm(st.brk[0])}–${hhmm(st.brk[1])} · ${T("off", "หยุด")} ${st.off.map((w) => T(EN_DAYS[w], TH_DAYS[w])).join(", ")}`]));
  }

  /* ---- start ---- */
  const empty = document.createElement("div"); empty.className = "empty"; $("chat").append(empty);
  I18N.onChange(() => {
    buildBoard(); buildServices(); buildPeople(); buildStaff(); buildDays(); buildTimes(); summary(); err("");
    buildSchedSelect(); drawSchedule(); renderRules(); paintDone(); bookings.forEach((x) => x.el && render(x));
    const em = $("chat").querySelector(".empty"); if (em) em.innerHTML = T("No bookings from this page yet<br>Book above and the card appears here", "ยังไม่มีคิวจากหน้านี้<br>จองด้านบนแล้วการ์ดจะขึ้นที่นี่");
  });
  let saved = "en"; try { saved = localStorage.getItem("massage-lang") === "th" ? "th" : "en"; } catch (e) {}
  I18N.set(saved);
})();
