/* Advanced for a café: the order page (site/order/) and the shop's order script (system/), made from client.json.
   Source: order-system/ in this repo. Pickup only. See README.md, "Advanced". */
const fs = require("fs"), path = require("path");
const R = require("./read.js");

const TYPES = new Set(["cafe", "rivercafe"]);
const dir = () => process.env.KIT_ORDER || path.join(R.REPO, "order-system");
const empty = () => ({ script: "", turnstile: "-", prep: "", slot: 15, days: "", lastPickup: "", startAlert: 15, busyDay: "", keepDays: 90 });
const RULES = {   // field: [lowest, highest, what it is]
  prep: [1, 180, "minutes the shop needs to make an order"], slot: [5, 60, "minutes between pickup times"], days: [0, 60, "days ahead a customer can order"],
  lastPickup: [0, 300, "minutes before closing of the last pickup"], startAlert: [0, 120, "minutes before pickup of the second alert, 0 = none"],
  busyDay: [1, 1000, "orders on a busy day"], keepDays: [1, 3650, "days until customer names and phones are removed"],
};

/* Replaces text that must be there once (or more, with /g), so a changed order-system stops the build instead of leaking the demo */
function swap(src, pairs, file) {
  for (const [from, to] of pairs) {
    if (typeof from === "string" ? !src.includes(from) : src.search(from) < 0) throw new Error(`order-system/${file} changed, update order.js: ${String(from).slice(0, 60)}`);
    src = src.replace(from, () => to);
  }
  return src;
}
/* One "const NAME = ...;" line: the new value, and without its old comment, which may name the demo's number */
const setting = (name, value) => code(name, JSON.stringify(value));
const code = (name, js) => [new RegExp(`(?<=^[ \\t]*const ${name} = )[^;]+;(?:[ \\t]*//[^\\n]*)?`, "m"), js + ";"];

const items = (c) => {
  const used = new Set();
  return (c.menu || []).filter((m) => !/^(no|ไม่|หมด)$/i.test(String(m.available || "yes").trim()) && m.order !== "no").map((m, i) => {
    let id = String(m.en || "").toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^\d+/, "") || `item${i + 1}`;
    if (id in {} || used.has(id)) id += i + 1;
    used.add(id);
    return { id, name: m.th || m.en, en: m.en || m.th, price: +m.price, group: [m.group, m.group2].filter(Boolean).join(" / ") };
  });
};

function problems(c, bad) {
  const o = c.order;
  if (!TYPES.has(R.type(c.demo)) || !/^(starter|brand)$/.test(R.plan(c.demo))) return bad(/^(bakery|lunch)$/.test(R.type(c.demo)) ? 'order: that page is for cafés. A bakery or lunch box shop uses preorder: "new bakery-brand <folder> th preorder"' : `order: the ready order page is for cafés (start from cafe-brand). ${R.type(c.demo)} orders and bookings need a script that does not exist yet, see README, "Advanced"`);
  for (const [k, [lo, hi, what]] of Object.entries(RULES)) if (!/^\d+$/.test(String(o[k] ?? "")) || o[k] < lo || o[k] > hi) bad(`order.${k}: ${what}, a number from ${lo} to ${hi} (got "${o[k] ?? ""}")`);
  if (/^\d+$/.test(String(o.slot)) && 60 % o.slot) bad("order.slot: 5, 10, 15, 20, 30 or 60");
  if (o.script && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/.test(o.script)) bad('order.script: the Web app URL from Apps Script (it ends in /exec), or "" while it is not set up yet');
  if (o.turnstile !== "-" && !/^0x[\w-]{10,}$/.test(o.turnstile || "")) bad('order.turnstile: the Cloudflare Turnstile site key, or "-"');
  if (!fs.existsSync(path.join(dir(), "Code.gs")) || !/const SHOP_HOURS = /.test(fs.readFileSync(path.join(dir(), "Code.gs"), "utf8"))) bad("order: order-system/ here is the old version, without the limits on fake orders. Merge PR 52 first");
  if (!items(c).length) bad("order: nothing on the menu can be ordered");
}

/* Hours for the script: Sunday first, opening rounded up to a pickup time, last pickup before closing */
const pickupHours = (week, o) => [week[6], ...week.slice(0, 6)].map((h) => {
  if (!h) return null;
  const from = Math.ceil(Math.round(h[0] * 60) / o.slot) * o.slot, to = Math.round(h[1] * 60) - o.lastPickup;
  return to > from ? [from / 60, to / 60] : null;
});

/* The buttons on the shop's page that lead to order/ */
function link($, { twin, lang, other }) {
  const words = { th: "สั่งล่วงหน้า", en: "Order" }, sub = { th: "สั่งล่วงหน้า รับที่ร้าน", en: "Order ahead, pick up at the shop" };
  const a = (cls, w) => `<a class="${cls}" href="order/"${twin ? ` data-${other}="${w[other]}"` : ""}>${w[lang]}</a>`;
  $(".hero-text").first().append(`\n      ${a("order-go", sub)}`);
  const dock = $(".dock").first(); dock.prepend(a("order-dock", words));
  dock.attr("style", `grid-template-columns: repeat(${dock.children().length}, auto)`);
}
const CSS = (dark) => `
    .order-go { display: inline-flex; align-items: center; justify-content: center; min-height: 52px; margin-top: 16px; padding: 8px 24px; border-radius: 10px; background: ${dark}; color: #fff; font-weight: 600; text-decoration: none; }
    .order-go:active { transform: scale(0.97); }
    .dock a { padding-inline: 8px; white-space: nowrap; }
    .dock a.order-dock { background: #fff; border-color: #fff; color: ${dark}; }
    @media (max-width: 420px) { .order-go { display: flex; } }
  `;

const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
/* The sign's colour: the first one in the page's list that white text can be read on */
const darkOf = (html) => { const all = [...(html.match(/:root\s*{[\s\S]*?}/) || [""])[0].matchAll(/--(?!ink|muted)[\w-]+:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]); return all.find((h) => 1.05 / (lum(h) + .05) >= 7) || "#222222"; };

function write(clientDir, out, html, c, week) {
  const o = Object.fromEntries(Object.entries(c.order).map(([k, v]) => [k, k in RULES ? +v : v])), menu = items(c), hours = JSON.stringify(pickupHours(week, o)), dark = darkOf(html);
  const read = (f) => fs.readFileSync(path.join(dir(), f), "utf8"), q = (s) => JSON.stringify(s), t = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const font = (re) => (html.match(re) || [])[1], body = font(/\bbody\s*{[^}]*?font-family:\s*"([^"]+)"/) || "Anuphan", head = font(/\bh1\b[^{}]*{[^}]*?font-family:\s*"([^"]+)"/) || body;
  const fonts = (html.match(/<link[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/) || [])[1];

  // the page
  const list = "[\n" + menu.map((m) => `      { id: ${q(m.id)}, name: ${q(t(m.name))}, en: ${q(t(m.en))}, price: ${m.price}, group: ${q(t(m.group))} },`).join("\n") + "\n    ]";
  let page = swap(read("index.html"), [
    [/<title>[^<]*<\/title>/, `<title>สั่งล่วงหน้า | ${t(c.shop)}</title>`],
    [/(?<=<meta name="description" content=")[^"]*/, "สั่งล่วงหน้า มาถึงรับได้เลย ร้านได้รับออเดอร์ทันที"],
    [/(?<=<meta property="og:title" content=")[^"]*/, `สั่งล่วงหน้า ${t(c.shop).replace(/"/g, "&quot;")}`],
    [/(?<=<meta property="og:image" content=")[^"]*/, `${c.url}img/share.jpg`],
    [/<div class="name">[^<]*<\/div>/, `<a class="back" href="/">‹ หน้าร้าน<span class="en">Back</span></a>\n    <div class="name">${t(c.shop)}</div>`],
    ["Choose drinks", "Choose items"], ["{ oliang: 2, ... }", "how many of each"], ["08x-xxx-xxxx", "0812345678"], ["แก้ว / cups", "ชิ้น / items"],
    ["--brand: #24392D", `--brand: ${dark}`],
    ["header .name {", "header { position: relative; } .back { position: absolute; left: 8px; top: 8px; min-height: 44px; padding: 8px; color: #fff; text-decoration: none; text-align: left; font-size: .9rem; line-height: 1.3; }\n    .item-group { padding: 20px 0 4px; font-weight: 700; color: var(--brand); } .item-group:first-child { padding-top: 0; }\n    header .name {"],
    [/menu"\)\.innerHTML = MENU\.map\(m => `/, 'menu").innerHTML = MENU.map((m, i) => `${m.group && m.group !== (MENU[i - 1] || {}).group ? `<h3 class="item-group">${m.group}</h3>` : ""}'],
    setting("SCRIPT_URL", o.script), setting("TURNSTILE_SITE_KEY", o.turnstile === "-" ? "" : o.turnstile), code("SHOP_HOURS", hours), setting("PREP", o.prep), setting("SLOT", o.slot), setting("DAYS_AHEAD", o.days), code("MENU", list),
  ], "index.html");
  if (o.keepDays !== 90) page = swap(page, [["หลัง 90 วัน", `หลัง ${o.keepDays} วัน`], ["after 90 days", `after ${o.keepDays} days`]], "index.html");
  if (fonts) page = page.replace(/<link href="https:\/\/fonts[^>]*>/, `<link href="${fonts}" rel="stylesheet">`).replace(/"Anuphan"/g, `"${body}"`).replace(/"Pridi"/g, `"${head}"`);
  fs.mkdirSync(path.join(out, "order"), { recursive: true });
  fs.writeFileSync(path.join(out, "order", "index.html"), page);
  fs.copyFileSync(path.join(dir(), "richmenu.png"), path.join(out, "order", "richmenu.png"));

  // the script for the shop's own Google Sheet: never inside site/
  const gs = swap(read("Code.gs"), [
    code("MENU", "{\n" + menu.map((m) => `  ${m.id}: { th: ${q(m.name)}, en: ${q(m.en)}, price: ${m.price} },`).join("\n") + "\n}"),
    setting("SHOP_NAME", c.shop), code("SHOP_HOURS", hours), setting("PREP_MIN", o.prep), setting("DAYS_AHEAD", o.days), setting("SLOT_MIN", o.slot), setting("BRAND_COLOR", dark),
    setting("LEAD_MIN", o.startAlert), setting("ALERT_MAX_DAY", Math.min(60, Math.max(10, o.busyDay * 3))), setting("KEEP_DAYS", o.keepDays), setting("RICH_MENU_IMAGE_URL", `${c.url}order/richmenu.png`),
    [/No drinks selected/, "Nothing selected"], ["${cups} แก้ว", "${cups} ชิ้น"],
  ], "Code.gs");
  new Function(gs); fs.mkdirSync(path.join(clientDir, "system"), { recursive: true });
  fs.writeFileSync(path.join(clientDir, "system", "Code.gs"), gs);
  fs.copyFileSync(path.join(dir(), "Board.gs"), path.join(clientDir, "system", "Board.gs"));
}

/* For the check: what a wrong or half-finished order page looks like */
function check(clientDir, c, stop, ask) {
  const file = path.join(clientDir, "site", "order", "index.html"), gsFile = path.join(clientDir, "system", "Code.gs");
  if (!c.order) { if (R.plan(c.demo) === "advanced") stop.push("the order or booking form of an Advanced demo sends nothing: no order would reach the shop. See README, \"Advanced\""); return; }
  if (!fs.existsSync(file) || !fs.existsSync(gsFile)) return stop.push("the order page or system/Code.gs is missing. Build again");
  const page = fs.readFileSync(file, "utf8"), gs = fs.readFileSync(gsFile, "utf8");
  const val = (src, name) => (src.match(new RegExp(`^\\s*const ${name} = ([\\s\\S]*?);`, "m")) || [])[1];
  const list = (src, name) => { try { return new Function(`return ${val(src, name)}`)(); } catch { return null; } };
  const a = list(page, "MENU") || [], b = list(gs, "MENU") || {};
  if (a.length !== Object.keys(b).length || a.some((m) => !b[m.id] || b[m.id].price !== m.price)) stop.push("the order page and system/Code.gs have different menus or prices");
  for (const [x, y] of [["SHOP_HOURS", "SHOP_HOURS"], ["PREP", "PREP_MIN"], ["SLOT", "SLOT_MIN"], ["DAYS_AHEAD", "DAYS_AHEAD"]]) if (JSON.stringify(list(page, x)) !== JSON.stringify(list(gs, y))) stop.push(`the order page and system/Code.gs disagree about ${y}`);
  if (!list(page, "SCRIPT_URL")) stop.push("the order page is in demo mode: orders do not reach the shop. Set up system/ (order-system/SETUP.md) and put the Web app URL in order.script");
  if (!page.includes(`หลัง ${val(gs, "KEEP_DAYS")} วัน`)) stop.push("the order page promises another number of days than KEEP_DAYS in system/Code.gs");
  ask.push(`order page rules: ready in ${val(gs, "PREP_MIN")} min, up to ${val(gs, "DAYS_AHEAD")} days ahead, pickup hours Sunday first ${val(gs, "SHOP_HOURS")}. Did the client say so?`);
  ask.push("prices of the order page are in system/Code.gs: after any price change, paste it into Apps Script again and deploy a new version");
  if (c.menuSheet) ask.push("the menu's Google Sheet does not change the order page's prices. Tell the client, or leave menuSheet empty");
}

module.exports = { TYPES, empty, problems, link, CSS, darkOf, write, check, items, pickupHours };
