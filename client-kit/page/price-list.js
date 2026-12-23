/* The price list: reads the rows and writes them as HTML. The kit uses it for the list inside the page,
   and the finished page uses the same code for the list from the shop's spreadsheet.
   Columns: group_th, group_en, name_th, name_en, minutes, price, from (yes), note_th, note_en, tag (best new vegan nuts nocaf), available (yes / no). */
const TAG_WORDS = {
  best: ["ยอดนิยม", "Popular"], new: ["ใหม่", "New"], vegan: ["วีแกน", "Vegan"], nuts: ["มีถั่ว", "Nuts"],
  nocaf: ["ไม่มีคาเฟอีน", "No caffeine"], out: ["งดชั่วคราว", "Not available now"],
};
const escText = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cleanPrice = (s) => String(s == null ? "" : s).replace(/[฿,\s]|บาท|THB/gi, "").replace(/\.0+$/, "");
const money = (n) => Number(n).toLocaleString("en-US");

function durWords(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return [[h ? `${h} ชม.` : "", m ? `${m} นาที` : ""].filter(Boolean).join(" "), [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ")];
}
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
/* Rows as objects, by column name */
function sheetRows(text) {
  const [head, ...rows] = parseCSV(text), names = (head || []).map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] || "").trim()])));
}
const isNo = (s) => /^(no|หมด|งด|ปิด|เต็ม)$/i.test(String(s || "").trim());
const isYes = (s) => /^(yes|y|ใช่|เริ่ม)$/i.test(String(s || "").trim());

function listItems(rows) {
  return rows.map((r) => ({
    group: r.group_th, group2: r.group_en, th: r.name_th, en: r.name_en, minutes: parseInt(r.minutes, 10) || 0, price: cleanPrice(r.price),
    from: isYes(r.from), note: r.note_th, note2: r.note_en, tags: String(r.tag || "").toLowerCase().split(/[\s,]+/).filter(Boolean), out: isNo(r.available),
  })).filter((i) => (i.th || i.en) && /^\d+$/.test(i.price));
}

/* o.first: the page's main language. o.twin: the page has a second one. o.shape "flat": name and badge side by side, "in": both inside .name.
   o.badges "tags": coloured tags on their own line. o.plainGroup: the page already has a style for h3. o.words: other words for the badges. */
function listHtml(items, o) {
  const other = o.first === "th" ? "en" : "th", pick = (th, en) => (o.first === "th" ? [th || en, en || th] : [en || th, th || en]);
  const tag = (name, cls, th, en) => {
    const [a, b] = pick(th, en);
    return `<${name}${cls ? ` class="${cls}"` : ""}${o.twin ? ` data-${other}="${escText(escText(b)).replace(/"/g, "&quot;")}"` : ""}>${escText(a)}</${name}>`;
  };
  const words = { ...TAG_WORDS, ...(o.words || {}) };
  const row = (i) => {
    const marks = (i.out ? ["out"] : i.tags).filter((t) => words[t]);
    const css = (t) => o.badges === "tags" ? `tag ${t}` : t === "out" ? "hot out" : /best|new/.test(t) ? "hot" : o.badges === "veg" ? "veg" : "hot";
    const badge = marks.map((t) => tag("span", css(t), ...words[t])).join("");
    const [dth, den] = i.minutes ? durWords(i.minutes) : ["", ""];
    const nth = [dth, i.note].filter(Boolean).join(" · "), nen = [den, i.note2 || i.note].filter(Boolean).join(" · ");
    const note = nth || nen ? tag("span", "dur", nth, nen) : "";
    const name = o.shape === "flat" ? tag("span", "name", i.th, i.en) + badge + note
      : `<span class="name">${tag("span", "", i.th, i.en)}${badge && (o.badges === "tags" ? `<span class="tags">${badge}</span>` : " " + badge)}${note}</span>`;
    const unit = o.unit ? ` <small>${o.unit}</small>` : "", kid = i.kid ? tag("small", "kid", `เด็ก ${money(i.kid)}`, `kids ${money(i.kid)}`) : i.per ? tag("small", "kid", i.per, i.per2) : "";
    return `<div class="item${i.out ? " out" : ""}"${i.minutes ? ` data-min="${i.minutes}"` : ""}${i.from ? " data-from" : ""}>${name}<span class="price">${i.from ? tag("small", "", "เริ่ม ", "from ") : ""}${money(i.price)}${unit}${kid}</span></div>`;
  };
  // two columns, split where a new group starts if that is close to the middle
  const mid = items.length / 2, starts = items.map((_, n) => n).filter((n) => n && items[n].group !== items[n - 1].group);
  const near = starts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  const cut = near && Math.abs(near - mid) <= items.length / 4 ? near : Math.ceil(mid);
  return [items.slice(0, cut), items.slice(cut)].map((list) => {
    let g = "";
    return "<div>\n" + list.map((i) => { const h = i.group && i.group !== g ? tag("h3", o.plainGroup ? "" : "group", i.group, i.group2) + "\n" : ""; g = i.group || g; return h + row(i); }).join("\n") + "\n</div>";
  }).join("\n");
}
if (typeof module !== "undefined") module.exports = { TAG_WORDS, escText, durWords, parseCSV, sheetRows, listItems, listHtml, cleanPrice, money };
