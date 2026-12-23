/* Advanced for a bakery or lunch box shop: the pre-order page (site/order/) and the shop's script (system/),
   made from client.json by preorder-system/ in this repo. This file only writes the shop's settings file. See README.md, "Advanced". */
const fs = require("fs"), path = require("path");
const R = require("./read.js"), O = require("./order.js"), BK = require("./book.js");

const TYPES = new Set(["bakery", "lunch"]);
const UNTESTED = "the pre-order system has not run on real Google and LINE accounts yet. Do one full test there before taking a paid Advanced order from a bakery or lunch box shop";
const dir = () => process.env.KIT_PREORDER || path.join(R.REPO, "preorder-system");
const yes = (v) => v === true || /^yes$/i.test(String(v || ""));
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const lunch = (demo) => R.type(demo) === "lunch";

/* ---------- worksheet ---------- */
const empty = (demo) => ({
  script: "", turnstile: "-", phone: "", notice: "", count: "", cutoff: "", big: "", days: "", times: lunch(demo) ? [] : "", lastPickup: lunch(demo) ? 0 : 30,
  limits: [], ...(lunch(demo) ? {} : { flavours: [] }), delivery: "", pay: [], payHow: { th: "ร้านส่งเลขพร้อมเพย์ให้หลังยืนยันออเดอร์", en: "The shop sends its PromptPay number after it confirms the order" },
  cancelBefore: "", hold: 24, busyDay: "", summaryHour: "", keepDays: 90, foreignPhones: "no", closed: [],
});

/* The demo's "write a LINE message" form makes room for the real order page. Used for the worksheet and the build, so both list the same texts. */
const WORDS = {
  step: { th: "เลือกเมนูและวันที่ต้องการ", en: "Pick what you want and the day" }, step2: { th: "ปฏิทินบอกวันที่ร้านทำทัน ร้านได้รับออเดอร์ทันที", en: "The calendar shows the days that still work. The shop gets your order at once." },
  go: { th: "สั่งล่วงหน้า", en: "Order ahead" }, h: { th: "สั่งล่วงหน้าออนไลน์", en: "Order ahead online" }, p: { th: "เห็นวันที่ยังว่าง สั่งได้เลย ร้านกดยืนยันอีกครั้ง", en: "See the free days and send your order. The shop then confirms it." }, btn: { th: "ดูวันว่างและสั่ง", en: "See free days and order" },
};
function prepare($) {
  const lang = $("html").attr("lang") === "en" ? "en" : "th", other = lang === "th" ? "en" : "th";
  const tag = (name, w, more = "") => `<${name}${more} data-${other}="${w[other]}">${w[lang]}</${name}>`;
  if (!$("#compose").length || !$("#order .steps li").length || !$('.bar a.line').length || !$('.dock a[href="#order"]').length) throw new Error("the demo's order form changed, update preorder.js");
  $("#order .steps li").first().html(`<div class="order-own">${tag("strong", WORDS.step)}${tag("span", WORDS.step2)}</div>`);
  $("#compose").replaceWith(`<div class="compose" id="order-now">${tag("h3", WORDS.h)}${tag("p", WORDS.p)}${tag("a", WORDS.btn, ' class="pre-go" href="order/"')}</div>`);
  $('.bar a.line, .dock a[href="#order"]').each((_, a) => $(a).replaceWith(tag("a", WORDS.go, ' class="pre-bar" href="order/"')));
}
const CSS = (dark) => `
    #order-now p { margin-top: 8px; }
    .pre-go { display: flex; align-items: center; justify-content: center; min-height: 52px; margin-top: 16px; padding: 8px 24px; border-radius: 10px; background: ${dark}; color: #fff; font-weight: 600; text-decoration: none; }
    .bar a.pre-bar { display: inline-flex; align-items: center; min-height: 40px; padding: 4px 16px; border-radius: 10px; background: #fff; color: ${dark}; font-weight: 600; text-decoration: none; }
    .dock a.pre-bar { background: #fff; border-color: #fff; color: ${dark}; white-space: nowrap; }
    .pre-go:active, a.pre-bar:active { transform: scale(0.97); }
    @media (max-width: 759px) { .bar a.pre-bar { display: none; } }
  `;

/* ---------- settings file ---------- */
const rowsOf = (c) => (c.menu || []).filter((m) => m.order !== "no" && !/^(no|ไม่|หมด)$/i.test(String(m.available || "yes").trim()));
const ASKS = ["flavour", "text", "design"];

function settings(c, week, theme, bad) {
  const s = c.preorder || {}, t = R.type(c.demo), rows = rowsOf(c);
  const num = (v, what, lo, hi) => { if (!/^\d+$/.test(String(v ?? "")) || +v < lo || +v > hi) bad(`preorder.${what}: a number from ${lo} to ${hi} (got "${v ?? ""}")`); return +v || 0; };
  const both = (x, what) => { if (!x || !x.th || !x.en) bad(`preorder.${what}: needs th and en`); return { th: (x && x.th) || "", en: (x && x.en) || "" }; };
  const hhmm = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const clock = (v, what) => { const m = String(v).trim().match(/^(\d{1,2})[:.](\d{2})$/); if (!m || +m[1] > 23 || +m[2] > 59) bad(`preorder.${what}: write "15:00" (got "${v}")`); return m ? `${m[1].padStart(2, "0")}:${m[2]}` : ""; };

  // What is limited per day
  const lid = BK.ids(s.limits || [], "group"), groups = (s.limits || []).map((x, i) => {
    const what = `limits ${i + 1}`; if (!x.unit || !x.unit2) bad(`preorder.${what}: unit and unit2, like "กล่อง" and "boxes"`);
    if (x.extra !== undefined && !/^(yes|no|)$/i.test(String(x.extra))) bad(`preorder.${what}: extra is "yes" or "no"`);
    return { id: lid[i], ...both(x, what), unit: { th: x.unit || "", en: x.unit2 || "" }, perDay: num(x.perDay, `${what} perDay (0 = no limit)`, 0, 5000), perOrder: num(x.perOrder, `${what} perOrder`, 1, 1000), ...(yes(x.extra) ? { extra: true } : {}) };
  });
  if (!groups.length) bad('preorder.limits: how much the shop can make in one day, at least one line: { "th": "เค้ก", "en": "Cakes", "unit": "ก้อน", "unit2": "cakes", "perDay": 4, "perOrder": 3 }');
  const groupOf = (m) => { const name = m.limit || m.group; const hit = groups.find((g) => [g.th, g.en].includes(name)) || (!m.limit && groups.length === 1 ? groups[0] : null); if (!hit && groups.length) bad(`menu "${m.th || m.en}": limit must be one of ${groups.map((g) => `"${g.th}"`).join(", ")}`); return hit ? hit.id : ""; };

  const mid = BK.ids(rows, "item"), menu = rows.map((m, i) => {
    const what = `menu "${m.th || m.en}"`, ask = m.ask || [], on = m.on || [];
    if (!Array.isArray(ask) || ask.some((a) => !ASKS.includes(a))) bad(`${what}: ask is a list of ${ASKS.join(", ")}`);
    if (!Array.isArray(on) || on.some((d) => !DAYS.includes(d))) bad(`${what}: on is a list of days, like ["mon", "wed"]`);
    return { id: mid[i], th: m.th || m.en, en: m.en || m.th, price: +m.price || 0, group: groupOf(m), days: num(m.days === undefined || m.days === "" ? s.notice : m.days, m.days ? `notice of "${m.th || m.en}" (days in the menu)` : "notice", 1, 90),
      ...(ask.length ? { ask: ASKS.filter((a) => ask.includes(a)) } : {}), ...(m.perDay ? { perDay: num(m.perDay, `perDay of "${m.th || m.en}"`, 1, 5000) } : {}), ...(on.length ? { on: on.map((d) => DAYS.indexOf(d)) } : {}) };
  });
  if (!menu.length) bad("menu: nothing can be ordered");

  if (!["days", "open"].includes(s.count)) bad('preorder.count: "days" = every day counts as notice, "open" = only days the shop is open');
  const cutoff = s.cutoff === "-" ? "" : clock(s.cutoff ?? "", 'cutoff ("-" = none)');
  let big = null; if (s.big !== "-") { const b = s.big || {}; if (typeof s.big !== "object") bad('preorder.big: { "limit": "ข้าวกล่อง", "from": 10, "days": 2 } = 10 or more need 2 days, or "-"'); else { const g = groups.find((x) => [x.th, x.en].includes(b.limit)) || (groups.filter((x) => !x.extra).length === 1 ? groups.find((x) => !x.extra) : null); if (!g) bad("preorder.big: limit must be a name from limits"); big = { group: g ? g.id : "", from: num(b.from, "big.from", 2, 1000), days: num(b.days, "big.days", 1, 90) }; } }
  const list = Array.isArray(s.times); if (list && !s.times.length) bad('preorder.times: the rounds, like ["11:00", "12:00"], or one number = minutes between pickup times');
  let deliver = null; if (s.delivery !== "-") { if (!s.delivery || typeof s.delivery !== "object") bad('preorder.delivery: { "th", "en", "fee", "from" }, or "-" for pickup only'); else deliver = { ...both(s.delivery, "delivery"), fee: num(s.delivery.fee, "delivery.fee", 0, 10000), from: num(s.delivery.from, "delivery.from", 1, 1000) }; }
  const pid = BK.ids(s.pay || [], "pay"), pay = (s.pay || []).map((x, i) => ({ id: pid[i], ...both(x, `pay ${i + 1}`), before: num(x.before, `pay ${i + 1} before (percent to transfer first)`, 0, 100) }));
  if (!pay.length) bad('preorder.pay: at least one: { "th", "en", "before" }. before = percent to transfer before the day, 0 = all on the day');
  const closed = {}; (s.closed || []).forEach((x, i) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "")) bad(`preorder.closed ${i + 1}: date like "2027-04-13"`); closed[x.date] = both(x, `closed ${i + 1}`); });
  const fid = BK.ids(s.flavours || [], "flavour");
  if (s.phone !== "-" && !/^[+\d][\d\s-]{7,}$/.test(s.phone || "")) bad('preorder.phone: the number customers may call, or "-"');
  if (s.script && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/.test(s.script)) bad('preorder.script: the Web app URL from Apps Script (it ends in /exec), or "" while it is not set up yet');
  if (s.turnstile !== "-" && !/^0x[\w-]{10,}$/.test(s.turnstile || "")) bad('preorder.turnstile: the Cloudflare Turnstile site key, or "-"');
  if (!/^(yes|no)$/i.test(String(s.foreignPhones ?? ""))) bad('preorder.foreignPhones: "yes" or "no"');
  const busy = num(s.busyDay, "busyDay", 1, 1000);
  return {
    type: t, name: { th: c.shop, en: c.shop2 || c.shop }, lineId: /^@[\w.-]+$/.test(c.line || "") ? c.line : "", phone: s.phone === "-" ? "" : s.phone || "", lang: "th",
    hours: [week[6], ...week.slice(0, 6)].map((h) => h && `${hhmm(h[0])}-${hhmm(h[1])}`), step: list ? 30 : num(s.times, "times", 5, 240), lastPickup: num(s.lastPickup, "lastPickup", 0, 600), rounds: list ? s.times.map((x) => clock(x, "times")) : [], closed,
    daysAhead: num(s.days, "days", 1, 90), count: s.count, cutoff, big, groups, menu, flavours: (s.flavours || []).map((x, i) => ({ id: fid[i], ...both(x, `flavours ${i + 1}`) })), deliver, pay, payHow: pay.some((p) => p.before) ? both(s.payHow, "payHow") : { th: "", en: "" },
    holdHours: num(s.hold, "hold", 1, 72), cancelBefore: num(s.cancelBefore, "cancelBefore (hours)", 0, 720) * 60, keepDays: num(s.keepDays, "keepDays", 1, 3650), foreignPhones: yes(s.foreignPhones), summaryHour: num(s.summaryHour, "summaryHour", 0, 23),
    limits: { alerts10min: lunch(c.demo) ? 15 : 10, alertsDay: Math.min(60, Math.max(10, busy * 3)), orders10min: 40, ordersDay: Math.max(100, busy * 6), openPerPhone: lunch(c.demo) ? 3 : 2, waiting: Math.min(40, Math.max(20, busy)) }, theme,
  };
}
const file = (shop) => `// The pre-order settings of ${shop.name.en}, made by client-kit from client.json. Change client.json and build again.\n// It is public (the order page loads it): no phone lists, tokens or codes in here.\nconst SHOP = ${JSON.stringify(shop, null, 2)};\n`;

/* Colours and fonts of the finished page */
function theme(html) {
  const root = (html.match(/:root\s*{[\s\S]*?}/) || [""])[0], v = Object.fromEntries([...root.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]])), ink = O.darkOf(html);
  const end = (e) => v[Object.keys(v).find((k) => k.endsWith(e) && !k.startsWith("line-"))], get = (re) => (html.match(re) || [])[1];
  const body = get(/\bbody\s*{[^}]*?font-family:\s*"([^"]+)"/) || "Noto Sans Thai", head = get(/\bh1\b[^{}]*{[^}]*?font-family:\s*"([^"]+)"/) || body;
  return { ink, page: v.wall || "#F5F3EF", accent: end("-ink") || ink, soft: BK.mix(end("-soft") || "#EDE7DD", "#FFFFFF", .55), font: `"${body}", sans-serif`, title: `"${head}", "${body}", sans-serif`,
    fonts: (get(/<link[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/) || "").replace(/&amp;/g, "&") };
}

const usable = (demo) => TYPES.has(R.type(demo)) && R.plan(demo) === "brand";

/* Everything that is wrong, before anything is written. Gives back the settings file's text. */
function plan(c, week, html, bad) {
  if (!usable(c.demo)) { bad("preorder: the pre-order system is for bakery-brand and lunch-brand"); return null; }
  if (!fs.existsSync(path.join(dir(), "build.js"))) { bad("preorder: preorder-system/ is not here"); return null; }
  let n = 0; const source = file(settings(c, week, theme(html), (m) => { n++; bad(m); }));
  if (!n) require(path.resolve(dir(), "build.js")).readShop(source, "settings.js").problems.forEach((p) => bad(`preorder: ${p}`));
  return source;
}
function write(clientDir, source, c) {
  const f = path.join(clientDir, "preorder-settings.js"), page = path.join(clientDir, "site", "order", "index.html"); fs.writeFileSync(f, source);
  require(path.resolve(dir(), "build.js")).build(f, clientDir, { url: c.preorder.script, turnstile: c.preorder.turnstile === "-" ? "" : c.preorder.turnstile });
  // Before the script is connected the client sees the order page as a preview: only their own shop, and a way back to their own site
  if (!c.preorder.script) fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(/^\s*\$\('home'\)\.href = `[^`]*-advanced\/`;\n/m, "").replace('<nav id="demo-shops"', '<nav id="demo-shops" hidden'));
}

/* "Order on Fri 14:00: from Mon": what the notice, the cut-off and the closed days really mean, so the client can say yes or no */
function examples(shop, logic) {
  const { S, firstDay, daysBetween, dayText, toMin } = new Function(`${shop}\n${logic}\nreturn { S: SHOP, firstDay, daysBetween, dayText, toMin };`)();
  const cut = S.cutoff ? toMin(S.cutoff) : 0, kinds = [...new Set(S.menu.map((m) => m.days))].sort((a, b) => a - b);
  // A week far away from any closed date: Friday 4, Saturday 5, Sunday 6 and Monday 7 January 2030
  const at = [["2030-01-07", cut ? cut - 60 : 600], ...(cut ? [["2030-01-07", cut + 60]] : []), ["2030-01-04", cut ? cut - 60 : 600], ...(cut ? [["2030-01-04", cut + 60]] : []), ["2030-01-05", 600], ...(cut ? [["2030-01-06", cut + 60]] : [])];
  const say = (days) => at.map(([date, min]) => { const now = { date, min }, d = firstDay(S, { days }, now, []); return `${dayText(date, "en").slice(0, 3)} ${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")} → ${dayText(d, "en").slice(0, 3)}${daysBetween(date, d) >= 7 ? " a week later" : ""}`; }).join("; ");
  const out = kinds.map((k) => `first day for ${S.menu.filter((m) => m.days === k).map((m) => m.th).slice(0, 4).join(", ")}${S.menu.filter((m) => m.days === k).length > 4 ? " and more" : ""}. Right? Order ${say(k)}`);
  if (S.big && !kinds.includes(S.big.days)) out.push(`first day for ${S.big.from} or more. Right? Order ${say(S.big.days)}`);
  return { S, out };
}

/* ---------- check ---------- */
const SKIP = "#order-now, .order-own, .pre-bar";                  // written by this file, so not on the worksheet
const STANDARD = ["order/index.html", "order/logic.js"];          // the same for every shop: not searched for demo words
function check(clientDir, c, stop, ask) {
  if (!c.preorder) return;
  const read = (f) => { try { return fs.readFileSync(path.join(clientDir, f), "utf8"); } catch { return null; } };
  const page = read("site/order/index.html"), shop = read("site/order/shop.js"), gs = read("system/Code.gs"), logic = read("site/order/logic.js");
  if (!page || !shop || !gs || !logic) return stop.push("the order page or system/Code.gs is missing. Build again");
  if (!gs.startsWith(shop)) stop.push("the order page and system/Code.gs have different settings: prices or free days would differ. Build again");
  if (!gs.includes(logic)) stop.push("the order page and system/Code.gs have different rules. Build again");
  if (!/const SCRIPT_URL = "https:/.test(page)) stop.push("the order page is in demo mode: orders do not reach the shop. Set up system/ (preorder-system/SETUP.md) and put the Web app URL in preorder.script");
  else if (!/const TURNSTILE_SITE_KEY = "0x/.test(page)) stop.push("the \"are you a person\" check is off. A real shop needs it: without it a program can fill the days with fake orders. preorder-system/SETUP.md, step 11, then preorder.turnstile");
  const { S, out } = examples(shop, logic); ask.push(...out);
  ask.push(`how much in one day. Did the client say so? ${S.groups.map((g) => `${g.th}: ${g.perDay || "no limit"} a day, ${g.perOrder} in one order${g.extra ? ", only with a main item" : ""}`).join("; ")}${S.menu.filter((m) => m.perDay).map((m) => `; ${m.th}: ${m.perDay} a day`).join("")}`);
  ask.push(`money. Did the client say so? ${S.pay.map((p) => `"${p.th}": ${p.before}% before the day`).join("; ")}; delivery ${S.deliver ? `"${S.deliver.th}", ${S.deliver.fee} baht, from ${S.deliver.from} pieces` : "none, pickup only"}; customers can cancel until ${S.cancelBefore / 60} hours before${S.cutoff ? `, never after ${S.cutoff} the day before` : ""}`);
  ask.push(`times customers can pick: ${S.rounds.length ? S.rounds.join(", ") : `every ${S.step} min, the last one ${S.lastPickup} min before closing`}; up to ${S.daysAhead} days ahead. Did the client say so?`);
  const cake = S.menu.filter((m) => m.ask); ask.push(cake.length ? `asked for each piece: ${cake.map((m) => `${m.th} (${m.ask.join(", ")})`).join("; ")}` : "no item asks for a flavour, a text or a design. Right?");
  if (!S.lineId) ask.push('customers get no LINE answer: that needs the shop\'s "@" id in line');
  ask.push("prices, limits and days of the order page are in system/Code.gs too: after a change, paste it into Apps Script again and deploy a new version");
  if (c.menuSheet) ask.push("the menu's Google Sheet does not change the order page. Tell the client, or leave menuSheet empty");
  ask.push("orders by phone or chat must be held in LINE (กัน 25/12 ...), or the page sells those places again. Does the client know?");
  ask.push(UNTESTED);
}
/* Rules that should be in the client's own messages */
function numbers(c) {
  const s = c.preorder; if (!s) return [];
  const out = [["notice", s.notice], ["cutoff", s.cutoff], ["days", s.days], ["big.from", s.big && s.big.from], ["big.days", s.big && s.big.days], ["delivery.fee", s.delivery && s.delivery.fee], ["busyDay", s.busyDay]];
  (s.limits || []).forEach((x) => out.push([`limits ${x.th} perDay`, x.perDay], [`limits ${x.th} perOrder`, x.perOrder])); (s.pay || []).forEach((x) => out.push([`pay "${x.th}" percent`, x.before]));
  rowsOf(c).forEach((m) => out.push([`days of ${m.th || m.en}`, m.days], [`perDay of ${m.th || m.en}`, m.perDay]));
  return out.filter(([, v]) => v && v !== "-").map(([what, v]) => [String(v), `preorder ${what}`]);
}

module.exports = { TYPES, SKIP, UNTESTED, STANDARD, usable, empty, prepare, CSS, settings, plan, write, check, numbers };
