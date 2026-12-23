/* Opening hours. Edit only the HOURS line. 0 = Sunday ... 6 = Saturday. [open, close], 8.5 = 08:30. null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Thailand time. */
const HOURS = [];
const LAST = 0;                    // minutes before closing for the last booking, shown in the "open now" line. 0 = not shown
const DAYS = {
  th: ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const WORDS = {
  th: { closed: "ปิด", today: " (วันนี้)", tomorrow: "พรุ่งนี้", prefix: "วัน", temp: "ปิดชั่วคราว", last: (t) => ` (คิวสุดท้าย ${t})`,
        open: (t) => `เปิดอยู่ ถึง ${t}`, later: (t) => `วันนี้เปิด ${t}`, next: (d, t) => `ปิดแล้ว เปิดอีกครั้ง${d} ${t}` },
  en: { closed: "Closed", today: " (today)", tomorrow: "tomorrow", prefix: "", temp: "Temporarily closed", last: (t) => ` (last booking ${t})`,
        open: (t) => `Open now until ${t}`, later: (t) => `Opens today at ${t}`, next: (d, t) => `Closed now, opens ${d} ${t}` },
};
const pad = (h) => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };

function hoursStatus(w, names, today, now) {
  const h = HOURS[today];
  if (h && now >= h[0] && now < h[1]) return { open: true, text: w.open(pad(h[1])) + (LAST && now < h[1] - LAST / 60 ? w.last(pad(h[1] - LAST / 60)) : "") };
  if (h && now < h[0]) return { open: false, text: w.later(pad(h[0])) };
  for (let d = 1; d <= 7; d++) {
    const i = (today + d) % 7;
    if (HOURS[i]) return { open: false, text: w.next(d === 1 ? w.tomorrow : w.prefix + names[i], pad(HOURS[i][0])) };
  }
  return { open: false, text: w.temp };
}
function renderHours(lang) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value, w = WORDS[lang], names = DAYS[lang];
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), now = (Number(get("hour")) % 24) + Number(get("minute")) / 60;
  document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
    <div class="hours-row${i === today ? " today" : ""}">
      <span>${names[i]}${i === today ? w.today : ""}</span>
      <span>${h ? `${pad(h[0])}–${pad(h[1])}` : w.closed}</span>
    </div>`).join("");
  const s = hoursStatus(w, names, today, now);
  document.querySelectorAll("[data-now]").forEach((el) => { el.textContent = s.text; el.classList.toggle("is-open", s.open); });
}
renderHours(document.documentElement.lang === "en" ? "en" : "th");
