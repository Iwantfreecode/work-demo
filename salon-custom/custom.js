/* Service tabs, and the "free times this week" strip.
   The free times are SAMPLE data made from the date, so the demo always shows a believable week.
   In a real job the shop keeps them in a Google Sheet (one row per barber per day, times separated by spaces)
   and this file reads the published CSV, like the Brand plan's service list. Nothing is booked from this page:
   a time opens LINE with the booking text ready, and the shop confirms it by hand. */
(() => {
  const T = (th, en) => I18N.t(th, en);
  const $ = (id) => document.getElementById(id);
  const LINE_ID = "%40your-shop-id";                       // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?

  /* ---------- tabs (arrow keys move between them, like native tabs) ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const p = $(t.getAttribute("aria-controls"));
      p.hidden = !on; p.classList.toggle("on", on);
    });
    if (focus) tab.focus();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });

  /* ---------- free times this week (sample) ---------- */
  const BARBERS = [{ id: "ton", th: "พี่ต้น", en: "Ton" }, { id: "fon", th: "พี่ฝน", en: "Fon" }, { id: "boss", th: "บอส", en: "Boss" }];
  const ALL = ["10:00", "10:30", "11:00", "11:30", "13:00", "13:30", "14:00", "15:00", "15:30", "16:00", "17:00", "17:30", "18:00", "18:30", "19:00"];
  const TH_D = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], EN_D = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function bangkok() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { day: new Date(Date.UTC(+p.year, +p.month - 1, +p.day)), min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  /* Same date always gives the same sample times: a small number from the date picks which slots are taken */
  function sampleFree(date, b) {
    const seed = Math.floor(date.getTime() / 86400000) * 7 + b * 13;
    return ALL.filter((t, i) => ((seed + i * 5) % 7) > 3 + (date.getUTCDay() === 6 || date.getUTCDay() === 0 ? 1 : 0));
  }
  const now = bangkok();
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(now.day); d.setUTCDate(d.getUTCDate() + i); return d; });
  const freeFor = (d, isToday) => BARBERS.map((b, bi) => ({ b, times: sampleFree(d, bi).filter((t) => !isToday || toMin(t) >= now.min + 60) }));
  let picked = week.findIndex((d, i) => d.getUTCDay() !== 3 && freeFor(d, i === 0).some((x) => x.times.length));
  if (picked < 0) picked = 1;

  const dayLabel = (d) => T(`${TH_D[d.getUTCDay()]} ${d.getUTCDate()} ${TH_M[d.getUTCMonth()]}`, `${EN_D[d.getUTCDay()]} ${d.getUTCDate()} ${EN_M[d.getUTCMonth()]}`);
  function drawDays() {
    $("days").replaceChildren(...week.map((d, i) => {
      const b = document.createElement("button");
      b.type = "button";
      const closed = d.getUTCDay() === 3;
      const n = closed ? 0 : freeFor(d, i === 0).reduce((s, x) => s + x.times.length, 0);
      b.disabled = closed || n === 0;
      b.setAttribute("aria-pressed", String(i === picked));
      b.innerHTML = `<span class="d"></span><span class="n"></span><span class="f"></span>`;
      b.querySelector(".d").textContent = i === 0 ? T("วันนี้", "Today") : T(TH_D[d.getUTCDay()], EN_D[d.getUTCDay()]);
      b.querySelector(".n").textContent = d.getUTCDate();
      b.querySelector(".f").textContent = closed ? T("ปิด", "Closed") : n === 0 ? T("เต็ม", "Full") : T(`ว่าง ${n}`, `${n} free`);
      b.addEventListener("click", () => { picked = i; drawDays(); drawSlots(); });
      return b;
    }));
  }
  function drawSlots() {
    const d = week[picked], list = freeFor(d, picked === 0).filter((x) => x.times.length);
    const box = $("slots");
    if (!list.length) { box.innerHTML = `<p class="empty"></p>`; box.firstChild.textContent = T("วันนี้เต็มแล้ว เลือกวันอื่น", "Full. Pick another day"); return; }
    box.replaceChildren(...list.flatMap(({ b, times }) => {
      const who = document.createElement("p"); who.className = "who";
      who.textContent = `${T(b.th, b.en)} · ${dayLabel(d)}`;
      const chips = document.createElement("div"); chips.className = "chips";
      times.forEach((t) => {
        const a = document.createElement("a");
        const text = [T("ขอจองคิว", "I would like to book"), `${T("ช่าง", "Barber")}: ${T(b.th, b.en)}`, `${T("วันที่", "Day")}: ${dayLabel(d)} ${t}`, `${T("บริการ", "Service")}: `].join("\n");
        a.href = `../line-demo/?text=${encodeURIComponent(text)}`;
        a.textContent = t;
        a.setAttribute("aria-label", `${T("จองคิว", "Book")} ${T(b.th, b.en)} ${dayLabel(d)} ${t}`);
        chips.append(a);
      });
      return [who, chips];
    }));
  }
  function draw() { drawDays(); drawSlots(); }
  I18N.onChange(draw);
  let saved = "th";
  try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
  I18N.set(saved);
  draw();
})();
