/* Opening hours. Edit only the HOURS line.
   0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time, decimals ok (8.5 = 08:30). null = closed.
   Fills the table (id="hours") and every "open now" line (data-now), in Thailand time (tourists often keep home time on their phone), in English or Thai. */
const HOURS = [[7, 20], [7, 20], [7, 20], [7, 20], [7, 20], [7, 20], [7, 20]];   // booking desk, every day
const DAYS = {
  th: ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const WORDS = {
  th: { closed: "ปิด", today: " (วันนี้)", tomorrow: "พรุ่งนี้", dayPrefix: "วัน", temp: "ปิดชั่วคราว",
        open: (c) => `เคาน์เตอร์จองเปิดอยู่ ถึง ${c}`, later: (o) => `เคาน์เตอร์เปิด ${o} ทักแชทได้ตลอด`, next: (d, o) => `เคาน์เตอร์ปิดแล้ว เปิดอีกครั้ง${d} ${o} ทักแชทได้ตลอด` },
  en: { closed: "Closed", today: " (today)", tomorrow: "tomorrow", dayPrefix: "", temp: "Temporarily closed",
        open: (c) => `Booking desk open now until ${c}`, later: (o) => `Desk opens today at ${o}. Message us any time`, next: (d, o) => `Desk closed now, opens ${d} ${o}. Message us any time` },
};

const pad = (h) => String(Math.floor(h)).padStart(2, "0") + ":" + (h % 1 ? "30" : "00");

// Current day and time in Bangkok, whatever the visitor's own time zone
function bangkokNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return {
    today: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
    now: Number(get("hour")) % 24 + Number(get("minute")) / 60,
  };
}

// "Open now" line: open, opens later today, or the next day it opens
function status(lang, today, now) {
  const w = WORDS[lang], h = HOURS[today];
  if (h && now >= h[0] && now < h[1]) return { open: true, text: w.open(pad(h[1])) };
  if (h && now < h[0]) return { open: false, text: w.later(pad(h[0])) };
  for (let d = 1; d <= 7; d++) {
    const i = (today + d) % 7;
    if (HOURS[i]) {
      const day = d === 1 ? w.tomorrow : (lang === "th" ? w.dayPrefix : "") + DAYS[lang][i];
      return { open: false, text: w.next(day, pad(HOURS[i][0])) };
    }
  }
  return { open: false, text: w.temp };
}

// Called once at load and again whenever the language changes
function renderHours(lang) {
  const { today, now } = bangkokNow();
  const w = WORDS[lang];
  document.getElementById("hours").innerHTML = HOURS.map((h, i) => `
    <div class="hours-row${i === today ? " today" : ""}">
      <span>${DAYS[lang][i]}${i === today ? w.today : ""}</span>
      <span>${h ? `${pad(h[0])}–${pad(h[1])}` : w.closed}</span>
    </div>`).join("");
  const s = status(lang, today, now);
  document.querySelectorAll("[data-now]").forEach((el) => {
    el.textContent = s.text;
    el.classList.toggle("is-open", s.open);
  });
}
