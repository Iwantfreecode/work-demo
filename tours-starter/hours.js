/* Booking desk hours. Edit only the HOURS line.
   0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time. null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Thailand time,
   whatever time zone the visitor's phone is set to (tourists often keep home time). */
const HOURS = [[7, 20], [7, 20], [7, 20], [7, 20], [7, 20], [7, 20], [7, 20]];   // desk open every day
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const pad = (h) => String(h).padStart(2, "0") + ":00";

// Current day and hour in Thailand
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
}).formatToParts(new Date());
const get = (t) => parts.find((p) => p.type === t).value;
const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
const now = (Number(get("hour")) % 24) + Number(get("minute")) / 60;

document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
  <div class="hours-row${i === today ? " today" : ""}">
    <span>${DAYS[i]}${i === today ? " (today)" : ""}</span>
    <span>${h ? `${pad(h[0])}–${pad(h[1])}` : "Closed"}</span>
  </div>`).join("");

// "Open now" line: open, opens later today, or the next day it opens
function status() {
  const h = HOURS[today];
  if (h && now >= h[0] && now < h[1]) return { open: true, text: `Booking desk open now until ${pad(h[1])}` };
  if (h && now < h[0]) return { open: false, text: `Desk opens today at ${pad(h[0])}. LINE us any time` };
  for (let d = 1; d <= 7; d++) {
    const i = (today + d) % 7;
    if (HOURS[i]) {
      const day = d === 1 ? "tomorrow" : DAYS[i];
      return { open: false, text: `Desk closed now, opens ${day} at ${pad(HOURS[i][0])}. LINE us any time` };
    }
  }
  return { open: false, text: "Closed for now" };
}
const s = status();
document.querySelectorAll("[data-now]").forEach((el) => {
  el.textContent = s.text;
  el.classList.toggle("is-open", s.open);
});
