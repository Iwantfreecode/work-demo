/**
 * แชทบอทสำหรับลูกค้า (LINE) / Customer chatbot (LINE). Add-on to the order system.
 *
 * Customers (everyone who is not a registered owner) get: auto-replies to common questions (Thai / English),
 * a 6-button Rich menu, the menu as swipeable cards, opening hours + map, promotion,
 * "my order" (type the phone number you ordered with), and "talk to staff" (the bot goes quiet).
 * Owners keep the order tools exactly as before.
 *
 * Paste this file into the same Apps Script project as Code.gs (+ → Script → name it Bot).
 * Then run setupCustomerMenu once. Full steps: CHATBOT.md
 */

// ---------- 1. Settings you edit per shop ----------
const CHATBOT = true;                     // false = customers are ignored again (the shop answers in LINE OA chat)

const BOT = {
  name:    { th: 'กาแฟเหมือนเดิม', en: 'Muean Doem Coffee' },
  // 0 = Sunday ... 6 = Saturday. [open, close] in 24-hour time. null = closed. Same as SHOP_HOURS in Code.gs.
  hours:   [null, [7, 16], [7, 16], [7, 16], [7, 16], [7, 16], [8, 14]],
  address: { th: 'ซอยเกษมสันต์ 2 ปทุมวัน เดิน 3 นาทีจาก BTS สนามกีฬาแห่งชาติ ทางออก 1',
             en: 'Soi Kasem San 2, Pathum Wan. 3 minutes on foot from BTS National Stadium, exit 1' },
  mapUrl:   'https://www.google.com/maps/search/?api=1&query=13.7468,100.5296',
  orderUrl: 'https://iwantfreecode.github.io/work-demo/order-system/live.html',
  siteUrl:  'https://iwantfreecode.github.io/work-demo/cafe-starter/',
  // Photos for the menu cards (https, JPEG or PNG). Drinks without a photo get a plain colour card.
  photoBase: 'https://iwantfreecode.github.io/work-demo/cafe-starter/img/',
  photos:  { oliang: 'oliang.jpg', icedcoffee: 'iced-jar.jpg', icedlatte: 'iced-latte.jpg', hotlatte: 'latte.jpg' },
  creditsUrl: 'https://github.com/Iwantfreecode/work-demo/blob/main/cafe-starter/img/CREDITS.md',
  bestSellers: ['oliang', 'icedlatte'],
  color:   '#24392D',                     // cards and buttons (same as BRAND_COLOR in Code.gs)
  accent:  '#B3261E',                     // "best seller" badge, closed
  staffMin: 60,                           // after "talk to staff" the bot stays quiet this many minutes
  lookupMax: 5,                           // "my order" lookups per customer per 10 minutes
};

// Promotion card. Edit freely, or set to null for "no promotion right now".
const PROMO = {
  th: { title: 'โปรเช้านี้', lines: ['จันทร์–ศุกร์ ก่อน 08:00 โอเลี้ยง 39 บาท (ปกติ 45)', 'สะสมแต้ม ครบ 9 แก้ว แก้วที่ 10 ฟรี'],
        small: 'แสดงแชทนี้ที่เคาน์เตอร์ได้เลย' },
  en: { title: 'Morning deal', lines: ['Mon–Fri before 08:00: Oliang ฿39 (usually ฿45)', 'Loyalty card: buy 9, the 10th is free'],
        small: 'Show this chat at the counter' },
};

// Common questions. A message matches when it contains one of the keys (Thai: anywhere; English: as a word).
// The first match wins, so more specific questions go first. Answers: { th, en } text, or the name of a card.
const FAQ = [
  { id: 'myorder',  keys: ['ออเดอร์ของฉัน', 'ออเดอร์ฉัน', 'ติดตามออเดอร์', 'เช็คออเดอร์', 'เช็กออเดอร์', 'ออเดอร์อยู่', 'ได้หรือยัง', 'ได้รึยัง', 'ถึงไหน', 'my order', 'order status', 'track'], card: 'myorder' },
  { id: 'staff',    keys: ['พนักงาน', 'คุยกับคน', 'แอดมิน', 'เจ้าของร้าน', 'staff', 'human', 'admin', 'real person', 'talk to'], card: 'staff' },
  { id: 'bulk',     keys: ['สั่งเยอะ', 'จำนวนมาก', 'จัดเลี้ยง', 'งานประชุม', 'ประชุม', 'สัมมนา', 'bulk', 'catering', 'meeting', 'office order'],
    th: 'สั่ง 20 แก้วขึ้นไป รับได้ค่ะ บอกล่วงหน้าอย่างน้อย 1 วัน กด "คุยกับพนักงาน" แล้วบอกจำนวน วัน และเวลารับ',
    en: 'Orders of 20+ drinks are welcome. Tell us at least 1 day ahead: tap "Talk to staff" with the number, day and pickup time.',
    chips: ['staff'] },
  { id: 'promo',    keys: ['โปร', 'ส่วนลด', 'ลดราคา', 'สะสมแต้ม', 'แต้ม', 'สมาชิก', 'promo', 'promotion', 'discount', 'deal', 'loyalty', 'member'], card: 'promo' },
  { id: 'pay',      keys: ['จ่าย', 'โอน', 'พร้อมเพย์', 'สแกน', 'รับบัตร', 'รูดบัตร', 'บัตรเครดิต', 'บัตรเดบิต', 'เงินสด', 'สลิป', 'pay', 'payment', 'promptpay', 'card', 'credit', 'visa', 'cash', 'qr'],
    th: 'จ่ายได้ทั้งเงินสดและสแกน QR พร้อมเพย์ที่เคาน์เตอร์ ยังไม่รับบัตรค่ะ\nสั่งออนไลน์ จ่ายตอนมารับ',
    en: 'Cash or PromptPay QR at the counter. Sorry, no cards yet.\nOnline orders: pay when you pick up.' },
  { id: 'delivery', keys: ['เดลิเวอรี่', 'เดลิเวอรี', 'ส่งไหม', 'ส่งมั้ย', 'ส่งถึง', 'ส่งแถว', 'ส่งที่ไหน', 'ส่งฟรี', 'ส่งได้', 'ค่าส่ง', 'จัดส่ง', 'ค่าจัดส่ง', 'ไลน์แมน', 'แกร็บ', 'grab', 'line man', 'lineman', 'delivery', 'deliver'],
    th: 'สั่งส่งได้ทาง LINE MAN และ Grab ค้นชื่อ "เหมือนเดิม"\nค่าส่งและพื้นที่ส่งขึ้นกับแอป ใส่ที่อยู่แล้วแอปจะบอกเลย\nหรือสั่งล่วงหน้าแล้วมารับเอง ไม่ต้องรอคิว',
    en: 'Delivery: LINE MAN and Grab, search "Muean Doem".\nThe app sets the fee and the area: enter your address to see both.\nOr order ahead and pick up without the queue.',
    chips: ['order'] },
  { id: 'order',    keys: ['สั่งล่วงหน้า', 'สั่งออนไลน์', 'สั่งกาแฟ', 'อยากสั่ง', 'จะสั่ง', 'สั่งได้', 'รับออเดอร์', 'จอง', 'pre-order', 'preorder', 'order online', 'order ahead', 'order'], card: 'order' },
  { id: 'hours',    keys: ['เวลาเปิด', 'เปิดกี่โมง', 'ปิดกี่โมง', 'เปิดไหม', 'เปิดมั้ย', 'เปิดรึเปล่า', 'เปิดอยู่', 'วันนี้เปิด', 'หยุดวัน', 'วันหยุด', 'ที่อยู่', 'แผนที่', 'อยู่ไหน', 'อยู่ตรงไหน', 'อยู่ที่ไหน', 'อยู่แถวไหน', 'ร้านอยู่', 'พิกัด', 'โลเคชั่น', 'ไปยังไง', 'ไปร้าน',
                       'hours', 'open', 'close', 'closed', 'opening', 'address', 'map', 'location', 'where', 'directions', 'bts'], card: 'hours' },
  { id: 'parking',  keys: ['จอดรถ', 'ที่จอด', 'parking', 'park', 'car'],
    th: 'ร้านไม่มีที่จอดรถ แนะนำนั่ง BTS สนามกีฬาแห่งชาติ ทางออก 1 เดิน 3 นาที',
    en: 'We have no parking. Take the BTS to National Stadium, exit 1, then walk 3 minutes.' },
  { id: 'wifi',     keys: ['wifi', 'wi-fi', 'ไวไฟ', 'เน็ต', 'ปลั๊ก', 'internet', 'plug', 'socket', 'work here'],
    th: 'มี Wi-Fi ฟรี รหัสอยู่ที่เคาน์เตอร์ มีปลั๊กที่โต๊ะริมผนัง 4 โต๊ะ',
    en: 'Free Wi-Fi, the password is at the counter. 4 tables by the wall have plugs.' },
  { id: 'food',     keys: ['ขนม', 'เค้ก', 'เบเกอรี่', 'ครัวซองต์', 'คุกกี้', 'ของกิน', 'อาหาร', 'cake', 'cakes', 'food', 'snack', 'snacks', 'pastry', 'pastries', 'bakery', 'eat'],
    th: 'ตอนนี้ร้านมีแต่เครื่องดื่ม ยังไม่มีขนมหรืออาหารค่ะ', en: 'We only sell drinks for now, no cakes or food yet.',
    chips: ['menu', 'order'] },
  { id: 'milk',     keys: ['นมโอ๊ต', 'นมถั่ว', 'นมอัลมอนด์', 'แพ้นม', 'มังสวิรัติ', 'วีแกน', 'oat', 'soy', 'almond', 'vegan', 'lactose', 'dairy'],
    th: 'เปลี่ยนเป็นนมโอ๊ตได้ +15 บาท (จ่ายเพิ่มที่ร้าน) โอเลี้ยงและอเมริกาโน่ไม่มีนมอยู่แล้ว',
    en: 'Oat milk for +฿15 (paid at the shop). Oliang and Americano have no milk.' },
  { id: 'sweet',    keys: ['หวานน้อย', 'ไม่หวาน', 'หวานมาก', 'ระดับหวาน', 'น้ำตาล', 'sweet', 'sugar', 'less sweet'],
    th: 'บอกความหวานได้: หวานปกติ หวานน้อย หรือไม่หวาน\nสั่งออนไลน์ ใส่ในช่องหมายเหตุ',
    en: 'Pick your sweetness: normal, less sweet or no sugar.\nOrdering online? Put it in the note.' },
  { id: 'menu',     keys: ['เมนู', 'ราคา', 'กี่บาท', 'มีอะไร', 'แนะนำ', 'ขายดี', 'เครื่องดื่ม', 'กาแฟ', 'menu', 'price', 'prices', 'drinks', 'coffee', 'recommend'], card: 'menu' },
  { id: 'thanks',   keys: ['ขอบคุณ', 'ขอบใจ', 'thank', 'thanks', 'thx'],
    th: 'ขอบคุณที่แวะมาคุยกันนะคะ 🙏', en: 'Thank you! See you soon 🙏' },
  { id: 'hello',    keys: ['สวัสดี', 'หวัดดี', 'ดีค่ะ', 'ดีครับ', 'hello', 'hi', 'hey', 'good morning'], card: 'welcome' },
];

// Rich menu (the bar at the bottom of the customer's chat): 3 x 2 buttons on a 2500 x 1686 image.
const CUSTOMER_MENU_NAME = 'customer-menu';
const CUSTOMER_MENU_IMAGE_URL = 'https://iwantfreecode.github.io/work-demo/order-system/richmenu-customer.png';
const CUSTOMER_MENU = [                     // left to right, top row first
  { id: 'menu',    label: 'เมนู / Menu' },
  { id: 'order',   label: 'สั่งล่วงหน้า / Order' },
  { id: 'hours',   label: 'เวลาเปิด แผนที่ / Hours & map' },
  { id: 'promo',   label: 'โปรโมชัน / Promotion' },
  { id: 'myorder', label: 'ออเดอร์ของฉัน / My order' },
  { id: 'staff',   label: 'คุยกับพนักงาน / Talk to staff' },
];

const TEST_START = ['ทดสอบบอท', 'test bot'];       // owner only: try the bot as a customer for 30 minutes
const TEST_END = ['จบทดสอบ', 'end test'];
const BOT_WORDS = ['บอท', 'bot', 'กลับไปคุยกับบอท', 'back to bot'];   // leave "talk to staff" early
const LANG_WORDS = { th: ['ภาษาไทย', 'ไทย', 'thai'], en: ['english', 'eng', 'อังกฤษ', 'ภาษาอังกฤษ'] };


// ========== 2. Entry points (called from handleLineEvent / handlePostback in Code.gs) ==========

// A customer added the shop as a friend (or unblocked it).
function botFollow(ev) {
  if (!CHATBOT) return;
  botSend(ev.replyToken, botCard('welcome', 'th', ev.source.userId));
}

// A customer sent a text message.
function botMessage(ev, text) {
  if (!CHATBOT) return;
  const userId = ev.source.userId;
  const said = botLangOf(text);
  const pick = botLangWord(text);
  if (pick) {                                           // "English" / "ภาษาไทย"
    botSetLang(userId, pick);
    return botSend(ev.replyToken, botCard('welcome', pick, userId));
  }
  if (said) botSetLang(userId, said);
  const lang = said || botLang(userId);

  if (botStaffOn(userId)) {                             // a person is answering: stay quiet, except "bot"
    if (!BOT_WORDS.includes(botNorm(text))) return;
    CacheService.getScriptCache().remove('bstaff-' + userId);
    return botSend(ev.replyToken, botCard('welcome', lang, userId, lang === 'en' ? 'The bot is back 🙂' : 'บอทกลับมาแล้ว 🙂'));
  }

  const phone = botPhone(text);
  if (phone) return botSend(ev.replyToken, botLookup(userId, phone, lang));

  const wants = botWants(text);
  if (wants.length) return botSend(ev.replyToken, botWantsAnswer(wants, lang));

  const intent = botMatch(text);
  botSend(ev.replyToken, intent ? botAnswer(intent, lang, userId) : botFallback(lang));
}

// Owners can't see the bot (they get the order tools). "ทดสอบบอท" lets an owner be a customer for 30 minutes,
// with the customer Rich menu. "จบทดสอบ" (or 30 minutes) ends it. Returns true when the message was handled here.
function botOwnerTest(ev, text) {
  if (!CHATBOT) return false;
  const userId = ev.source.userId, t = botNorm(text);
  const cache = CacheService.getScriptCache();
  if (TEST_START.includes(t)) {
    cache.put('btest-' + userId, '1', 1800);
    const menu = props.getProperty('CUSTOMER_MENU_ID');
    if (menu) lineCall('post', `${LINE_API}/user/${userId}/richmenu/${menu}`);
    botSend(ev.replyToken, botCard('welcome', botLangOf(text) || 'th', userId,
      'โหมดทดสอบ 30 นาที: คุณคือลูกค้า พิมพ์ "จบทดสอบ" เพื่อกลับ / Test mode 30 min: you are a customer. Type "end test" to go back.'));
    return true;
  }
  if (!cache.get('btest-' + userId)) return false;
  if (TEST_END.includes(t)) {
    cache.remove('btest-' + userId);
    cache.remove('bstaff-' + userId);
    if (props.getProperty('RICH_MENU_ID')) linkRichMenu(userId); else lineCall('delete', `${LINE_API}/user/${userId}/richmenu`);
    reply(ev.replyToken, 'จบโหมดทดสอบ กลับเป็นเจ้าของร้านแล้ว / Test mode ended ✓\n\n' + helpText());
    return true;
  }
  botMessage(ev, text);
  return true;
}

// A customer tapped a Rich menu button or a card button (data "bot:<id>").
function botPostback(ev) {
  if (!CHATBOT) return;
  const id = String(ev.postback.data).slice(4);
  const userId = ev.source.userId;
  const lang = botLang(userId);
  if (id === 'th' || id === 'en') { botSetLang(userId, id); return botSend(ev.replyToken, botCard('welcome', id, userId)); }
  if (botStaffOn(userId) && id !== 'bot') return;     // quiet while staff are answering
  if (id === 'bot') {
    CacheService.getScriptCache().remove('bstaff-' + userId);
    return botSend(ev.replyToken, botCard('welcome', lang, userId, lang === 'en' ? 'The bot is back 🙂' : 'บอทกลับมาแล้ว 🙂'));
  }
  const intent = FAQ.find(f => f.id === id);
  if (intent) botSend(ev.replyToken, botAnswer(intent, lang, userId));
}


// ========== 3. Understanding the message ==========

function botNorm(text) {
  return String(text).toLowerCase().replace(/[\s.,!?'"“”‘’()?]+/g, ' ').trim();
}

// Thai letters → 'th', Latin letters → 'en', only digits/emoji → '' (keep what we had).
function botLangOf(text) {
  if (/[฀-๿]/.test(text)) return 'th';
  if (/[a-z]/i.test(text)) return 'en';
  return '';
}

function botLangWord(text) {
  const t = botNorm(text);
  return Object.keys(LANG_WORDS).find(l => LANG_WORDS[l].includes(t)) || '';
}

function botMatch(text) {
  const t = ' ' + botNorm(text) + ' ';
  const squeezed = t.replace(/\s+/g, '');
  return FAQ.find(f => f.keys.some(k => (/^[\x00-\x7F]+$/.test(k)
    ? new RegExp('(^|[^a-z])' + k.replace(/[-]/g, '\\-') + '([^a-z]|$)').test(t)    // English: whole word
    : squeezed.includes(k.replace(/\s+/g, ''))))) || null;                          // Thai: anywhere
}

// "081-234-5678", "0812345678", "+66 81 234 5678", "๐๘๑๒๓๔๕๖๗๘" → "0812345678". Anything else → ''.
function botPhone(text) {
  const d = String(text).replace(/[๐-๙]/g, botDigit).replace(/[\s\-().]/g, '').replace(/^(?:\+|00)?660?(?=\d{8,9}$)/, '0');
  return /^0\d{8,9}$/.test(d) ? d : '';
}

function botDigit(d) { return String(d.charCodeAt(0) - 0x0E50); }     // "๘" → "8"

// "เอาลาเต้เย็น 2 แก้ว", "2 iced lattes please" → ['icedlatte']. The customer is trying to order in the chat.
// Needs a drink from MENU plus a sign of ordering (a wanting word or a number). Questions about price, a cancel or
// "is it ready" are not orders, and 20+ drinks go to the "bulk" answer.
function botWants(text) {
  const t = ' ' + botNorm(text).replace(/[๐-๙]/g, botDigit) + ' ';
  const squeezed = t.replace(/\s+/g, '');
  if (/กี่บาท|ราคา|เท่าไ|ยกเลิก|ได้หรือยัง|ได้รึยัง|ถึงไหน|หมดยัง|หมดหรือยัง/.test(squeezed) || / (how much|price|cancel|ready|don't|dont|no) /.test(t)) return [];
  if (!/^(เอา|ขอ|สั่ง|รับ)|อยากได้|อยากสั่ง|จะสั่ง|จะเอา|\d/.test(squeezed) && !/ (want|like|get|have|please|order) /.test(t)) return [];
  if ((squeezed.match(/\d+/g) || []).some(n => Number(n) >= 20)) return [];
  return Object.keys(MENU).filter(id =>
    squeezed.includes(MENU[id].th.replace(/\s+/g, '')) || new RegExp('[^a-z]' + MENU[id].en.toLowerCase() + 's?[^a-z]').test(t));
}

function botWantsAnswer(ids, lang) {
  const en = lang === 'en';
  const list = ids.map(id => (en ? `${MENU[id].en} ฿${MENU[id].price}` : `${MENU[id].th} แก้วละ ${MENU[id].price} บาท`)).join(', ');
  return [botText(en
    ? `${list}. I can't take orders in the chat, so please order here. It takes about a minute.`
    : `${list}ค่ะ บอทรับออเดอร์ในแชทไม่ได้ กดสั่งตรงนี้ได้เลย ใช้เวลาไม่ถึงนาที`), botOrderCard(lang)];
}

function botLang(userId) {
  return CacheService.getScriptCache().get('blang-' + userId) || 'th';
}
function botSetLang(userId, lang) {
  try { CacheService.getScriptCache().put('blang-' + userId, lang, 21600); } catch (e) { /* cache down: Thai is fine */ }
}


// ========== 4. Answers ==========

function botAnswer(intent, lang, userId) {
  if (intent.card) return botCard(intent.card, lang, userId);
  return [botText(intent[lang] || intent.th, intent.chips)];
}

function botFallback(lang) {
  return [botText(lang === 'en'
    ? "Sorry, I didn't get that. Tap a button below, or \"Talk to staff\" and a person will answer."
    : 'ขอโทษค่ะ บอทยังไม่เข้าใจ ลองกดปุ่มด้านล่าง หรือกด "คุยกับพนักงาน" ให้คนในร้านตอบ',
    ['menu', 'hours', 'order', 'staff'])];
}

function botCard(kind, lang, userId, intro) {
  const en = lang === 'en';
  switch (kind) {
    case 'welcome': return [botText((intro ? intro + '\n\n' : '') + (en
      ? `Hi! This is ${BOT.name.en} ☕\nAsk me about the menu, hours, delivery or your order. Or use the buttons at the bottom of the chat.`
      : `สวัสดีค่ะ ${BOT.name.th} ยินดีต้อนรับ ☕\nถามเรื่องเมนู เวลาเปิด การส่ง หรือออเดอร์ได้เลย หรือกดปุ่มด้านล่างของแชท`),
      ['menu', 'hours', 'order', en ? 'th' : 'en'])];
    case 'menu':    return [botMenuCarousel(lang)];
    case 'hours':   return [botHoursCard(lang)];
    case 'order':   return [botOrderCard(lang)];
    case 'promo':   return [PROMO ? botPromoCard(lang) : botText(en ? 'No promotion right now. Check back soon!' : 'ตอนนี้ยังไม่มีโปรโมชัน แวะมาดูใหม่นะคะ')];
    case 'myorder': return [botText(en ? 'Type the phone number you ordered with, e.g. 0812345678' : 'พิมพ์เบอร์โทรที่ใช้สั่ง เช่น 0812345678')];
    case 'staff':   return botStaff(userId, lang);
  }
  return botFallback(lang);
}

// Opening status right now, in Bangkok: { open, text }
function botOpenNow(lang, at) {
  const shut = closedDates();                                        // days the owner closed in LINE (Code.gs)
  const t = new Date((at || Date.now()) + 7 * 3600000);              // Bangkok has no daylight saving
  const day = t.getUTCDay(), now = t.getUTCHours() + t.getUTCMinutes() / 60;
  const dateIn = d => new Date(t.getTime() + d * 86400000).toISOString().slice(0, 10);
  const h = shut.includes(dateIn(0)) ? null : BOT.hours[day];
  const en = lang === 'en';
  if (h && now >= h[0] && now < h[1]) return { open: true, text: en ? `Open now · closes ${botHh(h[1])}` : `เปิดอยู่ · ปิด ${botHh(h[1])}` };
  if (h && now < h[0]) return { open: false, text: en ? `Closed · opens today ${botHh(h[0])}` : `ยังไม่เปิด · เปิดวันนี้ ${botHh(h[0])}` };
  for (let d = 1; d <= CLOSE_MAX_DAYS + 7; d++) {
    const n = BOT.hours[(day + d) % 7];
    if (!n || shut.includes(dateIn(d))) continue;
    const when = d === 1 ? (en ? 'tomorrow' : 'พรุ่งนี้') : d < 7 ? botDayName((day + d) % 7, lang) : (en ? '' : 'วันที่ ') + shortDay(dateIn(d));
    return { open: false, text: en ? `Closed · opens ${when} ${botHh(n[0])}` : `ปิดอยู่ · เปิด${when} ${botHh(n[0])}` };
  }
  return { open: false, text: en ? 'Closed' : 'ปิด' };
}

function botHh(h) { return String(h).padStart(2, '0') + ':00'; }
function botDayName(i, lang) {
  return (lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสฯ', 'วันศุกร์', 'วันเสาร์'])[i];
}

// "Mon–Fri 07:00–16:00", "Sat 08:00–14:00", "Sun closed": groups days with the same hours
function botHoursLines(lang) {
  const en = lang === 'en';
  const short = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const out = [];
  order.forEach(d => {
    const key = JSON.stringify(BOT.hours[d]);
    const last = out[out.length - 1];
    if (last && last.key === key) last.to = d; else out.push({ key: key, from: d, to: d });
  });
  return out.map(g => {
    const h = JSON.parse(g.key);
    const days = g.from === g.to ? short[g.from] : short[g.from] + '–' + short[g.to];
    return [days, h ? `${botHh(h[0])}–${botHh(h[1])}` : (en ? 'Closed' : 'ปิด')];
  });
}


// ========== 5. Flex cards ==========

function bt(text, o) { return Object.assign({ type: 'text', text: String(text), wrap: true, size: 'sm', color: '#1C1C1C' }, o || {}); }
function bbox(layout, contents, o) { return Object.assign({ type: 'box', layout: layout, contents: contents }, o || {}); }
function bbtn(label, action, primary) {
  return { type: 'button', style: primary ? 'primary' : 'secondary', color: primary ? BOT.color : '#EEF2EF', height: 'sm', action: Object.assign({ label: label }, action) };
}
function bUri(uri) { return { type: 'uri', uri: uri }; }
function bPost(id, show) { return { type: 'postback', data: 'bot:' + id, displayText: show }; }
function bubble(body, footer, o) {
  const b = Object.assign({ type: 'bubble', size: 'kilo', body: bbox('vertical', body, { spacing: 'md', paddingAll: '16px' }) }, o || {});
  if (footer) b.footer = bbox('vertical', footer, { spacing: 'sm', paddingAll: '12px', paddingTop: '0px' });
  return b;
}
function flex(alt, contents) { return { type: 'flex', altText: alt.slice(0, 400), contents: contents }; }

function botMenuCarousel(lang) {
  const en = lang === 'en';
  const order = en ? 'Order this' : 'สั่งเลย';
  const bubbles = Object.keys(MENU).map(id => {
    const m = MENU[id];
    const best = BOT.bestSellers.includes(id);
    const body = [
      bbox('horizontal', [bt(en ? m.en : m.th, { weight: 'bold', size: 'lg', flex: 1 })].concat(best
        ? [bbox('vertical', [bt(en ? 'Best seller' : 'ขายดี', { size: 'xxs', color: '#FFFFFF', align: 'center' })],
            { backgroundColor: BOT.accent, cornerRadius: '10px', paddingAll: '4px', paddingStart: '8px', paddingEnd: '8px', flex: 0, justifyContent: 'center' })]
        : []), { spacing: 'sm', alignItems: 'center' }),
      bt(en ? m.th : m.en, { size: 'xs', color: '#5F6B64' }),
      bt(`฿${m.price}`, { weight: 'bold', size: 'xl', color: BOT.color }),
    ];
    const card = bubble(body, [bbtn(order, bUri(BOT.orderUrl), true)]);
    if (BOT.photos[id]) {
      card.hero = { type: 'image', url: BOT.photoBase + BOT.photos[id], size: 'full', aspectRatio: '4:3', aspectMode: 'cover' };
    } else {
      card.hero = bbox('vertical', [bt('☕', { size: '3xl', align: 'center', color: '#FFFFFF' })],
        { backgroundColor: BOT.color, height: '150px', justifyContent: 'center' });
    }
    return card;
  });
  bubbles.push(bubble([
    bt(en ? 'All drinks are 16 oz.' : 'ทุกแก้ว 16 ออนซ์', { weight: 'bold', size: 'md' }),
    bt(en ? 'Tell us your sweetness: normal, less sweet or no sugar.' : 'บอกความหวานได้: หวานปกติ หวานน้อย ไม่หวาน', { color: '#5F6B64' }),
  ], [
    bbtn(en ? 'Order ahead' : 'สั่งล่วงหน้า', bUri(BOT.orderUrl), true),
    bbtn(en ? 'Our website' : 'เว็บร้าน', bUri(BOT.siteUrl)),
    bbtn(en ? 'Photo credits' : 'เครดิตรูป', bUri(BOT.creditsUrl)),
  ]));
  const alt = (en ? 'Menu: ' : 'เมนู: ') + Object.keys(MENU).map(id => `${en ? MENU[id].en : MENU[id].th} ${MENU[id].price}`).join(', ');
  return flex(alt, { type: 'carousel', contents: bubbles });
}

function botHoursCard(lang, at) {
  const en = lang === 'en';
  const s = botOpenNow(lang, at);
  const extra = closedDates().filter(d => d >= bangkokNow().today).slice(0, 10).map(shortDay);
  const rows = botHoursLines(lang).map(r => bbox('horizontal', [bt(r[0], { color: '#5F6B64', flex: 2 }), bt(r[1], { flex: 3, align: 'end' })]));
  return flex(`${en ? BOT.name.en : BOT.name.th}: ${s.text}`, bubble([
    bt(en ? BOT.name.en : BOT.name.th, { weight: 'bold', size: 'lg' }),
    bbox('horizontal', [
      bbox('vertical', [], { width: '10px', height: '10px', cornerRadius: '5px', backgroundColor: s.open ? '#1E8E3E' : BOT.accent, flex: 0 }),
      bt(s.text, { weight: 'bold', color: s.open ? '#1E8E3E' : BOT.accent }),
    ], { spacing: 'sm', alignItems: 'center' }),
    { type: 'separator' },
    bbox('vertical', rows, { spacing: 'xs' }),
  ].concat(extra.length ? [bt((en ? 'Also closed: ' : 'ปิดพิเศษ: ') + extra.join(', '), { color: BOT.accent })] : [], [
    { type: 'separator' },
    bt(en ? BOT.address.en : BOT.address.th, { color: '#5F6B64' }),
  ]), [
    bbtn(en ? 'Open in Google Maps' : 'เปิดใน Google Maps', bUri(BOT.mapUrl), true),
    bbtn(en ? 'Order ahead' : 'สั่งล่วงหน้า', bUri(BOT.orderUrl)),
  ]));
}

function botOrderCard(lang) {
  const en = lang === 'en';
  const steps = en
    ? ['Pick drinks and a pickup time', 'The shop gets your order in LINE', 'Come at that time, pay and go']
    : ['เลือกเครื่องดื่มและเวลารับ', 'ร้านได้ออเดอร์ทาง LINE ทันที', 'มาถึงตามเวลา จ่ายแล้วรับได้เลย'];
  return flex(en ? 'Order ahead: ' + BOT.orderUrl : 'สั่งล่วงหน้า: ' + BOT.orderUrl, bubble([
    bt(en ? 'Order ahead, skip the queue' : 'สั่งล่วงหน้า มารับไม่ต้องรอ', { weight: 'bold', size: 'lg' }),
    bbox('vertical', steps.map((s, i) => bbox('horizontal', [
      bbox('vertical', [bt(String(i + 1), { size: 'xs', color: '#FFFFFF', align: 'center', weight: 'bold' })],
        { width: '22px', height: '22px', cornerRadius: '11px', backgroundColor: BOT.color, justifyContent: 'center', flex: 0 }),
      bt(s),
    ], { spacing: 'md', alignItems: 'center' })), { spacing: 'sm' }),
    bt(en ? 'Check your order any time with "My order".' : 'เช็กสถานะได้ทุกเมื่อที่ปุ่ม "ออเดอร์ของฉัน"', { size: 'xs', color: '#5F6B64' }),
  ], [
    bbtn(en ? 'Order now' : 'สั่งเลย', bUri(BOT.orderUrl), true),
    bbtn(en ? 'See the menu' : 'ดูเมนู', bPost('menu', en ? 'Menu' : 'เมนู')),
  ]));
}

function botPromoCard(lang) {
  const p = PROMO[lang] || PROMO.th;
  const en = lang === 'en';
  return flex(p.title + ': ' + p.lines.join(' / '), bubble([
    bt(en ? 'PROMOTION' : 'โปรโมชัน', { size: 'xs', color: BOT.accent, weight: 'bold' }),
    bt(p.title, { weight: 'bold', size: 'xl' }),
    bbox('vertical', p.lines.map(l => bt('• ' + l)), { spacing: 'sm' }),
    bt(p.small, { size: 'xs', color: '#5F6B64' }),
  ], [bbtn(en ? 'Order ahead' : 'สั่งล่วงหน้า', bUri(BOT.orderUrl), true)]));
}


// ========== 6. My order: look up by phone number ==========

function botLookup(userId, phone, lang) {
  const en = lang === 'en';
  const cache = CacheService.getScriptCache();
  const key = 'blook-' + userId;
  const used = Number(cache.get(key) || 0);
  if (used >= BOT.lookupMax) return [botText(en ? 'Too many tries. Please wait 10 minutes, or tap "Talk to staff".' : 'ลองหลายครั้งแล้ว รอ 10 นาที หรือกด "คุยกับพนักงาน"', ['staff'])];
  try { cache.put(key, String(used + 1), 600); } catch (e) { /* cache down: allow */ }

  const mine = openRows().map(r => rowToOrder(r.values)).filter(o => o.phone.replace(/\D/g, '') === phone).reverse();
  const active = mine.filter(o => o.status !== STATUS.picked && o.status !== STATUS.cancelled);
  const show = (active.length ? active : mine).slice(0, 3);
  if (!show.length) {
    return [botText(en
      ? 'No recent order with this number. Check the number, or tap "Talk to staff".'
      : 'ไม่พบออเดอร์ล่าสุดของเบอร์นี้ ลองเช็กเบอร์อีกครั้ง หรือกด "คุยกับพนักงาน"', ['order', 'staff'])];
  }
  const cards = show.map(o => botOrderStatus(o, lang));
  return [flex(show.map(o => `#${o.id} ${botStatusWord(o.status, lang)}`).join(', '),
    cards.length === 1 ? cards[0] : { type: 'carousel', contents: cards })];
}

function botStatusWord(status, lang) {
  const i = { [STATUS.new]: 0, [STATUS.accepted]: 1, [STATUS.ready]: 2, [STATUS.picked]: 3, [STATUS.cancelled]: 4 }[status];
  const words = lang === 'en' ? ['Received', 'Being made', 'Ready to pick up', 'Picked up', 'Cancelled']
                              : ['ร้านได้รับแล้ว', 'กำลังทำ', 'พร้อมรับแล้ว', 'รับไปแล้ว', 'ยกเลิกแล้ว'];
  return words[i === undefined ? 0 : i];
}

function botOrderStatus(o, lang) {
  const en = lang === 'en';
  const rank = { [STATUS.new]: 0, [STATUS.accepted]: 1, [STATUS.ready]: 2, [STATUS.picked]: 3 }[o.status];
  const cancelled = o.status === STATUS.cancelled;
  const labels = en ? ['Received', 'Making', 'Ready'] : ['ได้รับ', 'กำลังทำ', 'พร้อมรับ'];
  const steps = labels.map((l, i) => bbox('vertical', [
    bbox('vertical', [], { height: '6px', cornerRadius: '3px', backgroundColor: !cancelled && rank >= i ? BOT.color : '#DDE3DF' }),
    bt(l, { size: 'xxs', color: !cancelled && rank >= i ? BOT.color : '#8A948E', align: 'center' }),
  ], { spacing: 'xs', flex: 1 }));
  const name = o.name ? o.name.slice(0, 1) + '•••' : '';
  return bubble([
    bbox('horizontal', [bt(`${en ? 'Order' : 'ออเดอร์'} #${o.id}`, { weight: 'bold', size: 'lg' }), bt(name, { align: 'end', color: '#5F6B64' })]),
    bt(botStatusWord(o.status, lang), { weight: 'bold', size: 'xl', color: cancelled ? BOT.accent : BOT.color }),
    bbox('horizontal', steps, { spacing: 'sm' }),
    { type: 'separator' },
    bbox('vertical', o.items.filter(Boolean).map(l => bt(l)), { spacing: 'xs' }),
    bbox('horizontal', [bt(en ? 'Pickup' : 'เวลารับ', { color: '#5F6B64', flex: 2 }), bt(o.pickup, { flex: 3, align: 'end' })]),
    bbox('horizontal', [bt(en ? 'Total' : 'รวม', { color: '#5F6B64', flex: 2 }), bt(`฿${o.total}`, { flex: 3, align: 'end', weight: 'bold' })]),
  ], [bbtn(en ? 'Order again' : 'สั่งอีก', bUri(BOT.orderUrl))]);
}


// ========== 7. Talk to staff ==========

function botStaffOn(userId) {
  return Boolean(CacheService.getScriptCache().get('bstaff-' + userId));
}

function botStaff(userId, lang) {
  const en = lang === 'en';
  const cache = CacheService.getScriptCache();
  try { cache.put('bstaff-' + userId, '1', BOT.staffMin * 60); } catch (e) { /* cache down: the bot keeps answering */ }
  // One alert per customer per quiet period, and STAFF_ALERT_MAX_DAY for everyone together (a push uses the LINE quota).
  // This mark is separate from the quiet one: typing "bot" ends the quiet time, but must not allow a new alert.
  const toldKey = 'bstaff-told-' + userId;
  let told = Boolean(cache.get(toldKey));
  if (!told) {
    const left = takeDaily('staff', STAFF_ALERT_MAX_DAY);
    if (left >= 0) {
      try { cache.put(toldKey, '1', BOT.staffMin * 60); } catch (e) { /* the daily limit still holds */ }
      const who = botDisplayName(userId) || (en ? 'A customer' : 'ลูกค้า');
      told = tellOwners(`💬 ${who} อยากคุยกับพนักงาน / wants to talk to staff\nตอบในแอป LINE OA → แชท / Reply in the LINE OA app → Chats` + (left ? '' :
        '\n\n⚠️ วันนี้จะไม่แจ้งเรื่องนี้อีก เปิดดูแชทเองด้วย / No more of these alerts today, please check the chats yourself.')) > 0;
    }
  }
  const s = botOpenNow(lang);
  const when = s.open ? (en ? 'A staff member will answer here soon.' : 'พนักงานจะตอบในแชทนี้เร็วๆ นี้')
                      : (en ? `We're closed now (${s.text.replace(/^Closed · /, '')}). We'll answer when we open.` : `ตอนนี้ร้านปิด (${s.text.replace(/^(ปิดอยู่|ยังไม่เปิด) · /, '')}) จะตอบเมื่อร้านเปิด`);
  return [{ type: 'text', text: (en
    ? `${told ? "OK, I've told the staff 🙋" : 'OK, please type your question here 🙋'}\n${when}\nThe bot will stay quiet for ${BOT.staffMin} minutes. Type "bot" to come back.`
    : `${told ? 'แจ้งพนักงานแล้วค่ะ 🙋' : 'พิมพ์คำถามทิ้งไว้ได้เลยค่ะ 🙋'}\n${when}\nบอทจะเงียบ ${BOT.staffMin} นาที พิมพ์ "บอท" เพื่อกลับมาคุยกับบอท`),
    quickReply: { items: [botChip('bot', lang)] } }];
}

function botDisplayName(userId) {
  try {
    const res = lineCall('get', LINE_API + '/profile/' + userId);
    return res.ok ? JSON.parse(res.text).displayName || '' : '';
  } catch (e) { return ''; }
}


// ========== 8. Sending ==========

const CHIP_LABEL = {
  menu: ['📋 เมนู', '📋 Menu'], hours: ['🕖 เวลาเปิด', '🕖 Hours'], order: ['🛍 สั่งล่วงหน้า', '🛍 Order'],
  promo: ['🎁 โปร', '🎁 Promo'], myorder: ['🔎 ออเดอร์ของฉัน', '🔎 My order'], staff: ['🙋 คุยกับพนักงาน', '🙋 Talk to staff'],
  bot: ['🤖 กลับไปคุยกับบอท', '🤖 Back to the bot'], en: ['English', 'English'], th: ['ภาษาไทย', 'ภาษาไทย'],
};
function botChip(id, lang) {
  const label = CHIP_LABEL[id][lang === 'en' ? 1 : 0];
  return { type: 'action', action: { type: 'postback', label: label, data: 'bot:' + id, displayText: label.replace(/^\W+\s*/u, '') } };
}

function botText(text, chips) {
  const msg = { type: 'text', text: text };
  if (chips && chips.length) msg.__chips = chips;        // language is filled in by botSend
  return msg;
}

// Reply to a customer (free until 1 Feb 2027, then counts toward 25,000 replies a month: see line-reply notes).
// If LINE refuses a card, send its altText as plain text, so the customer still gets an answer.
function botSend(replyToken, messages, lang) {
  const list = messages.map(m => {
    if (!m.__chips) return m;
    const l = lang || (/[฀-๿]/.test(m.text) ? 'th' : 'en');
    const out = { type: 'text', text: m.text, quickReply: { items: m.__chips.map(c => botChip(c, l)) } };
    return out;
  });
  if (lineCall('post', LINE_API + '/message/reply', { replyToken: replyToken, messages: list }).ok) return;
  lineCall('post', LINE_API + '/message/reply', { replyToken: replyToken,
    messages: list.map(m => (m.type === 'flex' ? { type: 'text', text: m.altText } : m)) });
}


// ========== 9. Rich menu for customers (run once from the editor) ==========
// It becomes the default menu for everyone. Owners keep their own 2-button bar (setupRichMenu), which wins for them.
function setupCustomerMenu() {
  const image = UrlFetchApp.fetch(CUSTOMER_MENU_IMAGE_URL, { muteHttpExceptions: true });
  if (image.getResponseCode() !== 200) {
    throw new Error('Could not download the menu image from ' + CUSTOMER_MENU_IMAGE_URL + '. Is GitHub Pages updated yet? Wait a minute and run again.');
  }
  removeCustomerMenu();
  const w = 2500 / 3, h = 843;
  const created = lineCall('post', LINE_API + '/richmenu', {
    size: { width: 2500, height: 1686 }, selected: true, name: CUSTOMER_MENU_NAME, chatBarText: 'เมนู / Menu',
    areas: CUSTOMER_MENU.map((b, i) => ({
      bounds: { x: Math.round((i % 3) * w), y: Math.floor(i / 3) * h, width: Math.round((i % 3 + 1) * w) - Math.round((i % 3) * w), height: h },
      action: { type: 'postback', label: b.label.slice(0, 20), data: 'bot:' + b.id, displayText: b.label },
    })),
  });
  if (!created.ok) throw new Error('LINE refused the menu: ' + created.text);
  const id = JSON.parse(created.text).richMenuId;
  const uploaded = lineCall('post', 'https://api-data.line.me/v2/bot/richmenu/' + id + '/content', image.getBlob().getBytes(), 'image/png');
  if (!uploaded.ok) throw new Error('LINE refused the image (PNG or JPEG, 2500x1686, under 1 MB): ' + uploaded.text);
  props.setProperty('CUSTOMER_MENU_ID', id);
  const def = lineCall('post', LINE_API + '/user/all/richmenu/' + id);
  if (!def.ok) throw new Error('LINE refused to make it the default menu: ' + def.text);
  console.log('Customer menu ready. Owners keep their own bar.');
}

function removeCustomerMenu() {
  const list = lineCall('get', LINE_API + '/richmenu/list');
  if (!list.ok) throw new Error('Could not read the menu list from LINE: ' + list.text);
  (JSON.parse(list.text).richmenus || [])
    .filter(m => m.name === CUSTOMER_MENU_NAME)
    .forEach(m => lineCall('delete', LINE_API + '/richmenu/' + m.richMenuId));
  props.deleteProperty('CUSTOMER_MENU_ID');
}
