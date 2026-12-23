/* The two-language switch. An element with data-th (or data-en) holds the main language in the page and the other one in that attribute.
   data-..-alt, -label and -ph do the same for picture texts, screen-reader labels and empty fields. The choice is remembered on the device. */
const $ = (id) => document.getElementById(id);
const FIRST = SHOP.first, OTHER = FIRST === "th" ? "en" : "th";
let lang = FIRST;
const T = (th, en) => (lang === "en" ? en : th);

const kept = new WeakMap();
function swapAll(suffix, get, set) {
  document.querySelectorAll(`[data-${OTHER}${suffix}]`).forEach((el) => {
    const mine = kept.get(el) || {};
    if (!(suffix in mine)) { mine[suffix] = get(el); kept.set(el, mine); }
    set(el, lang === OTHER ? el.getAttribute(`data-${OTHER}${suffix}`) : mine[suffix]);
  });
}
/* Both languages of an element, whichever one shows now */
function two(el) {
  const text = (html) => { const d = document.createElement("template"); d.innerHTML = html; return d.content.textContent.trim(); };
  const other = el.getAttribute(`data-${OTHER}`), mine = kept.get(el), first = text(mine && "" in mine ? mine[""] : el.innerHTML);
  return { [FIRST]: first, [OTHER]: other == null ? first : text(other) };
}
function setLang(next) {
  lang = next === OTHER ? OTHER : FIRST;
  document.documentElement.lang = lang;
  swapAll("", (el) => el.innerHTML, (el, v) => { el.innerHTML = v; });
  swapAll("-alt", (el) => el.alt, (el, v) => { el.alt = v; });
  swapAll("-label", (el) => el.getAttribute("aria-label"), (el, v) => el.setAttribute("aria-label", v));
  swapAll("-ph", (el) => el.placeholder, (el, v) => { el.placeholder = v; });
  document.title = SHOP.title[lang];
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  renderHours(lang);
  refresh();
  try { localStorage.setItem("lang", lang); } catch (e) {}
}
document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

/* Shared by the message forms. A Thai message for Thai visitors, both languages for everyone else, so the shop can always read it. */
const say = (th, en) => (lang === "th" || th === en ? th : `${en} / ${th}`);
const line = (label, value) => `${say(label.th, label.en)}: ${typeof value === "string" ? value : say(value.th, value.en)}`;
const labelOf = (id) => { const l = document.querySelector(`label[for="${id}"]`) || $(id).closest("label, fieldset").querySelector("span, legend"), t = two(l), cut = (s) => s.replace(/\s*[(（].*$/, ""); return { th: cut(t.th), en: cut(t.en) }; };
const iso = (d) => d.toISOString().slice(0, 10);
const dmy = (v) => v.split("-").reverse().join("/");
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/* Today and the time in Thailand, whatever the visitor's own time zone */
function thaiNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: new Date(Date.UTC(+p.year, +p.month - 1, +p.day)), min: (+p.hour % 24) * 60 + +p.minute };
}
const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
function sendTo(text, ok) {
  const to = { "f-send": SHOP.line || SHOP.whatsapp, "f-line": SHOP.line, "f-wa": SHOP.whatsapp };
  for (const [id, base] of Object.entries(to)) if ($(id) && base) { $(id).href = base + encodeURIComponent(text); $(id).setAttribute("aria-disabled", ok ? "false" : "true"); }
}
/* The shop's spreadsheet first. If Google does not answer, the file next to this page. If that fails too, what is written in the page stays. */
function fromSheet(use) {
  const read = (src) => fetch(src, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => { use(sheetRows(t)); setLang(lang); });
  (SHOP.sheet ? read(SHOP.sheet).catch(() => read(SHOP.csv)) : read(SHOP.csv)).catch(() => {});
}
function start() {
  let saved = null;
  try { saved = localStorage.getItem("lang"); } catch (e) {}
  setLang(saved || FIRST);
}
