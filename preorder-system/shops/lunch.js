// The shop's settings: lunch boxes for offices. Every field is explained in bakery.js.
const SHOP = {
  type: 'lunch',
  name: { th: 'ครัวมะลิ', en: 'Krua Mali' },
  lineId: '',
  phone: '',
  lang: 'th',

  hours: [null, '11:00-14:00', '11:00-14:00', '11:00-14:00', '11:00-14:00', '11:00-14:00', null],
  step: 30,
  lastPickup: 30,
  rounds: ['11:00', '11:30', '12:00', '12:30', '13:00', '13:30'],
  closed: {
    '2026-12-10': { th: 'วันรัฐธรรมนูญ', en: 'Constitution Day' },
    '2026-12-31': { th: 'หยุดปีใหม่', en: 'New Year break' },
    '2027-01-01': { th: 'หยุดปีใหม่', en: 'New Year break' },
  },

  daysAhead: 30,
  count: 'open',
  cutoff: '15:00',
  big: { group: 'box', from: 10, days: 2 },

  groups: [
    { id: 'box', th: 'ข้าวกล่อง', en: 'Lunch boxes', unit: { th: 'กล่อง', en: 'boxes' }, perDay: 60, perOrder: 30 },
    { id: 'add', th: 'เพิ่มในชุด', en: 'Extras',      unit: { th: 'ชิ้น', en: 'extras' }, perDay: 0, perOrder: 60, extra: true },
  ],

  menu: [
    { id: 'chicken', th: 'ข้าวมันไก่',                  en: 'Chicken rice (khao man gai)',               price: 60, group: 'box', days: 1 },
    { id: 'stirfry', th: 'ไก่ผัดผักราดข้าว',            en: 'Stir-fried chicken and vegetables on rice', price: 65, group: 'box', days: 1 },
    { id: 'prawn',   th: 'ข้าวผัดกุ้ง',                 en: 'Prawn fried rice',                          price: 75, group: 'box', days: 1 },
    { id: 'egg',     th: 'ข้าวไข่ดาว กับข้าวประจำวัน',  en: 'Fried egg rice with the dish of the day',   price: 55, group: 'box', days: 1 },
    { id: 'three',   th: 'ชุดกับข้าว 3 อย่าง แบ่งช่อง', en: 'Three-dish box',                            price: 85, group: 'box', days: 1 },
    { id: 'soup',    th: 'ชุดซุป ข้าว ผักลวก',          en: 'Soup, rice and blanched vegetables',        price: 70, group: 'box', days: 1, on: [1, 3, 5] },
    { id: 'fruit',   th: 'ชุดผลไม้ตามฤดู ถ้วยเล็ก',     en: 'Seasonal fruit cup',                        price: 30, group: 'add', days: 1 },
    { id: 'water',   th: 'น้ำดื่ม',                     en: 'Drinking water',                            price: 10, group: 'add', days: 1 },
  ],
  flavours: [],

  deliver: { th: 'ส่งที่ออฟฟิศ (ลูกค้าเรียก Grab หรือ LINE MAN)', en: 'Rider to my office (I book Grab or LINE MAN)', fee: 0, from: 1 },
  pay: [
    { id: 'transfer', th: 'โอนก่อนวันส่ง', en: 'Transfer before the day', before: 100 },
    { id: 'cash', th: 'เงินสดตอนรับกล่อง', en: 'Cash when I receive the boxes', before: 0 },
  ],
  payHow: { th: 'ร้านส่งเลขพร้อมเพย์ให้หลังยืนยันออเดอร์', en: 'The shop sends its PromptPay number after it confirms the order' },

  holdHours: 12,
  cancelBefore: 1200,
  keepDays: 90,
  foreignPhones: false,
  summaryHour: 15,                // right after the cut-off: the cook list for tomorrow is final. The message says so when a list isn't
  limits: { alerts10min: 15, alertsDay: 60, orders10min: 40, ordersDay: 200, openPerPhone: 3, waiting: 25 },

  theme: {
    ink: '#1F5A43', page: '#F6F9F2', accent: '#1F5A43', soft: '#F8E8BF',
    font: '"IBM Plex Sans Thai", sans-serif', title: '"Mitr", "IBM Plex Sans Thai", sans-serif',
    fonts: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&family=Mitr:wght@400;500&display=swap',
  },
};
