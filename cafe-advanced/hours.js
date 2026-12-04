/* Opening hours. Edit only the HOURS line.
   0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time. null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Bangkok time, in Thai or English. */
const HOURS = [null, [7, 16], [7, 16], [7, 16], [7, 16], [7, 16], [8, 14]];
const DAYS_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (h) => String(h).padStart(2, "0") + ":00";

// Current day and hour in Bangkok, whatever the visitor's own time zone
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
}).formatToParts(new Date());
const get = (t) => parts.find((p) => p.type === t).value;
const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
const now = Number(get("hour")) % 24 + Number(get("minute")) / 60;

function renderHours() {
  const en = window.I18N && I18N.lang === "en", T = (a, b) => (en ? b : a), DAYS = en ? DAYS_EN : DAYS_TH;
  document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
    <div class="hours-row${i === today ? " today" : ""}">
      <span>${DAYS[i]}${i === today ? T(" (วันนี้)", " (today)") : ""}</span>
      <span>${h ? `${pad(h[0])}–${pad(h[1])}` : T("ปิด", "Closed")}</span>
    </div>`).join("");

  // "Open now" line: open, opens later today, or the next day it opens
  const h = HOURS[today];
  let s;
  if (h && now >= h[0] && now < h[1]) s = { open: true, text: T(`เปิดอยู่ ปิด ${pad(h[1])}`, `Open now, closes ${pad(h[1])}`) };
  else if (h && now < h[0]) s = { open: false, text: T(`ยังไม่เปิด เปิดวันนี้ ${pad(h[0])}`, `Not open yet, opens today ${pad(h[0])}`) };
  else {
    s = { open: false, text: T("ปิดชั่วคราว", "Temporarily closed") };
    for (let d = 1; d <= 7; d++) {
      const i = (today + d) % 7;
      if (HOURS[i]) {
        s = { open: false, text: T(`ปิดแล้ว เปิด${d === 1 ? "พรุ่งนี้" : "วัน" + DAYS_TH[i]} ${pad(HOURS[i][0])}`,
                                    `Closed now, opens ${d === 1 ? "tomorrow" : DAYS_EN[i]} ${pad(HOURS[i][0])}`) };
        break;
      }
    }
  }
  document.querySelectorAll("[data-now]").forEach((el) => {
    el.textContent = s.text;
    el.classList.toggle("is-open", s.open);
  });
}
renderHours();
if (window.I18N) I18N.onChange(renderHours);
