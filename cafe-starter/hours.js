/* Opening hours. Edit only the HOURS line.
   0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time. null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Bangkok time. */
const HOURS = [null, [7, 16], [7, 16], [7, 16], [7, 16], [7, 16], [8, 14]];
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

const pad = (h) => String(h).padStart(2, "0") + ":00";

// Current day and hour in Bangkok, whatever the visitor's own time zone
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
}).formatToParts(new Date());
const get = (t) => parts.find((p) => p.type === t).value;
const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
const now = Number(get("hour")) % 24 + Number(get("minute")) / 60;

// Table: one row per day, today marked
document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
  <div class="hours-row${i === today ? " today" : ""}">
    <span>${DAYS[i]}${i === today ? " (วันนี้)" : ""}</span>
    <span>${h ? `${pad(h[0])}–${pad(h[1])}` : "ปิด"}</span>
  </div>`).join("");

// "Open now" line: open, opens later today, or the next day it opens
function status() {
  const h = HOURS[today];
  if (h && now >= h[0] && now < h[1]) return { open: true, text: `เปิดอยู่ ปิด ${pad(h[1])}` };
  if (h && now < h[0]) return { open: false, text: `ยังไม่เปิด เปิดวันนี้ ${pad(h[0])}` };
  for (let d = 1; d <= 7; d++) {
    const i = (today + d) % 7;
    if (HOURS[i]) {
      const day = d === 1 ? "พรุ่งนี้" : `วัน${DAYS[i]}`;
      return { open: false, text: `ปิดแล้ว เปิด${day} ${pad(HOURS[i][0])}` };
    }
  }
  return { open: false, text: "ปิดชั่วคราว" };
}
const s = status();
document.querySelectorAll("[data-now]").forEach((el) => {
  el.textContent = s.text;
  el.classList.toggle("is-open", s.open);
});
