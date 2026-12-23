// The shop's settings: Thai massage. Every field is explained in salon.js.
const SHOP = {
  type: 'massage',
  name: { th: 'เรือนสบาย', en: 'Ruen Sabai' },
  lineId: '',
  phone: '',
  lang: 'en',

  hours: ['10:00-22:00', '10:00-22:00', '10:00-22:00', '10:00-22:00', '10:00-22:00', '10:00-22:00', '10:00-22:00'],
  lastStart: 0,
  closed: { '2026-12-31': { th: 'หยุดสิ้นปี', en: "New Year's Eve" } },

  step: 30,
  clean: 10,
  lead: 30,
  daysAhead: 14,
  holdHours: 24,
  changeBefore: 120,
  maxPeople: 2,
  keepDays: 90,
  foreignPhones: true,

  // place = the type of place this service needs (see places)
  services: [
    { id: 'thai60',  th: 'นวดไทย 60 นาที',         en: 'Thai massage, 60 min',      min: 60,  price: 300, place: 'mat' },
    { id: 'thai90',  th: 'นวดไทย 90 นาที',         en: 'Thai massage, 90 min',      min: 90,  price: 450, place: 'mat' },
    { id: 'thai120', th: 'นวดไทย 120 นาที',        en: 'Thai massage, 120 min',     min: 120, price: 600, place: 'mat' },
    { id: 'foot',    th: 'นวดเท้า แช่เท้าน้ำอุ่น',    en: 'Foot massage, warm soak',   min: 60,  price: 300, place: 'chair' },
    { id: 'neck',    th: 'นวดคอ บ่า ไหล่ หลัง',      en: 'Neck, back and shoulders',  min: 60,  price: 350, place: 'chair' },
    { id: 'oil',     th: 'นวดน้ำมัน',              en: 'Oil massage',               min: 60,  price: 450, place: 'room' },
    { id: 'aroma',   th: 'นวดน้ำมันอโรมา',          en: 'Aroma oil massage',         min: 90,  price: 700, place: 'room' },
    { id: 'herbal',  th: 'นวดประคบสมุนไพร',        en: 'Herbal compress',           min: 90,  price: 750, place: 'mat' },
  ],
  options: [],
  staffWord: { th: 'หมอนวด', en: 'Therapist' },
  staff: [
    { id: 'nuan', th: 'ป้านวล', en: 'Pa Nuan', female: true,  can: ['thai60', 'thai90', 'thai120', 'herbal', 'foot', 'neck'], off: [2], rest: '14:00-15:00' },
    { id: 'kaew', th: 'แก้ว',   en: 'Kaew',    female: true,  can: ['thai60', 'thai90', 'thai120', 'oil', 'aroma', 'foot', 'neck'], off: [3], rest: '13:00-14:00' },
    { id: 'porn', th: 'พร',     en: 'Porn',    female: true,  can: ['thai60', 'thai90', 'thai120', 'foot', 'neck', 'herbal'], off: [1], rest: '15:00-16:00' },
    { id: 'lek',  th: 'เล็ก',    en: 'Lek',     female: false, can: ['thai60', 'thai90', 'thai120', 'foot', 'neck'], off: [4], rest: '16:00-17:00' },
    { id: 'noi',  th: 'น้อย',    en: 'Noi',     female: true,  can: ['thai60', 'thai90', 'thai120', 'oil', 'aroma', 'herbal', 'foot'], off: [5], rest: '12:00-13:00' },
    { id: 'ploy', th: 'พลอย',   en: 'Ploy',    female: true,  can: ['oil', 'aroma', 'foot', 'neck', 'thai60', 'thai90', 'thai120'], off: [1], rest: '17:00-18:00' },
    { id: 'fah',  th: 'ฟ้า',     en: 'Fah',     female: true,  can: ['foot', 'neck', 'thai60', 'thai90', 'thai120', 'oil', 'aroma'], off: [2], rest: '18:00-19:00' },
  ],
  askFemale: true,
  // pair = two beds in the same private room. Two people who need this type always get one pair.
  // One person may use the room only when both beds are free, so strangers never share it.
  places: [
    { id: 'm1', type: 'mat',   th: 'เสื่อ 1',   en: 'Mat 1' },
    { id: 'm2', type: 'mat',   th: 'เสื่อ 2',   en: 'Mat 2' },
    { id: 'm3', type: 'mat',   th: 'เสื่อ 3',   en: 'Mat 3' },
    { id: 'm4', type: 'mat',   th: 'เสื่อ 4',   en: 'Mat 4' },
    { id: 'm5', type: 'mat',   th: 'เสื่อ 5',   en: 'Mat 5' },
    { id: 'f1', type: 'chair', th: 'เก้าอี้ 1', en: 'Chair 1' },
    { id: 'f2', type: 'chair', th: 'เก้าอี้ 2', en: 'Chair 2' },
    { id: 'f3', type: 'chair', th: 'เก้าอี้ 3', en: 'Chair 3' },
    { id: 'f4', type: 'chair', th: 'เก้าอี้ 4', en: 'Chair 4' },
    { id: 'ra', type: 'room',  th: 'ห้อง A',    en: 'Room A' },
    { id: 'c1', type: 'room',  th: 'ห้องคู่ เตียง 1', en: 'Couple room, bed 1', pair: 'couple' },
    { id: 'c2', type: 'room',  th: 'ห้องคู่ เตียง 2', en: 'Couple room, bed 2', pair: 'couple' },
  ],

  limits: { alerts10min: 10, alertsDay: 60, bookings10min: 40, bookingsDay: 300, openPerPhone: 2, waiting: 30 },
  summaryHour: 21,
  depositHow: { th: '', en: '' },

  theme: { ink: '#1F3A2E', page: '#F6F4EE', accent: '#A6461F', soft: '#E3EAE4',
           font: '"IBM Plex Sans Thai", sans-serif', title: '"Taviraj", serif',
           fonts: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&family=Taviraj:wght@500&display=swap' },
};
