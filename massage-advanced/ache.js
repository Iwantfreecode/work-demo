/* Ruen Sabai, Advanced plan: the "where does it ache?" picker from the Custom page. "Book this massage" picks it in the booking form (booking.js).
   Nothing is sent from this page. Buttons open LINE with a message already typed (English + Thai). */
const LINE = "../line-demo/?text=";   // demo page. A real job uses https://line.me/R/oaMessage/<the shop's id>/?
const t = (en, th) => I18N.t(en, th);
const $ = (s) => document.querySelector(s);

/* ---------- 1. Where does it ache? ----------
   Each choice suggests one massage, with a second option. Edit the words and prices here. */
const ACHES = {
  legs: {
    pick: { id: "foot", en: "Foot massage with a warm soak", th: "นวดเท้า แช่เท้าน้ำอุ่น", min: 60, price: 300 },
    alt:  { en: "Thai and foot combo", th: "นวดไทยและนวดเท้า", min: 120, price: 550 },
    why:  ["Pressure points on the soles and calves, after a day on temple steps and market streets. You stay dressed and sit in a reclining chair.",
           "กดจุดฝ่าเท้าและน่อง หลังเดินขึ้นบันไดวัดและเดินตลาดมาทั้งวัน ไม่ต้องเปลี่ยนชุด นั่งบนเก้าอี้เอนนวด"],
  },
  back: {
    pick: { id: "thai90", en: "Thai massage", th: "นวดไทย", min: 90, price: 450 },
    alt:  { en: "Herbal compress", th: "นวดประคบสมุนไพร", min: 90, price: 750 },
    why:  ["Stretches and palm pressure along the back and hips, after a heavy backpack or a long bus ride. Ask for “soft” the first time.",
           "ยืดเส้นและกดด้วยฝ่ามือตามแนวหลังและสะโพก หลังแบกเป้หนักหรือนั่งรถนาน ครั้งแรกขอแบบเบาก่อน"],
  },
  neck: {
    pick: { id: "neck", en: "Neck, back and shoulders", th: "นวดคอ บ่า ไหล่ หลัง", min: 60, price: 350 },
    alt:  { en: "Head and face", th: "นวดศีรษะและหน้า", min: 30, price: 200 },
    why:  ["For stiff shoulders after a night flight or hours on a phone. Seated or lying down, your choice.",
           "สำหรับบ่าไหล่ตึงหลังนั่งเครื่องบินกลางคืนหรือก้มดูมือถือนาน นั่งหรือนอนก็ได้"],
  },
  trek: {
    pick: { id: "thai120", en: "Thai massage, strong", th: "นวดไทยแบบแรง", min: 120, price: 600 },
    alt:  { en: "Herbal compress", th: "นวดประคบสมุนไพร", min: 90, price: 750 },
    why:  ["Long, firm work on the legs and lower back after trekking or Muay Thai. Ask for Lek.",
           "นวดแรงและนานที่ขาและหลังล่าง หลังเดินป่าหรือชกมวย ขอเล็กได้"],
  },
  relax: {
    pick: { id: "aroma", en: "Aroma oil massage", th: "นวดน้ำมันอโรมา", min: 90, price: 700 },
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
  b.href = "#book";
  b.dataset.svc = a.pick.id;
  b.textContent = t(`Book this massage, ${a.pick.min} minutes`, `จองการนวดนี้ ${a.pick.min} นาที`);
}
document.querySelectorAll(".aches button").forEach((b) => b.addEventListener("click", () => {
  const was = b.getAttribute("aria-pressed") === "true";
  document.querySelectorAll(".aches button").forEach((x) => x.setAttribute("aria-pressed", "false"));
  b.setAttribute("aria-pressed", String(!was));
  renderAche();
  if (!was && matchMedia("(max-width: 759px)").matches) $("#suggest").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}));

/* "Book this massage": tick the same massage in step 1 of the booking form, then jump there */
document.querySelector(".s-book").addEventListener("click", (e) => {
  const r = document.querySelector(`#b-svc input[value="${e.currentTarget.dataset.svc}"]`);
  if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
});
I18N.onChange(renderAche);
