/* Salon, massage, nails, riverside café and tours: the parts of these pages that are lists or rules, not texts.
   The demo's own scripts are replaced by the ones in page/, which read everything from the SHOP block written here. */
const fs = require("fs"), path = require("path");
const R = require("./read.js"), P = require("./page/price-list.js");
const { squash } = R;

const TYPES = new Set(["salon", "massage", "nails", "rivercafe", "tours"]);
const is = (demo) => TYPES.has(R.type(demo)) && /^(starter|brand)$/.test(R.plan(demo));
const page = (f) => fs.readFileSync(path.join(__dirname, "page", f), "utf8").replace(/^if \(typeof module.*\n/m, "");
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"], DAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* Filled from their own fields, so their texts are not on the worksheet */
const OWN = "#f-item, #f-who, #f-art, #f-off, #f-people, .seats, #f-tour, #f-area, .tours, .pickup .pickup-row:not(.head), #sunset-line, #f-sun-hint";
/* Notes that only make sense in a demo. The worksheet fills in "-" for them. */
const DEMO_NOTE = /ร้านจริงใส่|A real (shop|site)|for this demo|changes this line itself/i;

/* Makes the other language the main one: the page then opens in it, and Google reads it first */
function toLang($, lang) {
  const was = $("html").attr("lang") === "en" ? "en" : "th";
  if (!lang || lang === was) return;
  const flip = (suffix, get, set) => $(`[data-${lang}${suffix}]`).each((_, e) => { const now = get($(e)); set($(e), $(e).attr(`data-${lang}${suffix}`)); $(e).removeAttr(`data-${lang}${suffix}`).attr(`data-${was}${suffix}`, now); });
  flip("", (e) => e.html(), (e, v) => e.html(v));
  for (const [s, a] of [["-alt", "alt"], ["-label", "aria-label"], ["-ph", "placeholder"]]) flip(s, (e) => e.attr(a), (e, v) => e.attr(a, v));
  $("html").attr("lang", lang);
  $(".lang button").each((_, b) => $(b).attr("aria-pressed", String($(b).attr("data-lang") === lang)));
  const loc = { th: "th_TH", en: "en_GB" };
  $('meta[property="og:locale"]').attr("content", loc[lang]); $('meta[property="og:locale:alternate"]').attr("content", loc[was]);
}

/* ---------- worksheet ---------- */
function fields(demo, $) {
  const t = R.type(demo), brand = R.plan(demo) === "brand", o = {};
  o.whatsapp = $('a[href^="https://wa.me"], #f-wa').length || $("html").attr("lang") === "en" ? "" : "-";
  if ($('a[href*="instagram.com"]').length) o.instagram = "";
  if (!brand) {
    if (t !== "tours" && t !== "rivercafe") o.lastBooking = "";
    if ($(".pickup").length) o.pickup = [];
    return o;
  }
  if (t === "tours") return { ...o, tours: [], areas: [], boat: "", days: 60 };
  o.booking = { notice: "", lastStart: "", step: 30, days: 60, ahead: 0, longMinutes: "-", longDays: "-" };
  if ($("#f-who").length) o.staff = [];
  if ($("#f-people").length) o.people = "";
  if ($("#f-art").length) o.designs = [];
  if ($("#f-off").length) o.removal = [];
  if ($(".seats").length) o.seats = [];
  if ($(".sunset").length) o.sunset = "";
  return o;
}

/* ---------- build: checks the lists and writes them into the page ---------- */
function apply($, c, { demo, lang, twin, bad, notes, week }) {
  const t = R.type(demo), brand = R.plan(demo) === "brand", other = lang === "th" ? "en" : "th";
  const esc = P.escText, both = (r, what) => { if (!r.th && !r.en) bad(`${what}: no name`); else if (twin && (!r.th || !r.en)) bad(`${what} "${r.th || r.en}": needs th and en`); return r; };
  const attrs = (th, en) => { const [a, b] = lang === "th" ? [th || en, en || th] : [en || th, th || en]; return { text: esc(a), attr: twin ? ` data-${other}="${esc(esc(b)).replace(/"/g, "&quot;")}"` : "" }; };
  const tag = (name, th, en, more = "") => { const x = attrs(th, en); return `<${name}${more}${x.attr}>${x.text}</${name}>`; };
  const whole = (v, what, min = 0) => { const n = Number(v); if (v === "" || v == null || !Number.isInteger(n) || n < min) bad(`${what}: give a whole number (got "${v ?? ""}")`); return n; };
  const drop = (id) => { const f = $(id).closest(".field, fieldset"); (f.length ? f : $(id)).remove(); };
  const clock = (s, what) => { const m = String(s || "").match(/^(\d{1,2})[:.](\d{2})$/); if (!m || +m[1] > 24 || +m[2] > 59) { bad(`${what}: write a time like "08:30" (got "${s ?? ""}")`); return 0; } return +m[1] * 60 + +m[2]; };
  const SHOP = { first: lang, title: null, line: "", whatsapp: "", sheet: "", csv: "" };

  const ig = $('a[href*="instagram.com"]');
  if (ig.length) { if (c.instagram === "-") ig.remove(); else if (!/^https:\/\/(www\.)?instagram\.com\/[\w.]+\/?$/.test(c.instagram || "")) bad('instagram: give the shop\'s own link, or "-"'); else ig.attr("href", c.instagram); }

  if (!brand) {
    if ($(".pickup").length) {
      if (!Array.isArray(c.pickup) || !c.pickup.length) bad('pickup: list the areas ({ "area", "time", "extra" }), or remove "#pickup"');
      $(".pickup .pickup-row:not(.head)").remove();
      (c.pickup || []).forEach((r, i) => { for (const k of ["area", "time", "extra"]) if (!r[k]) bad(`pickup row ${i + 1}: ${k} is empty`); $(".pickup").append(`<div class="pickup-row" role="row">${["area", "time", "extra"].map((k) => `<span role="cell">${esc(r[k])}</span>`).join("")}</div>\n`); });
    }
    return SHOP;
  }
  if (t === "tours") return tours();

  /* booking form */
  if (!$("#compose").length) { SHOP.booking = {}; return SHOP; }
  const b = c.booking || {}, long = b.longMinutes !== "-" && b.longMinutes !== "";
  if (b.lastStart === "" || b.lastStart == null) bad('booking.lastStart: "finish" (the service must end by closing time), or minutes before closing for the last start, such as 60');
  SHOP.booking = {
    ask: t === "rivercafe" ? { th: "ขอจองโต๊ะ", en: "Table request" } : { th: "ขอจองคิว", en: "Booking request" },
    notice: whole(b.notice, "booking.notice (minutes from now to the first start)"), step: whole(b.step, "booking.step", 5), days: whole(b.days, "booking.days", 1), ahead: whole(b.ahead, "booking.ahead"),
    finish: b.lastStart === "finish", before: b.lastStart === "finish" ? 0 : whole(b.lastStart, "booking.lastStart"),
    long: long ? { minutes: whole(b.longMinutes, "booking.longMinutes", 1), days: whole(b.longDays, "booking.longDays", 1) } : null,
  };
  if ($("#f-item").length && b.lastStart === "finish") (c.menu || []).forEach((m) => {
    if (!m.minutes) bad(`menu "${m.th || m.en}": minutes is empty. The form needs it to work out the last start`);
    else if (!week.some((h) => h && (h[1] - h[0]) * 60 >= m.minutes)) bad(`menu "${m.th || m.en}": longer than the shop is open`);
  });
  if ($("#f-who").length) {
    if (!(c.staff || []).length) { drop("#f-who"); notes.push("staff is empty: the form does not ask who should do it"); }
    else $("#f-who").html([{ th: "ใครก็ได้ที่ว่าง", en: "Anyone free" }, ...c.staff.map((s, i) => both(s, `staff ${i + 1}`))].map((s) => tag("option", s.th, s.en)).join(""));
  }
  for (const [id, key, none] of [["#f-art", "designs"], ["#f-off", "removal", { th: "ไม่มี", en: "Nothing", price: 0, minutes: 0 }]]) if ($(id).length) {
    const list = c[key] || []; if (!list.length) { drop(id); continue; }
    $(id).html([...(none ? [{ ...none, none: true }] : []), ...list].map((x, i) => {
      both(x, `${key} ${i}`); const p = whole(x.price, `${key} "${x.th || x.en}" price`), m = whole(x.minutes, `${key} "${x.th || x.en}" minutes`), plus = p ? ` (+${p})` : "";
      return tag("option", (x.th || x.en) + plus, (x.en || x.th) + plus, ` value="${p}" data-min="${m}"${x.none ? ' id="none"' : ""}`);
    }).join(""));
  }
  $(".two").not(":has(h2)").each((_, x) => { if (!$(x).children().length) $(x).remove(); });
  if ($("#f-people").length) {
    if (c.people === "-") drop("#f-people");
    else $("#f-people").html(Array.from({ length: whole(c.people, "people (the most in one message)", 1) || 0 }, (_, i) => `<option${i === (t === "rivercafe" ? 1 : 0) ? " selected" : ""}>${i + 1}</option>`).join(""));
  }
  if ($(".seats").length) {
    if (!(c.seats || []).length) drop(".seats");
    else $(".seats").html(c.seats.map((s, i) => `<label><input type="radio" name="seat" value="s${i + 1}"${i ? "" : " checked"}>${tag("span", both(s, `seats ${i + 1}`).th, s.en)}</label>`).join("\n"));
  }
  if ($(".sunset").length) {
    if (c.sunset === "-") { $(".sunset, #f-sun-hint, script[src='sun.js']").remove(); SHOP.noSun = true; }
    else if (c.sunset !== "=") bad('sunset: "=" to show today\'s sunset time, "-" if the view is not west over water or open sky');
    else if (!/^-?\d+\.\d+,\s*\d+\.\d+$/.test(String(c.map))) bad('sunset: needs map as "lat,lng" to work out the time');
    else { SHOP.sun = String(c.map).split(",").map(Number); $("#f-sun-hint, #sunset-line").empty(); }
  }
  return SHOP;

  function tours() {
    const list = c.tours || []; if (!list.length) bad("tours: empty");
    SHOP.boat = whole(c.boat, "boat (most guests on one boat)", 1); SHOP.days = whole(c.days, "days (how far ahead to book)", 1);
    SHOP.tours = list.map((x, i) => {
      const what = `tours ${i + 1}`; both(x, what);
      const [from, to] = String(x.time || "").split(/\s*[-–]\s*/), ask = x.askBy || {}, id = `t${i + 1}`;
      const runs = x.runs && x.runs !== "daily" ? x.runs.map((d) => { const n = DAYS.indexOf(d); if (n < 0) bad(`${what}: runs is a list like ["mon","fri"], or "daily"`); return n; }) : null;
      if (x.runs === "" || x.runs == null) bad(`${what}: runs is empty ("daily" or a list of days)`);
      clock(to, `${what} time`);
      return { id, th: x.th || x.en, en: x.en || x.th, adult: whole(x.adult, `${what} adult`, 1), child: x.child === "-" ? 0 : whole(x.child, `${what} child (or "-")`, 1), whole: x.whole === "-" ? 0 : whole(x.whole, `${what} whole (price for the whole boat, or "-")`, 1),
        start: clock(from, `${what} time`), askBy: { days: whole(ask.days, `${what} askBy.days (0 = same day)`), min: clock(ask.time, `${what} askBy.time`) }, runs, open: x.available !== "no" };
    });
    const areas = (c.areas || []).map((a, i) => ({ ...both(a, `areas ${i + 1}`), before: whole(a.before, `areas ${i + 1} before (minutes before the boat leaves)`), extra: whole(a.extra, `areas ${i + 1} extra (baht a person, 0 = free)`) }));
    SHOP.areas = areas.map(({ th, en, before, extra }) => ({ th, en, before, extra }));
    if (!$("#compose").length) { SHOP.areas = []; }
    else {
      $("#f-tour").html(SHOP.tours.map((x) => tag("option", x.th, x.en, ` value="${x.id}"`)).join(""));
      if (!areas.length) { drop("#f-area"); $("#f-hotel").closest(".field").remove(); notes.push("areas is empty: the form does not ask for a hotel"); }
      else $("#f-area").html(areas.map((a) => { const p = a.extra ? [` (+${a.extra}/คน)`, ` (+${a.extra} a person)`] : [" (ฟรี)", " (free)"]; return tag("option", a.th + p[0], a.en + p[1]); }).join(""));
      if (!SHOP.tours.some((x) => x.whole)) $("input[name=boat]").closest("fieldset").remove();
      if (SHOP.tours.every((x) => !x.child)) { drop("#f-kids"); }
    }
    const boats = SHOP.tours.filter((x) => x.whole).map((x) => x.whole);
    if (boats.length) $("[data-price=private]").text(P.money(Math.min(...boats))); else $(".private").remove();
    return SHOP;
  }

}

/* Tour cards. pic(file, name) makes the photo and gives its size */
async function tourCards($, c, SHOP, { lang, twin, bad, pic, find }) {
  const other = lang === "th" ? "en" : "th", esc = P.escText, q = (s) => esc(s).replace(/"/g, "&quot;");
  const tag = (name, th, en, more = "") => { const [a, b] = lang === "th" ? [th || en, en || th] : [en || th, th || en]; return `<${name}${more}${twin ? ` data-${other}="${q(esc(b))}"` : ""}>${esc(a)}</${name}>`; };
  const cards = [];
  for (const [i, x] of c.tours.entries()) {
    const s = SHOP.tours[i], from = find(x.photo || ""); let img = "";
    if (x.photo !== "-") {
      if (!from) bad(`tours ${i + 1}: photo "${x.photo || ""}" is not in photos/ (or "-" for none)`);
      else if (!x.alt || (twin && !x.alt2)) bad(`tours ${i + 1}: the photo needs alt and alt2`);
      else { const r = await pic(from, `tour-${i + 1}.jpg`); img = `<div class="pic"><img src="img/tour-${i + 1}.jpg" alt="${q(x.alt)}"${twin ? ` data-${other}-alt="${q(x.alt2)}"` : ""} loading="lazy" width="${r.width}" height="${r.height}"></div>`; }
    }
    const days = s.runs ? [s.runs.map((d) => DAY_TH[d]).join(", "), s.runs.map((d) => DAY_EN[d]).join(", ")] : ["ทุกวัน", "every day"], time = String(x.time).replace(/\s*[-–]\s*/, "–").replace(/\./g, ":");
    const mark = s.open ? [x.tag, x.tag2] : ["เต็ม", "Full"], first = lang === "th" ? mark[0] || mark[1] : mark[1] || mark[0];
    (x.plan || []).forEach((p, n) => { if (!/^\d{1,2}[:.]\d{2}$/.test(p.time || "") || !p.th && !p.en || twin && (!p.th || !p.en)) bad(`tours ${i + 1} plan ${n + 1}: needs time, th and en`); });
    cards.push(`<article class="tour${s.open ? "" : " out"}" id="${"t-" + s.id}">${img}
          <div class="body">
            <h3>${tag("span", s.th, s.en)} ${first ? tag("span", mark[0], mark[1], ` class="tag${s.open ? "" : " out"}" data-tag`) : '<span class="tag" data-tag hidden></span>'}</h3>
            ${tag("p", `${time} · ${days[0]}`, `${time} · ${days[1]}`, ' class="when"')}
            <div class="prices"><span><b data-price="adult">${P.money(s.adult)}</b> ${tag("span", s.child ? "ผู้ใหญ่" : "ต่อคน", s.child ? "adult" : "a person")}</span>${s.child ? `<span><b data-price="child">${P.money(s.child)}</b> ${tag("span", "เด็ก", "kid")}</span>` : ""}</div>
            ${(x.plan || []).length ? `<ol class="plan">${x.plan.map((p) => `<li><time>${esc(p.time)}</time>${tag("span", p.th, p.en)}</li>`).join("")}</ol>` : ""}
            ${$("#ask").length ? `<a class="book" href="#ask" data-tour="${s.id}"${twin ? ` data-${other}="${lang === "th" ? "Ask for this tour" : "ขอจองทัวร์นี้"}"` : ""}>${lang === "th" ? "ขอจองทัวร์นี้" : "Ask for this tour"}</a>` : ""}
          </div>
        </article>`);
  }
  $(".tours").html(cards.join("\n"));
}

/* How this demo draws its price list */
function listShape($, html, { first, twin, type, plan }) {
  const css = $("style").text() + html, thai = first === "th";
  return { first, twin, shape: "in", badges: /\.tags\s*\{/.test(css) ? "tags" : /\.veg\s*\{/.test(css) ? "veg" : "hot", plainGroup: /\.board h3\s*\{/.test(css),
    ...(type === "tours" ? { unit: thai ? "บาท" : "THB" } : {}), ...(type === "rivercafe" ? { words: { best: ["ขายดี", "Most ordered"], out: ["หมด", "Sold out"] } } : {}) };
}
const item = (m) => ({ group: m.group, group2: m.group2, th: m.th, en: m.en, minutes: +m.minutes || 0, price: P.cleanPrice(m.price), from: m.from === true || /^yes$/i.test(m.from || ""), note: m.note, note2: m.note2, kid: m.kid, per: m.per, per2: m.per2, tags: String(m.tag || "").toLowerCase().split(/[\s,]+/).filter(Boolean), out: m.available === "no" });

const line = (r) => r.map((x) => { const s = String(x ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",");
function csv(c, demo) {
  if (R.type(demo) === "tours") return [["id", "name_th", "name_en", "adult", "child", "whole_boat", "tag_th", "tag_en", "available"], ...c.tours.map((t, i) => [`t${i + 1}`, t.th, t.en, t.adult, t.child === "-" ? "" : t.child, t.whole === "-" ? "" : t.whole, t.tag, t.tag2, t.available || "yes"])].map(line).join("\n") + "\n";
  return [["group_th", "group_en", "name_th", "name_en", "minutes", "price", "from", "note_th", "note_en", "tag", "available"],
    ...c.menu.map((m) => [m.group, m.group2, m.th, m.en, m.minutes, m.price, item(m).from ? "yes" : "", m.note, m.note2, m.tag, m.available || "yes"])].map(line).join("\n") + "\n";
}

/* The finished scripts */
function scripts(demo, SHOP, c, week) {
  const out = {}, sunFirst = [week[6], ...week.slice(0, 6)], brand = R.plan(demo) === "brand", t = R.type(demo);
  const last = c.lastBooking > 0 ? +c.lastBooking : SHOP.booking && SHOP.booking.before && t !== "rivercafe" ? SHOP.booking.before : 0;
  out["hours.js"] = page("page-hours.js").replace("const HOURS = [];", `const HOURS = ${JSON.stringify(sunFirst)};`).replace(/const LAST = 0;/, `const LAST = ${last};`);
  if (t === "tours") out["hours.js"] = out["hours.js"].replace("open: (t) => `เปิดอยู่", "open: (t) => `เคาน์เตอร์จองเปิดอยู่").replace("open: (t) => `Open now", "open: (t) => `Booking desk open now").replace("`Opens today", "`Booking desk opens today").replace("`Closed now", "`Booking desk closed now").replace("`วันนี้เปิด", "`เคาน์เตอร์จองเปิด").replace("`ปิดแล้ว", "`เคาน์เตอร์จองปิดแล้ว");
  if (!brand) return out;
  const { sun, noSun, ...shop } = SHOP;
  out["brand.js"] = `/* What this page needs to know about the shop. The rest of the file reads it from here. */\nconst SHOP = ${JSON.stringify(shop, null, 2)};\n\n${page("price-list.js")}\n${page("page-lang.js")}\n${page(t === "tours" ? "page-tours.js" : "page-request.js")}`;
  if (sun) out["sun.js"] = fs.readFileSync(path.join(R.demoDir(demo), "sun.js"), "utf8").replace(/const LAT = .*$/m, `const LAT = ${sun[0]}, LON = ${sun[1]}, TZ = 7;`).replace(/Change LAT.*$/m, "LAT and LON are the shop's.");
  return out;
}

/* ---------- for the check ---------- */
const LISTS = ["staff", "seats", "designs", "removal", "areas", "tours", "pickup", "system"];
/* A finished script without the parts copied from page/, so only what is about the shop (and any hand edit) is checked */
const withoutPage = (src) => ["price-list.js", "page-lang.js", "page-request.js", "page-tours.js"].reduce((s, f) => s.split(page(f)).join(""), src);
/* Every word that came from client.json's own lists */
function words(c) {
  const out = [];
  (function walk(v) { if (typeof v === "string") out.push(v); else if (v && typeof v === "object") Object.values(v).forEach(walk); })(LISTS.map((k) => c[k]));
  for (const k of ["designs", "removal"]) (c[k] || []).forEach((x) => { if (+x.price) out.push(`${x.th} (+${x.price})`, `${x.en} (+${x.price})`); });
  (c.tours || []).forEach((t) => { const x = String(t.time).replace(/\s*[-–]\s*/, "–"); out.push(`${x} · every day`, `${x} · ทุกวัน`); });
  return out;
}
/* Prices and minutes from those lists: they are bare numbers on the page */
function numbers(c) {
  const out = [], add = (v, what) => { if (v !== "" && v != null && v !== "-" && Number(v)) out.push([String(v), what]); };
  (c.menu || []).forEach((m) => add(m.kid, `kids price of ${m.th || m.en}`));
  for (const k of ["designs", "removal"]) (c[k] || []).forEach((x) => add(x.price, `${k} ${x.th || x.en}`));
  (c.areas || []).forEach((x) => add(x.extra, `extra for ${x.th || x.en}`));
  (c.tours || []).forEach((x) => { for (const f of ["adult", "child", "whole"]) add(x[f], `${f} price of ${x.th || x.en}`); });
  return out;
}
/* The form's rules in one line each, because a wrong one takes bookings the shop cannot do */
function rules(c) {
  const b = c.booking, out = [];
  if (b && b.notice !== undefined && !(c.remove || []).some((r) => /book|table/.test(r))) out.push(`booking form rules. Did the client say so? First start ${b.notice} min from now; ${b.lastStart === "finish" ? "the service ends by closing time" : `last start ${b.lastStart} min before closing`}; a start every ${b.step} min; ${b.ahead || 0} days ahead at least${b.longMinutes !== "-" ? `, ${b.longDays} for ${b.longMinutes} min or more` : ""}; up to ${b.days} days ahead`);
  (c.tours || []).forEach((t) => out.push(`tour "${t.th || t.en}". Did the client say so? Runs ${Array.isArray(t.runs) ? t.runs.join(", ") : t.runs}; ask by ${t.askBy.time}, ${t.askBy.days} days before`));
  if (c.lastBooking > 0) out.push(`the "open now" line says the last booking is ${c.lastBooking} min before closing. Did the client say so?`);
  return out;
}

module.exports = { withoutPage, words, numbers, rules, is, OWN, DEMO_NOTE, toLang, fields, apply, tourCards, listShape, item, csv, scripts };
