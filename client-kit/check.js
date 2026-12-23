/* The leftover and launch check. Works on any built site, also one that was edited by hand.
   STOP = must be fixed. ASK = look at it, or ask the client. */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const R = require("./read.js"), S = require("./services.js"), O = require("./order.js"), BK = require("./book.js"), PO = require("./preorder.js");
const { squash, UI, THAI } = R;
const { listFiles } = require("./build.js");

const thaiDigits = (s) => s.replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d));
const plain = (s) => thaiDigits(squash(s)).replace(/[“”"'’‘]/g, "").toLowerCase();
const words = (n) => /^[\x00-\x7F]+$/.test(n) ? new RegExp(`(^|[^A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`) : new RegExp(n);
const nums = (s) => [...thaiDigits(s).replace(/(\d),(?=\d{3})/g, "$1").matchAll(/\d+(?:[.:]\d+)?/g)].map((m) => m[0].replace(".", ":").replace(/^0+(?=\d)/, "").replace(/:0+$/, ""));
const sha = (f) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex");

function check(clientDir) {
  const site = path.join(clientDir, "site"), stop = [], ask = [];
  const c = JSON.parse(fs.readFileSync(path.join(clientDir, "client.json"), "utf8"));
  const answersFile = path.join(clientDir, "answers.txt");
  const answers = fs.existsSync(answersFile) ? fs.readFileSync(answersFile, "utf8") : "";
  if (squash(answers).length < 40) stop.push("answers.txt is empty. Paste the client's own messages there: the check compares the site with them");
  if (!fs.existsSync(path.join(site, "index.html"))) return { stop: ["site/index.html is missing. Build first"], ask };
  const standard = c.preorder ? PO.STANDARD : BK.STANDARD;
  const said = plain(answers), facts = R.demoFacts(c.demo);
  const files = listFiles(site), read = (f) => fs.readFileSync(path.join(site, f), "utf8");
  const code = files.filter((f) => /\.(html|js|css|csv)$/.test(f) && !standard.includes(f)), raw = code.map((f) => [f, read(f)]);
  const $ = R.load(read("index.html"));

  // what the finished site says: page texts in both languages, attributes, script strings, spreadsheet cells
  const said2 = new Set(), say = (s) => { const t = squash(s || ""); if (t && R.hasWords(t) && !/^t\d+$/.test(t)) said2.add(t); };
  R.units($).forEach((u) => { say(u.th); say(u.en); });
  $("img").each((_, i) => ["alt", "data-en-alt", "data-th-alt"].forEach((k) => say(i.attribs[k])));
  say($("title").text()); $("meta[content]").each((_, m) => { if (!/^(width=|#|https?:)/.test(m.attribs.content)) say(m.attribs.content); });
  const js = R.inlineJs($) + "\n" + files.filter((f) => f.endsWith(".js") && !standard.includes(f) && !/^(hours|sun)\.js$/.test(f)).map((f) => S.withoutPage(read(f))).join("\n");
  const jsText = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s\/\/ .*$/gm, "");
  [...jsText.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].forEach((m) => { const s = m[1] ?? m[2]; if (THAI.test(s) || /[a-z] [a-z]/i.test(s)) say(s); });
  files.filter((f) => f.endsWith(".csv")).forEach((f) => R.parseCSV(read(f)).slice(1).forEach((r) => r.forEach(say)));
  const texts = [...said2], all = plain(texts.join("\n"));

  // 1. demo words, whole or in part, unless the client said them too
  // (the menu starts empty on every worksheet, so its rows are the client's even when a name is also in the demo)
  const menuOk = new Set((c.menu || []).flatMap((m) => [m.th, m.en, m.note, m.note2]).concat(S.words(c)).filter(Boolean).map(plain));
  const kept = new Set((c.texts || []).filter((t) => t.th === "=" || t.en === "=").flatMap((t) => [t.demo, t.demo2]).filter(Boolean).map(plain));
  // a short label ("Gel colour") that the answer repeats word for word is asked about, not refused
  const typed = new Set((c.texts || []).flatMap((t) => [t.th, t.en]).filter(Boolean).map(plain));
  facts.says.forEach((s) => { if (s.length <= 30 && typed.has(plain(s))) kept.add(plain(s)); });
  const left = new Set(), own = new Set(texts.map(plain));
  for (const s of facts.says) {
    const p = plain(s);
    if (UI.has(s) || /^(\d+ (hr|min|ชม\.|ชั่วโมง|นาที)\s?)+$/.test(s) || said.includes(p) || menuOk.has(p)) continue;
    if (!(p.length >= 12 ? all.includes(p) : own.has(p))) continue;
    if (kept.has(p)) ask.push(`kept from the demo on purpose: "${s.slice(0, 70)}". True for this shop?`);
    else left.add(s);
  }
  left.forEach((s) => stop.push(`demo text still there: "${s.slice(0, 80)}"`));
  for (const n of facts.names) for (const [f, body] of raw) {
    const t = f.endsWith(".css") ? "" : body.replace(/&amp;/g, "&");
    if (words(n).test(t) && !words(n.toLowerCase()).test(answers.toLowerCase())) stop.push(`demo name "${n}" is in ${f}: ...${squash(t.slice(Math.max(0, t.search(words(n)) - 25), t.search(words(n)) + n.length + 25))}...`);
  }
  // a demo sentence that was only partly rewritten
  const SIZE = 24, uiAll = plain([...UI].join("\n"));
  for (const s of facts.says) {
    const p = plain(s); if (left.has(s) || kept.has(p) || UI.has(s) || p.length < SIZE || all.includes(p)) continue;
    for (let i = 0; i + SIZE <= p.length; i += 4) { const bit = p.slice(i, i + SIZE); if (all.includes(bit) && !said.includes(bit) && !uiAll.includes(bit)) { ask.push(`part of a demo sentence: "${bit}"`); break; } }
  }

  // order and booking rules that are still the demo's: cut-off times, days ahead, closed days
  const now = new Set(R.codeLines(jsText));
  demoRules(c.demo).filter((l) => now.has(l)).forEach((l) => ask.push(`rule from the demo's order form. True for this shop? ${l.slice(0, 110)}`));

  ask.push(...S.rules(c));
  O.check(clientDir, c, stop, ask);
  BK.check(clientDir, c, stop, ask);
  PO.check(clientDir, c, stop, ask);

  // 2. demo links, places, photos, wording
  const BAD = [[/github\.io/, "a GitHub Pages address"], [/iwantfreecode/i, "Worapat's GitHub name"], [/line-demo/, "the sample LINE page"], [/@318qcicc|%40318qcicc/, "the test LINE account"], [/your-shop-id/, "a placeholder LINE id"],
    [/href="\.\.\//, "a link to another demo"], [/creativecommons\.org|wordpress\.org\/photos/, "demo photo credits"], [/lorem ipsum|TODO|FIXME|xxxx/i, "filler text"]];
  for (const [f, body] of raw) for (const [re, what] of BAD) if (re.test(body)) stop.push(`${what} is in ${f}`);
  for (const [f, body] of raw) facts.coords.forEach((q) => { if (body.includes(q)) stop.push(`the demo's map point ${q} is in ${f}`); });
  texts.forEach((t) => { if (/ตัวอย่าง|\b(sample|demo)\b/i.test(t) && !said.includes(plain(t))) stop.push(`says it is a sample: "${t.slice(0, 70)}"`); });
  const demoPics = new Map(facts.images.map((f) => [sha(path.join(R.demoDir(c.demo), "img", f)), f]));
  files.filter((f) => f.startsWith("img")).forEach((f) => { if (demoPics.has(sha(path.join(site, f)))) ((c.photos || {})[path.basename(f)]?.use === "=" ? ask : stop).push(`${f} is the demo's photo`); });
  for (const [k, v] of Object.entries(c.colours || {})) if (!/paper|line-/.test(k) && v.use !== "=" && v.use.toLowerCase() !== v.demo.toLowerCase() && raw.some(([, b]) => b.toLowerCase().includes(v.demo.toLowerCase()) ) && !Object.values(c.colours).some((o) => (o.use || "").toLowerCase() === v.demo.toLowerCase())) stop.push(`demo colour ${v.demo} (${k}) is still used`);

  // 3. facts the client never gave: every number on the page should be in their messages
  [...S.numbers(c), ...PO.numbers(c)].forEach(([n, what]) => { if (!nums(answers).includes(String(n)) && !nums(answers).includes(String(n).replace(/:00$/, ""))) ask.push(`"${n}" is not in the client's messages: ${what}`); });
  const known = new Set(nums(answers)); [...known].forEach((n) => { if (/^\d{4}$/.test(n)) { known.add(String(+n + 543)); known.add(String(+n - 543)); } });
  Object.values(c.hours || {}).forEach((h) => nums(h).forEach((n) => known.add(n)));
  const unknown = new Map();
  texts.filter((t) => !t.includes("${")).forEach((t) => nums(t).forEach((n) => { if (!known.has(n)) unknown.set(n, t); }));
  (c.menu || []).forEach((m) => nums(String(m.price)).forEach((n) => { if (!known.has(n)) unknown.set(n, `${m.th || m.en} ${m.price}`); }));
  unknown.forEach((t, n) => ask.push(`"${n.replace(":", ".")}" is not in the client's messages: "${t.slice(0, 70)}"`));

  // 4. launch basics
  const meta = (p) => $(`meta[property="${p}"], meta[name="${p}"]`).attr("content") || "";
  const url = meta("og:url");
  if (!/^https:\/\//.test(url)) stop.push("og:url is not a full https:// address");
  if (meta("og:image") !== `${url}img/share.jpg` || !files.includes(path.join("img", "share.jpg"))) stop.push("the picture for shared links is missing or on another address");
  if ($("link[rel=canonical]").attr("href") !== url) stop.push("canonical address and og:url differ");
  if (!$("title").text().trim() || !meta("description")) stop.push("title or description is empty");
  if ($('meta[name="robots"][content*="noindex"]').length) stop.push("the page tells Google not to list it (noindex)");
  if (!files.includes("404.html")) stop.push("404.html is missing: wrong addresses would show the home page");
  $("[src], link[href], a[href]").each((_, e) => {
    const v = e.attribs.src || e.attribs.href;
    if (/^(https?:|data:|mailto:|tel:)/.test(v)) { if (/^http:/.test(v)) stop.push(`not https: ${v}`); return; }
    if (v.startsWith("#")) { if (v === "#" || !$(`[id="${v.slice(1)}"]`).length) stop.push(`a link goes nowhere: "${squash($(e).text()) || v}"`); return; }
    if (!files.includes(path.normalize(v.split(/[?#]/)[0].replace(/\/$/, "/index.html")))) stop.push(`file not found: ${v}`);
  });
  if (!links($, /line\.me|lin\.ee|wa\.me/).length) stop.push("no LINE or WhatsApp button");
  links($, /^https:\/\/(lineman\.line\.me|food\.grab\.com\/th\/th)\/?$/).each((_, a) => ask.push(`"${squash($(a).text())}" opens the app's front page, not this shop`));
  files.forEach((f) => { const kb = fs.statSync(path.join(site, f)).size / 1024; if (kb > 450) ask.push(`${f} is ${Math.round(kb)} KB, slow on mobile data`); });
  files.filter((f) => f.startsWith("img") && !raw.some(([, b]) => b.includes(path.basename(f)))).forEach((f) => ask.push(`${f} is not used`));
  return { stop: [...new Set(stop)], ask: [...new Set(ask)] };
}
const links = ($, re) => $("a").filter((_, a) => re.test($(a).attr("href") || ""));

function demoRules(demo) {
  const $ = R.load(R.demoHtml(demo)), dir = R.demoDir(demo);
  const src = [R.inlineJs($), ...R.jsFiles(dir).filter((f) => f !== "hours.js").map((f) => fs.readFileSync(path.join(dir, f), "utf8"))];
  return src.flatMap((x) => R.codeLines(x)).filter((l) => /^(const|let) [A-Z_]+ = |LEAD_DAYS = |getUTCDay|ปิด|ล่วงหน้า|\bahead\b|\d+:\d\d|\d+ (วัน|กล่อง|คน|นาที)/.test(l));
}

/* After it is online: are the files there the ones that were checked? */
async function live(clientDir, url) {
  const site = path.join(clientDir, "site"), stop = [], base = url.endsWith("/") ? url : url + "/";
  const get = (p) => fetch(base + p, { cache: "no-store" });
  for (const f of listFiles(site).filter((f) => f !== "_headers" && f !== "404.html")) {
    const p = f.split(path.sep).join("/").replace(/(^|\/)index\.html$/, "$1");
    try {
      const r = await get(p); if (!r.ok) { stop.push(`${base}${p}: ${r.status}`); continue; }
      const got = Buffer.from(await r.arrayBuffer());
      if (!got.equals(fs.readFileSync(path.join(site, f)))) stop.push(`${base}${p} is not the version that was checked`);
    } catch (e) { stop.push(`${base}${p}: ${e.cause?.code || e.message}`); }
  }
  const miss = await get("no-such-page").catch(() => null);
  if (!miss || miss.status !== 404) stop.push(`a wrong address should give "not found", got ${miss ? miss.status : "no answer"}`);
  const c = JSON.parse(fs.readFileSync(path.join(clientDir, "client.json"), "utf8"));
  if (base !== c.url) stop.push(`client.json says ${c.url}, this is ${base}. Shared links would point to the wrong place`);
  return { stop, ask: [] };
}
module.exports = { check, live };
