/* EN / TH switch, the menu from a spreadsheet, today's sunset, and the table request message builder.
   Nothing is sent from this page: the buttons open WhatsApp or LINE with the text already typed in. */

const $ = (id) => document.getElementById(id);
const TITLE = { en: document.title, th: "ขวัญน้ำ คาเฟ่ริมน้ำ | วิววัดอรุณ ท่าเตียน กรุงเทพฯ" };
let lang = "en";
const T = (en, th) => (lang === "th" ? th : en);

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
  renderSunset();
  buildMessage();
  try { localStorage.setItem("rivercafe-lang", lang); } catch (e) {}
}
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

/* ---------- Today's sunset (sun.js works it out on the phone) ---------- */
function renderSunset() {
  const t = SUN.thaiToday(), set = SUN.sunset(t.y, t.m, t.d);
  const s = SUN.hhmm(set), come = SUN.hhmm(Math.floor((set - 40) / 5) * 5);
  $("sunset-line").textContent = t.min > set + 20
    ? T(`Sunset was ${s} today. Wat Arun is lit until late`, `วันนี้พระอาทิตย์ตก ${s} ตอนนี้วัดอรุณเปิดไฟแล้ว`)
    : T(`Sunset today ${s}. Come by ${come} for a rail seat`, `พระอาทิตย์ตกวันนี้ ${s} มาก่อน ${come} จะได้ที่ริมราว`);
}

/* ---------- Table request message builder (no system behind it) ----------
   The message is always written in English AND Thai, so the guest can read it and the staff can too. */
const LINE_ID = "%40your-shop-id";       // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the café's id>/?
const WA_NUMBER = "";                // a real job puts the café's number here, e.g. "66812345678"
const OPEN = 8 * 60, CLOSE = 20 * 60, LAST = CLOSE - 60;   // a table can start up to an hour before closing
const iso = (d) => d.toISOString().slice(0, 10);
const SEATS = { rail: ["Roof, by the rail", "ดาดฟ้า ริมราว"], roof: ["Roof, anywhere", "ดาดฟ้า ตรงไหนก็ได้"],
                inside: ["Inside, air-con", "ห้องแอร์"], any: ["Anywhere", "ที่ไหนก็ได้"] };

function earliest() {
  const t = SUN.thaiToday(), d = new Date(Date.UTC(t.y, t.m - 1, t.d));
  const today = iso(d);
  if (Math.ceil((t.min + 30) / 30) * 30 > LAST) d.setUTCDate(d.getUTCDate() + 1);
  return { d, today, nowMin: t.min };
}
function buildTimes(dateValue, e) {
  const sel = $("f-time"), keep = sel.value;
  const [y, m, d] = dateValue.split("-").map(Number);
  const sunset = SUN.sunset(y, m, d);
  const from = dateValue === e.today ? Math.ceil((e.nowMin + 30) / 30) * 30 : OPEN;
  const list = [];
  for (let t = Math.max(from, OPEN); t <= LAST; t += 30) list.push(t);
  sel.replaceChildren(...list.map((t) => {
    const o = document.createElement("option");
    o.value = SUN.hhmm(t);
    const near = t >= sunset - 60 && t <= sunset - 15;      // the best start times for sunset
    o.textContent = SUN.hhmm(t) + (near ? T("  · good for sunset", "  · ช่วงพระอาทิตย์ตก") : "");
    return o;
  }));
  const best = list.find((t) => t >= sunset - 45);
  if (list.some((t) => SUN.hhmm(t) === keep)) sel.value = keep;
  else if (best && sel.dataset.auto !== "0") sel.value = SUN.hhmm(best);
  $("f-sun-hint").textContent = T(`Sunset that day is ${SUN.hhmm(sunset)}. Times marked "good for sunset" are the best start times.`,
                                  `วันนั้นพระอาทิตย์ตก ${SUN.hhmm(sunset)} เวลาที่มีคำว่า "ช่วงพระอาทิตย์ตก" คือเวลาเริ่มที่ดีที่สุด`);
  return list;
}
function buildMessage() {
  const e = earliest(), f = $("f-date");
  const max = new Date(e.d); max.setUTCDate(max.getUTCDate() + 30);
  f.min = iso(e.d); f.max = iso(max);
  if (!f.value || f.value < f.min || f.dataset.auto !== "0") f.value = f.min;
  if (f.value > f.max) f.value = f.max;                      // a typed date can pass the picker's limit
  const times = buildTimes(f.value, e);
  const dmy = f.value.split("-").reverse().join("/");
  const people = $("f-people").value;
  const seat = SEATS[document.querySelector("input[name=seat]:checked").value];
  const lines = [
    "Table request / ขอจองโต๊ะ",
    `Day / วันที่: ${dmy} ${$("f-time").value || ""}`,
    `People / จำนวน: ${people}`,
    `Seat / ที่นั่ง: ${seat[0]} (${seat[1]})`,
  ];
  if ($("f-name").value.trim()) lines.push(`Name / ชื่อ: ${$("f-name").value.trim()}`);
  if ($("f-note").value.trim()) lines.push(`Note / หมายเหตุ: ${$("f-note").value.trim()}`);
  const text = lines.join("\n");
  $("f-pre").textContent = text;
  const ok = f.value >= f.min && times.length > 0;
  $("f-line").href = `../line-demo/?text=${encodeURIComponent(text)}`;
  $("f-wa").href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(text)}`;
  ["f-line", "f-wa"].forEach((id) => $(id).setAttribute("aria-disabled", ok ? "false" : "true"));
}
$("f-date").addEventListener("input", () => { $("f-date").dataset.auto = "0"; });
$("f-time").addEventListener("input", () => { $("f-time").dataset.auto = "0"; });
$("compose").addEventListener("input", buildMessage);
$("compose").addEventListener("change", buildMessage);
$("compose").addEventListener("submit", (e) => e.preventDefault());

/* ---------- Menu from a spreadsheet ----------
   MENU_SOURCE is a CSV. In a real job, set it to the café's Google Sheet:
   File > Share > Publish to web > Sheet > CSV, then paste the link below.
   If it cannot load (offline, or the page opened as a file), the menu written in the HTML stays. */
const MENU_SOURCE = "menu.csv";
const SECTIONS = { coffee: ["Coffee", "กาแฟ"], tea: ["Tea and more", "ชาและเครื่องดื่ม"], sweet: ["Sweet and small plates", "ของหวานและของว่าง"] };
const TAGS = { best: ["Most ordered", "ขายดี"], vegan: ["Vegan", "วีแกน"], nuts: ["Nuts", "มีถั่ว"], nocaf: ["No caffeine", "ไม่มีคาเฟอีน"] };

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
function el(tag, cls, en, th) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (en != null) { e.textContent = en; if (th) e.dataset.th = th; }
  return e;
}
function renderMenu(rows) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const get = (r, n) => (r[head.indexOf(n)] || "").trim();
  const items = rows.slice(1).map((r) => ({
    section: get(r, "section").toLowerCase(), en: get(r, "name_en"), th: get(r, "name_th"),
    noteEn: get(r, "note_en"), noteTh: get(r, "note_th"), price: get(r, "price"),
    tags: get(r, "tags").toLowerCase().split(/\s+/).filter((t) => TAGS[t]),
    out: get(r, "available").toLowerCase() === "no",
  })).filter((i) => i.en && /^\d+$/.test(i.price) && SECTIONS[i.section]);
  if (!items.length) return;
  const block = (key) => {
    const list = items.filter((i) => i.section === key);
    if (!list.length) return [];
    return [el("h3", null, ...SECTIONS[key]), ...list.map((i) => {
      const row = el("div", "item" + (i.out ? " out" : ""));
      const name = el("span", "name");
      name.append(el("span", null, i.en, i.th || i.en));
      const tags = el("span", "tags");
      if (i.out) tags.append(el("span", "tag out", "Sold out today", "วันนี้หมด"));
      i.tags.forEach((t) => tags.append(el("span", "tag " + t, ...TAGS[t])));
      if (tags.children.length) name.append(tags);
      if (i.noteEn) name.append(el("span", "dur", i.noteEn, i.noteTh || i.noteEn));
      row.append(name, el("span", "price", Number(i.price).toLocaleString("en-US")));
      return row;
    })];
  };
  const left = document.createElement("div"), right = document.createElement("div");
  left.append(...block("coffee"), ...block("tea"));
  right.append(...block("sweet"));
  $("menu-grid").replaceChildren(left, right);
  setLang(lang);          // give the new rows their Thai
}

fetch(MENU_SOURCE, { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then((t) => renderMenu(parseCSV(t)))
  .catch(() => { $("sheet-note").hidden = true; });   // keep the written menu

let saved = "en";
try { saved = localStorage.getItem("rivercafe-lang") === "th" ? "th" : "en"; } catch (e) {}
setLang(saved);
