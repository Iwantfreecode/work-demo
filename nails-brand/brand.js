/* TH / EN switch, the service list from a spreadsheet, and the LINE booking message builder with a price estimate.
   Nothing is sent from this page: the green button opens LINE with the text already typed in. */

/* ---------- TH / EN switch ----------
   Any element with data-en="..." has Thai in the HTML and English in data-en.
   Same idea for data-en-alt (image text) and data-en-label (screen-reader labels).
   The choice is remembered in the browser. */
const TITLE = { th: document.title, en: "Plai Niw nail studio | Gel nails, extensions and nail art near BTS Saphan Khwai. Book on LINE" };
let lang = "th";

function setLang(next) {
  lang = next === "en" ? "en" : "th";
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-en]").forEach((el) => {
    if (!("th" in el.dataset)) el.dataset.th = el.innerHTML;          // remember the Thai once
    el.innerHTML = lang === "en" ? el.dataset.en : el.dataset.th;
  });
  document.querySelectorAll("[data-en-alt]").forEach((el) => {
    if (!("thAlt" in el.dataset)) el.dataset.thAlt = el.alt;
    el.alt = lang === "en" ? el.dataset.enAlt : el.dataset.thAlt;
  });
  document.querySelectorAll("[data-en-label]").forEach((el) => {
    if (!("thLabel" in el.dataset)) el.dataset.thLabel = el.getAttribute("aria-label");
    el.setAttribute("aria-label", lang === "en" ? el.dataset.enLabel : el.dataset.thLabel);
  });
  document.title = TITLE[lang];
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  renderHours(lang);
  buildOptions();
  buildMessage();
  try { localStorage.setItem("lang", lang); } catch (e) {}
}

/* ---------- LINE booking message builder (no system behind it) ----------
   Services come from the board above (so they follow services.csv and the language).
   The total time is service + design + removal, and the set must finish by closing time,
   so the last start time moves earlier for long sets. Prices are estimates ("from"). */
const LINE_ID = "%40your-shop-id";                 // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?
const OPEN = 10 * 60, CLOSE = 20 * 60;         // 10:00–20:00
const $ = (id) => document.getElementById(id);
const T = (th, en) => (lang === "en" ? en : th);
let services = [];                             // { name, price, minutes }

function buildOptions() {
  const sel = $("f-item"), keep = sel.selectedIndex;
  services = [...document.querySelectorAll("#menu-grid .item:not(.out)")].map((r) => ({
    name: r.querySelector(".name > span:first-child").textContent.trim(),
    price: Number(r.querySelector(".price").textContent.replace(/[^\d]/g, "")),
    minutes: Number(r.dataset.min || 0),
  }));
  sel.replaceChildren(...services.map((s) => { const o = document.createElement("option"); o.textContent = `${s.name} · ${T("เริ่ม", "from")} ${s.price.toLocaleString("en-US")}`; return o; }));
  sel.selectedIndex = Math.max(0, Math.min(keep, services.length - 1));
}
function bangkokParts() {
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
}
const iso = (d) => d.toISOString().slice(0, 10);
const closedDay = (d) => d.getUTCDay() === 2;                          // Tuesday
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dur = (m) => { const h = Math.floor(m / 60), r = m % 60; return T([h ? `${h} ชม.` : "", r ? `${r} นาที` : ""].filter(Boolean).join(" "), [h ? `${h} hr` : "", r ? `${r} min` : ""].filter(Boolean).join(" ")); };
const lastStart = (total) => Math.floor((CLOSE - total) / 30) * 30;

/* Earliest day: today if a start time is still left, else the next open day */
function earliest(total) {
  const p = bangkokParts(), d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  const nowMin = (Number(p.hour) % 24) * 60 + Number(p.minute);
  if (nowMin + 60 > lastStart(total)) d.setUTCDate(d.getUTCDate() + 1);
  while (closedDay(d)) d.setUTCDate(d.getUTCDate() + 1);
  return { d, today: iso(new Date(Date.UTC(+p.year, +p.month - 1, +p.day))), nowMin };
}
function buildTimes(dateValue, e, total) {
  const sel = $("f-time"), keep = sel.value;
  const from = dateValue === e.today ? Math.ceil((e.nowMin + 60) / 30) * 30 : OPEN;   // today: at least an hour from now
  const list = [];
  for (let m = Math.max(from, OPEN); m <= lastStart(total); m += 30) list.push(hhmm(m));
  sel.replaceChildren(...list.map((t) => { const o = document.createElement("option"); o.textContent = t; return o; }));
  if (list.includes(keep)) sel.value = keep;
}
function buildMessage() {
  if (!services.length) return;
  const s = services[$("f-item").selectedIndex] || services[0];
  const art = $("f-art").selectedOptions[0], off = $("f-off").selectedOptions[0];
  const total = s.minutes + Number(art.dataset.min) + Number(off.dataset.min);
  const price = s.price + Number(art.value) + Number(off.value);
  const e = earliest(total), min = e.d, f = $("f-date");
  const max = new Date(min); max.setUTCDate(max.getUTCDate() + 60);
  f.min = iso(min); f.max = iso(max);
  if (!f.value || f.value < f.min || f.dataset.auto === "1") { f.value = f.min; f.dataset.auto = "1"; }
  if (f.value > f.max) f.value = f.max;                      // a typed date can pass the picker's limit
  const closed = f.value && closedDay(new Date(f.value + "T00:00:00Z"));
  buildTimes(f.value, e, total);
  const dmy = (v) => v.split("-").reverse().join("/");
  $("f-date-hint").textContent = closed ? T("วันอังคารร้านปิด เลือกวันอื่น", "We are closed on Tuesday. Pick another day")
    : T(`ใช้เวลาประมาณ ${dur(total)} เริ่มได้ถึง ${hhmm(lastStart(total))} เพื่อให้เสร็จก่อน 20:00`, `About ${dur(total)}. Latest start ${hhmm(lastStart(total))} so it finishes by 20:00`);
  $("f-est").textContent = T(`ประมาณ ${price.toLocaleString("en-US")} บาทขึ้นไป`, `About ${price.toLocaleString("en-US")} baht and up`);
  $("f-est-note").textContent = T("ราคาประมาณจากราคาเริ่มต้น ช่างดูรูปลายและเล็บของคุณ แล้วแจ้งราคาจริงก่อนเริ่มทำ", "An estimate from starting prices. Your tech checks your design photo and nails, then confirms the real price before starting.");
  const who = $("f-who").selectedOptions[0].textContent.replace(/\s*\(.*\)$/, "");
  const lines = [T("ขอจองคิว", "I would like to book"), `${T("บริการ", "Service")}: ${s.name}`,
    `${T("ลาย", "Design")}: ${art.textContent.replace(/\s*\(.*\)$/, "")}`];
  if (off.value !== "0") lines.push(`${T("ถอดของเดิม", "Remove")}: ${off.textContent.replace(/\s*\(.*\)$/, "")}`);
  lines.push(`${T("ช่าง", "Nail tech")}: ${who}`, `${T("วันที่", "Day")}: ${f.value ? dmy(f.value) : "-"} ${$("f-time").value || ""}`,
    `${T("ราคาประมาณ", "Estimate")}: ${price.toLocaleString("en-US")}+ ${T("บาท", "baht")}`);
  if ($("f-name").value.trim()) lines.push(`${T("ชื่อ", "Name")}: ${$("f-name").value.trim()}`);
  lines.push(T("(จะส่งรูปลายที่ชอบตามไปในแชท)", "(I will send my design photo in the chat)"));
  const text = lines.join("\n");
  $("f-pre").textContent = text;
  const ok = f.value && f.value >= f.min && !closed && $("f-time").value;
  const a = $("f-send");
  a.href = `../line-demo/?text=${encodeURIComponent(text)}`;
  a.setAttribute("aria-disabled", ok ? "false" : "true");
}
$("f-date").addEventListener("input", () => { $("f-date").dataset.auto = "0"; });
$("compose").addEventListener("input", buildMessage);
$("compose").addEventListener("submit", (e) => e.preventDefault());
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

/* ---------- Services from a spreadsheet ----------
   SERVICES_SOURCE is a CSV. In a real job, set it to the client's Google Sheet:
   File > Share > Publish to web > Sheet > CSV, then paste the link below.
   If it cannot load (offline, or the page opened as a file), the list written in the HTML stays. */
const SERVICES_SOURCE = "services.csv";
const TAGS = { best: ["ยอดนิยม", "Popular"], new: ["ใหม่", "New"] };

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
function durText(min) {
  const h = Math.floor(min / 60), m = min % 60;
  const th = [h ? `${h} ชม.` : "", m ? `${m} นาที` : ""].filter(Boolean).join(" ");
  const en = [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
  return [th, en];
}
function renderServices(rows) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const items = rows.slice(1).map((r) => ({
    th: (r[col("name_th")] || "").trim(), en: (r[col("name_en")] || "").trim(),
    min: parseInt(r[col("minutes")], 10) || 0, price: (r[col("price")] || "").trim(),
    from: (r[col("from")] || "").trim().toLowerCase() === "yes",
    tag: (r[col("tag")] || "").trim().toLowerCase(),
    out: (r[col("available")] || "yes").trim().toLowerCase() === "no",
  })).filter((i) => i.th && /^\d+$/.test(i.price));
  if (!items.length) return;
  const half = Math.ceil(items.length / 2);
  $("menu-grid").replaceChildren(...[items.slice(0, half), items.slice(half)].map((list) => {
    const colEl = document.createElement("div");
    list.forEach((i) => {
      const row = el("div", "item" + (i.out ? " out" : "")); row.dataset.min = i.min;
      const name = el("span", "name");
      const label = el("span", null, i.th); label.dataset.en = i.en || i.th; name.append(label);
      const badge = i.out ? ["งดชั่วคราว", "Paused"] : TAGS[i.tag];
      if (badge) { name.append(" "); const b = el("span", "hot" + (i.out ? " out" : ""), badge[0]); b.dataset.en = badge[1]; name.append(b); }
      if (i.min) { const [th, en] = durText(i.min); const d = el("span", "dur", th); d.dataset.en = en; name.append(d); }
      const price = el("span", "price");
      if (i.from) { const s = el("small", null, "เริ่ม "); s.dataset.en = "from "; price.append(s); }
      price.append(Number(i.price).toLocaleString("en-US"));
      row.append(name, price);
      colEl.append(row);
    });
    return colEl;
  }));
  setLang(lang);          // give the new rows their English (also rebuilds the booking select)
}

/* The written list has no minutes on it: give those rows theirs so the builder works before the sheet loads */
[60, 120, 150, 30, 45, 60, 60, 120].forEach((m, i) => { const r = document.querySelectorAll("#menu-grid .item")[i]; if (r) r.dataset.min = m; });

fetch(SERVICES_SOURCE, { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then((t) => renderServices(parseCSV(t)))
  .catch(() => { $("sheet-note").hidden = true; });   // keep the written list

let saved = "th";
try { saved = localStorage.getItem("lang") === "en" ? "en" : "th"; } catch (e) {}
setLang(saved);
