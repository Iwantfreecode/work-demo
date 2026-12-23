// The shop's settings: home bakery. This is the only file that changes per shop.
// It is public (the order page loads it): no phone lists, tokens or codes in here.
const SHOP = {
  type: 'bakery',
  name: { th: 'นวล เบคส์', en: 'Nuan Bakes' },
  lineId: '',                     // the shop's LINE OA id ('@shop'), for "Tell me on LINE". '' = no such button
  phone: '',                      // shown when it is too late to change something online. '' = not shown
  lang: 'th',                     // the page opens in this language

  // ---- when customers can pick up ----
  // Sunday first. null = closed that weekday
  hours: ['10:00-18:00', null, null, '10:00-18:00', '10:00-18:00', '10:00-18:00', '10:00-18:00'],
  step: 30,                       // minutes between pickup times
  lastPickup: 30,                 // the last pickup is this many minutes before closing
  rounds: [],                     // fixed times instead of hours and step, such as ['11:00', '12:00']. [] = use hours
  // Days off known in advance. The owner adds more in LINE: ปิด 31/12
  closed: {
    '2026-12-31': { th: 'พักปีใหม่', en: 'New Year break' },
    '2027-01-01': { th: 'พักปีใหม่', en: 'New Year break' },
    '2027-01-02': { th: 'พักปีใหม่', en: 'New Year break' },
  },

  // ---- how early to order ----
  daysAhead: 45,                  // customers can order up to this many days ahead
  count: 'days',                  // what a "day of notice" is: 'days' = every day, 'open' = only days the shop is open
  cutoff: '',                     // '15:00' = an order after 15:00 counts as sent the next day. '' = no cut-off
  big: null,                      // { group: 'box', from: 10, days: 2 } = 10 boxes or more need 2 days

  // ---- how much per day ----
  // perDay: most in one day, all customers together. 0 = no limit
  // perOrder: most in one online order (more = the customer contacts the shop). extra: true = can't be ordered alone
  groups: [
    { id: 'cake', th: 'เค้กและทาร์ต', en: 'Cakes and tarts', unit: { th: 'ก้อน', en: 'cakes' }, perDay: 4, perOrder: 3 },
    { id: 'box',  th: 'กล่องขนม',     en: 'Boxes',           unit: { th: 'กล่อง', en: 'boxes' }, perDay: 10, perOrder: 6 },
  ],

  // days = days of notice (1 or more). ask = what to ask for each piece: flavour, text (on the cake), design (in words)
  // perDay = a limit of its own on top of the group's. on: [5, 6] = only on Friday and Saturday (0 = Sunday)
  menu: [
    { id: 'tart',    th: 'ทาร์ตผลไม้รวม 6 นิ้ว',         en: 'Mixed fruit tart, 6 in',       price: 590,  group: 'cake', days: 3 },
    { id: 'butter',  th: 'เค้กเนยสด 1 ปอนด์',             en: 'Butter cake, 1 lb',            price: 390,  group: 'cake', days: 3, ask: ['text'] },
    { id: 'rainbow', th: 'เค้กเลเยอร์สีรุ้ง 2 ปอนด์',     en: 'Rainbow layer cake, 2 lb',     price: 890,  group: 'cake', days: 3, ask: ['text'] },
    { id: 'custom1', th: 'เค้กวันเกิดตามแบบ 1 ปอนด์',     en: 'Custom birthday cake, 1 lb',   price: 790,  group: 'cake', days: 5, ask: ['flavour', 'text', 'design'] },
    { id: 'custom2', th: 'เค้กวันเกิดตามแบบ 2 ปอนด์',     en: 'Custom birthday cake, 2 lb',   price: 1290, group: 'cake', days: 5, ask: ['flavour', 'text', 'design'], perDay: 2 },
    { id: 'cupcake', th: 'คัพเค้กช็อกโกแลต กล่อง 6 ชิ้น', en: 'Chocolate cupcakes, box of 6', price: 360,  group: 'box',  days: 2 },
    { id: 'brownie', th: 'บราวนี่หน้านิ่ม กล่อง 9 ชิ้น',  en: 'Fudgy brownies, box of 9',     price: 320,  group: 'box',  days: 2 },
    { id: 'cookie',  th: 'คุกกี้ช็อกชิป กล่อง 12 ชิ้น',   en: 'Choc-chip cookies, box of 12', price: 280,  group: 'box',  days: 2 },
  ],
  flavours: [
    { id: 'choc', th: 'ช็อกโกแลต', en: 'Chocolate' },
    { id: 'vanilla', th: 'วานิลลา', en: 'Vanilla' },
    { id: 'pandan', th: 'ใบเตย', en: 'Pandan' },
    { id: 'orange', th: 'ส้ม', en: 'Orange' },
    { id: 'thaitea', th: 'ชาไทย', en: 'Thai tea' },
  ],

  // ---- pickup, delivery, money ----
  // null = pickup only. fee = baht added to the order, from = fewest pieces (extras not counted) for delivery
  deliver: null,
  // before = percent to transfer before the day (50 = half as a deposit, 0 = everything on the day)
  pay: [
    { id: 'transfer', th: 'โอนมัดจำครึ่งหนึ่ง ที่เหลือจ่ายตอนรับ', en: 'Half by transfer as a deposit, the rest at pickup', before: 50 },
  ],
  payHow: { th: 'ร้านส่งเลขพร้อมเพย์ให้หลังยืนยันวันรับ', en: 'The shop sends its PromptPay number after it confirms the day' },

  // ---- the rest ----
  holdHours: 24,                  // an order nobody answered keeps its place for this long
  cancelBefore: 2880,             // customers can cancel online until this many minutes before (2880 = 2 days), and never after the cut-off of the day before
  keepDays: 90,                   // names, phones, addresses and notes are removed this many days after the pickup day. 0 = never
  foreignPhones: false,           // true = numbers from other countries are fine too
  summaryHour: 19,                // the evening message in LINE: what to make for the next open day
  // Fake-order protection. Explained in SETUP.md. waiting = most unanswered orders at once
  limits: { alerts10min: 10, alertsDay: 40, orders10min: 40, ordersDay: 150, openPerPhone: 2, waiting: 25 },

  theme: {
    ink: '#5E1230', page: '#FBF6F3', accent: '#8E1F45', soft: '#F6E3DF',
    font: '"IBM Plex Sans Thai", sans-serif', title: '"Noto Serif Thai", "IBM Plex Sans Thai", serif',
    fonts: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&family=Noto+Serif+Thai:wght@500;600&display=swap',
  },
};
