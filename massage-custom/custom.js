/* Ruen Sabai, Custom plan: the "where does it ache?" picker and the "free times today" strip.
   Nothing is sent from this page. Buttons open LINE with a message already typed (English + Thai). */
const LINE = "../line-demo/?text=";   // demo page. A real job uses https://line.me/R/oaMessage/<the shop's id>/?
const t = (en, th) => I18N.t(en, th);
const $ = (s) => document.querySelector(s);

/* ---------- 1. Where does it ache? ----------
   Each choice suggests one massage, with a second option. Edit the words and prices here. */
const ACHES = {
  legs: {
    pick: { en: "Foot massage with a warm soak", th: "นวดเท้า แช่เท้าน้ำอุ่น", min: 60, price: 300 },
    alt:  { en: "Thai and foot combo", th: "นวดไทยและนวดเท้า", min: 120, price: 550 },
    why:  ["Pressure points on the soles and calves, after a day on temple steps and market streets. You stay dressed and sit in a reclining chair.",
           "กดจุดฝ่าเท้าและน่อง หลังเดินขึ้นบันไดวัดและเดินตลาดมาทั้งวัน ไม่ต้องเปลี่ยนชุด นั่งบนเก้าอี้เอนนวด"],
  },
  back: {
    pick: { en: "Thai massage", th: "นวดไทย", min: 90, price: 450 },
    alt:  { en: "Herbal compress", th: "นวดประคบสมุนไพร", min: 90, price: 750 },
    why:  ["Stretches and palm pressure along the back and hips, after a heavy backpack or a long bus ride. Ask for “soft” the first time.",
           "ยืดเส้นและกดด้วยฝ่ามือตามแนวหลังและสะโพก หลังแบกเป้หนักหรือนั่งรถนาน ครั้งแรกขอแบบเบาก่อน"],
  },
  neck: {
    pick: { en: "Neck, back and shoulders", th: "นวดคอ บ่า ไหล่ หลัง", min: 60, price: 350 },
    alt:  { en: "Head and face", th: "นวดศีรษะและหน้า", min: 30, price: 200 },
    why:  ["For stiff shoulders after a night flight or hours on a phone. Seated or lying down, your choice.",
           "สำหรับบ่าไหล่ตึงหลังนั่งเครื่องบินกลางคืนหรือก้มดูมือถือนาน นั่งหรือนอนก็ได้"],
  },
  trek: {
    pick: { en: "Thai massage, strong", th: "นวดไทยแบบแรง", min: 120, price: 600 },
    alt:  { en: "Herbal compress", th: "นวดประคบสมุนไพร", min: 90, price: 750 },
    why:  ["Long, firm work on the legs and lower back after trekking or Muay Thai. Ask for Lek.",
           "นวดแรงและนานที่ขาและหลังล่าง หลังเดินป่าหรือชกมวย ขอเล็กได้"],
  },
  relax: {
    pick: { en: "Aroma oil massage", th: "นวดน้ำมันอโรมา", min: 90, price: 700 },
    alt:  { en: "Oil massage", th: "นวดน้ำมัน", min: 60, price: 450 },
    why:  ["Slow strokes with warm oil, lemongrass, jasmine or lavender. Good for jet lag and the first night in town.",
           "ลูบช้า ๆ ด้วยน้ำมันอุ่น กลิ่นตะไคร้ มะลิ หรือลาเวนเดอร์ เหมาะกับคนเพิ่งมาถึงและยังปรับเวลาไม่ได้"],
  },
};
const msg = (lines) => LINE + encodeURIComponent(lines.join("\n"));
function bookText(s, when) {
  return msg(["Booking request / ขอจองคิวนวด",
    `Massage / นวด: ${s.en} ${s.min} min (${s.th} ${s.min} นาที)`,
    `Time / เวลา: ${when || "please suggest / ขอเวลาที่ว่าง"}`,
    "People / จำนวน: 1"]);
}
function renderAche() {
  const on = document.querySelector('.aches button[aria-pressed="true"]');
  const box = $("#suggest");
  if (!on) { box.hidden = true; return; }
  const a = ACHES[on.dataset.ache];
  box.hidden = false;
  box.querySelector(".s-name").textContent = t(a.pick.en, a.pick.th);
  box.querySelector(".s-meta").textContent = t(`${a.pick.min} min · ${a.pick.price} THB`, `${a.pick.min} นาที · ${a.pick.price} บาท`);
  box.querySelector(".s-why").textContent = t(a.why[0], a.why[1]);
  box.querySelector(".s-alt").textContent = t(`Or: ${a.alt.en}, ${a.alt.min} min, ${a.alt.price} THB`, `หรือ: ${a.alt.th} ${a.alt.min} นาที ${a.alt.price} บาท`);
  const b = box.querySelector(".s-book");
  b.href = bookText(a.pick);
  b.textContent = t(`Book ${a.pick.min} minutes on LINE`, `จอง ${a.pick.min} นาทีทางไลน์`);
}
document.querySelectorAll(".aches button").forEach((b) => b.addEventListener("click", () => {
  const was = b.getAttribute("aria-pressed") === "true";
  document.querySelectorAll(".aches button").forEach((x) => x.setAttribute("aria-pressed", "false"));
  b.setAttribute("aria-pressed", String(!was));
  renderAche();
  if (!was && matchMedia("(max-width: 759px)").matches) $("#suggest").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}));

/* ---------- 2. Free times today (SAMPLE data) ----------
   In a real job the shop ticks free mats in a Google Sheet a few times a day and this strip reads it.
   Here the numbers are made from today's date so they look different each day. 5 mats, 4 foot chairs. */
function thaiNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { seed: Number(p.year + p.month + p.day), min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
function renderFree() {
  const { seed, min } = thaiNow();
  let x = seed % 2147483647;
  const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const start = Math.max(10 * 60, Math.ceil((min + 30) / 60) * 60);
  const list = $("#free-list");
  list.replaceChildren();
  let shown = 0;
  for (let m = 10 * 60; m <= 21 * 60; m += 60) {
    const mats = Math.floor(rnd() * 6), chairs = Math.floor(rnd() * 5);   // always draw, so a slot keeps its numbers all day
    if (m < start || shown >= 6) continue;      // the next 6 hours only
    shown++;
    const hh = `${String(m / 60).padStart(2, "0")}:00`;
    const li = document.createElement("li");
    const full = mats === 0 && chairs === 0;
    li.className = full ? "full" : "";
    const a = document.createElement(full ? "span" : "a");
    if (!full) a.href = msg(["Booking request / ขอจองคิวนวด", `Today / วันนี้ ${hh}`, "Massage / นวด: ", "People / จำนวน: "]);
    a.innerHTML = `<b>${hh}</b><span>${full ? t("Full", "เต็ม") : t(`${mats} mats · ${chairs} foot`, `เสื่อ ${mats} · เท้า ${chairs}`)}</span>`;
    li.append(a);
    list.append(li);
  }
  $("#free-empty").hidden = shown > 0;
}

/* ---------- 3. FAQ: one open at a time is not forced; details/summary works with no script ---------- */

I18N.onChange(() => { renderAche(); renderFree(); });
let saved = "en";
try { saved = localStorage.getItem("massage-lang") === "th" ? "th" : "en"; } catch (e) {}
I18N.set(saved);
