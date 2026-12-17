/* EN / TH switch, tour prices from a spreadsheet, and the booking request message builder.
   Nothing is sent from this page: the buttons open WhatsApp or LINE with the text already typed in. */

const $ = (id) => document.getElementById(id);
const TITLE = { en: document.title, th: "เรือน้ำใส | ทัวร์เกาะด้วยเรือหางยาว อ่าวนาง กระบี่" };
let lang = "en";
const T = (en, th) => (lang === "th" ? th : en);
const baht = (n) => Number(n).toLocaleString("en-US");

/* ---------- EN / TH switch (English first: most guests are tourists) ----------
   Any element with data-th="..." has English in the HTML and Thai in data-th.
   Same idea for data-th-alt (image text), data-th-label (screen-reader labels) and data-th-ph (placeholders). */
function swap(sel, key, get, set) {
  document.querySelectorAll(sel).forEach((el) => {
    const enKey = "en" + key, thKey = "th" + key;
    if (!(enKey in el.dataset)) el.dataset[enKey] = get(el);
    set(el, lang === "th" ? el.dataset[thKey] : el.dataset[enKey]);
  });
}
function setLang(next) {
  lang = next === "th" ? "th" : "en";
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-th]").forEach((el) => {
    if (!("en" in el.dataset)) el.dataset.en = el.innerHTML;
    el.innerHTML = lang === "th" ? el.dataset.th : el.dataset.en;
  });
  swap("[data-th-alt]", "Alt", (el) => el.alt, (el, v) => { el.alt = v; });
  swap("[data-th-label]", "Label", (el) => el.getAttribute("aria-label"), (el, v) => el.setAttribute("aria-label", v));
  swap("[data-th-ph]", "Ph", (el) => el.placeholder, (el, v) => { el.placeholder = v; });
  document.title = TITLE[lang];
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  renderHours(lang);
  buildMessage();
  try { localStorage.setItem("tours-lang", lang); } catch (e) {}
}
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

/* ---------- Tours: prices the shop edits in the sheet ---------- */
const TOURS = {
  "4islands": { en: "4 Islands", th: "4 เกาะ", adult: 900, child: 700, start: 8 * 60 + 30, open: true },
  hong:       { en: "Hong Islands", th: "หมู่เกาะห้อง", adult: 1300, child: 1000, start: 8 * 60 + 30, open: true },
  sunset:     { en: "Sunset and glowing plankton", th: "พระอาทิตย์ตกและแพลงก์ตอน", adult: 1500, child: 1100, start: 15 * 60 + 30, open: true },
};
const PRIVATE = { day: 4500, sunset: 5500, open: true };
// Pickup areas: minutes before the boat leaves, and extra per person
const AREAS = {
  aonang:     { en: "Ao Nang", th: "อ่าวนาง", before: 30, extra: 0 },
  nopparat:   { en: "Nopparat Thara", th: "หาดนพรัตน์ธารา", before: 40, extra: 0 },
  town:       { en: "Krabi Town", th: "ตัวเมืองกระบี่", before: 60, extra: 100 },
  klongmuang: { en: "Klong Muang / Tubkaek", th: "คลองม่วง / ทับแขก", before: 70, extra: 100 },
};
const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

/* ---------- Message builder (no system behind it) ----------
   The message is written in English AND Thai, so the guest can read it and the crew can too. */
const LINE_ID = "%40your-shop-id";       // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?
const WA_NUMBER = "";                // a real job puts the shop's number here, e.g. "66812345678". Empty = WhatsApp asks which chat
const iso = (d) => d.toISOString().slice(0, 10);

function fillCount(id, from, to, keep) {
  const sel = $(id), v = sel.value || String(keep);
  sel.replaceChildren(...Array.from({ length: to - from + 1 }, (_, i) => {
    const o = document.createElement("option"); o.value = o.textContent = String(from + i); return o;
  }));
  sel.value = v;
}
fillCount("f-adults", 1, 8, 2); fillCount("f-kids", 0, 7, 0); fillCount("f-baby", 0, 4, 0);

function thaiNow() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date());
  const g = (t) => Number(p.find((x) => x.type === t).value);
  return { d: new Date(Date.UTC(g("year"), g("month") - 1, g("day"))), min: (g("hour") % 24) * 60 + g("minute") };
}
function buildMessage() {
  const now = thaiNow(), tourKey = $("f-tour").value, tour = TOURS[tourKey];
  const priv = document.querySelector("input[name=boat]:checked").value === "private";
  // Earliest day: tomorrow for day trips. Sunset trip can be today until 12:00.
  const first = new Date(now.d);
  if (!(tourKey === "sunset" && now.min < 12 * 60)) first.setUTCDate(first.getUTCDate() + 1);
  const last = new Date(first); last.setUTCDate(last.getUTCDate() + 60);
  const f = $("f-date");
  f.min = iso(first); f.max = iso(last);
  if (!f.value || f.value < f.min || f.value > f.max) f.value = f.min;
  $("f-date-hint").textContent = tourKey === "sunset"
    ? T("Sunset trip: same day if you ask before 12:00.", "ทริปพระอาทิตย์ตก: จองวันเดียวกันได้ถ้าทักก่อน 12:00")
    : T("Day trips: ask by 18:00 the day before.", "ทริปกลางวัน: ทักก่อน 18:00 ของวันก่อนหน้า");

  const adults = +$("f-adults").value, kids = +$("f-kids").value, baby = +$("f-baby").value;
  const area = AREAS[$("f-area").value];
  const pickup = tour.start - area.before;
  $("f-pickup").textContent = T(`Pickup about ${hhmm(pickup)}–${hhmm(pickup + 15)}. Exact time sent the evening before.`,
                                `รับประมาณ ${hhmm(pickup)}–${hhmm(pickup + 15)} แจ้งเวลาแน่นอนตอนเย็นวันก่อน`);
  const people = adults + kids + baby;
  const tooMany = people > 8;
  const boatPrice = tourKey === "sunset" ? PRIVATE.sunset : PRIVATE.day;
  const total = (priv ? boatPrice : adults * tour.adult + kids * tour.child) + (adults + kids) * area.extra;
  $("f-total").textContent = baht(total);

  const dmy = f.value.split("-").reverse().join("/");
  const lines = [
    "Tour request / ขอจองทัวร์",
    `Tour / ทัวร์: ${tour.en} (${tour.th})${priv ? " · Private boat / เหมาลำ" : ""}`,
    `Day / วันที่: ${dmy}`,
    `People / จำนวน: ${adults} adult${adults > 1 ? "s" : ""} / ผู้ใหญ่ ${adults}` +
      (kids ? `, ${kids} kid${kids > 1 ? "s" : ""} 4–11 / เด็ก ${kids}` : "") + (baby ? `, ${baby} under 4 / ต่ำกว่า 4 ปี ${baby}` : ""),
    `Pickup / รับที่: ${area.en} (${area.th})${$("f-hotel").value.trim() ? " · " + $("f-hotel").value.trim() : ""}`,
    `About / ราคาประมาณ: ${baht(total)} THB`,
  ];
  if ($("f-name").value.trim()) lines.push(`Name / ชื่อ: ${$("f-name").value.trim()}`);
  if ($("f-note").value.trim()) lines.push(`Note / หมายเหตุ: ${$("f-note").value.trim()}`);
  const text = lines.join("\n");
  $("f-pre").textContent = tooMany
    ? T("9 or more people: please message us, we will put you on two boats.", "9 คนขึ้นไป ทักแชทได้เลย เราจัดให้ 2 ลำ")
    : text;
  const ok = !tooMany && tour.open && (!priv || PRIVATE.open);
  $("f-line").href = `../line-demo/?text=${encodeURIComponent(ok ? text : "")}`;
  $("f-wa").href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(ok ? text : "")}`;
  ["f-line", "f-wa"].forEach((id) => $(id).setAttribute("aria-disabled", ok ? "false" : "true"));
}
$("compose").addEventListener("input", buildMessage);
$("compose").addEventListener("change", buildMessage);
$("compose").addEventListener("submit", (e) => e.preventDefault());
// "Ask for this tour" links pick the tour in the form
document.querySelectorAll("[data-tour]").forEach((a) => a.addEventListener("click", () => { $("f-tour").value = a.dataset.tour; buildMessage(); }));

/* ---------- Prices from a spreadsheet ----------
   TOURS_SOURCE is a CSV. In a real job, set it to the shop's Google Sheet:
   File > Share > Publish to web > Sheet > CSV, then paste the link below.
   If it cannot load, the prices written in the HTML stay. */
const TOURS_SOURCE = "tours.csv";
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
function applySheet(rows) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const get = (r, n) => (r[head.indexOf(n)] || "").trim();
  rows.slice(1).forEach((r) => {
    const id = get(r, "id").toLowerCase(), adult = get(r, "adult"), child = get(r, "child"), open = get(r, "available").toLowerCase() !== "no";
    if (id === "private") {
      if (/^\d+$/.test(adult)) PRIVATE.day = +adult;
      PRIVATE.open = open;
      const b = document.querySelector("#t-private [data-price=private]"); if (b) b.textContent = baht(PRIVATE.day);
      return;
    }
    const t = TOURS[id], card = $("t-" + id);
    if (!t || !card) return;
    if (/^\d+$/.test(adult)) t.adult = +adult;
    if (/^\d+$/.test(child)) t.child = +child;
    t.open = open;
    card.querySelector("[data-price=adult]").textContent = baht(t.adult);
    card.querySelector("[data-price=child]").textContent = baht(t.child);
    const tag = card.querySelector("[data-tag]");
    const en = open ? get(r, "tag_en") : "Full this week", th = open ? get(r, "tag_th") : "สัปดาห์นี้เต็ม";
    tag.hidden = !en;
    tag.classList.toggle("out", !open);
    tag.textContent = en; tag.dataset.th = th || en; delete tag.dataset.en;
    card.classList.toggle("out", !open);
  });
  setLang(lang);
}
fetch(TOURS_SOURCE, { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then((t) => applySheet(parseCSV(t)))
  .catch(() => { $("sheet-note").hidden = true; });

let saved = "en";
try { saved = localStorage.getItem("tours-lang") === "th" ? "th" : "en"; } catch (e) {}
setLang(saved);
