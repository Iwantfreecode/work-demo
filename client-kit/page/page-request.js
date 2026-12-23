/* The booking (or table) message. Nothing is sent from this page: the button opens LINE or WhatsApp with the text already typed in.
   Days and times follow HOURS in hours.js. The rules are in SHOP.booking:
   notice: minutes from now, step: minutes between start times, days: how far ahead, ahead: days ahead at least,
   finish: the service must end by closing time, before: or else the last start, in minutes before closing,
   long: services of this many minutes or more need this many days' notice. */
const B = SHOP.booking, form = $("compose");
let services = [];

const val = (id) => ($(id) && $(id).value.trim()) || "";
const chosen = (id) => ($(id) ? $(id).selectedOptions[0] : null);
const short = (o) => { const t = two(o), cut = (s) => s.replace(/\s*\(.*\)$/, ""); return { th: cut(t.th), en: cut(t.en) }; };

function buildOptions() {
  const sel = $("f-item"); if (!sel) return;
  const keep = sel.selectedIndex;
  services = [...document.querySelectorAll("#menu-grid .item:not(.out)")].map((r) => ({
    ...two(r.querySelector(".name > span:first-child")), minutes: Number(r.dataset.min || 0), from: "from" in r.dataset,
    price: Number([...r.querySelector(".price").childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").replace(/\D/g, "")),
  }));
  sel.replaceChildren(...services.map((s) => {
    const o = document.createElement("option");
    o.textContent = [T(s.th, s.en), s.minutes ? T(...durWords(s.minutes)) : "", `${s.from ? T("เริ่ม ", "from ") : ""}${money(s.price)} ${T("บาท", "THB")}`].filter(Boolean).join(" · ");
    return o;
  }));
  sel.selectedIndex = Math.max(0, Math.min(keep, services.length - 1));
}
/* Start times still open on a day */
function times(day, now, total) {
  const h = HOURS[day.getUTCDay()]; if (!h) return [];
  const open = Math.round(h[0] * 60), last = Math.round(h[1] * 60) - (B.finish ? total : B.before), soonest = +day === +now.day ? now.min + B.notice : 0, list = [];
  for (let m = open; m <= last; m += B.step) if (m >= soonest) list.push(m);
  return list;
}
function refresh() {
  renderSunset();
  if (!form) return;
  buildOptions();
  buildMessage();
}
function buildMessage() {
  const now = thaiNow(), s = services[$("f-item") ? $("f-item").selectedIndex : -1], extras = ["f-art", "f-off"].map(chosen).filter(Boolean);
  if ($("f-item") && !s) return;
  const total = (s ? s.minutes : 0) + extras.reduce((n, o) => n + Number(o.dataset.min), 0);
  const ahead = Math.max(B.ahead, B.long && s && s.minutes >= B.long.minutes ? B.long.days : 0);
  let first = addDays(now.day, ahead), tries = 0;
  while (!times(first, now, total).length && tries++ < 30) first = addDays(first, 1);
  const f = $("f-date"), end = addDays(now.day, Math.max(B.days, ahead));
  f.min = iso(first); f.max = iso(end);
  if (!f.value || f.value < f.min || f.dataset.auto !== "0") f.value = f.min;
  if (f.value > f.max) f.value = f.max;                      // a typed date can pass the picker's limit
  const day = new Date(f.value + "T00:00:00Z"), list = times(day, now, total), shut = !HOURS[day.getUTCDay()];

  const sel = $("f-time"), keep = sel.value, sun = window.SUN && $("f-sun-hint") ? SUN.sunset(...f.value.split("-").map(Number)) : null;
  sel.replaceChildren(...list.map((m) => {
    const o = document.createElement("option"); o.value = hhmm(m);
    o.textContent = hhmm(m) + (sun && m >= sun - 60 && m <= sun - 15 ? T("  · ช่วงพระอาทิตย์ตก", "  · good for sunset") : ""); return o;
  }));
  const best = sun && list.find((m) => m >= sun - 45);
  if (list.some((m) => hhmm(m) === keep) && sel.dataset.auto === "0") sel.value = keep;
  else if (best) sel.value = hhmm(best);
  if (sun) $("f-sun-hint").textContent = T(`วันนั้นพระอาทิตย์ตก ${hhmm(sun)}`, `Sunset that day is ${hhmm(sun)}.`);

  const hint = shut ? T("วันนั้นร้านปิด เลือกวันอื่น", "We are closed that day. Pick another day")
    : !list.length ? T("วันนั้นไม่มีเวลาเหลือแล้ว เลือกวันอื่น", "No start times left that day. Pick another day")
    : [total ? T(`ใช้เวลาประมาณ ${durWords(total)[0]}`, `About ${durWords(total)[1]}.`) : "", T(`เริ่มได้ถึง ${hhmm(list[list.length - 1])}`, `Latest start ${hhmm(list[list.length - 1])}.`),
       ahead ? T(`จองล่วงหน้าอย่างน้อย ${ahead} วัน`, `Book at least ${ahead} ${ahead > 1 ? "days" : "day"} ahead.`) : ""].filter(Boolean).join(" ");
  if ($("f-date-hint")) $("f-date-hint").textContent = hint;

  const people = Number(val("f-people")) || 1, about = s && s.from || extras.some((o) => +o.value);
  const price = s ? (s.price + extras.reduce((n, o) => n + Number(o.value), 0)) * people : 0;
  const cost = { th: `${money(price)} บาท${about ? "ขึ้นไป" : ""}`, en: `${money(price)} THB${about ? " and up" : ""}` };
  if ($("f-est")) $("f-est").textContent = T(`ประมาณ ${cost.th}`, `About ${cost.en}`);
  if ($("f-est-note")) $("f-est-note").textContent = T("ร้านยืนยันราคาในแชท", "The shop confirms the price in the chat.");
  if ($("f-total")) $("f-total").textContent = T(`ประมาณ ${cost.th} สำหรับ ${people} คน`, `About ${cost.en} for ${people} ${people > 1 ? "people" : "person"}`);

  const lines = [say(B.ask.th, B.ask.en)], seat = document.querySelector("input[name=seat]:checked");
  if (s) lines.push(line(labelOf("f-item"), s.minutes ? { th: `${s.th} ${durWords(s.minutes)[0]}`, en: `${s.en} ${durWords(s.minutes)[1]}` } : s));
  extras.forEach((o) => { if (o.id !== "none") lines.push(line(labelOf(o.parentNode.id), short(o))); });
  if ($("f-people")) lines.push(line(labelOf("f-people"), String(people)));
  if ($("f-who")) lines.push(line(labelOf("f-who"), short(chosen("f-who"))));
  if (seat) lines.push(line({ th: "ที่นั่ง", en: "Seat" }, two(seat.nextElementSibling)));
  lines.push(line({ th: "วันที่", en: "Day" }, `${dmy(f.value)} ${sel.value}`));
  if ($("f-est")) lines.push(line({ th: "ราคาประมาณ", en: "Estimate" }, cost));
  for (const id of ["f-name", "f-note"]) if (val(id)) lines.push(line(labelOf(id), val(id)));
  if ($("f-art")) lines.push(say("(จะส่งรูปลายที่ชอบตามไปในแชท)", "(I will send my design photo in the chat)"));
  const text = lines.join("\n");
  $("f-pre").textContent = text;
  sendTo(text, list.length > 0 && f.value >= f.min);
}
function renderSunset() {
  if (!window.SUN || !$("sunset-line")) return;
  const t = SUN.thaiToday(), at = SUN.hhmm(SUN.sunset(t.y, t.m, t.d));
  $("sunset-line").textContent = T(`พระอาทิตย์ตกวันนี้ ${at}`, `Sunset today ${at}`);
}
if (form) {
  ["f-date", "f-time"].forEach((id) => $(id).addEventListener("input", () => { $(id).dataset.auto = "0"; }));
  form.addEventListener("input", buildMessage);
  form.addEventListener("submit", (e) => e.preventDefault());
}
start();
fromSheet((rows) => {
  const items = listItems(rows);
  if (!items.length) throw new Error("no rows");
  $("menu-grid").innerHTML = listHtml(items, SHOP.list);
});
