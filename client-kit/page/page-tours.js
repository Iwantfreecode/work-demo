/* Tour prices and the seat request. Nothing is sent from this page: the buttons open WhatsApp or LINE with the text already typed in.
   Tours, hotel areas and rules are in SHOP. The spreadsheet can change prices, the tag, and close a tour that is full. */
const form = $("compose"), tours = SHOP.tours;
const pickedTour = () => tours.find((t) => t.id === $("f-tour").value);

function fillCount(id, from, to, keep) {
  if (!$(id)) return;
  $(id).replaceChildren(...Array.from({ length: to - from + 1 }, (_, i) => { const o = document.createElement("option"); o.textContent = String(from + i); return o; }));
  $(id).value = String(keep);
}
function refresh() { if (form) buildMessage(); }
function buildMessage() {
  const now = thaiNow(), tour = pickedTour(), num = (id) => ($(id) ? Number($(id).value) : 0);
  const join = document.querySelector("input[name=boat][value=join]"), boat = document.querySelector("input[name=boat][value=private]");
  if (boat) { boat.disabled = !tour.whole; if (!tour.whole) join.checked = true; }
  const whole = !!(boat && boat.checked);
  // first day: "ask by" time not passed yet, and a day the tour runs
  let first = addDays(now.day, tour.askBy.days + (now.min > tour.askBy.min ? 1 : 0));
  const runs = (d) => !tour.runs || tour.runs.includes(d.getUTCDay());
  while (!runs(first)) first = addDays(first, 1);
  const f = $("f-date");
  f.min = iso(first); f.max = iso(addDays(now.day, SHOP.days));
  if (!f.value || f.value < f.min || f.dataset.auto !== "0") f.value = f.min;
  if (f.value > f.max) f.value = f.max;
  const onDay = runs(new Date(f.value + "T00:00:00Z")), by = hhmm(tour.askBy.min), n = tour.askBy.days;
  $("f-date-hint").textContent = !onDay ? T("วันนั้นไม่มีทัวร์นี้ เลือกวันอื่น", "This tour does not run that day. Pick another day")
    : n === 0 ? T(`จองวันเดียวกันได้ถ้าทักก่อน ${by}`, `Same day is fine if you ask before ${by}.`)
    : T(`ทักก่อน ${by} ล่วงหน้า ${n} วัน`, `Ask by ${by}, ${n === 1 ? "the day before" : `${n} days before`}.`);

  const adults = num("f-adults"), kids = num("f-kids"), baby = num("f-baby"), people = adults + kids + baby, tooMany = people > SHOP.boat;
  const area = SHOP.areas[$("f-area") ? $("f-area").selectedIndex : -1], extra = area ? area.extra : 0;
  if ($("f-pickup") && area) $("f-pickup").textContent = T(`รับประมาณ ${hhmm(tour.start - area.before)} ร้านยืนยันเวลาในแชท`, `Pickup about ${hhmm(tour.start - area.before)}. The shop confirms the time in the chat.`);
  const total = (whole ? tour.whole : adults * tour.adult + kids * (tour.child || tour.adult)) + (adults + kids) * extra;
  $("f-total").textContent = tooMany ? "–" : money(total);

  const count = [["f-adults", adults], ["f-kids", kids], ["f-baby", baby]].filter(([, v]) => v).map(([id, v]) => ({ l: labelOf(id), v }));
  const lines = [say("ขอจองทัวร์", "Tour request"),
    line(labelOf("f-tour"), { th: tour.th + (whole ? " (เหมาลำ)" : ""), en: tour.en + (whole ? " (private boat)" : "") }),
    line({ th: "วันที่", en: "Day" }, dmy(f.value)),
    line({ th: "จำนวน", en: "People" }, { th: count.map((c) => `${c.l.th} ${c.v}`).join(", "), en: count.map((c) => `${c.l.en} ${c.v}`).join(", ") })];
  if (area) lines.push(line({ th: "รับที่", en: "Pickup" }, { th: [area.th, $("f-hotel") && $("f-hotel").value.trim()].filter(Boolean).join(" · "), en: area.en }));
  if (!tooMany) lines.push(line({ th: "ราคาประมาณ", en: "About" }, { th: `${money(total)} บาท`, en: `${money(total)} THB` }));
  for (const id of ["f-name", "f-note"]) if ($(id) && $(id).value.trim()) lines.push(line(labelOf(id), $(id).value.trim()));
  if (tooMany) lines.push(say(`(มากกว่า ${SHOP.boat} คน ขอให้ร้านช่วยจัดให้)`, `(More than ${SHOP.boat} people: please tell us how you can take us)`));
  const text = lines.join("\n");
  $("f-pre").textContent = tour.open ? text : T("ทัวร์นี้เต็ม เลือกทัวร์อื่นหรือทักแชท", "This tour is full. Pick another one or ask in the chat.");
  sendTo(text, tour.open && onDay && f.value >= f.min);
}
/* Prices, tag and "full" from the spreadsheet. The id column ties a row to its card. */
function applyRows(rows) {
  const price = (s, old) => { const p = cleanPrice(s); return /^\d+$/.test(p) ? +p : old; };
  rows.forEach((r) => {
    const t = tours.find((x) => x.id === String(r.id).toLowerCase()), card = t && $("t-" + t.id);
    if (!card) return;
    t.adult = price(r.adult, t.adult); t.child = price(r.child, t.child); t.whole = price(r.whole_boat, t.whole); t.open = !isNo(r.available);
    card.querySelector("[data-price=adult]").textContent = money(t.adult);
    const kid = card.querySelector("[data-price=child]"); if (kid && t.child) kid.textContent = money(t.child);
    const tag = card.querySelector("[data-tag]"), th = t.open ? r.tag_th : "เต็ม", en = t.open ? r.tag_en : "Full", a = FIRST === "th" ? [th || en, en || th] : [en || th, th || en];
    const fresh = tag.cloneNode(false); fresh.hidden = !a[0]; fresh.classList.toggle("out", !t.open);
    fresh.textContent = a[0] || ""; fresh.setAttribute(`data-${OTHER}`, escText(a[1])); tag.replaceWith(fresh);
    card.classList.toggle("out", !t.open);
  });
  const boats = tours.filter((t) => t.whole).map((t) => t.whole), b = document.querySelector("[data-price=private]");
  if (b && boats.length) b.textContent = money(Math.min(...boats));
}
if (form) {
  fillCount("f-adults", 1, SHOP.boat, Math.min(2, SHOP.boat)); fillCount("f-kids", 0, SHOP.boat - 1, 0); fillCount("f-baby", 0, 4, 0);
  $("f-date").addEventListener("input", () => { $("f-date").dataset.auto = "0"; });
  form.addEventListener("input", buildMessage);
  form.addEventListener("submit", (e) => e.preventDefault());
  document.querySelectorAll("[data-tour]").forEach((a) => a.addEventListener("click", () => { $("f-tour").value = a.dataset.tour; buildMessage(); }));
}
start();
fromSheet(applyRows);
