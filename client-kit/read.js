/* Reads a demo: takes out the demo-only parts and lists every text a client must replace.
   Used by "new" (makes the worksheet), "build" (fills it in) and "check" (looks for leftovers). */
const fs = require("fs"), path = require("path"), cheerio = require("cheerio");

const REPO = path.join(__dirname, "..");
const NAMES = require("./names.json");
const UI = new Set(require("./ui-words.json"));

const THAI = /[\u0E01-\u0E5B]/;
const squash = (s) => String(s).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ").trim();
const hasWords = (s) => /[A-Za-z\u0E01-\u0E2E]/.test(squash(s));
const type = (demo) => demo.split("-")[0];
const plan = (demo) => demo.split("-")[1];

const load = (html) => cheerio.load(html);
const demoDir = (demo) => path.join(REPO, demo);
const demoHtml = (demo) => fs.readFileSync(path.join(demoDir(demo), "index.html"), "utf8");
const jsFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith(".js"));

/* Parts that only exist to sell the plan */
const DEMO_ONLY = ".demo-strip, #package, .package, .demo-note, #sheet-note, .sheet-note, .credits, .sample";
function strip($) {
  $(DEMO_ONLY).remove();
  $("*").contents().filter((_, n) => n.type === "comment").remove();
  deadLinks($);
}
/* Section links whose section is gone */
function deadLinks($) {
  $('a[href^="#"]').each((_, a) => {
    const id = $(a).attr("href").slice(1);
    if (id && !$(`[id="${id}"]`).length) $(a).remove();
  });
}

const INLINE = new Set(["strong", "b", "em", "i", "br", "small"]);
const simpleInline = ($, el) => {
  const a = el.attribs || {};
  if (a["data-en"] != null || a["data-th"] != null || a["data-now"] != null || a.id) return false;
  if (!(INLINE.has(el.name) || (el.name === "span" && (a.class === "nb" || a.lang)))) return false;
  return $(el).children().toArray().every((c) => simpleInline($, c));
};

/* Every text on the page: { where, th, en, get/set/remove }. The menu, hours, photos and links have their own fields. */
function units($, { menu = true, skip = "" } = {}) {
  const main = $("html").attr("lang") === "en" ? "en" : "th", other = main === "th" ? "en" : "th";
  const out = [];
  const where = (el) => {
    const sec = $(el).closest("section[id], header, footer, nav, .bar, .snaps, form");
    const s = sec.attr("id") || (sec.length ? sec.get(0).name + (sec.attr("class") ? "." + sec.attr("class").split(" ")[0] : "") : "body");
    return `${s} ${el.name}${el.attribs && el.attribs.class ? "." + el.attribs.class.split(" ")[0] : ""}`;
  };
  const add = (el, a, b, set, remove) => {
    if (!hasWords(a)) return;
    out.push({ where: where(el), [main]: a.replace(/\s+/g, " ").trim(), ...(b != null ? { [other]: b.replace(/\s+/g, " ").trim() } : {}), main, other, set, remove });
  };
  (function walk(el) {
    if (["script", "style", "svg", "noscript", "iframe"].includes(el.name)) return;
    const $el = $(el), at = el.attribs || {};
    if (at.id === "hours" || at["data-now"] != null || (at.class || "").split(" ").includes("lang")) return;
    if (!menu && $el.is(".board-grid") || skip && $el.is(skip)) return;
    // labels a screen reader or an empty field shows
    if (el.name !== "img") for (const k of ["aria-label", "title", "placeholder"]) if (at[k]) {
      const twin = { "aria-label": `data-${other}-label`, placeholder: `data-${other}-ph` }[k];
      add(el, at[k], twin ? at[twin] : null, (a, b) => { $el.attr(k, a); if (twin && b != null && at[twin] != null) $el.attr(twin, b); }, () => $el.removeAttr(k));
    }
    const twin = at[`data-${other}`];
    if (twin != null) {
      add(el, $el.html(), twin, (a, b) => { $el.html(a); $el.attr(`data-${other}`, b); }, () => $el.remove());
      return;
    }
    const kids = $el.contents().toArray();
    const texts = kids.filter((n) => n.type === "text" && n.data.trim());
    if (texts.length && $el.children().toArray().every((c) => simpleInline($, c))) {
      add(el, $el.html(), null, (a) => $el.html(a), () => $el.remove());
      return;
    }
    texts.forEach((n) => add(el, n.data, null, (a) => $(n).replaceWith(` ${a} `), () => $(n).remove()));
    $el.children().each((_, c) => walk(c));
  })($("body").get(0));
  return out;
}

/* Lines of the page's own scripts that hold demo facts: Thai or two-language sentences, and settings such as a cut-off time.
   Comments are ignored. Same line = same entry. */
const CODE_SKIP = [/^const (DAYS|WORDS|HOURS|TITLE|TAGS|LINE_ID|MENU_SOURCE|SERVICES_SOURCE)\b/, /^(th|en): \[/, /document\.title/];
function codeLines(src) {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ""));
  return [...new Set(clean.split("\n").map((l) => l.replace(/\s\/\/ .*$/, "").trim()).filter((l) => l && !l.startsWith("//"))
    .filter((l) => THAI.test(l) || /\bT\(/.test(l) || /^(const|let) [A-Z][A-Z_]+ = [\d["'{]/.test(l) || /getUTCDay\(\) ===/.test(l) || /^\[[\d, ]+\]\.forEach/.test(l) || /LEAD_DAYS = /.test(l))
    .filter((l) => !CODE_SKIP.some((r) => r.test(l))))];
}
const inlineJs = ($) => $("script:not([src])").toArray().map((s) => $(s).html()).join("\n");

/* Everything a demo says, for the leftover check */
function demoFacts(demo) {
  const $ = load(demoHtml(demo)), dir = demoDir(demo);
  const says = new Set();
  const say = (s) => { const t = squash(s || ""); if (t && hasWords(t) && !/^[a-z]{2}_[A-Z]{2}$/.test(t)) says.add(t); };
  units($).forEach((u) => { say(u.th); say(u.en); });
  $("[data-en-alt], [data-th-alt], img").each((_, i) => { const a = i.attribs; say(a.alt); say(a["data-en-alt"]); say(a["data-th-alt"]); });
  $("title").each((_, t) => say($(t).text()));
  $("meta[content]").each((_, m) => { if (/title|description|site_name|image:alt/.test(m.attribs.property || m.attribs.name || "")) say(m.attribs.content); });
  const js = inlineJs($) + "\n" + jsFiles(dir).filter((f) => f !== "hours.js").map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  const t = js.match(/const TITLE = .*?(?:en|th): "([^"]+)"/); if (t) say(t[1]);
  fs.readdirSync(dir).filter((f) => f.endsWith(".csv")).forEach((f) => parseCSV(fs.readFileSync(path.join(dir, f), "utf8")).forEach((r, i, all) => { if (i) r.forEach((x, n) => { if (/name|note|group/.test(all[0][n])) say(x); }); }));
  return { says: [...says], coords: [...new Set((demoHtml(demo).match(/\d{1,2}\.\d{3,},\d{2,3}\.\d{3,}/g) || []))], names: NAMES[demo] || NAMES[type(demo)] || [], images: fs.readdirSync(path.join(dir, "img")).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)) };
}

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; rows.push(row); row = []; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

module.exports = { REPO, UI, THAI, squash, hasWords, type, plan, load, demoDir, demoHtml, jsFiles, strip, deadLinks, units, codeLines, inlineJs, demoFacts, parseCSV, simpleInline };
