// The shop's settings: nail studio. Every field is explained in salon.js.
const SHOP = {
  type: 'nails',
  name: { th: 'ปลายนิ้ว เนลสตูดิโอ', en: 'Plai Niw Nail Studio' },
  lineId: '',
  phone: '',
  lang: 'th',

  hours: ['10:00-20:00', '10:00-20:00', null, '10:00-20:00', '10:00-20:00', '10:00-20:00', '10:00-20:00'],
  lastStart: 0,
  closed: {
    '2026-12-31': { th: 'หยุดสิ้นปี', en: 'Year-end break' },
    '2027-01-01': { th: 'หยุดปีใหม่', en: 'New Year' },
  },

  step: 30,
  clean: 10,
  lead: 60,
  daysAhead: 14,
  holdHours: 24,
  changeBefore: 180,
  maxPeople: 1,
  keepDays: 90,
  foreignPhones: false,

  services: [
    { id: 'gel',   th: 'ทาสีเจลมือ',              en: 'Gel colour, hands',             min: 60,  price: 350,  from: true },
    { id: 'gelft', th: 'ทาสีเจลเท้า',             en: 'Gel colour, feet',              min: 60,  price: 400,  from: true, place: 'basin' },
    { id: 'both',  th: 'ทาสีเจลมือและเท้า',        en: 'Gel colour, hands and feet',    min: 120, price: 700,  from: true, place: 'basin' },
    { id: 'pvc',   th: 'ต่อเล็บ PVC พร้อมทาสีเจล',  en: 'PVC extensions, gel colour',    min: 120, price: 800,  from: true, deposit: 300, tomorrow: true },
    { id: 'gelx',  th: 'ต่อเล็บเจล',              en: 'Gel extensions',                min: 150, price: 1200, from: true, deposit: 300, tomorrow: true },
    { id: 'trim',  th: 'ตัดแต่งเล็บ ดูแลหนัง',      en: 'Nail trim and cuticle care',    min: 30,  price: 200,  from: true },
    { id: 'hspa',  th: 'สปามือ',                  en: 'Hand spa',                      min: 45,  price: 350,  from: true },
    { id: 'fspa',  th: 'สปาเท้า',                  en: 'Foot spa',                      min: 60,  price: 450,  from: true, place: 'basin' },
  ],
  // Extra choices. The first one is what customers get if they pick nothing.
  // level = how hard it is. A tech only gets the booking if level[...] in staff is at least that high.
  options: [
    { id: 'art', th: 'ลายเล็บ', en: 'Design', for: ['gel', 'gelft', 'both', 'pvc', 'gelx'], choices: [
      { id: 'plain',  th: 'สีพื้น',   en: 'Plain',    min: 0,  price: 0,   level: 0 },
      { id: 'simple', th: 'ลายเรียบ', en: 'Simple',   min: 15, price: 150, level: 1 },
      { id: 'medium', th: 'ลายกลาง', en: 'Medium',   min: 30, price: 300, level: 2 },
      { id: 'full',   th: 'ลายเต็ม',  en: 'Full art', min: 60, price: 500, level: 3 } ] },
    { id: 'off', th: 'ของเดิมบนเล็บ', en: 'On your nails now', for: ['gel', 'gelft', 'both', 'pvc', 'gelx', 'hspa'], choices: [
      { id: 'none', th: 'เล็บเปล่า',     en: 'Bare nails',      min: 0,  price: 0 },
      { id: 'gel',  th: 'เจลเก่า',      en: 'Old gel',         min: 20, price: 100 },
      { id: 'ext',  th: 'เล็บต่อเก่า',    en: 'Old extensions',  min: 30, price: 200 } ] },
  ],
  staffWord: { th: 'ช่าง', en: 'Nail tech' },
  staff: [
    { id: 'nan',  th: 'พี่แนน', en: 'Nan',  can: ['gel', 'gelft', 'both', 'trim', 'hspa', 'pvc'],  level: { art: 3 }, off: [],  rest: '13:00-14:00' },
    { id: 'mew',  th: 'พี่มิว', en: 'Mew',  can: ['gel', 'pvc', 'gelx', 'trim'],                   level: { art: 3 }, off: [1], rest: '12:30-13:30' },
    { id: 'toey', th: 'ใบเตย', en: 'Toey', can: ['gel', 'gelft', 'both', 'trim', 'hspa', 'fspa'],  level: { art: 1 }, off: [4], rest: '14:00-15:00' },
  ],
  askFemale: false,
  places: [
    { id: 'b1', type: 'basin', th: 'เก้าอี้สปาเท้า 1', en: 'Foot chair 1' },
    { id: 'b2', type: 'basin', th: 'เก้าอี้สปาเท้า 2', en: 'Foot chair 2' },
  ],

  limits: { alerts10min: 10, alertsDay: 40, bookings10min: 40, bookingsDay: 200, openPerPhone: 2, waiting: 25 },
  summaryHour: 20,
  depositHow: { th: 'ร้านส่งเลขพร้อมเพย์ให้ทาง LINE หรือโทรศัพท์', en: 'the shop sends its PromptPay number by LINE or phone' },

  theme: { ink: '#1E1B1A', page: '#F5F3F0', accent: '#8A1B33', soft: '#F6E3E6',
           font: '"IBM Plex Sans Thai", sans-serif', title: '"Bai Jamjuree", sans-serif',
           fonts: 'https://fonts.googleapis.com/css2?family=Bai+Jamjuree:wght@600&family=IBM+Plex+Sans+Thai:wght@400;600&display=swap' },
};
