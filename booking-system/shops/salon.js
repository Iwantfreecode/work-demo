// The shop's settings: hair salon / barber.
// ONE file for both sides: the booking page reads it, and build.js puts the same file into the script. Nothing is typed twice.
// It is public (the page loads it), so no phone lists, tokens or codes in here.
const SHOP = {
  type: 'salon',
  name: { th: 'บ้านกรรไกร', en: 'Baan Kankrai' },
  lineId: '',                          // the shop's LINE OA id, such as '@318qcicc'. '' = no LINE buttons on the page
  phone: '',                           // shown when a customer must call. '' = not shown
  lang: 'th',                          // the language the page opens in: 'th' or 'en'

  // Opening hours, Sunday first. null = closed that weekday. Closing can be '24:00' at the latest.
  hours: ['10:00-20:00', '10:00-20:00', '10:00-20:00', null, '10:00-20:00', '10:00-20:00', '10:00-20:00'],
  lastStart: 60,                       // last booking starts this many minutes before closing. 0 = only "must finish by closing"
  closed: {                            // single closed days. The owner can also type "ปิด 25/12" in LINE later on
    '2026-12-31': { th: 'หยุดสิ้นปี', en: 'Year-end break' },
    '2027-01-01': { th: 'หยุดปีใหม่', en: 'New Year' },
  },

  step: 30,                            // start times every 30 minutes
  clean: 10,                           // minutes to clean up after each customer
  lead: 60,                            // book at least this many minutes ahead
  daysAhead: 14,                       // book up to this many days ahead
  holdHours: 24,                       // an unanswered booking keeps its time this long, then others can take it
  changeBefore: 180,                   // customers can cancel or move online until this many minutes before
  maxPeople: 1,                        // most people in one booking
  keepDays: 90,                        // names and phones are removed this many days after the visit
  foreignPhones: false,                // true = accept numbers from other countries (+44 ...)

  // One line per service. min = minutes, from = the price is a starting price,
  // deposit = baht the shop asks for after confirming, tomorrow = cannot be booked for today
  services: [
    { id: 'men',    th: 'ตัดผมชาย',               en: "Men's haircut",                 min: 40,  price: 200 },
    { id: 'menw',   th: 'ตัดผมชาย สระ',           en: "Men's haircut and wash",        min: 60,  price: 280 },
    { id: 'shave',  th: 'โกนหนวดผ้าร้อน',         en: 'Hot-towel shave',               min: 45,  price: 250 },
    { id: 'kids',   th: 'ตัดผมเด็ก ไม่เกิน 12 ปี', en: "Kids' haircut (under 12)",      min: 30,  price: 150 },
    { id: 'women',  th: 'ตัดผมหญิง สระ ไดร์',      en: "Women's cut, wash, blow-dry",   min: 60,  price: 450 },
    { id: 'blow',   th: 'สระ ไดร์',               en: 'Wash and blow-dry',             min: 45,  price: 250 },
    { id: 'colour', th: 'ทำสีทั้งหัว',             en: 'Full colour',                   min: 150, price: 1500, from: true, deposit: 300, tomorrow: true },
    { id: 'perm',   th: 'ดัดผม',                  en: 'Perm',                          min: 180, price: 1800, from: true, deposit: 300, tomorrow: true },
  ],
  options: [],                         // extra choices that add time and price, see nails.js
  // can = services this person does, off = weekdays off (0 = Sunday), rest = daily break,
  // hours = only when this person works shorter hours than the shop, such as '14:00-20:00'
  staffWord: { th: 'ช่าง', en: 'Barber' },
  staff: [
    { id: 'ton',  th: 'พี่ต้น', en: 'Ton',  can: ['men', 'menw', 'shave', 'kids'],           off: [],  rest: '13:00-14:00' },
    { id: 'fon',  th: 'พี่ฝน', en: 'Fon',  can: ['women', 'blow', 'colour', 'perm', 'men'], off: [1], rest: '12:30-13:30' },
    { id: 'boss', th: 'บอส',   en: 'Boss', can: ['men', 'menw', 'kids', 'shave'],           off: [0], rest: '14:00-15:00' },
  ],
  askFemale: false,                    // true = customers can ask for a female therapist (staff need female: true)
  places: [],                          // rooms, beds or chairs that can run out, see massage.js and nails.js

  // Fake-booking limits. alertsDay = about 3 times a busy day; on LINE's free plan (300 messages a month) keep it at 60 or less.
  // waiting = most unanswered bookings that may hold a time at once. Then online booking pauses until the shop answers some
  limits: { alerts10min: 10, alertsDay: 40, bookings10min: 40, bookingsDay: 200, openPerPhone: 2, waiting: 25 },
  summaryHour: 20,                     // the daily LINE message (tomorrow's bookings) and customer reminders go out at this hour
  depositHow: { th: 'ร้านส่งเลขพร้อมเพย์ให้ทาง LINE หรือโทรศัพท์', en: 'the shop sends its PromptPay number by LINE or phone' },

  theme: { ink: '#151413', page: '#F4F2EE', accent: '#8C2B25', soft: '#F0DEDA',
           font: '"Noto Sans Thai", sans-serif', title: '"Noto Serif Thai", serif',
           fonts: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;600&family=Noto+Serif+Thai:wght@500&display=swap' },
};
