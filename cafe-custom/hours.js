/* Opening hours, Thai + English. Edit only the HOURS line.
   0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time with decimals (6.5 = 06:30). null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Bangkok time.
   Each text is written twice (lang="th" and lang="en"); the language switch shows one. */
const HOURS = [[6.5, 17], null, [6.5, 17], [6.5, 17], [6.5, 17], [6.5, 17], [6.5, 17]];
const DAYS = {
  th: ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const T = {
  th: { today: "วันนี้", closed: "ปิด", tomorrow: "พรุ่งนี้", day: (d) => `วัน${d}`,
        open: (c) => `เปิดอยู่ ปิด ${c}`, later: (o) => `ยังไม่เปิด เปิดวันนี้ ${o}`,
        next: (d, o) => `ปิดแล้ว เปิด${d} ${o}`, off: "ปิดชั่วคราว" },
  en: { today: "today", closed: "Closed", tomorrow: "tomorrow", day: (d) => d,
        open: (c) => `Open now, until ${c}`, later: (o) => `Opens today at ${o}`,
        next: (d, o) => `Closed, opens ${d} at ${o}`, off: "Temporarily closed" },
};

const pad = (h) => String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.round((h % 1) * 60)).padStart(2, "0");

// Current day and time in Bangkok, whatever the visitor's own time zone
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
}).formatToParts(new Date());
const get = (t) => parts.find((p) => p.type === t).value;
const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
const now = (Number(get("hour")) % 24) + Number(get("minute")) / 60;

const both = (fn) => ["th", "en"].map((l) => `<span lang="${l}">${fn(l)}</span>`).join("");

// Table: one row per day, today marked
document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
  <div class="hours-row${i === today ? " today" : ""}">
    <span>${both((l) => DAYS[l][i] + (i === today ? ` (${T[l].today})` : ""))}</span>
    <span>${h ? `${pad(h[0])}–${pad(h[1])}` : both((l) => T[l].closed)}</span>
  </div>`).join("");

// "Open now" line: open, opens later today, or the next day it opens
function status() {
  const h = HOURS[today];
  if (h && now >= h[0] && now < h[1]) return { open: true, html: both((l) => T[l].open(pad(h[1]))) };
  if (h && now < h[0]) return { open: false, html: both((l) => T[l].later(pad(h[0]))) };
  for (let d = 1; d <= 7; d++) {
    const i = (today + d) % 7;
    if (HOURS[i]) {
      return { open: false, html: both((l) => T[l].next(d === 1 ? T[l].tomorrow : T[l].day(DAYS[l][i]), pad(HOURS[i][0]))) };
    }
  }
  return { open: false, html: both((l) => T[l].off) };
}
const s = status();
document.querySelectorAll("[data-now]").forEach((el) => {
  el.innerHTML = s.html;
  el.classList.toggle("is-open", s.open);
});
