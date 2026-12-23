/* EN / TH switch, the price list from a spreadsheet, and the LINE booking message builder.
   Nothing is sent from this page: the green button opens LINE with the text already typed in. */

/* ---------- EN / TH switch (English first: most guests are tourists) ----------
   Any element with data-th="..." has English in the HTML and Thai in data-th.
   Same idea for data-th-alt (image text) and data-th-label (screen-reader labels).
   The choice is remembered in the browser. */
const TITLE = { en: document.title, th: "เรือนสบาย นวดแผนไทย | เมืองเก่าเชียงใหม่ ใกล้ประตูท่าแพ" };
let lang = "en";

function setLang(next) {
  lang = next === "th" ? "th" : "en";
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-th]").forEach((el) => {
    if (!("en" in el.dataset)) el.dataset.en = el.innerHTML;          // remember the English once
    el.innerHTML = lang === "th" ? el.dataset.th : el.dataset.en;
  });
  document.querySelectorAll("[data-th-alt]").forEach((el) => {
    if (!("enAlt" in el.dataset)) el.dataset.enAlt = el.alt;
    el.alt = lang === "th" ? el.dataset.thAlt : el.dataset.enAlt;
  });
  document.querySelectorAll("[data-th-label]").forEach((el) => {
    if (!("enLabel" in el.dataset)) el.dataset.enLabel = el.getAttribute("aria-label");
    el.setAttribute("aria-label", lang === "th" ? el.dataset.thLabel : el.dataset.enLabel);
  });
  document.querySelectorAll("[data-th-ph]").forEach((el) => {
    if (!("enPh" in el.dataset)) el.dataset.enPh = el.placeholder;
    el.placeholder = lang === "th" ? el.dataset.thPh : el.dataset.enPh;
  });
  document.title = TITLE[lang];
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  renderHours(lang);
  buildOptions();
  buildMessage();
  try { localStorage.setItem("massage-lang", lang); } catch (e) {}
}

/* ---------- LINE booking message builder (no system behind it) ----------
   Massages come from the board above (so they follow services.csv).
   The message is always written in English AND Thai, so the guest can read it
   and the front desk can too. */
const LINE_ID = "%40your-shop-id";                 // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?
const OPEN = 10 * 60, CLOSE = 22 * 60;          // every day 10:00–22:00; a massage must end by closing
const $ = (id) => document.getElementById(id);
const T = (en, th) => (lang === "th" ? th : en);
let services = [];                             // { en, th, price, minutes }

function durWords(min) {
  return [`${min} min`, `${min} นาที`];
}
function buildOptions() {
  const sel = $("f-item"), keep = sel.selectedIndex;
  services = [...document.querySelectorAll("#menu-grid .item:not(.out)")].map((r) => ({
    en: r.dataset.en_name || r.querySelector(".name > span:first-child").textContent.trim(),
    th: r.dataset.th_name || r.querySelector(".name > span:first-child").textContent.trim(),
    price: r.querySelector(".price").textContent.trim(),
    minutes: Number(r.dataset.min || 0),
  }));
  sel.replaceChildren(...services.map((s) => {
    const o = document.createElement("option");
    o.textContent = `${T(s.en, s.th)} · ${T(durWords(s.minutes)[0], durWords(s.minutes)[1])} · ${s.price} ${T("THB", "บาท")}`;
    return o;
  }));
  sel.selectedIndex = Math.max(0, Math.min(keep, services.length - 1));
}
function thaiNow() {
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
}
const iso = (d) => d.toISOString().slice(0, 10);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/* Earliest day: today if a start time is still left, else tomorrow. */
function earliest(minutes) {
  const p = thaiNow(), d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  const nowMin = (Number(p.hour) % 24) * 60 + Number(p.minute);
  const today = iso(d);
  if (Math.ceil((nowMin + 30) / 30) * 30 > CLOSE - minutes) d.setUTCDate(d.getUTCDate() + 1);
  return { d, today, nowMin };
}
function buildTimes(dateValue, e, minutes) {
  const sel = $("f-time"), keep = sel.value;
  const from = dateValue === e.today ? Math.ceil((e.nowMin + 30) / 30) * 30 : OPEN;   // today: at least 30 min from now
  const list = [];
  for (let m = Math.max(from, OPEN); m <= CLOSE - minutes; m += 30) list.push(hhmm(m));
  sel.replaceChildren(...list.map((t) => { const o = document.createElement("option"); o.textContent = t; return o; }));
  if (list.includes(keep)) sel.value = keep;
  return list;
}
function buildMessage() {
  if (!services.length) return;
  const s = services[$("f-item").selectedIndex] || services[0];
  const e = earliest(s.minutes), f = $("f-date");
  const max = new Date(e.d); max.setUTCDate(max.getUTCDate() + 60);
  f.min = iso(e.d); f.max = iso(max);
  if (!f.value || f.value < f.min || f.dataset.auto === "1") { f.value = f.min; f.dataset.auto = "1"; }
  if (f.value > f.max) f.value = f.max;                      // a typed date can pass the picker's limit
  const times = buildTimes(f.value, e, s.minutes);
  const dmy = (v) => v.split("-").reverse().join("/");
  const last = hhmm(CLOSE - s.minutes);
  $("f-date-hint").textContent = T(`Open every day 10:00–22:00. For ${s.minutes} minutes the last start is ${last}.`,
                                   `เปิดทุกวัน 10:00–22:00 นวด ${s.minutes} นาที เริ่มได้ช้าสุด ${last}`);
  const people = Number($("f-people").value);
  const who = $("f-who").value;
  const WHO = { any: ["Anyone free", "ใครก็ได้ที่ว่าง"], female: ["A female therapist", "หมอนวดผู้หญิง"],
                nuan: ["Pa Nuan", "ป้านวล"], kaew: ["Kaew", "แก้ว"], porn: ["Porn", "พร"], lek: ["Lek", "เล็ก"] };
  const lines = [
    "Booking request / ขอจองคิวนวด",
    `Massage / นวด: ${s.en} ${s.minutes} min (${s.th} ${s.minutes} นาที)`,
    `People / จำนวน: ${people}`,
    `Therapist / หมอนวด: ${WHO[who][0]} (${WHO[who][1]})`,
    `Day / วันที่: ${f.value ? dmy(f.value) : "-"} ${$("f-time").value || ""}`,
  ];
  if ($("f-name").value.trim()) lines.push(`Name / ชื่อ: ${$("f-name").value.trim()}`);
  if ($("f-note").value.trim()) lines.push(`Note / หมายเหตุ: ${$("f-note").value.trim()}`);
  const text = lines.join("\n");
  $("f-pre").textContent = text;
  const total = people * Number(s.price.replace(/[^\d]/g, ""));
  $("f-total").textContent = T(`About ${total.toLocaleString("en-US")} THB for ${people} ${people > 1 ? "people" : "person"}, paid at the shop.`,
                               `ประมาณ ${total.toLocaleString("en-US")} บาท สำหรับ ${people} คน จ่ายที่ร้าน`);
  const ok = f.value && f.value >= f.min && $("f-time").value && times.length;
  const a = $("f-send");
  a.href = `../line-demo/?text=${encodeURIComponent(text)}`;
  a.setAttribute("aria-disabled", ok ? "false" : "true");
}
$("f-date").addEventListener("input", () => { $("f-date").dataset.auto = "0"; });
$("compose").addEventListener("input", buildMessage);
$("compose").addEventListener("submit", (e) => e.preventDefault());
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

/* ---------- Prices from a spreadsheet ----------
   SERVICES_SOURCE is a CSV. In a real job, set it to the client's Google Sheet:
   File > Share > Publish to web > Sheet > CSV, then paste the link below.
   If it cannot load (offline, or the page opened as a file), the list written in the HTML stays. */
const SERVICES_SOURCE = "services.csv";
const TAGS = { best: ["Most booked", "ลูกค้าจองบ่อย"], new: ["New", "ใหม่"] };

function parseCSV(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function renderServices(rows) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const items = rows.slice(1).map((r) => ({
    en: (r[col("name_en")] || "").trim(), th: (r[col("name_th")] || "").trim(),
    min: parseInt(r[col("minutes")], 10) || 0, price: (r[col("price")] || "").trim(),
    tag: (r[col("tag")] || "").trim().toLowerCase(),
    out: (r[col("available")] || "yes").trim().toLowerCase() === "no",
  })).filter((i) => i.en && /^\d+$/.test(i.price));
  if (!items.length) return;
  const half = Math.ceil(items.length / 2);
  $("menu-grid").replaceChildren(...[items.slice(0, half), items.slice(half)].map((list) => {
    const colEl = document.createElement("div");
    list.forEach((i) => {
      const row = el("div", "item" + (i.out ? " out" : ""));
      row.dataset.min = i.min; row.dataset.en_name = i.en; row.dataset.th_name = i.th || i.en;
      const name = el("span", "name");
      const label = el("span", null, i.en); label.dataset.th = i.th || i.en; name.append(label);
      const badge = i.out ? ["Not this month", "งดชั่วคราว"] : TAGS[i.tag];
      if (badge) { name.append(" "); const b = el("span", "hot" + (i.out ? " out" : ""), badge[0]); b.dataset.th = badge[1]; name.append(b); }
      if (i.min) { const [en, th] = durWords(i.min); const d = el("span", "dur", en); d.dataset.th = th; name.append(d); }
      const price = el("span", "price", Number(i.price).toLocaleString("en-US"));
      row.append(name, price);
      colEl.append(row);
    });
    return colEl;
  }));
  setLang(lang);          // give the new rows their Thai (also rebuilds the booking select)
}

fetch(SERVICES_SOURCE, { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then((t) => renderServices(parseCSV(t)))
  .catch(() => { $("sheet-note").hidden = true; });   // keep the written list

let saved = "en";
try { saved = localStorage.getItem("massage-lang") === "th" ? "th" : "en"; } catch (e) {}
setLang(saved);
