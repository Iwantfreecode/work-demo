/* A made-up shop for any demo, with every field filled in. Used by the tests. */
const fs = require("fs"), os = require("os"), path = require("path");
const sharp = require("sharp"), B = require("../build.js");
const ANSWERS = "ร้านทดสอบ Zed Shop\nไลน์ @zedshop\nเปิด 8.30-17.30 เสาร์อาทิตย์ 9.15-18.00 หยุดวันพุธ\nเมนู ซุปเห็ด 45 ขนมปังกระเทียม 1,250 น้ำส้มคั้น 30\nทำ 30 นาที 1 ชม. 30 นาที 90 เด็ก 700 เหมาลำ 4,500 ลายเพิ่ม 150 โทร +66 81 234 5678 เริ่ม 08:30-15:30 จองก่อน 18:00";

async function shop(demo, lang, booking, preorder) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-")), c = B.worksheet(demo, lang, booking, preorder); fs.mkdirSync(path.join(dir, "photos"));
  await sharp({ create: { width: 1200, height: 1500, channels: 3, background: "#88aa66" } }).jpeg().withExif({ IFD3: { GPSLatitude: "13/1 48/1 7/1" } }).toFile(path.join(dir, "photos", "a.jpg"));
  let i = 0; const word = () => { let k = ++i, s = ""; do { s += "กขคงจชดต"[k % 8]; k = k >> 3; } while (k); return s; };
  Object.assign(c, { url: "https://zed-shop.pages.dev/", shop: "ร้านทดสอบ", line: "@zedshop", lineman: "-", grab: "-", map: "13.1234,100.4321",
    hours: { mon: "08:30-17:30", tue: "8.30 - 17.30", wed: "closed", thu: "08:30-17:30", fri: "08:30-17:30", sat: "09:15-18:00", sun: "09:15-18:00" },
    head: { title: "ร้านทดสอบ", title2: "Zed Shop", description: "ร้านทดสอบ อร่อย", shareTitle: "ร้านทดสอบ", shareText: "มากินกัน" },
    menu: [["ของคาว", "ซุปเห็ด", "Mushroom soup", 45, "best"], ["ของคาว", "ขนมปังกระเทียม", "Garlic bread", 1250, ""], ["น้ำ", "น้ำส้มคั้น", "Fresh orange juice", 30, "", "no"]].map(([group, th, en, price, tag, available]) => ({ group, group2: group === "น้ำ" ? "Drinks" : "Food", th, en, price, tag, available })) });
  if (!("menu" in B.worksheet(demo, lang))) delete c.menu;
  service(c);
  if (c.shop2 != null) { c.shop2 = "Zed Shop"; c.logo = "-"; }
  c.texts.forEach((t) => { for (const k of ["th", "en"]) if (t[k] === "") t[k] = k === "th" ? `ข้อความ${word()}` : `Zed ${word().replace(/./g, (x) => "abcdefgh"["กขคงจชดต".indexOf(x)])} words`; });
  Object.values(c.photos).forEach((p) => Object.assign(p, { use: "a.jpg", alt: "รูปอาหารทดสอบ", alt2: "Test food" }));
  let k = 0; Object.values(c.colours || {}).forEach((v) => { if (!v.use) v.use = "#" + (0x305010 + 0x0101 * ++k).toString(16); });
  (c.code || []).forEach((l) => l.use = l.use || "=");
  const save = () => fs.writeFileSync(path.join(dir, "client.json"), JSON.stringify(c)); save();
  fs.writeFileSync(path.join(dir, "answers.txt"), ANSWERS);
  return { dir, c, save, html: () => fs.readFileSync(path.join(dir, "site", "index.html"), "utf8"), edit: (f, fn) => { const p = path.join(dir, "site", f); fs.writeFileSync(p, fn(fs.readFileSync(p, "utf8"))); } };
}


/* The lists and rules of the service pages, for the demos that have them */
function service(c) {
  if (c.preorder) {
    const cake = c.demo.startsWith("bakery");
    Object.assign(c.preorder, { phone: "081 234 5678", notice: 1, count: "open", cutoff: "15:30", big: { limit: "ของทดสอบ", from: 8, days: 2 }, days: 30, times: cake ? 30 : ["08:30", "18:00"], lastPickup: 0, limits: [{ th: "ของทดสอบ", en: "Zed food", unit: "ชิ้น", unit2: "pieces", perDay: 30, perOrder: 30 }, { th: "น้ำทดสอบ", en: "Zed drinks", unit: "ขวด", unit2: "bottles", perDay: 0, perOrder: 30, extra: "yes" }],
      delivery: { th: "ส่งทดสอบ", en: "Zed delivery", fee: 30, from: 1 }, pay: [{ th: "มัดจำทดสอบ", en: "Zed deposit", before: 90 }, { th: "จ่ายวันรับ", en: "Zed later", before: 0 }], cancelBefore: 24, busyDay: 30, summaryHour: 18, closed: [{ date: "2026-12-26", th: "หยุดหนึ่งวัน", en: "Day off" }] });
    if (cake) { c.preorder.flavours = [{ th: "รสหนึ่ง", en: "Zed one" }, { th: "รสสอง", en: "Zed two" }]; Object.assign(c.menu[1], { ask: ["flavour", "text", "design"], perDay: 1 }); }
    c.menu.forEach((m, i) => { m.limit = i === 2 ? "น้ำทดสอบ" : "ของทดสอบ"; }); c.menu[2].available = "yes";
  }
  if (c.system) {
    const men = c.demo.startsWith("massage"), gel = ["ซุปเห็ด", "ขนมปังกระเทียม"];
    Object.assign(c.system, { phone: "081 234 5678", notice: 90, lastStart: "finish", clean: 10, changeBefore: 90, busyDay: 8, foreignPhones: men ? "yes" : "no", people: men ? 2 : 1, closed: [{ date: "2026-12-26", th: "หยุดหนึ่งวัน", en: "Day off" }],
      staff: [{ th: "ช่างหนึ่ง", en: "Zed One", can: "all", off: [], rest: "12:30-13:30", level: 1 }, { th: "ช่างสอง", en: "Zed Two", can: gel, off: ["thu"], rest: "-", hours: "10:00-16:00", level: 0 }],
      places: [{ type: "bed", th: "เตียงหนึ่ง", en: "Zed bed" }, { type: "bed", th: "เตียงสอง", en: "Zed bed" }] });
    if (men) { c.system.askFemale = "yes"; c.system.staff.forEach((s, i) => { s.female = i ? "yes" : "no"; }); }
    if ("designs" in c.system) Object.assign(c.system, { designs: [{ th: "ลายหนึ่ง", en: "Zed plain", price: 0, minutes: 0, level: 0 }, { th: "ลายสอง", en: "Zed fancy", price: 150, minutes: 30, level: 1 }], designsFor: gel, removal: [{ th: "ของเก่าหนึ่ง", en: "Zed old", price: 150, minutes: 30 }], removalFor: gel });
    c.menu[0].place = "bed"; Object.assign(c.menu[1], { deposit: 90, tomorrow: "yes", minutes: 90, from: "yes" }); c.menu[0].minutes = 30; c.menu[2].minutes = 60;
  }
  const has = (k) => k in c, ex = (o) => { for (const [k, v] of Object.entries(o)) if (has(k)) c[k] = v; };
  if (has("booking") || has("lastBooking")) c.menu.forEach((m, i) => Object.assign(m, { minutes: [30, 90, 60][i], from: i === 1 ? "yes" : "", note: i ? "" : "ใส่หมายเหตุ", note2: i ? "" : "With a note" }));
  if (/^tours/.test(c.demo) && c.menu) c.menu.forEach((m) => Object.assign(m, { kid: 700 }));
  if (has("booking")) Object.assign(c.booking, { notice: 60, lastStart: /^rivercafe/.test(c.demo) ? 60 : "finish", longMinutes: 90, longDays: 1 });
  ex({ whatsapp: "+66 81 234 5678", instagram: "https://www.instagram.com/zedshop/", lastBooking: 60, sunset: "=", people: 4, boat: 8,
    staff: [{ th: "ช่างหนึ่ง", en: "Zed One" }, { th: "ช่างสอง", en: "Zed Two" }], seats: [{ th: "ในร้านทดสอบ", en: "Zed inside" }, { th: "นอกร้านทดสอบ", en: "Zed outside" }],
    designs: [{ th: "ลายหนึ่ง", en: "Zed plain", price: 0, minutes: 0 }, { th: "ลายสอง", en: "Zed fancy", price: 150, minutes: 30 }], removal: [{ th: "ของเก่าหนึ่ง", en: "Zed old", price: 150, minutes: 30 }],
    pickup: [{ area: "Zed town", time: "08:30", extra: "Zed free" }], areas: [{ th: "ย่านหนึ่ง", en: "Zed north", before: 30, extra: 0 }, { th: "ย่านสอง", en: "Zed south", before: 60, extra: 150 }],
    tours: [{ th: "ทริปหนึ่ง", en: "Zed trip", time: "08:30-15:30", runs: "daily", adult: 1250, child: 700, whole: 4500, askBy: { days: 1, time: "18:00" }, tag: "ใหม่", tag2: "New", photo: "a.jpg", alt: "รูปทดสอบ", alt2: "Test", plan: [{ time: "08:30", th: "ออกเรือ", en: "Zed leaves" }] },
      { th: "ทริปสอง", en: "Zed second", time: "15:30-18:00", runs: ["sat", "sun"], adult: 1250, child: "-", whole: "-", askBy: { days: 0, time: "08:30" }, tag: "", tag2: "", photo: "-", plan: [] }] });
}
module.exports = { shop };
