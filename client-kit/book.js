/* Advanced for a salon, massage shop or nail studio: the booking page (site/booking/) and the shop's script (system/),
   made from client.json by booking-system/ in this repo. This file only writes the shop's settings file. See README.md, "Advanced". */
const fs = require("fs"), path = require("path");
const R = require("./read.js"), O = require("./order.js");

const TYPES = new Set(["salon", "massage", "nails"]);
const UNTESTED = "the booking system has not run on real Google and LINE accounts yet. Do one full test there before taking a paid Advanced order from a salon, massage shop or nail studio";
const dir = () => process.env.KIT_BOOKING || path.join(R.REPO, "booking-system");
const yes = (v) => v === true || /^yes$/i.test(String(v || ""));
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WHO = { salon: { th: "ช่าง", en: "Stylist" }, massage: { th: "หมอนวด", en: "Therapist" }, nails: { th: "ช่าง", en: "Nail tech" } };

/* ---------- worksheet ---------- */
const empty = (demo) => ({
  script: "", turnstile: "-", phone: "", notice: "", lastStart: "", step: 30, days: 14, clean: "", hold: 24, changeBefore: "", people: 1,
  busyDay: "", summaryHour: 20, keepDays: 90, foreignPhones: "", closed: [], staff: [], places: [],
  ...(R.type(demo) === "massage" ? { askFemale: "" } : {}), ...(R.type(demo) === "nails" ? { designs: [], designsFor: "", removal: [], removalFor: "" } : {}),
});

/* The demo's "write a LINE message" form makes room for the real booking page. Used for the worksheet and the build, so both list the same texts. */
const WORDS = { step: { th: "เลือกบริการ คนทำ และเวลาที่ว่าง", en: "Pick a service, a person and a free time" }, step2: { th: "ร้านได้รับคำขอทันที", en: "The shop gets your request at once." }, go: { th: "จองคิว", en: "Book" }, h: { th: "จองคิวออนไลน์", en: "Book online" }, p: { th: "เห็นเวลาที่ว่าง เลือกเองได้ ร้านกดยืนยันอีกครั้ง", en: "See the free times and pick one. The shop then confirms it." }, btn: { th: "ดูเวลาว่าง", en: "See free times" } };
function prepare($) {
  const lang = $("html").attr("lang") === "en" ? "en" : "th", other = lang === "th" ? "en" : "th";
  const tag = (name, w, more = "") => `<${name}${more} data-${other}="${w[other]}">${w[lang]}</${name}>`;
  if (!$("#compose").length) throw new Error("the demo's booking form changed, update book.js");
  $("#book .steps li").first().html(`<div class="book-own">${tag("strong", WORDS.step)}${tag("span", WORDS.step2)}</div>`);
  $("#compose").replaceWith(`<div class="compose" id="book-now">${tag("h3", WORDS.h)}${tag("p", WORDS.p)}${tag("a", WORDS.btn, ' class="book-go" href="booking/"')}</div>`);
  $('.bar a.line[href="#book"], .dock a.line[href="#book"]').each((_, a) => $(a).replaceWith(tag("a", WORDS.go, ' class="book-bar" href="booking/"')));
}
const CSS = (dark) => `
    #book-now p { margin-top: 8px; }
    .book-go { display: flex; align-items: center; justify-content: center; min-height: 52px; margin-top: 16px; padding: 8px 24px; border-radius: 10px; background: ${dark}; color: #fff; font-weight: 600; text-decoration: none; }
    .bar a.book-bar { display: inline-flex; align-items: center; min-height: 40px; padding: 4px 16px; border-radius: 10px; background: #fff; color: ${dark}; font-weight: 600; text-decoration: none; }
    .dock a.book-bar { background: #fff; border-color: #fff; color: ${dark}; }
    .book-go:active, a.book-bar:active { transform: scale(0.97); }
    @media (max-width: 759px) { .bar a.book-bar { display: none; } }
  `;

/* ---------- settings file ---------- */
/* Short ids for the script, from the English names. The same name twice (60 and 90 minutes) gets the minutes too. */
function ids(list, start) {
  const used = new Set();
  return list.map((x, i) => {
    const base = String(x.en || "").toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^\d+/, "").slice(0, 24) || start + (i + 1);
    let id = base; if (used.has(id) || id === "any" || id === "female") id = base + (x.minutes || "") + "x" + (i + 1);
    used.add(id); return id;
  });
}
const rowsOf = (c) => (c.menu || []).filter((m) => m.book !== "no" && !/^(no|ไม่|หมด)$/i.test(String(m.available || "yes").trim()));

function settings(c, week, theme, bad) {
  const s = c.system || {}, t = R.type(c.demo), rows = rowsOf(c), out = {};
  const num = (v, what, lo, hi) => { if (!/^\d+$/.test(String(v ?? "")) || +v < lo || +v > hi) bad(`system.${what}: a number from ${lo} to ${hi} (got "${v ?? ""}")`); return +v || 0; };
  const both = (x, what) => { if (!x.th || !x.en) bad(`system.${what}: needs th and en`); return { th: x.th || "", en: x.en || "" }; };
  const said = (v, what) => { if (!/^(yes|no)$/i.test(String(v ?? ""))) bad(`system.${what}: "yes" or "no"`); return yes(v); };
  const day = (d, what) => { const n = DAYS.indexOf(d); if (n < 0) bad(`${what}: days are written like "mon" (got "${d}")`); return n; };
  const hhmm = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const span = (v, what) => { if (!/^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/.test(v)) bad(`${what}: write "13:00-14:00" (got "${v}")`); return String(v).replace(/\s*[-–]\s*/, "-").replace(/\./g, ":"); };

  const sid = ids(rows, "s"), services = rows.map((m, i) => {
    if (!m.minutes) bad(`menu "${m.th || m.en}": minutes is empty. The booking system needs it`);
    return { id: sid[i], th: m.th || m.en, en: m.en || m.th, min: +m.minutes || 0, price: +m.price || 0, ...(yes(m.from) ? { from: true } : {}), ...(m.deposit ? { deposit: num(m.deposit, `menu deposit of "${m.th || m.en}"`, 1, 100000) } : {}),
      ...(yes(m.tomorrow) ? { tomorrow: true } : {}), ...(m.place ? { place: m.place } : {}) };
  });
  /* A list of service names, in Thai or English, or "all" */
  const pick = (v, what) => {
    if (v === "all") return sid;
    if (!Array.isArray(v) || !v.length) { bad(`${what}: "all", or a list of names from the menu`); return []; }
    return [...new Set(v.flatMap((name) => { const hit = sid.filter((_, i) => [rows[i].th, rows[i].en].includes(name)); if (!hit.length) bad(`${what}: "${name}" is not on the menu`); return hit; }))];
  };
  const list = (key) => (s[key] || []).map((x, i) => ({ ...both(x, `${key} ${i + 1}`), min: num(x.minutes, `${key} ${i + 1} minutes`, 0, 480), price: num(x.price, `${key} ${i + 1} price`, 0, 100000), level: +x.level || 0 }));
  const options = [];
  for (const [key, id, th, en, first] of [["designs", "art", "ลายเล็บ", "Design"], ["removal", "off", "ของเดิมบนเล็บ", "On your nails now", { th: "เล็บเปล่า", en: "Bare nails", min: 0, price: 0 }]]) {
    const all = [...(first && (s[key] || []).length ? [first] : []), ...list(key)]; if (!all.length) continue;
    if (all[0].min || all[0].price) bad(`system.${key}: the first one is what a customer gets without choosing, so it must cost 0 and take 0 minutes`);
    const cid = ids(all, "c");
    options.push({ id, th, en, for: pick(s[`${key}For`] || "", `system.${key}For`), choices: all.map((x, i) => ({ id: cid[i], th: x.th, en: x.en, min: x.min, price: x.price, ...(key === "designs" ? { level: x.level || 0 } : {}) })) });
  }
  const people = s.staff || []; if (!people.length) bad("system.staff: list everyone who takes bookings. Working alone? One person");
  const pid = ids(people, "p"), staff = people.map((x, i) => {
    const what = `system.staff "${x.th || x.en || i + 1}"`; both(x, `staff ${i + 1}`);
    if (!Array.isArray(x.off)) bad(`${what}: off is a list of days, [] when they work every open day`);
    if (!x.rest) bad(`${what}: rest is the daily break, "13:00-14:00", or "-"`);
    return { id: pid[i], th: x.th, en: x.en, can: pick(x.can, `${what} can`), off: (x.off || []).map((d) => day(d, what)), ...(x.rest && x.rest !== "-" ? { rest: span(x.rest, what) } : {}), ...(x.hours ? { hours: span(x.hours, what) } : {}),
      ...(t === "massage" ? { female: said(x.female, `staff "${x.th || x.en}" female`) } : {}), ...(x.level != null ? { level: { art: num(x.level, `staff "${x.th}" level`, 0, 9) } } : (s.designs || []).some((d) => d.level) ? { level: { art: 0 } } : {}) };
  });
  const lid = ids(s.places || [], "place"), places = (s.places || []).map((p, i) => { if (!/^[a-z]+$/.test(p.type || "")) bad(`system.places ${i + 1}: type is one small word, the same as "place" in the menu`); return { id: lid[i], type: p.type, ...both(p, `places ${i + 1}`), ...(p.pair ? { pair: p.pair } : {}) }; });
  const closed = {}; (s.closed || []).forEach((x, i) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "")) bad(`system.closed ${i + 1}: date like "2027-04-13"`); closed[x.date] = both(x, `closed ${i + 1}`); });
  if (s.lastStart !== "finish" && !/^\d+$/.test(String(s.lastStart))) bad('system.lastStart: "finish" (must end by closing time), or minutes before closing');
  if (s.phone !== "-" && !/^[+\d][\d\s-]{7,}$/.test(s.phone || "")) bad('system.phone: the number customers may call, or "-"');
  if (s.script && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/.test(s.script)) bad('system.script: the Web app URL from Apps Script (it ends in /exec), or "" while it is not set up yet');
  if (s.turnstile !== "-" && !/^0x[\w-]{10,}$/.test(s.turnstile || "")) bad('system.turnstile: the Cloudflare Turnstile site key, or "-"');
  const deposit = services.some((x) => x.deposit), busy = num(s.busyDay, "busyDay", 1, 500);
  Object.assign(out, {
    type: t, name: { th: c.shop, en: c.shop2 || c.shop }, lineId: /^@[\w.-]+$/.test(c.line || "") ? c.line : "", phone: s.phone === "-" ? "" : s.phone || "", lang: c.lang || (t === "massage" ? "en" : "th"),
    hours: [week[6], ...week.slice(0, 6)].map((h) => h && `${hhmm(h[0])}-${hhmm(h[1])}`), lastStart: s.lastStart === "finish" ? 0 : +s.lastStart || 0, closed,
    step: num(s.step, "step", 5, 240), clean: num(s.clean, "clean", 0, 120), lead: num(s.notice, "notice", 0, 10080), daysAhead: num(s.days, "days", 1, 90), holdHours: num(s.hold, "hold", 1, 72), changeBefore: num(s.changeBefore, "changeBefore", 0, 10080),
    maxPeople: num(s.people, "people", 1, 10), keepDays: num(s.keepDays, "keepDays", 1, 3650), foreignPhones: said(s.foreignPhones, "foreignPhones"),
    services, options, staffWord: s.staffWord ? both(s.staffWord, "staffWord") : WHO[t], staff, askFemale: t === "massage" ? said(s.askFemale, "askFemale") : false, places,
    limits: { alerts10min: 10, alertsDay: Math.min(60, Math.max(10, busy * 3)), bookings10min: 40, bookingsDay: Math.max(100, busy * 6), openPerPhone: 2, waiting: Math.min(40, Math.max(20, busy)) }, summaryHour: num(s.summaryHour, "summaryHour", 0, 23),
    depositHow: deposit ? { th: "ร้านส่งเลขพร้อมเพย์ให้ทาง LINE หรือโทรศัพท์", en: "the shop sends its PromptPay number by LINE or phone" } : { th: "", en: "" }, theme,
  });
  return out;
}
const file = (shop) => `// The booking settings of ${shop.name.en}, made by client-kit from client.json. Change client.json and build again.\n// It is public (the booking page loads it): no phone lists, tokens or codes in here.\nconst SHOP = ${JSON.stringify(shop, null, 2)};\n`;

/* Colours and fonts of the finished page */
function theme(html) {
  const root = (html.match(/:root\s*{[\s\S]*?}/) || [""])[0], v = Object.fromEntries([...root.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]])), ink = O.darkOf(html);
  const get = (re) => (html.match(re) || [])[1], body = get(/\bbody\s*{[^}]*?font-family:\s*"([^"]+)"/) || "Noto Sans Thai", head = get(/\bh1\b[^{}]*{[^}]*?font-family:\s*"([^"]+)"/) || body;
  return { ink, page: v.wall || "#F5F3EF", accent: v["brass-ink"] || ink, soft: mix(v["brass-soft"] || "#EDE7DD", "#FFFFFF", .45), font: `"${body}", sans-serif`, title: `"${head}", "${body}", sans-serif`,
    fonts: (get(/<link[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/) || "").replace(/&amp;/g, "&") };
}
const mix = (a, b, p) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - p) + parseInt(b.slice(i, i + 2), 16) * p).toString(16).padStart(2, "0")).join("").toUpperCase();

/* Everything that is wrong, before anything is written. Gives back the settings file's text. */
function plan(c, week, html, bad) {
  if (!TYPES.has(R.type(c.demo)) || R.plan(c.demo) !== "brand") { bad("system: the booking system is for salon-brand, massage-brand and nails-brand"); return null; }
  if (!fs.existsSync(path.join(dir(), "build.js"))) { bad("system: booking-system/ is not here. Merge PR 56 first"); return null; }
  let n = 0; const source = file(settings(c, week, theme(html), (m) => { n++; bad(m); }));
  if (!n) require(path.resolve(dir(), "build.js")).readShop(source, "settings.js").problems.forEach((p) => bad(`system: ${p}`));
  return source;
}
function write(clientDir, source, c) {
  const f = path.join(clientDir, "booking-settings.js"); fs.writeFileSync(f, source);
  require(path.resolve(dir(), "build.js")).build(f, clientDir, { url: c.system.script, turnstile: c.system.turnstile === "-" ? "" : c.system.turnstile });
  if (!c.system.script) preview(clientDir);
}

/* Before the script is connected the client sees the booking page as a preview: only their own shop, and a way back to their own site */
function preview(clientDir) {
  const f = path.join(clientDir, "site", "booking", "index.html"), was = fs.readFileSync(f, "utf8");
  fs.writeFileSync(f, was.replace(/^\s*\$\('home'\)\.href = `[^`]*-advanced\/`;\n/m, "").replace('<nav id="demo-shops"', '<nav id="demo-shops" hidden'));
}

/* Choices no one on the staff can do: the page then shows no free time for them */
function gaps(shop) {
  const s = new Function(`${shop}\nreturn SHOP;`)(), out = [];
  for (const o of s.options) for (const id of o.for) for (const x of o.choices) {
    if (!s.staff.some((p) => p.can.includes(id) && ((p.level || {})[o.id] || 0) >= (x.level || 0))) out.push(`${s.services.find((v) => v.id === id).th} + ${x.th}`);
  }
  return out;
}

/* ---------- check ---------- */
const SKIP = ", #book-now, .book-own";                              // written by this file, so not on the worksheet
const STANDARD = ["booking/index.html", "booking/logic.js"];      // the same for every shop: not searched for demo words
function check(clientDir, c, stop, ask) {
  if (!c.system) return;
  const read = (f) => { try { return fs.readFileSync(path.join(clientDir, f), "utf8"); } catch { return null; } };
  const page = read("site/booking/index.html"), shop = read("site/booking/shop.js"), gs = read("system/Code.gs"), logic = read("site/booking/logic.js");
  if (!page || !shop || !gs || !logic) return stop.push("the booking page or system/Code.gs is missing. Build again");
  if (!gs.startsWith(shop)) stop.push("the booking page and system/Code.gs have different settings: prices or free times would differ. Build again");
  if (!gs.includes(logic)) stop.push("the booking page and system/Code.gs have different rules. Build again");
  if (!/const SCRIPT_URL = "https:/.test(page)) stop.push("the booking page is in demo mode: bookings do not reach the shop. Set up system/ (booking-system/SETUP.md) and put the Web app URL in system.script");
  else if (!/const TURNSTILE_SITE_KEY = "0x/.test(page)) stop.push("the \"are you a person\" check is off. A real shop needs it: without it a program can keep online booking paused. booking-system/SETUP.md, step 11, then system.turnstile");
  const s = c.system, all = rowsOf(c).length;
  ask.push(`booking rules. Did the client say so? Book ${s.notice} min ahead or more, up to ${s.days} days; ${s.lastStart === "finish" ? "ends by closing time" : `last start ${s.lastStart} min before closing`}; ${s.clean} min between customers; change or cancel until ${s.changeBefore} min before; up to ${s.people} people`);
  s.staff.forEach((x) => ask.push(`staff ${x.th}. Did the client say so? Does ${x.can === "all" ? `all ${all} services` : x.can.join(", ")}; off ${x.off.join(", ") || "never"}; break ${x.rest}${x.hours ? `; works ${x.hours}` : ""}`));
  const none = gaps(shop); if (none.length) ask.push(`nobody on the staff can do this, so it can never be booked. Right? ${none.join("; ")}`);
  ask.push(s.places.length ? `places that can be full: ${s.places.map((p) => p.th).join(", ")}` : "no rooms, beds or chairs are counted. Can everyone on the staff work at the same time?");
  if (!/^@/.test(c.line || "")) ask.push('customers get no LINE answer: that needs the shop\'s "@" id in line');
  ask.push("prices, services and staff of the booking page are in system/Code.gs too: after a change, paste it into Apps Script again and deploy a new version");
  if (c.menuSheet) ask.push("the price list's Google Sheet does not change the booking page. Tell the client, or leave menuSheet empty");
  ask.push(UNTESTED);
}

module.exports = { TYPES, SKIP, UNTESTED, STANDARD, ids, mix, empty, prepare, CSS, settings, plan, write, check };
