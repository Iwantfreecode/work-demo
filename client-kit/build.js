/* Worksheet and build. See README.md. */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const R = require("./read.js"), S = require("./services.js"), P = require("./page/price-list.js"), O = require("./order.js"), BK = require("./book.js"), PO = require("./preorder.js");
const { squash, UI, THAI } = R;

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_TH = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"];
const DAY_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FULL_MENU = new Set(["cafe", "bakery", "lunch"]);          // Brand demos whose sheet menu this kit rewrites
/* Lines that follow the shop's own opening hours instead of the demo's closed days */
const CODE_READY = { "const weekend = (d) => d.getUTCDay() === 0 || d.getUTCDay() === 6;": "const weekend = (d) => !HOURS[d.getUTCDay()];" };
const SHUT = ['T("เสาร์–อาทิตย์ร้านปิด เลือกวันจันทร์–ศุกร์", "Closed Saturday and Sunday. Pick Monday to Friday")', 'T("วันนั้นร้านปิด เลือกวันอื่น", "We are closed that day. Pick another day")'];
const esc = (s) => String(s).replace(/&(?!amp;|lt;|gt;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* Client words are plain text. Only these tags are let through: <span class="nb">, <span lang="..">, <br>, <strong>. */
const safe = (s) => esc(s).replace(/&lt;(\/?(?:strong|span)|br|span class="nb"|span lang="\w+")&gt;/g, "<$1>");

const hexVars = (html) => [...(html.match(/:root\s*{[\s\S]*?}/) || [""])[0].matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]);
const KEEP_VARS = /^(paper|line-green|line-ink)$/;
const fontNames = (html) => [...new Set([...html.matchAll(/family=([^:&"]+)/g)].map((m) => m[1].replace(/\+/g, " ")))];
const links = ($, re) => $("a").filter((_, a) => re.test($(a).attr("href") || ""));

/* ---------- new: an empty worksheet for this demo ---------- */
function worksheet(demo, lang, booking, preorder) {
  const html = R.demoHtml(demo), $ = R.load(html), own = S.is(demo), single = !$("[data-en], [data-th]").length;
  setLang($, demo, lang);
  R.strip($);
  if (booking) BK.prepare($);
  if (preorder) PO.prepare($);
  const brand = R.plan(demo) !== "starter", hasGrid = $(".board-grid .item").length > 0;
  const seen = new Set(), texts = [];
  for (const u of R.units($, { menu: !hasGrid, skip: own ? S.OWN + BK.SKIP : PO.SKIP })) {
    if (/\bprice\b|hours-row/.test(u.where)) continue;
    const key = squash(u.th || "") + "|" + squash(u.en || "");
    if (seen.has(key)) continue; seen.add(key);
    const ui = [u.th, u.en].filter(Boolean).every((t) => UI.has(squash(t)) && (!single || THAI.test(t) === ($("html").attr("lang") !== "en")));
    const note = own && S.DEMO_NOTE.test(u[u.main] + " " + (u[u.other] || ""));
    texts.push({ where: u.where, demo: u[u.main], ...(u[u.other] ? { demo2: u[u.other] } : {}), ...(note ? { [u.main]: "-" } : ui ? { [u.main]: "=" } : { [u.main]: "", ...(u[u.other] ? { [u.other]: "" } : {}) }) });
  }
  const photos = {};
  $("img[src^='img/']").not(".tours img").each((_, i) => {
    const f = path.basename($(i).attr("src"));
    photos[f] = { shows: $(i).attr("alt") || "", use: "", alt: "", ...(brand ? { alt2: "" } : {}) };
  });
  const dir = R.demoDir(demo);
  const js = jsSources($, dir, demo), extra = own ? S.fields(demo, $) : {};
  if (booking) { delete extra.booking; extra.system = BK.empty(demo); }
  if (preorder) extra.preorder = PO.empty(demo);
  return {
    demo, ...(lang ? { lang } : {}), url: "", shop: "", ...(brand ? { shop2: "" } : {}),
    head: { title: "", ...(brand ? { title2: "" } : {}), description: "", shareTitle: "", shareText: "" },
    line: "", lineman: links($, /lineman/).length ? "" : "-", grab: links($, /grab\.com/).length ? "" : "-",
    map: $("iframe[src*='maps.google']").length ? "" : "-",
    hours: Object.fromEntries(DAYS.map((d) => [d, ""])),
    ...(brand ? {
      logo: "",
      colours: Object.fromEntries(hexVars(html).map(([k, v]) => [`--${k}`, { demo: v, use: KEEP_VARS.test(k) ? "=" : "" }])),
      fonts: Object.fromEntries(fontNames(html).map((f) => [f, "="])),
      menuSheet: "",
    } : {}),
    ...extra,
    ...(hasGrid ? { menu: [] } : {}),
    photos, sharePhoto: "",
    remove: [],
    texts,
    ...(js.lines.length ? { code: js.lines.map((l) => ({ demo: l, use: CODE_READY[l] || (l.includes("วันนั้นร้านปิด") ? "=" : l.includes(SHUT[0]) ? l.replace(...SHUT) : "") })) } : {}),
  };
}

/* The page's main language, when the shop wants the other one first */
function setLang($, demo, lang) {
  if (!lang || lang === ($("html").attr("lang") === "en" ? "en" : "th")) return;
  if (!/^(th|en)$/.test(lang)) throw new Error(`language: th or en (got "${lang}")`);
  if (!S.is(demo)) throw new Error(`${demo}: the main language can only be changed for salon, massage, nails, riverside café and tours`);
  S.toLang($, lang);
}

/* The demo's scripts, with the menu part swapped for the kit's own before the lines are listed */
function jsSources($, dir, demo) {
  if (S.is(demo)) return { inline: [], files: [], lines: [] };          // these pages get the kit's own scripts
  const inline = $("script:not([src])").toArray().map((el) => ({ el, src: swapMenu($(el).html(), demo) }));
  // the pre-order page took the place of the LINE form: its script goes too, so its rules are not on the worksheet
  if ($("#order-now").length) inline.forEach((s) => { if (/\$\("compose"\)/.test(s.src)) s.src = dropCompose(s.src, (m) => { throw new Error(m); }); });
  const files = R.jsFiles(dir).filter((f) => f !== "hours.js").map((f) => ({ f, src: fs.readFileSync(path.join(dir, f), "utf8") }));
  const all = [...inline, ...files];
  return { inline, files, lines: [...new Set(all.flatMap((s) => R.codeLines(s.src.split("/* The menu comes from the shop's spreadsheet")[0])))] };
}
function swapMenu(src, demo) {
  // the bakery form counts days ahead but does not know the shop's closed days
  const ahead = "d.setUTCDate(d.getUTCDate() + LEAD_DAYS);", fine = "const ok = item && f.value && f.value >= f.min;";
  if (demo === "bakery-brand") {
    if (!src.includes(ahead) || !src.includes(fine)) throw new Error("bakery-brand: the order form changed, update swapMenu in build.js");
    src = src.replace(ahead, ahead + " while (!HOURS[d.getUTCDay()]) d.setUTCDate(d.getUTCDate() + 1);")
      .replace(fine, `const shut = f.value && !HOURS[new Date(f.value + "T00:00:00Z").getUTCDay()];\n      if (shut) $("f-date-hint").textContent = T("วันนั้นร้านปิด เลือกวันอื่น", "We are closed that day. Pick another day");\n      ${fine.replace(";", " && !shut;")}`);
  }
  if (!FULL_MENU.has(R.type(demo)) || !/function renderMenu\(rows\)/.test(src)) return src;
  const a = src.indexOf("    function renderMenu(rows)"), f = src.indexOf("fetch(MENU_SOURCE", a), end = src.indexOf("\n", src.indexOf(".catch(", f));
  if (a < 0 || f < 0 || end < 0) throw new Error(`${demo}: the menu script changed, update swapMenu in build.js`);
  return src.slice(0, a) + fs.readFileSync(path.join(__dirname, "menu-client.js"), "utf8").trimEnd() + src.slice(end);
}

/* ---------- hours ---------- */
const time = (t) => { const m = t.trim().match(/^(\d{1,2})[:.](\d{2})$/); return m && m[1] <= 24 && m[2] < 60 ? +m[1] + m[2] / 60 : NaN; };
function readHours(hours, bad) {
  return DAYS.map((d) => {
    const v = String(hours[d] || "").trim();
    if (/^(closed|ปิด)$/i.test(v)) return null;
    const p = v.split(/\s*[-–]\s*/).map(time);
    if (p.length !== 2 || p.some(isNaN)) { bad(`hours.${d}: write "08:30-17:00" or "closed" (got "${v}"). A midday break needs a hand edit`); return null; }
    if (p[1] <= p[0]) { bad(`hours.${d}: closes before it opens. Past midnight needs a hand edit in hours.js`); return null; }
    return p.map((x) => Math.round(x * 60) / 60);
  });
}
const hhmm = (h) => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
const span = (h, en) => h ? `${hhmm(h[0])}–${hhmm(h[1])}` : en ? "Closed" : "ปิด";
function hourGroups(week) {
  const g = [];
  week.forEach((h, i) => { const s = span(h), l = g[g.length - 1]; if (l && l.s === s) l.to = i; else g.push({ s, h, from: i, to: i }); });
  return g;
}
const days = (g, N) => g.from === g.to ? N[g.from] : g.from === 0 && g.to === 6 ? (N === DAY_EN ? "Every day" : "ทุกวัน") : `${N[g.from]}–${N[g.to]}`;

/* ---------- links ---------- */
function lineLinks(c, bad) {
  const w = String(c.whatsapp || "-").replace(/[\s+()-]/g, "").replace(/^0(?=[689]\d{8}$)/, "66");
  let wa;
  if (c.whatsapp === "") bad('whatsapp: the shop\'s number, like "+66 81 234 5678", or "-"');
  else if (w && !/^[1-9]\d{8,14}$/.test(w)) bad(`whatsapp: "${c.whatsapp}" is not a phone number`);
  else if (w) wa = `https://wa.me/${w}`;
  if (c.line === "-" && wa) return { add: wa, wa };
  return { ...oneLine(c.line, bad), line: true, wa };
}
function oneLine(line, bad) {
  const l = String(line).trim();
  if (/^@[\w.-]+$/.test(l)) return { add: `https://line.me/R/ti/p/${encodeURIComponent(l)}`, msg: `https://line.me/R/oaMessage/${encodeURIComponent(l)}/?` };
  if (/^https:\/\/(lin\.ee|line\.me|page\.line\.me)\/\S+$/.test(l)) return { add: l };
  bad(`line: give the LINE OA id with its @ ("@shop") or a link from lin.ee / line.me (got "${l}")`);
  return { add: "#" };
}

/* ---------- colours: every place a demo colour is written, not only :root ---------- */
function recolour(text, map) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(" ");
  const pairs = map.flatMap(([a, b]) => [[a, b], ["%23" + a.slice(1), "%23" + b.slice(1)], [`rgb(${rgb(a)}`, `rgb(${rgb(b)}`]]);
  pairs.forEach(([a], i) => { text = text.replace(new RegExp(a.replace(/[(]/g, "\\("), "gi"), `\u0001${i}\u0001`); });
  return text.replace(/\u0001(\d+)\u0001/g, (_, i) => pairs[i][1]);
}

/* ---------- build ---------- */
async function build(clientDir, { force = false } = {}) {
  const sharp = require("sharp");
  const c = JSON.parse(fs.readFileSync(path.join(clientDir, "client.json"), "utf8"));
  const site = path.join(clientDir, "site"), lock = path.join(clientDir, ".built.json");
  const todo = [], notes = [], bad = (m) => todo.push(m);
  if (fs.existsSync(site) && !force) {
    const was = fs.existsSync(lock) ? JSON.parse(fs.readFileSync(lock, "utf8")) : {};
    const edited = listFiles(site).filter((f) => was[f] !== hash(path.join(site, f)));
    if (edited.length) return { todo: [`site/ was edited by hand since the last build (${edited.join(", ")}). Building again would lose that. Use --force if you want that.`], notes };
  }
  const demo = c.demo, brand = R.plan(demo) !== "starter", dir = R.demoDir(demo);
  let html = R.demoHtml(demo);
  const $ = R.load(html), own = S.is(demo);
  setLang($, demo, c.lang);
  const lang = $("html").attr("lang") === "en" ? "en" : "th", other = lang === "th" ? "en" : "th";
  R.strip($);
  if (c.system && BK.TYPES.has(R.type(demo)) && brand) BK.prepare($);
  if (c.preorder && PO.usable(demo)) PO.prepare($);
  const js = jsSources($, dir, demo);

  // whole sections first, so their texts need no answer
  (c.remove || []).forEach((sel) => { if (!$(sel).length) bad(`remove: "${sel}" is not on this page`); $(sel).remove(); });
  R.deadLinks($);

  // LINE, or WhatsApp for a shop without LINE
  const L = lineLinks(c, bad), noLine = (t) => t.replace(/LINE(?! MAN)|ไลน์/g, "WhatsApp");

  // texts
  const T = new Map((c.texts || []).map((t) => [squash(t.demo) + "|" + squash(t.demo2 || ""), t]));
  const hasGrid = $(".board-grid .item").length > 0;
  for (const u of R.units($, { menu: !hasGrid, skip: own ? S.OWN + BK.SKIP : PO.SKIP })) {
    if (/\bprice\b|hours-row/.test(u.where)) continue;
    const t = T.get(squash(u[u.main]) + "|" + squash(u[u.other] || ""));
    if (!t) { bad(`texts: the demo has a text that is not on the worksheet: "${squash(u[u.main]).slice(0, 60)}"`); continue; }
    const a = t[u.main];
    if (a === "=") { if (!L.line) u.set(noLine(u[u.main]), u[u.other] != null ? noLine(u[u.other]) : null); continue; }
    if (a === "-") { u.remove(); continue; }
    if (!a) { bad(`texts: "${squash(t.demo).slice(0, 60)}" (${t.where}) has no answer yet`); continue; }
    if (u[u.other] != null && !t[u.other]) { bad(`texts: "${squash(t.demo).slice(0, 60)}" needs its "${u.other}" text too`); continue; }
    u.set(safe(a), t[u.other] != null ? safe(t[u.other]) : null);
  }
  $("figure.review").each((_, e) => { if (!squash($(e).find("blockquote").text())) $(e).remove(); });
  $("figure, li, details, .quotes, .reviews, .promo > div").each((_, e) => { if (!$(e).find("img, iframe").length && !squash($(e).text())) $(e).remove(); });

  // links
  if (!L.line && $("#f-wa").length) { $("#f-line").remove(); if ($('a[href^="https://wa.me"]').length) links($, /line-demo/).remove(); }
  if (!L.wa) $('#f-wa, a[href^="https://wa.me"]').remove(); else $('a[href^="https://wa.me"]').attr("href", L.wa);
  links($, /line-demo/).attr("href", L.add);
  $("#f-line").attr("href", L.add); $("#f-wa").attr("href", L.wa);
  for (const [k, re, host] of [["lineman", /lineman/, /^https:\/\/([\w-]+\.)*(line\.me|wongnai\.com|lmwn\.com)\//], ["grab", /grab\.com/, /^https:\/\/([\w-]+\.)*(grab\.com|grab\.onelink\.me)\//]]) {
    const a = links($, re); if (!a.length) continue;
    if (c[k] === "-") a.remove();
    else if (c[k] === "=" ) notes.push(`${k}: the button opens the app's front page, not this shop`);
    else if (!host.test(c[k] || "")) bad(`${k}: give the shop's own https:// link, or "-" to take the button out`);
    else a.attr("href", c[k]);
  }
  const frame = $("iframe[src*='maps.google']"), maps = links($, /google\.com\/maps/);
  if (frame.length || maps.length) {
    if (c.map === "-") { $(".map").remove(); frame.remove(); maps.remove(); }
    else if (!c.map) bad(`map: give "lat,lng" from the shop's Google Maps pin, or "-" for no map`);
    else {
      const m = String(c.map).trim(), ok = m.match(/^(-?\d{1,2}\.\d{4,}),\s*(-?\d{2,3}\.\d{4,})$/);
      if (!ok && (/^https?:/.test(m) || /^[\d.,\s-]+$/.test(m) || m.length < 6)) bad(`map: "${m}" is not "lat,lng" with 4 or more decimals. No numbers? Write the shop's name and address as Google Maps shows it`);
      else {
        const q = ok ? `${ok[1]},${ok[2]}` : encodeURIComponent(m);
        if (!ok) notes.push(`map: searches Google Maps for "${m}". Open the button once and see that it is the right shop`);
        frame.attr("src", `https://maps.google.com/maps?q=${q}&z=17&hl=${lang}&output=embed`).attr("title", `${lang === "th" ? "แผนที่ " : "Map to "}${c.shop}`);
        maps.attr("href", `https://www.google.com/maps/search/?api=1&query=${q}`);
      }
    }
  }
  $(".dock").each((_, d) => { const n = $(d).children().length; if (n !== 3) $(d).attr("style", `grid-template-columns: repeat(${n}, 1fr)`); });

  // hours
  const week = readHours(c.hours || {}, bad); if (!week.some(Boolean)) bad("hours: closed every day");
  const groups = hourGroups(week);
  const twin = $(`[data-${other}]`).length > 0;
  $("#hours").html(groups.map((g) => `<div class="hours-row"><span>${days(g, lang === "th" ? DAY_TH : DAY_EN)}</span><span>${span(g.h, lang === "en")}</span></div>`).join("\n            "));
  $("[data-now]").text(groups.filter((g) => g.h).map((g) => `${days(g, lang === "th" ? DAY_TH : DAY_EN)} ${span(g.h)}`).join(" "));

  // lists and rules of the service pages
  const SHOP = own ? S.apply($, c, { demo, lang, twin, bad, notes, week }) : null;

  // the order page of an Advanced café
  if (c.order) { O.problems(c, bad); O.link($, { twin, lang, other }); }

  // menu
  const menu = c.menu || [], csvName = fs.readdirSync(dir).find((f) => f.endsWith(".csv"));
  if (!menu.length && hasGrid) bad("menu: empty");
  menu.forEach((m, i) => {
    if (!m.th && !m.en) bad(`menu row ${i + 1}: no name`);
    if (brand && m.th && !m.en && twin) bad(`menu row ${i + 1} "${m.th}": no English name`);
    if (!/^\d+$/.test(String(m.price))) bad(`menu row ${i + 1} "${m.th || m.en}": price must be one whole number (got "${m.price}"). Hot 45 / iced 55 = two rows`);
  });
  const shape = { ...S.listShape($, html, { first: lang, twin, type: R.type(demo), plan: R.plan(demo) }) };
  if (!own) Object.assign(shape, { words: { best: ["ขายดี", "Best seller"], out: ["หมด", "Sold out"] }, ...(R.plan(demo) === "brand" ? { shape: "flat" } : {}) });
  if (hasGrid) {
    const flat = (m) => String(m.price) === "" || !/^\d+$/.test(String(m.price)) ? { ...m, price: 0 } : m;
    menu.forEach((m, i) => String(m.tag || "").toLowerCase().split(/[\s,]+/).filter(Boolean).forEach((t) => { if (!P.TAG_WORDS[t] || t === "out") bad(`menu row ${i + 1}: tag "${t}" is not one of ${Object.keys(P.TAG_WORDS).filter((x) => x !== "out").join(", ")}`); }));
    $(".board-grid").first().html(P.listHtml(menu.map(flat).map(S.item), shape));
  }
  const sheet = c.menuSheet || "";
  let source = csvName;
  if (sheet) {
    const m = sheet.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})/);
    if (!m) bad("menuSheet: paste the Google Sheet's normal share link");
    else source = `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv&headers=1`;
  } else if (csvName) notes.push("menuSheet is empty: the menu is read from the file on the site, so the shop cannot edit it yet");

  // photos
  const out = path.join(clientDir, "site.tmp"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, "img"), { recursive: true });
  const pic = async (from, to, box) => {
    const im = sharp(from).rotate(), meta = await im.metadata();                       // rotate() applies the phone's rotation; metadata (GPS) is dropped on save
    const long = Math.max(meta.width, meta.height);
    if (long < 1000 && !box) notes.push(`photo ${path.basename(from)} is small (${meta.width}x${meta.height}). Ask for the original if it looks soft`);
    return (box ? im.resize(box[0], box[1], { fit: "cover", position: "attention" }) : im.resize(1600, 1600, { fit: "inside", withoutEnlargement: true })).flatten({ background: "#ffffff" }).jpeg({ quality: 78, mozjpeg: true }).toFile(to);
  };
  const findPhoto = (f) => { const p = path.resolve(clientDir, "photos", f); return p.startsWith(path.resolve(clientDir, "photos") + path.sep) && fs.existsSync(p) ? p : null; };
  let first = null, shot = 0;
  if (own && $(".tours").length && (c.tours || []).length) await S.tourCards($, c, SHOP, { lang, twin, bad, find: findPhoto, pic: (from, name) => { first = first || from; return pic(from, path.join(out, "img", name)); } }).catch((e) => bad(`tours: ${e.message}`));
  for (const img of $("img[src^='img/']").not(".tours img").toArray()) {
    const f = path.basename($(img).attr("src")), p = (c.photos || {})[f];
    if (!p || !p.use) { bad(`photos: "${f}" (${(p && p.shows) || ""}) has no photo yet. Use a file name from photos/, or "-" to take the spot out`); continue; }
    if (p.use === "-") { if ($(img).closest(".hero-photo").length) bad(`photos: the big top photo (${f}) cannot be "-"`); const fig = $(img).closest("figure"); (fig.length ? fig : $(img)).remove(); continue; }
    if (p.use === "=") { fs.copyFileSync(path.join(dir, "img", f), path.join(out, "img", f)); notes.push(`photo ${f} is still the demo's stock photo. Only keep it if the client agreed`); first = first || path.join(dir, "img", f); continue; }
    const from = findPhoto(p.use);
    if (!from) { bad(`photos: ${p.use} is not in photos/`); continue; }
    if (!p.alt || (twin && !p.alt2)) { bad(`photos: "${f}" needs a short description (alt${twin ? " and alt2" : ""})`); continue; }
    try {
      const name = path.parse(f).name === "hero" ? "hero.jpg" : `photo-${++shot}.jpg`, r = await pic(from, path.join(out, "img", name));
      $(img).attr({ src: `img/${name}`, alt: p.alt, width: String(r.width), height: String(r.height) }).removeAttr("style");
      if (twin) $(img).attr(`data-${other}-alt`, p.alt2);
      first = first || from;
    } catch (e) { bad(`photos: ${p.use} cannot be read (${e.message.split("\n")[0]}). iPhone HEIC: ask for JPG`); }
  }
  $(".snaps").each((_, s) => { const n = $(s).children().length; if (!n) $(s).remove(); else if (n < 4) $(s).attr("style", `grid-template-columns: repeat(${n === 1 ? 1 : n}, 1fr)`); });
  $(".story").each((_, s) => { if (!$(s).find("img").length) $(s).attr("style", "grid-template-columns: 1fr"); });
  const share = c.sharePhoto ? findPhoto(c.sharePhoto) : first;
  if (c.sharePhoto && !share) bad(`sharePhoto: ${c.sharePhoto} is not in photos/`);
  if (share) await pic(share, path.join(out, "img", "share.jpg"), [1200, 630]).catch(() => {});

  // head
  const h = c.head || {}, url = String(c.url || "");
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/$/.test(url)) bad(`url: the site's final address, like "https://shop.pages.dev/" (with the / at the end)`);
  if (/github\.io/.test(url)) bad("url: paid client sites go on Cloudflare Pages, not GitHub Pages");
  if (!c.shop) bad("shop: empty");
  for (const k of ["title", "description", "shareTitle", "shareText"]) if (!h[k]) bad(`head.${k}: empty`);
  $("title").text(h.title || "");
  $('meta[name="description"]').attr("content", h.description || "");
  const og = { site_name: c.shop, title: h.shareTitle, description: h.shareText, image: `${url}img/share.jpg`, "image:alt": c.shop, url };
  for (const [k, v] of Object.entries(og)) $(`meta[property="og:${k}"]`).attr("content", v || "");
  $("head").append(`  <link rel="canonical" href="${url}">\n`);

  if (own && brand) {
    if (!h.title2) bad("head.title2: the title in the other language is empty");
    Object.assign(SHOP, { title: { [lang]: h.title, [other]: h.title2 || h.title }, line: L.msg || "", whatsapp: L.wa ? `${L.wa}?text=` : "", sheet: sheet ? source : "", csv: csvName, list: shape });
    if ($("#compose").length && L.line && !L.msg) bad(`line: the message form needs the shop's LINE OA id ("@shop"). A lin.ee link cannot carry a ready-made text`);
  }

  // logo
  const favicon = $('link[rel="icon"]');
  if (brand && !c.logo) bad(`logo: a file in photos/, or "-" if the shop has none (its name is used)`);
  if (brand && c.logo) {
    const logo = c.logo === "-" ? null : findPhoto(c.logo);
    if (c.logo !== "-" && !logo) bad(`logo: ${c.logo} is not in photos/`);
    $('use[href="#mark"]').each((_, u) => {
      const svg = $(u).closest("svg");
      if (logo) svg.replaceWith(`<img src="img/logo.png" alt="" width="96" height="96" style="width:48px;height:48px;object-fit:contain;background:none;flex:none;margin-inline:${svg.closest("footer").length ? "auto" : "0"}">`); else svg.remove();
    });
    const sprite = $("symbol#mark").closest("svg"); $("symbol#mark").remove(); if (!sprite.find("symbol").length) sprite.remove();
    if (logo) {
      await sharp(logo).rotate().resize(192, 192, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(path.join(out, "img", "logo.png")).catch((e) => bad(`logo: ${e.message}`));
      favicon.attr("href", "img/logo.png");
    } else {
      const col = Object.values(c.colours || {}).map((x) => x.use)[1] || "#333333";
      const letter = [...squash(c.shop2 || c.shop)].find((x) => /[A-Za-z\u0E01-\u0E2E]/.test(x)) || "•";
      favicon.attr("href", "data:image/svg+xml," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><circle cx='24' cy='24' r='24' fill='${/^#/.test(col) ? col : "#333333"}'/><text x='24' y='33' font-size='26' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='white'>${letter.toUpperCase()}</text></svg>`));
    }
  }

  // scripts
  const code = new Map((c.code || []).map((l) => [l.demo, l.use]));
  js.lines.forEach((l) => { if (!code.has(l)) bad(`code: new line in the demo: ${l.slice(0, 80)}`); else if (!code.get(l)) bad(`code: check this line and give "use" ("=" keeps it): ${l.slice(0, 80)}`); });
  const fixJs = (src) => {
    for (const [a, b] of code) if (b && b !== "=" && b !== a) src = src.split(a).join(b);
    if (/line-demo\/\?text=/.test(src)) {
      if (L.msg) src = src.replace(/\.\.\/line-demo\/\?text=/g, L.msg);
      else if ($("#compose").length) bad(`line: the message form needs the shop's LINE OA id ("@shop"). A lin.ee link cannot carry a ready-made text. Or remove "#order"`);
    }
    src = src.replace(/^.*const LINE_ID = .*\n/m, "").replace(/(["'`])\.\.\/line-demo\/\1/g, `"${L.add}"`);
    src = src.replace(/(const TITLE = \{ (?:th|en): document\.title, (?:en|th): )"[^"]*"/, (_, a) => a + JSON.stringify(h.title2 || h.title || ""));
    if (/const TITLE =/.test(src) && !h.title2) bad("head.title2: the title in the other language is empty");
    if (source) src = src.replace(/(const (?:MENU|SERVICES|TOURS)_SOURCE = )"[^"]*"/, (_, a) => a + JSON.stringify(source));
    return src.replace(/\/\*[\s\S]*?\*\//g, (m) => /demo|real job|client/i.test(m) ? "" : m).replace(/\s+\/\/ [^\n]*(demo|real job|client)[^\n]*/gi, "");
  };
  js.inline.forEach(({ el, src }) => $(el).text("\n" + fixJs(src) + "\n"));
  if (!$("#compose").length && js.inline.some((s) => /\$\("compose"\)/.test(s.src))) $("script:not([src])").each((_, s) => $(s).text(dropCompose($(s).html(), bad)));

  // styles: comments and demo-only rules out, colours and fonts in
  $("style").each((_, s) => $(s).text(cleanCss($(s).html()) + EXTRA_CSS + (menu.some((m) => m.group) && !shape.plainGroup ? GROUP_CSS : "").replace(/$/, own ? OWN_CSS : "")));
  if (own && !twin && lang === "th") $("style").each((_, s) => $(s).text($(s).html().replace(/content: " THB"/g, 'content: " ฿"')));
  html = $.html();
  let tokens = null;
  if (brand) {
    const map = Object.entries(c.colours || {}).filter(([, v]) => v.use !== "=").map(([k, v]) => { if (!/^#[0-9A-Fa-f]{6}$/.test(v.use || "")) bad(`colours.${k}: give a #RRGGBB, or "=" to keep ${v.demo}`); return [v.demo, v.use || v.demo]; });
    html = recolour(html, map);
    for (const [a, b] of Object.entries(c.fonts || {})) if (b && b !== "=") html = html.split(`"${a}"`).join(`"${b}"`).split(`family=${a.replace(/ /g, "+")}`).join(`family=${b.replace(/ /g, "+")}`);
    if (Object.values(c.fonts || {}).every((f) => f === "=")) notes.push("fonts are the demo's own. Fine if the shop has none");
  }
  const booking = c.system ? BK.plan(c, week, html, bad) : null;
  if (booking) html = html.replace("</style>", () => BK.CSS(O.darkOf(html)) + "</style>");
  const pre = c.preorder ? PO.plan(c, week, html, bad) : null;
  if (pre) html = html.replace("</style>", () => PO.CSS(O.darkOf(html)) + "</style>");
  if (c.order) html = html.replace("</style>", () => O.CSS(O.darkOf(html)) + "</style>");
  if (fs.existsSync(path.join(dir, "tokens.css"))) tokens = cleanCss(fs.readFileSync(path.join(dir, "tokens.css"), "utf8"));

  if (todo.length) { fs.rmSync(out, { recursive: true, force: true }); return { todo, notes }; }

  fs.writeFileSync(path.join(out, "index.html"), html.replace(/\n(\s*\n){2,}/g, "\n\n"));
  if (tokens) fs.writeFileSync(path.join(out, "tokens.css"), tokens);
  if (c.order) O.write(clientDir, out, html, c, week);
  js.files.forEach(({ f, src }) => fs.writeFileSync(path.join(out, f), fixJs(src)));
  if (csvName) fs.writeFileSync(path.join(out, csvName), own ? S.csv(c, demo) : csv(menu, csvName, dir));
  const hoursJs = path.join(dir, "hours.js");
  if (own) for (const [f, body] of Object.entries(S.scripts(demo, SHOP, c, week))) fs.writeFileSync(path.join(out, f), body);
  else if (fs.existsSync(hoursJs)) {
    const sunFirst = [week[6], ...week.slice(0, 6)];
    let s = fs.readFileSync(hoursJs, "utf8");
    s = s.replace(/^const HOURS = .*$/m, `const HOURS = ${JSON.stringify(sunFirst)};`)
      .replace(/^const pad = .*$/m, 'const pad = (h) => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };');
    if (!s.includes("Math.round(h * 60)")) throw new Error(`${demo}: hours.js changed, update build.js`);
    fs.writeFileSync(path.join(out, "hours.js"), s);
  }
  // Cloudflare Pages: a real "not found" page (without one, every wrong address shows the home page) and basic headers
  fs.writeFileSync(path.join(out, "404.html"), `<!DOCTYPE html>\n<html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(c.shop)}</title></head>\n<body style="font-family:sans-serif;text-align:center;padding:20vh 16px"><h1 style="font-size:1.5rem">${lang === "th" ? "ไม่พบหน้านี้" : "Page not found"}</h1><p><a href="/">${lang === "th" ? "กลับไปหน้าแรก" : "Back to"} ${esc(c.shop)}</a></p></body></html>\n`);
  fs.writeFileSync(path.join(out, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n");
  fs.rmSync(site, { recursive: true, force: true }); fs.renameSync(out, site);
  if (booking) BK.write(clientDir, booking, c);
  if (pre) PO.write(clientDir, pre, c);
  fs.writeFileSync(lock, JSON.stringify(Object.fromEntries(listFiles(site).map((f) => [f, hash(path.join(site, f))])), null, 1));
  return { todo, notes, site };
}

const EXTRA_CSS = "\n    main { padding-bottom: 48px; }\n    .sign-sub { opacity: 1; }\n    .now .is-open { color: var(--line-ink); }\n  ";      // the demo's plan box used to hold this space
const OWN_CSS = "\n    .item .price { white-space: nowrap; }\n    .item .name { min-width: 0; }\n    @media (max-width: 759px) { .board-grid > div + div > h3:first-child { margin-top: 24px; } }\n  ";
const GROUP_CSS = `
    .board h2 + .board-grid { margin-top: 16px; }
    .board .group { font-size: 1.2rem; font-weight: 600; padding: 28px 0 4px; }
    .board-grid > div:first-child > .group:first-child { padding-top: 0; }
    @media (min-width: 760px) { .board-grid > div > .group:first-child { padding-top: 0; } }
  `;

function csv(menu, name, dir) {
  const q = (s) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const line = (r) => r.map((x) => q(String(x ?? ""))).join(",");
  const full = FULL_MENU.has(R.type(path.basename(dir)));
  const head = full ? ["group_th", "group_en", "name_th", "name_en", "price", "tag", "available"] : R.parseCSV(fs.readFileSync(path.join(dir, name), "utf8"))[0];
  const get = { group_th: (m) => m.group, group_en: (m) => m.group2, name_th: (m) => m.th, name_en: (m) => m.en, available: (m) => m.available || "yes" };
  return [head, ...menu.map((m) => head.map((h) => get[h] ? get[h](m) : m[h]))].map(line).join("\n") + "\n";
}

/* The order form was taken out: its script would stop on the missing fields */
function dropCompose(src, bad) {
  const a = src.search(/\n\s*(const CUTOFF|let LEAD_DAYS|const \$ = )/), b = src.indexOf('document.querySelectorAll(".lang button").forEach((b) => b.addEventListener', a);
  if (a < 0 || b < 0) { bad('remove: the order form\'s script needs a hand edit after taking out "#order"'); return src; }
  return (src.slice(0, a) + "\n    " + src.slice(b)).replace(/^\s*(build(Options|Message)|setMinDate)\(\);\n/gm, "");
}

function cleanCss(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const dead = /^(\.demo-strip|\.package|\.picker|\.compare|\.pkg-links|\.price-tag|\.sheet-note|\.credits?|footer \.credit|\.board \.sheet-note|\.compose \.demo-note|\.reviews \.sample)/;
  return css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, body) => {
    const parts = sel.split(/,(?![^(]*\))/), keep = parts.filter((s) => !dead.test(s.trim()));
    if (keep.length === parts.length) return all;
    return keep.length ? `${sel.match(/^\s*/)[0]}${keep.map((s) => s.trim()).join(", ")} {${body}}` : "";
  }).replace(/\n(\s*\n)+/g, "\n");
}

const hash = (f) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex");
const listFiles = (dir, base = "") => fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? listFiles(dir, path.join(base, e.name)) : [path.join(base, e.name)]).sort();

module.exports = { worksheet, build, listFiles, hash, recolour, cleanCss, readHours, hourGroups };
