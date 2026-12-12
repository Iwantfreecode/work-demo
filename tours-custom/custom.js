/* Custom page: the trip picker, the route tabs (they light up the route on the chart) and the sea-by-month strip.
   Nothing is sent anywhere. Edit the words in TRIPS and MONTHS. */
const $ = (id) => document.getElementById(id);
const t = (en, th) => I18N.t(en, th);

const TRIPS = {
  "4islands": { en: "4 Islands", th: "4 เกาะ" },
  hong: { en: "Hong Islands", th: "หมู่เกาะห้อง" },
  sunset: { en: "Sunset and plankton", th: "พระอาทิตย์ตกและแพลงก์ตอน" },
};

/* ---------- Picker: each answer gives points to trips, and a reason ---------- */
const RULES = {
  who: {
    couple:  { sunset: 2, hong: 1, why: { sunset: ["Couples' favourite: sunset from the boat, dinner on the sand", "คู่รักชอบที่สุด: ดูพระอาทิตย์ตกบนเรือ กินข้าวบนหาด"] } },
    kids:    { "4islands": 3, why: { "4islands": ["Short hops between islands, shallow water at the sandbar", "นั่งเรือช่วงสั้น ๆ ทะเลแหวกน้ำตื้น เด็กเล่นได้"] } },
    friends: { "4islands": 1, hong: 1, sunset: 1 },
    solo:    { hong: 1, "4islands": 1, why: { hong: ["Small group, easy to join on your own", "กลุ่มเล็ก มาคนเดียวก็จอยได้สบาย"] } },
  },
  want: {
    beach:  { "4islands": 3, why: { "4islands": ["The famous beaches: Phra Nang, the Tup sandbar, Poda", "หาดดังครบ: พระนาง ทะเลแหวก ปอดะ"] } },
    swim:   { hong: 2, "4islands": 1, why: { hong: ["Clearest water and the best snorkelling at Hong beach", "น้ำใสที่สุด ดำน้ำตื้นที่หาดเกาะห้องดีที่สุด"] } },
    quiet:  { hong: 3, why: { hong: ["Further out, fewer boats, a lagoon inside the cliffs", "ไกลฝั่ง เรือน้อย มีลากูนในหน้าผา"] } },
    sunset: { sunset: 4, why: { sunset: ["The only trip that stays out for the sunset and the glowing plankton", "ทริปเดียวที่อยู่ดูพระอาทิตย์ตกและแพลงก์ตอนเรืองแสง"] } },
  },
  sea: {
    fine: {},
    sick: { "4islands": 2, sunset: 1, hong: -3, why: { "4islands": ["Stays close to the shore: the calmest ride", "แล่นใกล้ฝั่ง คลื่นน้อยที่สุด"] } },
  },
  time: {
    day:  { "4islands": 1, hong: 1, sunset: -4 },
    late: { sunset: 5, "4islands": -3, hong: -3, why: { sunset: ["Pickup at 15:00, back by 20:00", "รับ 15:00 กลับถึง 20:00"] } },
  },
};
let pick = "4islands";
function suggest() {
  const f = new FormData($("quiz"));
  const score = { "4islands": 0, hong: 0, sunset: 0 }, reasons = { "4islands": [], hong: [], sunset: [] };
  for (const [q, opts] of Object.entries(RULES)) {
    const r = opts[f.get(q)] || {};
    for (const k of Object.keys(score)) if (r[k]) score[k] += r[k];
    for (const [k, w] of Object.entries(r.why || {})) reasons[k].push(w);
  }
  const order = Object.keys(score).sort((a, b) => score[b] - score[a]);
  pick = order[0];
  $("a-name").textContent = t(TRIPS[pick].en, TRIPS[pick].th);
  const why = reasons[pick].length ? reasons[pick] : [["A good all-round day out", "เที่ยวได้ครบในวันเดียว"]];
  $("a-why").replaceChildren(...why.map(([en, th]) => { const li = document.createElement("li"); li.textContent = t(en, th); return li; }));
  const second = order[1];
  $("a-alt").textContent = score[second] > 0
    ? t(`Also good for you: ${TRIPS[second].en}.`, `อีกทริปที่เหมาะ: ${TRIPS[second].th}`)
    : (f.get("sea") === "sick" && pick !== "hong" ? t("We would skip the Hong Islands: 40 minutes of open sea.", "ไม่แนะนำเกาะห้อง: ต้องข้ามทะเลเปิด 40 นาที") : "");
  $("a-go").href = "#routes";
}
$("quiz").addEventListener("change", suggest);
$("a-go").addEventListener("click", () => openTab(pick));

/* ---------- Route tabs + chart ---------- */
const tabs = [...document.querySelectorAll('[role="tab"]')];
function openTab(k, focus) {
  tabs.forEach((b) => {
    const on = b.dataset.k === k;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    $("p-" + b.dataset.k).hidden = !on;
    if (on && focus) b.focus();
  });
  const chart = $("chart");
  chart.dataset.on = k;
  chart.querySelectorAll(".stop").forEach((g) => g.classList.toggle("on", g.dataset.r === "all" || g.dataset.r.split(" ").includes(k)));
}
tabs.forEach((b, i) => {
  b.addEventListener("click", () => openTab(b.dataset.k));
  b.addEventListener("keydown", (e) => {       // arrow keys move between tabs
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (d) { e.preventDefault(); openTab(tabs[(i + d + tabs.length) % tabs.length].dataset.k, true); }
  });
});

/* ---------- Sea by month (from the captain's logbook; edit here) ---------- */
const MONTHS = [
  ["calm", "Jan", "ม.ค.", "Flat sea, clear water. The busiest month: book 2–3 days ahead.", "ทะเลเรียบ น้ำใส คนเยอะที่สุด จองล่วงหน้า 2–3 วัน"],
  ["calm", "Feb", "ก.พ.", "Flat sea, clear water. Hot middays: bring a hat.", "ทะเลเรียบ น้ำใส กลางวันร้อน เอาหมวกไปด้วย"],
  ["calm", "Mar", "มี.ค.", "Calm and hot. The clearest water of the year.", "ทะเลเรียบ ร้อน น้ำใสที่สุดของปี"],
  ["calm", "Apr", "เม.ย.", "Calm and very hot. Songkran week is busy.", "ทะเลเรียบ ร้อนมาก ช่วงสงกรานต์คนเยอะ"],
  ["mixed", "May", "พ.ค.", "Rains start. Most days fine in the morning.", "เริ่มมีฝน ส่วนใหญ่ช่วงเช้าออกได้"],
  ["rough", "Jun", "มิ.ย.", "Green season. Some days the captain cancels: new day or full refund.", "หน้ามรสุม บางวันกัปตันยกเลิก เลื่อนวันหรือคืนเงินเต็ม"],
  ["rough", "Jul", "ก.ค.", "Green season. Hong trips cancelled more often than 4 Islands.", "หน้ามรสุม ทริปเกาะห้องยกเลิกบ่อยกว่า 4 เกาะ"],
  ["rough", "Aug", "ส.ค.", "Green season. Fewer people, quiet beaches on good days.", "หน้ามรสุม คนน้อย วันที่ออกได้หาดเงียบมาก"],
  ["rough", "Sep", "ก.ย.", "The wettest month. Book one day at a time.", "ฝนตกมากที่สุด จองทีละวัน"],
  ["mixed", "Oct", "ต.ค.", "Getting better. Afternoons can be stormy.", "เริ่มดีขึ้น ช่วงบ่ายอาจมีพายุ"],
  ["calm", "Nov", "พ.ย.", "Sea calms down, water clears. A great month.", "ทะเลเริ่มเรียบ น้ำเริ่มใส เดือนที่ดี"],
  ["calm", "Dec", "ธ.ค.", "Flat sea and clear water. Christmas week fills up fast.", "ทะเลเรียบ น้ำใส ช่วงคริสต์มาสเต็มเร็ว"],
];
const thaiMonth = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", month: "numeric" }).format(new Date())) - 1;
function months() {
  $("month-bars").replaceChildren(...MONTHS.map(([kind, en, th], i) => {
    const d = document.createElement("div");
    d.className = `m ${kind}${i === thaiMonth ? " now" : ""}`;
    d.innerHTML = `<i></i><span>${t(en, th)}</span>`;
    return d;
  }));
  const [, en, th, nEn, nTh] = MONTHS[thaiMonth];
  $("month-note").innerHTML = `<b>${t("This month, " + en, "เดือนนี้ " + th)}:</b> ${t(nEn, nTh)}`;
}

function redraw() { suggest(); months(); }
I18N.onChange(redraw);
let saved = "en";
try { saved = localStorage.getItem("tours-lang") === "th" ? "th" : "en"; } catch (e) {}
openTab("4islands");
I18N.set(saved);
