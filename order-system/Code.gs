/**
 * ระบบรับออเดอร์ร้าน: หน้าเว็บ → Google Sheets → แจ้งเตือน LINE (ไทย / English)
 * Order system: website form → Google Sheet → LINE alert to the shop (Thai / English).
 *
 * Paste this whole file into Extensions → Apps Script of a Google Sheet.
 * Then add 3 Script properties (Project Settings → Script properties):
 *   LINE_TOKEN     Channel access token from LINE Developers (Messaging API tab)
 *   WEBHOOK_KEY    long random text. Also goes at the end of the webhook URL (?key=...)
 *   REGISTER_CODE  a code the shop owner types in LINE once
 *   (run setupCodes once and it makes both codes for you)
 * Optional: TURNSTILE_SECRET turns on the "are you a person" check (SETUP.md).
 * Optional: ALERT_EMAIL = where to email an alert LINE couldn't deliver (default: the Google account that owns the script).
 * ADMIN_IDS, LAST_ID, GUARD, CLOSED_DATES and the other properties are saved by the script itself.
 * Full steps: SETUP.md
 */

// ---------- 1. Settings you edit per shop ----------

// Prices live HERE, not in the web page. Anyone can edit a web page in their browser,
// so the script always recalculates the total from this list.
const MENU = {
  oliang:     { th: 'โอเลี้ยง',        en: 'Oliang',           price: 45 },
  icedcoffee: { th: 'กาแฟเย็นแก้วโหล', en: 'Thai iced coffee', price: 55 },
  icedlatte:  { th: 'ลาเต้เย็น',        en: 'Iced latte',       price: 65 },
  hotlatte:   { th: 'ลาเต้ร้อน',        en: 'Hot latte',        price: 60 },
  americano:  { th: 'อเมริกาโน่',       en: 'Americano',        price: 55 },
  thaitea:    { th: 'ชาไทย',           en: 'Thai tea',         price: 50 },
};

const SHOP_NAME = 'เหมือนเดิม';
const SUMMARY_HOUR = 21;          // daily summary at 21:00
const TZ = 'Asia/Bangkok';

// Pickup rules. The order page has the same numbers at the top of its script: change both together.
// One line per weekday, Sunday first: [opens, last pickup] in hours, null = closed. (Bot.gs has the same list in BOT.hours.)
const SHOP_HOURS = [null, [7, 16], [7, 16], [7, 16], [7, 16], [7, 16], [8, 14]];   // Sun closed, Mon-Fri 07-16, Sat 08-14
const PREP_MIN = 15;              // minutes the shop needs to make an order
const DAYS_AHEAD = 7;             // "order for later" up to 7 days ahead
const SLOT_MIN = 15;              // later pickups are every 15 minutes

// How the LINE side looks and behaves
const BRAND_COLOR = '#24392D';    // card and button colour (the order page has its own --brand in its CSS)
const USE_ACCEPT_STEP = true;     // false = skip "Accepted": New → Ready → Picked up (good for small shops)
// "Order for later": the first alert only asks Accept / Cancel. A second alert comes LEAD_MIN minutes before pickup
// (07:00 order → alert at 06:45), and Ready / Picked up stay locked until then.
// It costs one extra LINE message per owner per later order. 0 = off: later orders alert once, like ASAP orders.
// After changing it: redeploy, then run setupStartAlerts once.
const LEAD_MIN = 15;
const TAP_ECHO = true;            // a button tap shows "✓ รับ #3" in the chat at once, before the answer arrives
// Shortcuts to 📋 Orders and 📊 Summary for the owner. Pick one:
//   'bar'   = permanent bar at the bottom of the chat (Rich menu). Never covers a message.
//   'chips' = floating buttons under each message (they cover the bottom of the last message)
//   'both'  or 'none'
// After changing it: redeploy, then run setupRichMenu once. It adds or removes the bar to match this choice.
const SHORTCUTS = 'bar';
const QUICK_REPLIES = SHORTCUTS === 'chips' || SHORTCUTS === 'both';
const BOARD_MAX = 10;             // rows shown on the order board

// Fake-order protection. The script URL is public, so a stranger could send orders in a loop and use up the shop's
// LINE messages for the month. Then real orders would arrive with no alert.
// Over ALERT_MAX: orders are still saved, but the shop gets one warning an hour instead of one card per order.
// Set ALERT_MAX_DAY to about 3 times a busy day. On LINE's free plan (300 a month) keep it at 60 or less.
const ALERT_MAX_10MIN = 15;       // order alerts in 10 minutes
const ALERT_MAX_DAY = 60;         // order alerts in a day (each alert = 1 LINE message per owner)
const WARN_MAX_DAY = 10;          // "many orders" warnings in a day
// Over ORDER_MAX: the page says "please order at the counter". This keeps the sheet and Google's daily limits alive.
const ORDER_MAX_10MIN = 100;
const ORDER_MAX_DAY = 1000;
// Failed "are you a person" checks before the page says "busy". Google allows 20,000 web calls a day, LINE alerts included.
const TURNSTILE_FAIL_10MIN = 1000;
const TURNSTILE_FAIL_DAY = 8000;
const STAFF_ALERT_MAX_DAY = 20;   // chatbot "talk to staff" alerts in a day, all customers together
const EMAIL_MAX_DAY = 20;         // emails in a day when LINE can't deliver (Google allows 100)

const REGISTER_TRIES = 20;        // wrong owner codes from everyone together, then the code is deleted
const REGISTER_HOURS = 23;        // an unused owner code is deleted by the daily summary once it is this old

// Customer name, phone and note are blanked in the sheet after this many days (runs with the daily summary).
// The order itself stays, so sales history is kept. The order page tells customers this number: change both together.
// 0 = keep forever.
const KEEP_DAYS = 90;

// Rich menu: a permanent bar (📋 Orders, 📊 Summary) at the bottom of the owner's chat. Set up once with setupRichMenu.
const RICH_MENU_NAME = 'owner-menu';
const RICH_MENU_IMAGE_URL = 'https://iwantfreecode.github.io/work-demo/order-system/richmenu.png';   // 2500x843 PNG, under 1 MB

// ---------- 2. Sheet layout ----------
const SHEET_NAME = 'Orders';
const HEADERS = ['เลขที่ / No.', 'เวลาสั่ง / Time', 'ชื่อ / Name', 'เบอร์โทร / Phone', 'รายการ / Items',
                 'ยอดรวม / Total', 'เวลารับ / Pickup', 'หมายเหตุ / Note', 'สถานะ / Status', 'การชำระเงิน / Payment',
                 'เวลารับ (ใช้เรียงลำดับ) / Pickup sort key', 'แจ้งเตือนเริ่มทำ (ระบบใช้) / Start alert (system)'];
const COL = { id: 1, time: 2, name: 3, phone: 4, items: 5, total: 6, pickup: 7, note: 8, status: 9, payment: 10, pickupAt: 11, alert: 12 };

// Last column: where a later order is in the two-alert flow. Empty = not a later order (or an old row).
const ALERT = {
  later: 'later',                  // waiting for its start time
  sent:  'sent',                   // start alert done
};

const STATUS = {
  new:       'ใหม่ / New',
  accepted:  'ยืนยันแล้ว / Accepted',
  ready:     'พร้อมรับ / Ready',
  picked:    'รับแล้ว / Picked up',
  cancelled: 'ยกเลิก / Cancelled',
};

// Payment is its own column: it is not the same question as "how far is the order".
// Today everyone pays at the shop, so tapping "Picked up" marks it paid.
// An online-payment add-on would write PAY.paid earlier.
const PAY = {
  atPickup: 'จ่ายหน้าร้าน / Pay at pickup',
  paid:     'จ่ายแล้ว / Paid',
};

// What each action does. Buttons and typed commands both go through these.
// An order only moves forward (rank goes up) or gets cancelled, so an old button can't undo anything.
const ACTIONS = {
  accept: STATUS.accepted,
  ready:  STATUS.ready,
  picked: STATUS.picked,
  cancel: STATUS.cancelled,
};
const RANK = { [STATUS.new]: 0, [STATUS.accepted]: 1, [STATUS.ready]: 2, [STATUS.picked]: 3 };

// Owner commands: Thai or English word → action
const COMMANDS = {
  'รับ': 'accept',      'accept': 'accept',
  'เสร็จ': 'ready',      'ready': 'ready',
  'รับแล้ว': 'picked',   'picked': 'picked',
  'ยกเลิก': 'cancel',    'cancel': 'cancel',
};

// Words that open the order board
const BOARD_WORDS = ['ออเดอร์', 'orders'];        // ("board" logs in the web board, see Board.gs)

const CLOSED_WORDS = ['วันปิด', 'closed days', 'closed'];
const REOPEN_WORDS = ['เปิดรับออเดอร์', 'reopen'];

// Messages starting with this are the "echo" of a button tap. We ignore them, the postback does the work.
const ECHO_MARK = '✓';

// Shown when the script is too busy (another order or tap holds the lock for 10 seconds) or something crashed.
const BUSY_TEXT = 'ระบบไม่ว่าง ลองอีกครั้ง / Busy, please try again';

const HELP_TEXT =
  'คำสั่ง / Commands (หรือกดปุ่มในออเดอร์ / or tap the buttons)\n' +
  'รับ 12 / accept 12 = ยืนยันออเดอร์ / confirm order\n' +
  'เสร็จ 12 / ready 12 = พร้อมให้รับ / ready for pickup\n' +
  'รับแล้ว 12 / picked 12 = ลูกค้ารับแล้ว จ่ายแล้ว / picked up and paid\n' +
  'ยกเลิก 12 / cancel 12 = ยกเลิก / cancel\n' +
  'ออเดอร์ / orders = รายการที่ค้าง / active orders\n' +
  'สรุป / summary = ยอดวันนี้ / today\'s sales\n' +
  'ปิด 31/12 / close 31/12 = ปิดรับทั้งวัน / closed that day\n' +
  'เปิด 31/12 / open 31/12 = กลับมาเปิด / open again\n' +
  'วันปิด / closed days = ดูวันที่ปิดไว้ / list them\n' +
  'ยกเลิกทั้งหมด / cancel all = ล้างออเดอร์ปลอม / clear fake orders\n' +
  'เปิดรับออเดอร์ / reopen = เปิดรับอีกครั้งหลังระบบหยุด / start again after a pause';

// HELP_TEXT plus the board lines when the add-on is on. A function, not a const: Code.gs loads before Board.gs,
// so a const up here can't read BOARD_ON yet.
function helpText() {
  return HELP_TEXT + (boardOn() ? '\nบอร์ด / board = รหัสเข้าแท็บเล็ต / code for the tablet board\n' +
                                 'board logout = ออกจากทุกแท็บเล็ต / log out every tablet' : '');
}

const LINE_API = 'https://api.line.me/v2/bot';
const props = PropertiesService.getScriptProperties();


// ========== Entry point: every request comes in here ==========
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json({ ok: false, error: 'bad request' });
  }

  // If anything below crashes, still answer with JSON. Without this the order page gets
  // Google's HTML error page and can only say "connection problem".
  try {
    // LINE sends {"events":[...]}. Apps Script can't read LINE's signature header,
    // so the secret key in the webhook URL is what proves the request came from our LINE setup.
    if (body.events) {
      const key = props.getProperty('WEBHOOK_KEY');
      if (!key || e.parameter.key !== key) return json({ ok: false });
      // LINE can send several events at once. One that crashes must not lose the others (someone's Accept tap).
      body.events.forEach(ev => {
        try {
          handleLineEvent(ev);
        } catch (err) {
          console.error('LINE event failed', err && err.stack || err);
        }
      });
      return json({ ok: true });
    }

    // Our order page sends {"type":"order", ...}
    if (body.type === 'order') return json(handleOrder(body));

    // The order page asks which days the owner closed in LINE
    if (body.type === 'closed') return json({ ok: true, closed: closedDates() });

    // The tablet board sends {"type":"board", ...} (Board.gs)
    if (body.type === 'board') return json(boardOn() ? handleBoard(body) : { ok: false, error: 'off' });

    return json({ ok: false, error: 'unknown request' });
  } catch (err) {
    console.error('doPost failed', err && err.stack || err);
    return json({ ok: false, error: BUSY_TEXT });
  }
}


// ========== Orders from the web page ==========
function handleOrder(order) {
  // Bots fill every field, people don't see this one. If it has text, it's spam.
  if (order.website) return { ok: true, id: 0 };

  // The page makes one random key per order. The same key again = the order was saved but the answer got lost
  // (bad signal): give the same answer, don't save it twice.
  const cache = CacheService.getScriptCache();
  const key = /^[0-9a-f]{32}$/.test(order.key) ? String(order.key) : '';
  const before = savedAnswer(key);
  if (before) return before;

  const name = oneLine(order.name).slice(0, 50);
  const phone = String(order.phone || '').replace(/[๐-๙]/g, thaiDigit).replace(/\D/g, '')
    .replace(/^(?:00)?660?(?=\d{8,9}$)/, '0');      // +66 81..., +66 (0) 81... → 081...
  const note = oneLine(order.note).slice(0, 120);

  if (!name) return { ok: false, error: 'กรุณาใส่ชื่อ / Please enter your name' };
  // Thai mobile (06, 08, 09 + 8 digits) or landline (02-07 + 7 digits)
  if (!/^0([689]\d{8}|[2-7]\d{7})$/.test(phone)) return { ok: false, error: 'เบอร์โทรไม่ถูกต้อง / Invalid phone number' };

  // The page sends {type:'asap'} or {type:'later', date:'2026-11-28', time:'07:30'}.
  // We check it against the shop's hours ourselves and write the text ourselves,
  // so nothing the customer's browser sends is shown to the shop as it is.
  const now = bangkokNow();
  const when = resolvePickup(order.pickup, now.today, now.minutes, closedDates());
  if (!when.ok) return when;
  const pickup = when.text;

  // Rebuild the item list from MENU so prices can't be faked. The same drink sent twice becomes one line,
  // so an order has at most one line per menu item (a fake order can't send 1000 lines).
  const qtys = {};
  (Array.isArray(order.items) ? order.items : []).forEach(item => {
    const id = item && String(item.id);
    if (!hasOwn(MENU, id)) return;                  // hasOwn: "__proto__" or "constructor" is not a drink
    qtys[id] = Math.min((qtys[id] || 0) + Math.max(parseInt(item.qty, 10) || 0, 0), 20);
  });
  const lines = [];
  let total = 0;
  Object.keys(qtys).forEach(id => {
    if (!qtys[id]) return;
    const m = MENU[id];
    lines.push(`${m.th} (${m.en}) x${qtys[id]}`);
    total += m.price * qtys[id];
  });
  if (lines.length === 0) return { ok: false, error: 'ยังไม่ได้เลือกเมนู / No drinks selected' };

  // Far too many orders (see ORDER_MAX): say no before touching the sheet, the lock or Script properties.
  if (cache.get('orders-full')) return { ok: false, error: FULL_TEXT };

  // One order per phone number every 30 seconds, so double-taps don't create two orders.
  // (The same key is one order sent again while the first try is still running: let it through to the lock.)
  const recent = cache.get('recent-' + phone);
  if (recent && !(key && recent === key)) return { ok: false, error: 'เพิ่งสั่งไป รอสักครู่ / Just ordered, please wait a moment' };

  const human = checkTurnstile(order.turnstile);
  if (!human.ok) return human;
  cache.put('recent-' + phone, key || '1', 30);

  // Later orders get two alerts: now (Accept / Cancel) and again LEAD_MIN minutes before pickup.
  // If the start time has already passed (ordering 10 minutes before a later slot), the first alert is the full one.
  let alert = '';
  if (LEAD_MIN > 0 && when.kind === 'later') alert = minusMinutes(when.at, LEAD_MIN) > now.key ? ALERT.later : ALERT.sent;

  // The lock makes sure two orders at the same moment don't get the same number.
  // If the script stays busy for 10 seconds, say so clearly instead of crashing, and let the customer retry at once.
  let saved;
  try {
    saved = withLock(() => {
      const again = savedAnswer(key);               // the first try finished while this one waited for the lock
      if (again) return { again: again };

      const guard = readGuard();
      const full = ordersFull(guard);
      if (full) return full;

      const sheet = getSheet();
      // A saved counter, not the row count, so deleting a row never repeats a number.
      const next = Number(props.getProperty('LAST_ID') || 0) + 1;
      props.setProperty('LAST_ID', String(next));
      // Counted before the row is written: a crash here must not answer "busy" for an order that was saved.
      guard.orders++;
      guard.slotOrders++;
      const send = takeAlert(guard);
      const warn = takeWarning(guard);
      saveGuard(guard);
      // sheetText: a name like "=1+1" must stay text, not become a formula in the shop's sheet.
      sheet.appendRow([next, new Date(), sheetText(name), "'" + phone, lines.join('\n'), total, pickup, sheetText(note),
                       STATUS.new, PAY.atPickup, "'" + when.at, alert]);
      // Really in the sheet before the key is remembered. If saving fails here, the key must stay unknown,
      // or Send again would answer "received" for an order nobody has.
      SpreadsheetApp.flush();
      if (key) {
        try {
          cache.put('order-' + key, JSON.stringify({ ok: true, id: next, total: total, pickup: pickup }), 21600);
        } catch (err) { /* only the double-send protection is lost, not the order */ }
      }
      return { id: next, send: send, warn: warn };
    });
  } catch (err) {
    cache.remove('recent-' + phone);                // Sheets crashed: nothing saved, so the retry must not be blocked
    throw err;                                      // doPost answers "busy, try again"
  }
  if (saved && saved.again) return saved.again;
  if (saved === null || saved.full) {
    cache.remove('recent-' + phone);                // nothing saved, so the retry must not be blocked
    if (saved && saved.tell) tellOwners(saved.tell);
    return { ok: false, error: saved ? FULL_TEXT : BUSY_TEXT };
  }
  const id = saved.id;
  // The order is saved. Even if LINE or the board fails here, the customer must see "Order received", not an error
  // (an error would make them order twice). The order is in the sheet either way.
  bumpBoard();                                      // the tablet board shows it on its next poll
  if (saved.send) {
    const o = { id: id, name: name, phone: phone, items: lines, total: total, pickup: pickup, note: note,
                status: STATUS.new, payment: PAY.atPickup, at: when.at, alert: alert };
    let delivered = 0;
    try {
      delivered = pushOrderCard(o);
    } catch (err) {
      console.error('Order #' + id + ' saved, but the LINE alert failed', err);
    }
    if (!delivered) emailOrder(o);
  }
  if (saved.warn) tellOwners(warnText(saved.warn));

  return { ok: true, id: id, total: total, pickup: pickup };
}


// ========== Fake-order protection ==========
const FULL_TEXT = 'ออเดอร์ออนไลน์เยอะเกินไปตอนนี้ กรุณาสั่งที่ร้าน / Too many online orders right now, please order at the counter';
const FULL_ALERT = {
  slot: '⚠️ ออเดอร์เข้าเยอะผิดปกติมาก ระบบหยุดรับออเดอร์ออนไลน์ไม่เกิน 10 นาที อาจมีคนส่งออเดอร์ปลอม\n' +
    'Far too many orders came in, so online ordering is paused for up to 10 minutes. Someone may be sending fake orders.',
  day: '⚠️ ออเดอร์วันนี้เยอะผิดปกติมาก ระบบหยุดรับออเดอร์ออนไลน์ถึงเที่ยงคืน\nล้างออเดอร์ปลอม: พิมพ์ "ยกเลิกทั้งหมด" แล้วเปิดรับใหม่: พิมพ์ "เปิดรับออเดอร์"\n' +
    'Far too many orders today, so online ordering is paused until midnight.\nClear the fakes: type "cancel all". Then type "reopen".',
};
const TURNSTILE_ALERT = '⚠️ มีโปรแกรมยิงหน้าสั่งซื้อไม่หยุด ลูกค้าจริงอาจสั่งออนไลน์ไม่ได้ชั่วคราว ติดต่อคนดูแลเว็บ\n' +
  'A program keeps hitting the order page, so real customers may not be able to order online for a while. Contact whoever looks after your website.';

// The answer already given for this order key, or null.
function savedAnswer(key) {
  try {
    return key ? JSON.parse(CacheService.getScriptCache().get('order-' + key)) : null;
  } catch (err) {
    return null;
  }
}

function warnText(count) {
  return `⚠️ ออเดอร์เข้าเยอะผิดปกติ มี ${count} การแจ้งเตือนที่ไม่ได้ส่งแยก\n` +
    'ออเดอร์บันทึกครบทุกรายการ พิมพ์ "ออเดอร์" หรือเปิดชีตเพื่อดู\n' +
    `Unusually many orders: ${count} alert(s) were not sent one by one.\n` +
    'Every order is saved. Type "orders" or open the Sheet to see them.';
}

// The counters live in one Script property, not the cache: the cache can drop a value at any time and forgets
// after 6 hours, so a day count there could quietly start again from 0.
// Only use readGuard ... saveGuard inside withLock, so two orders can't both write the same count.
// slot = which 10 minutes we are in. muted = alerts held back that no warning has mentioned yet.
function readGuard() {
  let g = {};
  try { g = JSON.parse(props.getProperty('GUARD')) || {}; } catch (err) { /* broken value: start again */ }
  const day = bangkokNow().today, slot = Math.floor(Date.now() / 600000);
  if (g.day !== day) {
    g = { day: day, orders: 0, alerts: 0, warns: 0, staff: 0, emails: 0, told: {}, muted: g.muted || 0, warnAt: g.warnAt || 0 };
  }
  if (!g.told) g.told = {};
  if (g.slot !== slot) Object.assign(g, { slot: slot, slotOrders: 0, slotAlerts: 0 });
  return g;
}

function saveGuard(g) {
  props.setProperty('GUARD', JSON.stringify(g));
}

// May this order alert be sent? Counts it either way.
function takeAlert(g) {
  if (g.slotAlerts >= ALERT_MAX_10MIN || g.alerts >= ALERT_MAX_DAY) {
    g.muted++;
    return false;
  }
  g.slotAlerts++;
  g.alerts++;
  return true;
}

// How many held-back alerts to warn about now. 0 = no warning (nothing held back, or warned less than an hour ago).
function takeWarning(g) {
  if (!g.muted || g.warns >= WARN_MAX_DAY || Date.now() - g.warnAt < 3600000) return 0;
  const count = g.muted;
  Object.assign(g, { muted: 0, warnAt: Date.now(), warns: g.warns + 1 });
  return count;
}

// Over ORDER_MAX? Returns null, or { full: true, tell }. tell = the message for the owner, or '' if they already got it
// today. The 10-minute and the all-day pause are told separately: the second one needs the owner to do something.
// The cache note lets the next requests be refused without the lock.
function ordersFull(g) {
  const dayFull = g.orders >= ORDER_MAX_DAY;
  if (!dayFull && g.slotOrders < ORDER_MAX_10MIN) return null;
  const left = dayFull ? (1440 - bangkokNow().minutes) * 60 : Math.ceil(((g.slot + 1) * 600000 - Date.now()) / 1000);
  CacheService.getScriptCache().put('orders-full', '1', Math.max(1, Math.min(left, 21600)));
  const kind = dayFull ? 'day' : 'slot';
  if (g.told[kind]) return { full: true, tell: '' };
  g.told[kind] = true;
  saveGuard(g);
  return { full: true, tell: FULL_ALERT[kind] };
}

// One more of something that has a daily limit ('staff' or 'emails'). Returns how many are left after this one,
// or -1 when the limit is reached (or the script is busy). Not for use inside withLock.
function takeDaily(counter, max) {
  const left = withLock(() => {
    const g = readGuard();
    if ((g[counter] || 0) >= max) return -1;
    g[counter] = (g[counter] || 0) + 1;
    saveGuard(g);
    return max - g[counter];
  });
  return left === null ? -1 : left;
}

// "reopen": the owner has dealt with a flood. All counters start again.
function replyReopen(replyToken) {
  const done = withLock(() => {
    const g = readGuard();
    saveGuard(Object.assign(g, { orders: 0, slotOrders: 0, alerts: 0, slotAlerts: 0, warns: 0, muted: 0, told: {} }));
    const cache = CacheService.getScriptCache();
    ['orders-full', turnstileKeys().slot, turnstileKeys().day].forEach(k => cache.remove(k));
    return true;
  });
  reply(replyToken, done ? 'เปิดรับออเดอร์ออนไลน์แล้ว ✓ / Online ordering is open ✓' : BUSY_TEXT);
}

// A warning must never break the order or the timer it came from.
function tellOwners(text, list) {
  try {
    const to = list || getAdmins();
    if (!to.length) return 0;
    let sent = 0;
    try { sent = pushTo(to, text); } catch (err) { console.error('LINE warning failed', err); }
    return sent || (emailOwner('แจ้งเตือนจากระบบออเดอร์ / Order system warning', text) ? 1 : 0);
  } catch (err) {
    console.error('Warning to owners failed', err);
    return 0;
  }
}

// When LINE's messages for the month run out, every alert fails and nobody would know about new orders.
// Then the alert goes by email: free, and sent from the shop's own Google account. Never throws.
function emailOwner(subject, text) {
  try {
    if (typeof MailApp === 'undefined') return false;             // the demo page has no email
    const to = props.getProperty('ALERT_EMAIL') || Session.getEffectiveUser().getEmail();
    if (!to) return false;
    const left = takeDaily('emails', EMAIL_MAX_DAY);
    if (left < 0) return false;
    MailApp.sendEmail({ to: to, name: SHOP_NAME, subject: subject, body: text +
      '\n\n---\nส่งทางอีเมลเพราะส่งทาง LINE ไม่ได้ ข้อความ LINE เดือนนี้อาจหมด เช็กใน LINE OA Manager\n' +
      'Sent by email because LINE didn\'t deliver it. This month\'s LINE messages may be used up: check LINE OA Manager.' +
      (left ? '' : '\n\nนี่คืออีเมลสุดท้ายของวันนี้ ออเดอร์ต่อไปดูในชีต\nThis is the last email today. Look in the Sheet for more orders.') });
    return true;
  } catch (err) {
    console.error('Email to the owner failed. Run testEmail once to give permission.', err);
    return false;
  }
}

function emailOrder(o) {
  return emailOwner((o.startNow ? `ถึงเวลาเริ่มทำ #${o.id} / Time to start #${o.id}` : `ออเดอร์ใหม่ #${o.id} / New order #${o.id}`), orderText(o));
}

// Run this once from the editor after setup: Google asks for permission to send email, and you get a test one.
function testEmail() {
  console.log(emailOwner('ทดสอบ / Test', 'ทดสอบ ✓ / Test ✓') ? 'Email sent.' : 'Email NOT sent, see the error above.');
}

// Cloudflare Turnstile (free): checks that a person, not a program, sent the order. Off until the TURNSTILE_SECRET
// Script property is set. Set the site key in the order page FIRST, or every order is refused.
// If Cloudflare is down or the secret is wrong, orders go through: a shop must not lose orders because of our setup.
// The alert limits above still protect it.
function checkTurnstile(token) {
  const failed = { ok: false, error: 'ตรวจสอบไม่ผ่าน กดส่งอีกครั้ง / Check failed, please press Send again' };
  const secret = turnstileSecret();
  if (!secret) return { ok: true };
  if (typeof token !== 'string' || !token || token.length > 2048) return failed;

  // Every check is one web call, and Google allows 20,000 a day. LINE alerts use the same allowance,
  // so junk tokens must not eat it up.
  const cache = CacheService.getScriptCache();
  const keys = turnstileKeys();
  const slotFails = Number(cache.get(keys.slot) || 0), dayFails = Number(cache.get(keys.day) || 0);
  if (slotFails >= TURNSTILE_FAIL_10MIN || dayFails >= TURNSTILE_FAIL_DAY) {
    tellTurnstile(cache);
    return { ok: false, error: FULL_TEXT };
  }

  let answer;
  try {
    const res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ secret: secret, response: token }),
    });
    answer = JSON.parse(res.getContentText());
  } catch (err) {
    console.error('Turnstile did not answer, order let through', err);
    return { ok: true };
  }
  if (answer && answer.success === true) return { ok: true };

  const codes = (answer && answer['error-codes']) || [];
  if (!codes.length || codes.some(c => ['missing-input-secret', 'invalid-input-secret', 'internal-error'].includes(c))) {
    console.error('Turnstile is not working, order let through. Check TURNSTILE_SECRET.', codes);
    return { ok: true };
  }
  cache.put(keys.slot, String(slotFails + 1), 600);
  cache.put(keys.day, String(dayFails + 1), 21600);
  return failed;
}

function turnstileKeys() {
  return { slot: 'turnstile-fail-' + Math.floor(Date.now() / 600000), day: 'turnstile-fail-' + bangkokNow().today };
}

// The owner hears once a day that junk is blocking real orders. The cache note keeps the flood itself away from the lock.
function tellTurnstile(cache) {
  if (cache.get('turnstile-told')) return;
  cache.put('turnstile-told', '1', 600);
  const first = withLock(() => {
    const g = readGuard();
    if (g.told.turnstile) return false;
    g.told.turnstile = true;
    saveGuard(g);
    return true;
  });
  if (first) tellOwners(TURNSTILE_ALERT);
}

// Remembered for 5 minutes, so junk orders don't use up Google's daily Script property reads.
function turnstileSecret() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('turnstile-secret');
  if (hit) return hit === '-' ? '' : hit;
  const secret = props.getProperty('TURNSTILE_SECRET') || '';
  cache.put('turnstile-secret', secret || '-', 300);
  return secret;
}


// ========== Pickup time ==========
const TH_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Today's date and minutes since midnight, in Bangkok time (the server's own clock zone doesn't matter).
function bangkokNow() {
  const now = new Date();
  const [h, m] = Utilities.formatDate(now, TZ, 'HH:mm').split(':').map(Number);
  const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  // key = 'yyyy-MM-dd HH:mm', the same shape as the sort key in the sheet, so times compare as plain text
  return { today: today, minutes: h * 60 + m, key: today + ' ' + hhmm(h * 60 + m) };
}

function nowKey() {
  return bangkokNow().key;
}

// 'yyyy-MM-dd HH:mm' minus some minutes, same shape back. Counts on a plain calendar (UTC), so zones can't shift it.
function minusMinutes(at, min) {
  const m = String(at).match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
  if (!m) return '';
  const iso = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - min * 60000).toISOString();
  return iso.slice(0, 10) + ' ' + iso.slice(11, 16);
}

function hhmm(minutes) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

// "2026-11-28" → a UTC Date at midnight, or null if it isn't a real date.
// UTC is only used here to count days and find the weekday, so Bangkok vs server time can't shift it.
function parseDay(text) {
  const m = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

// [opens, last pickup] on that day, in minutes since midnight. A closed day gives [1, 0]: no time fits between them.
function dayMinutes(day) {
  const h = SHOP_HOURS[day.getUTCDay()];
  return h ? [h[0] * 60, h[1] * 60] : [1, 0];
}

// Days the owner closed in LINE ("ปิด 31/12"), as ['2026-12-31', ...]. Cached, because every page view asks.
function closedDates() {
  const cache = CacheService.getScriptCache();
  try {
    const hit = cache.get('closed-dates');
    if (hit) return JSON.parse(hit);
  } catch (err) { /* broken cache entry: read the property */ }
  let list = [];
  try { list = JSON.parse(props.getProperty('CLOSED_DATES')) || []; } catch (err) { /* broken value: nothing closed */ }
  try { cache.put('closed-dates', JSON.stringify(list), 300); } catch (err) { /* only a speed-up */ }
  return list;
}

const TODAY_WORDS = { 'วันนี้': 0, 'today': 0, 'พรุ่งนี้': 1, 'tomorrow': 1 };
const CLOSE_MAX_DAYS = 60;

function addDays(date, n) {
  return new Date(parseDay(date).getTime() + n * 86400000).toISOString().slice(0, 10);
}

// "31/12" → the next 31 December from that day on ('2026-12-31'), "วันนี้" → today. null = not a real date.
function readDay(text, from, today) {
  if (hasOwn(TODAY_WORDS, text)) return addDays(today, TODAY_WORDS[text]);
  const m = text.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const pad = n => String(n).padStart(2, '0');
  for (let y = +from.slice(0, 4), end = y + 1; y <= end; y++) {
    const date = `${y}-${pad(m[2])}-${pad(m[1])}`;
    if (parseDay(date) && date >= from) return date;
  }
  return null;
}

function shortDay(date) {
  return `${+date.slice(8)}/${+date.slice(5, 7)}`;
}

// "ปิด 31/12", "ปิด 31/12-2/1", "ปิด วันนี้", "เปิด 31/12". Returns null when it isn't such a command, otherwise the answer.
function closeDays(text) {
  const m = text.match(/^(ปิด|close|เปิด|open)\s*(\d{1,2}\/\d{1,2}|วันนี้|พรุ่งนี้|today|tomorrow)(?:\s*(?:-|–|ถึง|to)\s*(\d{1,2}\/\d{1,2}))?$/);
  if (!m) return null;
  const today = bangkokNow().today, shut = m[1] === 'ปิด' || m[1] === 'close';
  const from = readDay(m[2], today, today), to = from && (m[3] ? readDay(m[3], from, today) : from);
  const days = to ? Math.round((parseDay(to) - parseDay(from)) / 86400000) + 1 : 0;
  if (!days || days > CLOSE_MAX_DAYS) return `วันที่ไม่ถูกต้อง เช่น ปิด 31/12 หรือ ปิด 31/12-2/1 (ไม่เกิน ${CLOSE_MAX_DAYS} วัน)\nCheck the date, e.g. close 31/12 or close 31/12-2/1 (up to ${CLOSE_MAX_DAYS} days)`;

  const picked = Array.from({ length: days }, (_, i) => addDays(from, i));
  const list = withLock(() => {
    CacheService.getScriptCache().remove('closed-dates');           // read the real value, not a 5-minute-old one
    const others = closedDates().filter(d => d >= today && !picked.includes(d));      // past days drop off here
    const next = (shut ? others.concat(picked) : others).sort();
    props.setProperty('CLOSED_DATES', JSON.stringify(next));
    CacheService.getScriptCache().remove('closed-dates');
    return next;
  });
  if (!list) return BUSY_TEXT;

  const range = from === to ? shortDay(from) : `${shortDay(from)}-${shortDay(to)}`;
  if (!shut) return `✓ เปิดรับออเดอร์ ${range} แล้ว / Open again: ${range}`;
  const there = activeOrders().filter(o => picked.includes(String(o.at).slice(0, 10)));
  return `✓ ปิดรับออเดอร์ ${range} แล้ว / Closed: ${range}` + (there.length
    ? `\n⚠️ มีออเดอร์นัดรับช่วงนั้นอยู่แล้ว ติดต่อลูกค้าด้วย / Orders already due then, please contact them:\n` +
      there.slice(0, 20).map(o => `#${o.id} ${o.name} ${formatPhone(o.phone)} ${shortPickup(o, today)}`).join('\n') + (there.length > 20 ? `\n+${there.length - 20}` : '')
    : '');
}

function closedList() {
  const days = closedDates().filter(d => d >= bangkokNow().today).map(shortDay);
  return days.length ? 'วันที่ปิดไว้ / Closed days: ' + days.join(', ') : 'ยังไม่ได้ปิดวันไหนเป็นพิเศษ / No extra closed days';
}

// Pure function (no Google services), so it can be tested outside Apps Script.
// today = 'yyyy-MM-dd' in Bangkok, nowMin = minutes since midnight in Bangkok, closed = extra closed dates (closedDates).
// Returns { ok: true, text, at } with the text for LINE and the sheet (at = 'yyyy-MM-dd HH:mm', used to sort the board), or { ok: false, error }.
function resolvePickup(pickup, today, nowMin, closed) {
  const bad = { ok: false, error: 'เวลารับไม่ถูกต้อง รีเฟรชหน้าแล้วลองใหม่ / Invalid pickup time, please refresh and try again' };
  if (!pickup || typeof pickup !== 'object') return bad;

  if (pickup.type === 'asap') {
    const [open, close] = dayMinutes(parseDay(today));
    if ((closed || []).includes(today) || nowMin < open || nowMin + PREP_MIN > close) {
      return { ok: false, error: `ร้านปิดแล้ว เลือก "สั่งล่วงหน้า" / Shop is closed, please choose "Order for later"` };
    }
    return { ok: true, kind: 'asap', text: `รับเลย / ASAP ~${hhmm(nowMin + PREP_MIN)}`, at: `${today} ${hhmm(nowMin + PREP_MIN)}` };
  }

  if (pickup.type === 'later') {
    // Text only: a list like ["2026-12-31"] turns into the same text, but would slip past the closed-day check.
    if (typeof pickup.date !== 'string' || typeof pickup.time !== 'string') return bad;
    const day = parseDay(pickup.date);
    const t = String(pickup.time || '').match(/^(\d{2}):(\d{2})$/);
    if (!day || !t) return bad;
    const mins = +t[1] * 60 + +t[2];
    const [open, close] = dayMinutes(day);
    if ((closed || []).includes(pickup.date)) return { ok: false, error: `ร้านปิดวันที่ ${shortDay(pickup.date)} เลือกวันอื่น / Closed on ${shortDay(pickup.date)}, please pick another day` };
    if (open > close) return { ok: false, error: `ร้านปิดวัน${TH_DAYS[day.getUTCDay()]} เลือกวันอื่น / Closed on ${EN_DAYS[day.getUTCDay()]}, please pick another day` };
    if (+t[2] > 59 || mins % SLOT_MIN !== 0 || mins < open || mins > close) {
      return { ok: false, error: `ร้านเปิด ${hhmm(open)}–${hhmm(close)} / Open ${hhmm(open)}–${hhmm(close)}` };
    }
    const daysAway = Math.round((day - parseDay(today)) / 86400000);
    if (daysAway < 0 || daysAway > DAYS_AHEAD) {
      return { ok: false, error: `สั่งล่วงหน้าได้ไม่เกิน ${DAYS_AHEAD} วัน / Up to ${DAYS_AHEAD} days ahead only` };
    }
    if (daysAway === 0 && mins < nowMin + PREP_MIN) {
      return { ok: false, error: 'เวลานี้ผ่านไปแล้ว เลือกเวลาใหม่ / That time has passed, please pick another' };
    }
    const wd = day.getUTCDay(), d = day.getUTCDate(), mo = day.getUTCMonth();
    return { ok: true, kind: 'later', at: `${pickup.date} ${hhmm(mins)}`,
             text: `${TH_DAYS[wd]} ${d} ${TH_MONTHS[mo]} / ${EN_DAYS[wd]} ${d} ${EN_MONTHS[mo]} ${hhmm(mins)}` };
  }

  return bad;
}


// ========== Messages the shop owner sends to the LINE OA ==========
function handleLineEvent(ev) {
  // A button tap on an order card
  if (ev.type === 'postback') return handlePostback(ev);
  // A customer added the shop as a friend: the chatbot says hello (Bot.gs). Owners are left alone.
  if (ev.type === 'follow') return typeof botFollow === 'function' && !getAdmins().includes(ev.source.userId) ? botFollow(ev) : undefined;
  if (ev.type !== 'message' || ev.message.type !== 'text') return;

  const text = ev.message.text.trim();
  if (text.startsWith(ECHO_MARK)) return;            // echo of a button tap, already handled as a postback
  const userId = ev.source.userId;
  const admins = getAdmins();

  // Owner setup: "ลงทะเบียน 5917" or "register 5917"
  const reg = text.match(/^(?:ลงทะเบียน|register)\s*(\S+)$/i);
  if (reg) return handleRegister(ev, userId, reg[1], admins);

  // Customers chatting with the shop: the chatbot answers (Bot.gs), or, without it, the shop's normal LINE chat.
  if (!admins.includes(userId)) return typeof botMessage === 'function' ? botMessage(ev, text) : undefined;

  // Owner trying the chatbot as a customer: "ทดสอบบอท" / "test bot" … "จบทดสอบ" / "end test" (Bot.gs)
  if (typeof botOwnerTest === 'function' && botOwnerTest(ev, text)) return;

  // "รับ 12" / "accept 12" / "เสร็จ 12" / "ready 12" / "รับแล้ว 12" / "picked 12" / "ยกเลิก 12" / "cancel 12"
  const cmd = text.match(/^(\S+)\s*#?(\d+)$/);
  const action = cmd && hasOwn(COMMANDS, cmd[1].toLowerCase()) && COMMANDS[cmd[1].toLowerCase()];
  if (action) return runAction(ev.replyToken, action, Number(cmd[2]));

  const lower = text.toLowerCase().replace(/\s+/g, ' ');
  const closing = closeDays(lower);
  if (closing) return reply(ev.replyToken, closing);
  if (CLOSED_WORDS.includes(lower)) return reply(ev.replyToken, closedList());
  if (REOPEN_WORDS.includes(lower)) return replyReopen(ev.replyToken);
  const all = lower.match(/^(?:ยกเลิกทั้งหมด|cancel all) ?(\d+)?$/);
  if (all) return reply(ev.replyToken, cancelAll(userId, all[1] ? Number(all[1]) : 0));
  const page = lower.match(/^(\S+) ?(\d{1,3})$/);                 // "ออเดอร์ 2" = the next page of the board
  if (page && BOARD_WORDS.includes(page[1])) return replyBoard(ev.replyToken, '', Number(page[2]));

  if (BOARD_WORDS.includes(text.toLowerCase())) return replyBoard(ev.replyToken, '');
  if (boardOn() && PAIR_WORDS.includes(text.toLowerCase())) return replyPairCode(ev.replyToken);
  if (boardOn() && LOGOUT_WORDS.includes(text.toLowerCase().replace(/\s+/g, ' '))) return replyBoardLogout(ev.replyToken);
  if (text.toLowerCase() === 'board') return replyBoard(ev.replyToken, '');      // no board add-on: "board" shows the LINE board, as before
  if (text === 'สรุป' || text.toLowerCase() === 'summary') return reply(ev.replyToken, buildSummary());

  return reply(ev.replyToken, helpText());
}


// Button data looks like "accept:12" (or "accept:12:b" from the board). Only registered owners can use the buttons.
function handlePostback(ev) {
  // Chatbot buttons (Rich menu and cards) carry "bot:<id>". Anyone can tap those; they never touch orders.
  if (/^bot:/.test(String(ev.postback.data))) return typeof botPostback === 'function' ? botPostback(ev) : undefined;
  if (!getAdmins().includes(ev.source.userId)) return;
  const m = String(ev.postback.data).match(/^(accept|ready|picked|cancel|view):(\d+)(:b)?$/);   // ":b" = tapped on the board
  if (!m) return;
  const id = Number(m[2]);
  if (m[1] === 'view') {
    const found = findOrder(id);
    return found ? replyCard(ev.replyToken, found.order) : reply(ev.replyToken, `ไม่พบออเดอร์ / Order not found #${id}`);
  }
  runAction(ev.replyToken, m[1], id, Boolean(m[3]));
}

// Same path for typed commands and button taps: change the order, then answer with the new card (or the refreshed board).
function runAction(replyToken, action, id, fromBoard) {
  const result = applyAction(action, id);
  if (fromBoard) return replyBoard(replyToken, result.order ? '' : result.text);     // the board refreshes after every tap
  if (!result.order) return reply(replyToken, result.text);
  replyCard(replyToken, result.order);
}


// ========== Owner registration ==========
// The code works ONCE: after a successful register it is deleted, so nobody else can reuse it.
// To add a staff member later: set a new REGISTER_CODE in Script properties, they register, it's deleted again.
// Owners see customers' names and phone numbers, so this door has to stay shut.
function handleRegister(ev, userId, code, admins) {
  if (admins.includes(userId)) return reply(ev.replyToken, 'ลงทะเบียนไว้แล้ว / Already registered ✓');

  // 5 wrong codes → this LINE user is ignored for an hour (stops guessing)
  const cache = CacheService.getScriptCache();
  const triesKey = 'tries-' + userId;
  const tries = Number(cache.get(triesKey) || 0);
  if (tries >= 5) return;

  // No code is open: nothing to check, so no lock either.
  const outcome = !props.getProperty('REGISTER_CODE') ? 'wrong' : withLock(() => {
    const realCode = props.getProperty('REGISTER_CODE');
    if (!realCode) return 'wrong';                  // someone else used it a moment ago
    if (code !== realCode) return countWrongCode(realCode);

    const list = getAdmins();
    list.push(userId);
    props.setProperty('ADMIN_IDS', JSON.stringify(list));
    dropRegisterCode();                             // one-time code: used up now
    return 'ok';
  });
  if (outcome === null) return reply(ev.replyToken, BUSY_TEXT);

  if (outcome !== 'ok') {
    cache.put(triesKey, String(tries + 1), 3600);
    if (outcome === 'locked') {
      tellOwners(`⚠️ มีคนใส่รหัสลงทะเบียนผิด ${REGISTER_TRIES} ครั้ง รหัสถูกยกเลิกแล้ว ถ้าจะเพิ่มผู้ดูแล ให้ตั้งรหัสใหม่\n` +
        `Someone typed ${REGISTER_TRIES} wrong owner codes, so the code was cancelled. To add an owner, make a new one (setupCodes).`);
    }
    return reply(ev.replyToken, 'รหัสไม่ถูกต้อง / Wrong code');
  }

  // Tell the existing owners someone new was added, so a stranger getting in can't go unnoticed.
  // (admins = the list from before this person joined)
  tellOwners('⚠️ มีผู้ดูแลใหม่ลงทะเบียน / A new admin just registered.\nถ้าไม่ใช่คนที่รู้จัก ลบ ADMIN_IDS ใน Script properties\nIf you don\'t know who this is, delete ADMIN_IDS in Script properties.', admins);
  linkRichMenu(userId);                             // the new owner gets the bottom bar too

  return reply(ev.replyToken, 'ลงทะเบียนแล้ว ✓ / Registered ✓\nออเดอร์ใหม่จะแจ้งมาที่นี่ / New orders will arrive here\n\n' + helpText());
}

// The 5-per-person limit is useless against someone with many LINE accounts, so wrong codes are also counted
// for everyone together. REGISTER_STATE = { code, at: when we first saw this code, fails }.
function registerState(realCode) {
  let state = null;
  try { state = JSON.parse(props.getProperty('REGISTER_STATE')); } catch (err) { /* broken value: start again */ }
  return state && state.code === realCode ? state : { code: realCode, at: Date.now(), fails: 0 };
}

function countWrongCode(realCode) {
  const state = registerState(realCode);
  state.fails++;
  if (state.fails >= REGISTER_TRIES) {
    dropRegisterCode();
    return 'locked';
  }
  props.setProperty('REGISTER_STATE', JSON.stringify(state));
  return 'wrong';
}

function dropRegisterCode() {
  props.deleteProperty('REGISTER_CODE');
  props.deleteProperty('REGISTER_STATE');
}

// Runs with the daily summary. A code nobody used is a door left open. Script properties don't say when a value was
// set, so the first summary after that writes down the time and the next one deletes the code.
function expireRegisterCode() {
  withLock(() => {
    const code = props.getProperty('REGISTER_CODE');
    if (!code) return;
    const state = registerState(code);
    if (Date.now() - state.at >= REGISTER_HOURS * 3600000) dropRegisterCode();
    else props.setProperty('REGISTER_STATE', JSON.stringify(state));
  });
}

// Run this from the Apps Script editor: makes strong random codes and shows them in the log.
// Run it again to add another owner later: REGISTER_CODE is new each time, WEBHOOK_KEY is only made if it is missing
// (changing it would break the webhook URL saved at LINE).
function setupCodes() {
  const random = () => Utilities.getUuid().replace(/-/g, '');
  if (!props.getProperty('WEBHOOK_KEY')) props.setProperty('WEBHOOK_KEY', random() + random());
  dropRegisterCode();
  props.setProperty('REGISTER_CODE', random().slice(0, 12));
  console.log('Webhook URL ends with:  ?key=' + props.getProperty('WEBHOOK_KEY'));
  console.log('Send this to the LINE OA:  register ' + props.getProperty('REGISTER_CODE'));
}


// ========== Daily summary ==========
function buildSummary() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const rows = getSheet().getDataRange().getValues().slice(1);   // skip header

  const todays = rows.filter(r => r[COL.time - 1] instanceof Date &&
    Utilities.formatDate(r[COL.time - 1], TZ, 'yyyy-MM-dd') === today);
  const valid = todays.filter(r => r[COL.status - 1] !== STATUS.cancelled);
  // Sales only count orders the customer has picked up and paid for.
  const sales = valid.filter(r => r[COL.status - 1] === STATUS.picked)
    .reduce((sum, r) => sum + Number(r[COL.total - 1]), 0);
  const pending = valid.filter(r => r[COL.status - 1] !== STATUS.picked);

  return `📊 สรุปวันนี้ / Today (${SHOP_NAME})\n` +
    `ออเดอร์ / Orders: ${valid.length}\n` +
    `ยอดขาย / Sales: ${sales.toLocaleString()} บาท (เฉพาะที่รับแล้ว / picked-up only)` +
    (pending.length
      ? `\nยังค้าง / Pending: ${pending.map(r => '#' + r[0]).join(' ')}`
      : '\nไม่มีออเดอร์ค้าง / Nothing pending ✓') +
    quotaLine();
}

// How much of LINE's monthly free message limit is used. Alerts count, replies don't.
// null if LINE doesn't answer or the account has no limit.
function quotaUsage() {
  try {
    const limit = JSON.parse(lineCall('get', LINE_API + '/message/quota').text);
    const used = JSON.parse(lineCall('get', LINE_API + '/message/quota/consumption').text);
    if (limit.type !== 'limited' || !(limit.value > 0) || typeof used.totalUsage !== 'number') return null;
    return { used: used.totalUsage, limit: limit.value };
  } catch (err) {
    return null;
  }
}

function quotaLine() {
  const q = quotaUsage();
  if (!q) return '';
  const warn = q.used >= q.limit * 0.8 ? '  ⚠️ ใกล้เต็ม / almost full' : '';
  return `\nข้อความ LINE เดือนนี้ / LINE messages this month: ${q.used}/${q.limit}${warn}`;
}

// One message when half of the month's LINE messages are used, and one at 80%.
function warnQuota() {
  const q = quotaUsage();
  if (!q) return;
  const level = q.used >= q.limit * 0.8 ? 80 : q.used >= q.limit * 0.5 ? 50 : 0;
  if (!level) return;
  const month = bangkokNow().today.slice(0, 7);
  const [toldMonth, toldLevel] = String(props.getProperty('QUOTA_TOLD') || '').split(':');
  if (toldMonth === month && Number(toldLevel) >= level) return;
  const sent = tellOwners(`⚠️ ใช้ข้อความ LINE เดือนนี้ไปแล้ว ${q.used}/${q.limit} ถ้าหมด จะไม่มีแจ้งเตือนออเดอร์ใหม่จนถึงเดือนหน้า\n` +
    `${q.used} of ${q.limit} LINE messages used this month. When they run out, new orders arrive without an alert until next month.`);
  if (sent > 0) props.setProperty('QUOTA_TOLD', month + ':' + level);
}

// Runs every day at SUMMARY_HOUR (set up once with setupDailySummary).
// Each job has its own try, so one that fails can't stop the others.
function sendDailySummary() {
  [() => pushToAdmins(buildSummary()), warnQuota, expireRegisterCode, forgetOldCustomers].forEach(job => {
    try {
      job();
    } catch (err) {
      console.error('Daily job failed', err);
    }
  });
}

// Blank the name, phone and note of orders older than KEEP_DAYS. The rest of the row stays for the sales history.
function forgetOldCustomers() {
  if (!(KEEP_DAYS > 0)) return;
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000);
  withLock(() => {
    const sheet = getSheet();
    const last = sheet.getLastRow();
    if (last < 2) return;
    const rows = sheet.getRange(2, 1, last - 1, COL.note).getValues();
    const old = r => r && r[COL.time - 1] instanceof Date && r[COL.time - 1] < cutoff &&
      [COL.name, COL.phone, COL.note].some(c => r[c - 1] !== '');
    // Blank whole blocks of rows at once: one call per row would be too slow for a big sheet.
    for (let i = 0; i < rows.length; i++) {
      if (!old(rows[i])) continue;
      let end = i;
      while (old(rows[end + 1])) end++;
      [COL.name, COL.phone, COL.note].forEach(c => sheet.getRange(i + 2, c, end - i + 1, 1).clearContent());
      i = end;
    }
  });
}

// Run this ONE time from the Apps Script editor to turn on the daily summary.
function setupDailySummary() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendDailySummary')
    .forEach(t => ScriptApp.deleteTrigger(t));      // avoid duplicates if run twice
  ScriptApp.newTrigger('sendDailySummary').timeBased().atHour(SUMMARY_HOUR).everyDays(1).inTimezone(TZ).create();
}


// ========== Start alerts for "order for later" ==========
// A timer runs sendStartAlerts every 5 minutes. For each later order whose start time (pickup minus LEAD_MIN) has come,
// it sends the card again with the Ready button unlocked, then marks the row "sent" so it never repeats.
// Apps Script timers are not exact: an alert can come a few minutes late, so keep LEAD_MIN at 10 or more.
function sendStartAlerts() {
  if (LEAD_MIN <= 0) return;
  const now = bangkokNow();
  // Nothing can be due outside shop hours. (On a closed day it still looks: an old order may be there if the hours were changed.)
  const [open, close] = dayMinutes(parseDay(now.today));
  if (open < close && (now.minutes < open - LEAD_MIN || now.minutes > close)) return;
  guardChores();

  // Step 1, inside the lock (quick): find the due orders and mark them "sent", so two timer runs can't both send one.
  // Sending to LINE is slow, so it happens AFTER the lock is released. Customers' orders never wait for it.
  const due = withLock(() => {
    const sheet = getSheet();
    const found = [];
    const guard = readGuard();
    openRows().forEach(({ row, values }) => {
      if (values[COL.alert - 1] !== ALERT.later) return;
      const o = rowToOrder(values);
      if (isWaiting(o, now.key)) return;                                     // not time yet
      sheet.getRange(row, COL.alert).setValue(ALERT.sent);
      if (o.status === STATUS.picked || o.status === STATUS.cancelled) return;   // closed: just mark it, no alert
      // The owner accepted it, so it is a real order: always alert. Not accepted: it may be fake, so it counts
      // toward ALERT_MAX like a new order.
      if (o.status !== STATUS.new || takeAlert(guard)) found.push(o);
    });
    if (found.length || guard.muted) saveGuard(guard);
    return found;
  });
  if (!due) return;                                   // busy: the next run, 5 minutes later, tries again
  if (due.length) bumpBoard();

  // Step 2, outside the lock: send. If LINE refused every owner (or the network crashed), put the row back to "later"
  // so the next run retries. One crash must not stop the alerts for the other orders, so each one has its own try.
  // Putting it back needs no lock: it is one cell, and a timer run that sees "later" only retries the alert.
  due.forEach(o => {
    let delivered = 0;
    try {
      delivered = pushOrderCard(Object.assign({}, o, { startNow: true }));
    } catch (err) {
      console.error('Start alert #' + o.id + ' failed', err);
    }
    if (delivered > 0) return;
    // Tried again every 5 minutes, but emailed only once.
    const cache = CacheService.getScriptCache();
    if (!cache.get('mailed-' + o.id)) {
      cache.put('mailed-' + o.id, '1', 21600);
      emailOrder(Object.assign({}, o, { startNow: true }));
    }
    const found = findOrder(o.id);
    if (found) getSheet().getRange(found.row, COL.alert).setValue(ALERT.later);
    if (o.status === STATUS.new) withLock(refundAlert);
  });
}

// An alert LINE refused is tried again every 5 minutes. Without this, each try would use up one of the day's alerts.
function refundAlert() {
  const g = readGuard();
  g.alerts = Math.max(0, g.alerts - 1);
  g.slotAlerts = Math.max(0, g.slotAlerts - 1);
  saveGuard(g);
}

// Runs with the 5-minute timer. Sends the "many orders" warning if alerts were held back after the last one,
// and once an hour checks how many LINE messages are left. Never stops the start alerts.
function guardChores() {
  try {
    const g = readGuard();                          // a quick look without the lock: usually there is nothing to do
    if (g.muted) {
      const count = withLock(() => {
        const fresh = readGuard();
        const n = takeWarning(fresh);
        if (n) saveGuard(fresh);
        return n;
      });
      if (count) tellOwners(warnText(count));
    }
    const cache = CacheService.getScriptCache();
    if (!cache.get('quota-checked')) {
      cache.put('quota-checked', '1', 3600);
      warnQuota();
    }
  } catch (err) {
    console.error('Guard chores failed', err);
  }
}

// Run this ONE time from the Apps Script editor (and again after changing LEAD_MIN).
function setupStartAlerts() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendStartAlerts')
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (LEAD_MIN <= 0) { console.log('LEAD_MIN is 0: start alerts are off, timer removed.'); return; }
  ScriptApp.newTrigger('sendStartAlerts').timeBased().everyMinutes(5).create();
  console.log('Start alerts on: checking every 5 minutes, ' + LEAD_MIN + ' minutes before pickup.');
}


// ========== Rich menu (permanent bottom bar for owners) ==========
// Only owners get it: it is linked to each owner one by one, so customers chatting with the shop never see it.
// Run setupRichMenu once from the editor, after richmenu.png is online. Run it again to replace the menu.
// (It follows the SHORTCUTS setting: with 'chips' or 'none' it removes the bar instead.)
// Run removeRichMenu to take it away.
function setupRichMenu() {
  if (!['bar', 'chips', 'both', 'none'].includes(SHORTCUTS)) throw new Error('SHORTCUTS must be bar, chips, both or none (it is "' + SHORTCUTS + '")');
  if (SHORTCUTS === 'chips' || SHORTCUTS === 'none') {
    removeRichMenu();                               // make the chat match the choice: no bar
    console.log('SHORTCUTS is "' + SHORTCUTS + '": no bottom bar. Removed it if it was there.');
    return;
  }

  // Download the image first, so a missing image fails before anything is changed.
  const image = UrlFetchApp.fetch(RICH_MENU_IMAGE_URL, { muteHttpExceptions: true });
  if (image.getResponseCode() !== 200) {
    throw new Error('Could not download the menu image from ' + RICH_MENU_IMAGE_URL + '. Is GitHub Pages updated yet? Wait a minute and run again.');
  }

  removeRichMenu();                                 // so running twice doesn't pile up old menus
  const created = lineCall('post', LINE_API + '/richmenu', {
    size: { width: 2500, height: 843 }, selected: true, name: RICH_MENU_NAME, chatBarText: 'เมนู / Menu',
    areas: [
      { bounds: { x: 0, y: 0, width: 1250, height: 843 }, action: { type: 'message', label: 'ออเดอร์ / Orders', text: 'ออเดอร์' } },
      { bounds: { x: 1250, y: 0, width: 1250, height: 843 }, action: { type: 'message', label: 'สรุป / Summary', text: 'สรุป' } },
    ],
  });
  if (!created.ok) throw new Error('LINE refused the menu: ' + created.text);
  const id = JSON.parse(created.text).richMenuId;

  const uploaded = lineCall('post', 'https://api-data.line.me/v2/bot/richmenu/' + id + '/content', image.getBlob().getBytes(), 'image/png');
  if (!uploaded.ok) throw new Error('LINE refused the image (it must be PNG or JPEG, 2500x843, under 1 MB): ' + uploaded.text);

  props.setProperty('RICH_MENU_ID', id);
  getAdmins().forEach(linkRichMenu);
  console.log('Rich menu ready for ' + getAdmins().length + ' owner(s).');
}

// Deletes only the menu this script made (by name). Deleting it also removes it from every owner.
function removeRichMenu() {
  const list = lineCall('get', LINE_API + '/richmenu/list');
  if (!list.ok) throw new Error('Could not read the menu list from LINE: ' + list.text);
  JSON.parse(list.text).richmenus
    .filter(m => m.name === RICH_MENU_NAME)
    .forEach(m => lineCall('delete', LINE_API + '/richmenu/' + m.richMenuId));
  props.deleteProperty('RICH_MENU_ID');
}

function linkRichMenu(userId) {
  const id = props.getProperty('RICH_MENU_ID');
  if (id) lineCall('post', `${LINE_API}/user/${userId}/richmenu/${id}`);
}


// ========== Helpers ==========
function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  // Sheets made before the Payment / sort-key / start-alert columns existed get those headers added once.
  // Checked at most every 6 hours, so a button tap doesn't spend time on it.
  const cache = CacheService.getScriptCache();
  if (!cache.get('headers-ok-2')) {
    if (sheet.getMaxColumns() < COL.alert) sheet.insertColumnsAfter(sheet.getMaxColumns(), COL.alert - sheet.getMaxColumns());
    [COL.payment, COL.pickupAt, COL.alert].forEach(c => {
      if (!sheet.getRange(1, c).getValue()) sheet.getRange(1, c).setValue(HEADERS[c - 1]).setFontWeight('bold');
    });
    cache.put('headers-ok-2', '1', 21600);
  }
  return sheet;
}

// Run fn while holding the script lock, so two requests can't change the sheet at the same moment.
// Waits up to 10 seconds. Returns null if it couldn't get the lock (tryLock never crashes, waitLock does).
function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return null;
  try {
    const result = fn();
    SpreadsheetApp.flush();         // save the sheet changes BEFORE letting the next request in (Google's advice for locks)
    return result;
  } finally {
    lock.releaseLock();
  }
}

// Text a customer typed, made safe for the sheet. A cell starting with = + - @ can become a formula,
// so those get a leading ' (Sheets hides it and keeps the cell as plain text).
function sheetText(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// Customer text on one line. Without this, a name with a line break could fake a line in the LINE message
// ("Total: 0"). Also drops the invisible characters that make text run backwards.
function oneLine(text) {
  return (typeof text === 'string' ? text : '').replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\s]+/g, ' ').trim();
}

// "๘" → "8" (some people type phone numbers with Thai digits)
function thaiDigit(d) {
  return String(d.charCodeAt(0) - 0x0E50);
}

// Every row that can still matter: all orders placed in the last DAYS_AHEAD + 1 days (a later order can be up to
// DAYS_AHEAD days away), and never fewer than the newest 200 rows. Returns [{ row, values }].
// SCAN_FROM remembers where the recent rows start, so the script doesn't read the whole sheet each time.
function openRows() {
  const sheet = getSheet();
  const last = sheet.getLastRow();
  if (last < 2) return [];

  const cutoff = new Date(Date.now() - (DAYS_AHEAD + 1) * 86400000);
  let from = Number(props.getProperty('SCAN_FROM') || 2);
  // Someone deleted rows, so the saved spot moved too far down: start again from the top once.
  // (from = last + 1 is fine: it means every row is old.)
  if (from > last + 1 || (from > 2 && !(sheet.getRange(from - 1, COL.time).getValue() < cutoff))) from = 2;

  // Rows are added in time order, so skip forward past the old ones.
  const times = from <= last ? sheet.getRange(from, COL.time, last - from + 1, 1).getValues() : [];
  let skip = 0;
  while (skip < times.length && (!(times[skip][0] instanceof Date) || times[skip][0] < cutoff)) skip++;
  if (from + skip !== Number(props.getProperty('SCAN_FROM'))) props.setProperty('SCAN_FROM', String(from + skip));

  const first = Math.max(2, Math.min(from + skip, last - 199));
  return sheet.getRange(first, 1, last - first + 1, COL.alert).getValues()
    .map((values, i) => ({ row: first + i, values: values }));
}

// Google Sheets quietly turns text that looks like a date into a real date. Turn it back so the board can read it.
function cellText(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm') : String(v || '');
}

// One sheet row → the order object the cards and the board use.
function rowToOrder(r) {
  return {
    id: Number(r[COL.id - 1]),
    time: r[COL.time - 1],
    name: String(r[COL.name - 1]),
    phone: String(r[COL.phone - 1]),
    items: String(r[COL.items - 1]).split('\n'),
    total: r[COL.total - 1],
    pickup: String(r[COL.pickup - 1]),
    note: String(r[COL.note - 1]),
    status: r[COL.status - 1],
    payment: r[COL.payment - 1] || PAY.atPickup,       // rows from before the Payment column
    at: cellText(r[COL.pickupAt - 1]),                 // 'yyyy-MM-dd HH:mm', empty on old rows
    alert: String(r[COL.alert - 1] || ''),             // '' / 'later' / 'sent', see ALERT
  };
}

// The moment a later order's start alert is due ('yyyy-MM-dd HH:mm'), or '' for orders without one.
function startKey(o) {
  return o.alert === ALERT.later ? minusMinutes(o.at, LEAD_MIN) : '';
}

// A later order that hasn't reached its start time yet: Ready and Picked up are locked.
function isWaiting(o, key) {
  const start = startKey(o);
  return LEAD_MIN > 0 && start !== '' && start > key;
}

// The next step an order can take right now. null = nothing to tap (finished, or a later order that is still waiting;
// a waiting order that isn't accepted yet can still be accepted).
function stepFor(o, key) {
  if (!isWaiting(o, key)) return nextStep(o.status);
  return o.status === STATUS.new && USE_ACCEPT_STEP ? nextStep(o.status) : null;
}

// Find one order by its number (reads only that row). Returns { row, order } or null.
function findOrder(id) {
  const sheet = getSheet();
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const ids = sheet.getRange(2, COL.id, last - 1, 1).getValues();       // only the number column
  let row = 0;
  for (let i = ids.length - 1; i >= 0; i--) {
    if (Number(ids[i][0]) === id) { row = i + 2; break; }
  }
  if (!row) return null;
  return { row: row, order: rowToOrder(sheet.getRange(row, 1, 1, COL.alert).getValues()[0]) };
}

// Move an order to its next status. Returns { order } on success or { text } with the reason.
// The lock matters: two quick taps can't both pass the check and both change the row.
function applyAction(action, id) {
  if (!isAction(action)) return { text: 'bad request' };
  const result = withLock(() => {
    const found = findOrder(id);
    if (!found) return { text: `ไม่พบออเดอร์ / Order not found #${id}` };

    const order = found.order, target = ACTIONS[action];
    const closed = order.status === STATUS.cancelled || order.status === STATUS.picked;
    const backwards = action !== 'cancel' && RANK[target] <= RANK[order.status];
    if (closed || backwards) {
      return { text: `#${id} ตอนนี้ / now: ${order.status}\nทำรายการนี้ไม่ได้ / Can't do that now` };
    }
    // A later order can't be made Ready or Picked up before its start time (an old card might still show the button).
    if ((action === 'ready' || action === 'picked') && isWaiting(order, nowKey())) {
      const start = shortPickup({ at: startKey(order) }, bangkokNow().today);
      return { text: `#${id} ยังไม่ถึงเวลาเริ่มทำ (${start}) / Too early, opens at ${start}` };
    }

    const sheet = getSheet();
    sheet.getRange(found.row, COL.status).setValue(target);
    order.status = target;
    if (target === STATUS.picked && order.payment === PAY.atPickup) {
      order.payment = PAY.paid;                       // paid at the counter
      sheet.getRange(found.row, COL.payment).setValue(PAY.paid);
    }
    return { order: order };
  });
  if (result && result.order) bumpBoard();           // after the lock: the change is saved by now (LINE and tablet taps both land here)
  return result || { text: BUSY_TEXT };              // busy for 10 s: nothing changed, the owner taps again
}


// After a flood of fake orders: "ยกเลิกทั้งหมด" answers with how many new orders there are, "ยกเลิกทั้งหมด 100" cancels them.
// Orders the owner accepted are never touched. The number is remembered with the newest order at that moment, so orders
// that arrive in between are left alone and a flood that is still going can't change the number.
function cancelAll(userId, count) {
  const cache = CacheService.getScriptCache();
  const askKey = 'cancel-all-' + userId;
  const waiting = () => openRows().filter(r => r.values[COL.status - 1] === STATUS.new);
  if (count) {
    const done = withLock(() => {
      let asked = null;
      try { asked = JSON.parse(cache.get(askKey)); } catch (err) { /* ask again below */ }
      const rows = waiting();
      if (!(asked && asked.count === count) && rows.length !== count) return -1;
      const upTo = asked && asked.count === count ? asked.upTo : Infinity;
      const hit = rows.filter(r => Number(r.values[COL.id - 1]) <= upTo).map(r => r.row);
      const sheet = getSheet();
      // Whole blocks of rows at once: one call per row would be too slow after a big flood.
      for (let i = 0; i < hit.length; i++) {
        const first = i;
        while (hit[i + 1] === hit[i] + 1) i++;
        sheet.getRange(hit[first], COL.status, i - first + 1, 1).setValue(STATUS.cancelled);
      }
      cache.remove(askKey);
      return hit.length;
    });
    if (done === null) return BUSY_TEXT;
    if (done >= 0) {
      bumpBoard();
      return `ยกเลิกแล้ว ${done} ออเดอร์ / Cancelled ${done} order(s) ✓` + (cache.get('orders-full')
        ? '\nระบบยังหยุดรับออเดอร์อยู่ พิมพ์ "เปิดรับออเดอร์" / Online ordering is still paused: type "reopen"' : '');
    }
  }
  const rows = waiting();
  if (!rows.length) return 'ไม่มีออเดอร์ใหม่ที่รอยืนยัน / No new orders waiting';
  cache.put(askKey, JSON.stringify({ count: rows.length, upTo: Math.max(...rows.map(r => Number(r.values[COL.id - 1]))) }), 900);
  return `มีออเดอร์ใหม่ที่ยังไม่ได้กดรับ ${rows.length} รายการ อาจมีออเดอร์จริงปนอยู่\n` +
    `1. พิมพ์ "ออเดอร์" แล้วกดรับออเดอร์จริงก่อน (หน้าถัดไป: "ออเดอร์ 2")\n2. พิมพ์ "ยกเลิกทั้งหมด ${rows.length}" ภายใน 15 นาที\n\n` +
    `${rows.length} new order(s) not accepted yet. Real ones may be in there.\n` +
    `1. Type "orders" and accept the real ones first (next page: "orders 2")\n2. Type "cancel all ${rows.length}" within 15 minutes`;
}


// ========== The order board (all active orders in one list) ==========
// For a busy shop: one list, soonest pickup first, one tap per order. It refreshes after every tap,
// so the owner never has to scroll back through old cards.
function activeOrders() {
  const key = o => o.at || cellText(o.time);
  return openRows().map(r => r.values)
    .filter(r => RANK[r[COL.status - 1]] !== undefined && RANK[r[COL.status - 1]] < RANK[STATUS.picked])
    .map(rowToOrder)
    .sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.id - b.id);
}

// "07:00" for today, "2/12 14:45" for another day
function shortPickup(o, today) {
  if (!o.at) return '-';
  return o.at.slice(0, 10) === today ? o.at.slice(11) : `${+o.at.slice(8, 10)}/${+o.at.slice(5, 7)} ${o.at.slice(11)}`;
}

function boardMessage(orders, page) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const now = Utilities.formatDate(new Date(), TZ, 'HH:mm');
  const text = (t, extra) => Object.assign({ type: 'text', text: String(t), size: 'md', color: '#222222' }, extra);

  // Later orders that haven't reached their start time sit in their own group at the bottom, with no Ready button.
  const key = nowKey();
  const waiting = o => isWaiting(o, key);
  const working = orders.filter(o => !waiting(o));
  const later = orders.filter(waiting);

  const counts = [[STATUS.new, 'ใหม่', 'New'], [STATUS.accepted, 'ยืนยันแล้ว', 'Accepted'], [STATUS.ready, 'พร้อมรับ', 'Ready']]
    .map(([st, th, en]) => ({ n: working.filter(o => o.status === st).length, th: th, en: en })).filter(c => c.n > 0);
  if (later.length) counts.push({ n: later.length, th: 'ล่วงหน้า', en: 'Later' });

  const row = o => {
    const step = stepFor(o, key);
    const cups = o.items.reduce((sum, l) => sum + Number((l.match(/x(\d+)$/) || [0, 1])[1]), 0);
    const name = o.name.length > 12 ? o.name.slice(0, 11) + '…' : o.name;
    const box = { type: 'box', layout: 'vertical', width: '96px', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px' };
    const right = step
      ? Object.assign(box, { backgroundColor: BRAND_COLOR,
          action: tapAction(`${step.th} / ${step.en}`, `${step.action}:${o.id}:b`, `${ECHO_MARK} ${step.th} #${o.id}`),
          contents: [ text(step.th, { weight: 'bold', color: '#FFFFFF', align: 'center' }),
                      text(step.en, { size: 'sm', color: '#DCE5DF', align: 'center' }) ] })
      // nothing to tap yet: show when the start alert comes
      : Object.assign(box, { borderWidth: '1px', borderColor: '#D0D0D0',
          contents: [ text('⏰ ' + shortPickup({ at: startKey(o) }, today), { size: 'sm', weight: 'bold', color: '#555555', align: 'center', wrap: false }),
                      text('เริ่มทำ / Start', { size: 'xs', color: '#707070', align: 'center', wrap: false }) ] });
    return { type: 'box', layout: 'horizontal', spacing: '12px', alignItems: 'center', contents: [
      // tapping the left side opens the full card
      { type: 'box', layout: 'vertical', flex: 1, spacing: '4px', justifyContent: 'center',
        action: tapAction('ดู / View', `view:${o.id}`, `${ECHO_MARK} ดู #${o.id}`), contents: [
          text(`#${o.id}  ${name}`, { weight: 'bold', wrap: false }),
          text(`${shortPickup(o, today)} · ${cups} แก้ว · ฿${o.total}`, { size: 'sm', color: '#707070', wrap: false }) ] },
      right,
    ] };
  };

  const body = [];
  const from = boardFrom(orders, page);
  const shown = working.concat(later).slice(from, from + BOARD_MAX);
  const more = orders.length - from - shown.length;
  shown.forEach((o, i) => {
    if (i) body.push({ type: 'separator' });
    if (waiting(o) && (i === 0 || !waiting(shown[i - 1]))) body.push(text('ล่วงหน้า / Later', { size: 'sm', weight: 'bold', color: '#707070' }));
    body.push(row(o));
  });
  const rows = shown;
  if (!rows.length) body.push(text('ไม่มีออเดอร์ค้าง / Nothing pending ✓', { weight: 'bold' }));
  if (more > 0) {
    const next = from / BOARD_MAX + 2;
    body.push(text(`อีก ${more} ออเดอร์ พิมพ์ "ออเดอร์ ${next}" / ${more} more, type "orders ${next}"`,
                   { size: 'sm', color: '#707070', wrap: true }));
  }

  const header = [ text('ออเดอร์ที่ค้าง / Active orders', { size: 'lg', weight: 'bold', color: '#FFFFFF' }) ];
  if (counts.length) {
    header.push(text(counts.map(c => `${c.th} ${c.n}`).join(' · '), { size: 'sm', color: '#DCE5DF' }));
    header.push(text(counts.map(c => `${c.en} ${c.n}`).join(' · '), { size: 'sm', color: '#DCE5DF' }));
  }
  return { type: 'flex', altText: `📋 ออเดอร์ที่ค้าง / Active orders: ${orders.length}`, contents: { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: BRAND_COLOR, paddingAll: '16px', spacing: '4px', contents: header },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body },
    // With the chips on, LINE draws them over the bottom ~45px of the last message. This strip sits under
    // the last button so the chips cover it, not a button. It also shows how fresh the list is.
    footer: { type: 'box', layout: 'vertical', height: QUICK_REPLIES ? '56px' : '40px', justifyContent: 'center', paddingStart: '16px', paddingEnd: '16px',
              contents: [ text(`อัปเดต ${now} / Updated ${now}`, { size: 'sm', color: '#707070' }) ] } } };
}

// Where a page of the board starts. A page past the end shows the last one.
function boardFrom(orders, page) {
  const pages = Math.max(1, Math.ceil(orders.length / BOARD_MAX));
  return (Math.min(Math.max(page || 1, 1), pages) - 1) * BOARD_MAX;
}

// Plain text version of the board, if LINE ever refuses the card.
function boardText(orders, page) {
  const from = boardFrom(orders, page);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (!orders.length) return 'ไม่มีออเดอร์ค้าง / Nothing pending ✓';
  return '📋 ออเดอร์ที่ค้าง / Active orders\n' +
    orders.slice(from, from + BOARD_MAX).map(o => `#${o.id} ${o.name} · ${shortPickup(o, today)} · ฿${o.total} · ${o.status}`).join('\n');
}


// ========== The order card (buttons in LINE) ==========
// One card is used for the new-order alert and for every answer after a tap,
// so the order always looks the same and shows only the next step.
// o.startNow = this is the "time to start" alert for a later order, not the first alert.
function orderText(o) {
  const title = o.startNow ? '⏰ ถึงเวลาเริ่มทำ / Time to start' : (o.status === STATUS.new ? 'ออเดอร์ใหม่ / New order' : 'ออเดอร์ / Order');
  const key = nowKey();
  return `🧾 ${title} #${o.id} · ${o.status}\n` +
    `${o.name} ${formatPhone(o.phone)}\n` +
    o.items.map(l => '• ' + l).join('\n') + '\n' +
    `รวม / Total: ${o.total} บาท\n` +
    `รับเวลา / Pickup: ${o.pickup || '-'}\n` +
    (isWaiting(o, key) ? `เริ่มทำ / Start: ${shortPickup({ at: startKey(o) }, bangkokNow().today)} (แจ้งอีกครั้ง / alert again)\n` : '') +
    `ชำระเงิน / Payment: ${o.payment}` +
    (o.note ? `\nหมายเหตุ / Note: ${o.note}` : '');
}

function orderCard(o) {
  const text = (t, extra) => Object.assign({ type: 'text', text: String(t), wrap: true, size: 'md', color: '#222222' }, extra);
  const caption = t => text(t, { size: 'sm', color: '#707070' });
  const field = (label, value) => ({ type: 'box', layout: 'vertical', spacing: '4px', contents: [caption(label), text(value, { weight: 'bold' })] });

  const body = [
    text(`${o.name}  ${formatPhone(o.phone)}`, { weight: 'bold' }),
    { type: 'box', layout: 'vertical', spacing: '4px', contents: o.items.map(l => text('• ' + l)) },
    { type: 'separator' },
    { type: 'box', layout: 'horizontal', contents: [
      text('รวม / Total', { flex: 1 }), text(`${o.total} บาท`, { weight: 'bold', align: 'end', flex: 0, wrap: false }) ] },
    field('รับเวลา / Pickup', o.pickup || '-'),
  ];
  if (isWaiting(o, nowKey())) body.push(field('เริ่มทำ / Start (แจ้งอีกครั้ง / alert again)', shortPickup({ at: startKey(o) }, bangkokNow().today)));
  if (o.note) body.push(field('หมายเหตุ / Note', o.note));
  body.push(field('การชำระเงิน / Payment', o.payment));

  const bubble = {
    type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: BRAND_COLOR, paddingAll: '16px', spacing: '4px', contents: [
      text(`ออเดอร์ #${o.id} / Order #${o.id}`, { size: 'lg', weight: 'bold', color: '#FFFFFF' }),
      text(o.status, { size: 'sm', color: '#DCE5DF' }) ].concat(o.startNow ? [
      text(o.status === STATUS.new && USE_ACCEPT_STEP ? '⏰ ถึงเวลาเริ่มทำ · ยังไม่ได้ยืนยัน / Time to start · not accepted yet' : '⏰ ถึงเวลาเริ่มทำ / Time to start',
           { size: 'sm', weight: 'bold', color: '#FFFFFF' }) ] : []) },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body },
  };
  const buttons = cardButtons(o);
  if (buttons.length) bubble.footer = { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '8px', contents: buttons };

  return { type: 'flex', altText: orderText(o).slice(0, 400), contents: bubble };     // altText = the lock-screen preview
}

// The one next step for an order, or null when it is finished. Small shops can skip "Accepted" (USE_ACCEPT_STEP).
function nextStep(status) {
  const accept = { action: 'accept', th: 'รับ', en: 'Accept' };
  const ready = { action: 'ready', th: 'พร้อมรับ', en: 'Ready' };
  const picked = { action: 'picked', th: 'รับแล้ว', en: 'Picked up' };
  if (status === STATUS.new) return USE_ACCEPT_STEP ? accept : ready;
  if (status === STATUS.accepted) return ready;
  if (status === STATUS.ready) return picked;
  return null;
}

// A postback = a button tap LINE sends to our webhook. displayText makes the tap show up in the chat at once.
function tapAction(label, data, echo) {
  const action = { type: 'postback', label: label, data: data };
  if (TAP_ECHO) action.displayText = echo;
  return action;
}

// One big main button for the next step, one quiet Cancel. Nothing after Picked up / Cancelled.
// A later order that is still waiting for its start time gets only Accept (if new) and Cancel.
function cardButtons(o) {
  if (o.status === STATUS.picked || o.status === STATUS.cancelled) return [];
  const step = stepFor(o, nowKey());
  const cancel = cardButton('ยกเลิก / Cancel', `cancel:${o.id}`, false, `${ECHO_MARK} ยกเลิก #${o.id}`);
  return step
    ? [ cardButton(`${step.th} / ${step.en}`, `${step.action}:${o.id}`, true, `${ECHO_MARK} ${step.th} #${o.id}`), cancel ]
    : [ cancel ];
}

// A tappable box (48px tall, easy to hit) instead of LINE's thinner standard button.
function cardButton(label, data, primary, echo) {
  const box = {
    type: 'box', layout: 'vertical', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px',
    action: tapAction(label, data, echo),
    contents: [{ type: 'text', text: label, size: 'md', weight: primary ? 'bold' : 'regular', color: primary ? '#FFFFFF' : '#555555' }],
  };
  if (primary) box.backgroundColor = BRAND_COLOR;
  else { box.borderWidth = '1px'; box.borderColor = '#D0D0D0'; }
  return box;
}


// "accept", "ready", "picked" or "cancel". A plain ACTIONS[x] check is not enough: ACTIONS['__proto__'] and
// ACTIONS['constructor'] exist on every object, so a crafted request would slip through.
function isAction(a) {
  return typeof a === 'string' && hasOwn(ACTIONS, a);
}

// The board is a paid add-on in Board.gs. A shop without it gets Code.gs alone, so Code.gs never touches
// a Board.gs name directly: it asks here first. (typeof works on a name that doesn't exist; a plain read would crash.)
function boardOn() {
  return typeof BOARD_ON !== 'undefined' && BOARD_ON === true;
}

// Tell the tablet board something changed. Never throws: the board must never break an order, a tap or an alert.
function bumpBoard() {
  if (!boardOn()) return;
  try {
    boardChanged();
  } catch (err) {
    console.error('Board refresh failed (the board catches up within 60 s)', err);
  }
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getAdmins() {
  return JSON.parse(props.getProperty('ADMIN_IDS') || '[]');
}

// Push = the shop starts the message. Counts toward the LINE monthly free quota (1 per admin).
// Returns how many owners got it.
function pushToAdmins(text) {
  return pushTo(getAdmins(), text);
}

function pushTo(list, text) {
  return list.filter(to => lineApi('push', { to: to, messages: [{ type: 'text', text: text }] })).length;
}

// Order alert with buttons (the first alert, or the start alert for a later order). If LINE refuses the card for any
// reason, send the plain text version instead, so the shop never misses an order.
// Returns how many owners got a message (0 = nobody, the caller may try again).
const TYPED = { accept: ['รับ', 'accept'], ready: ['เสร็จ', 'ready'], picked: ['รับแล้ว', 'picked'] };
function pushOrderCard(o) {
  const step = stepFor(o, nowKey());
  const hint = step ? `\n\nตอบ / Reply "${TYPED[step.action][0]} ${o.id}" หรือ / or "${TYPED[step.action][1]} ${o.id}"` : '';
  let delivered = 0;
  getAdmins().forEach(to => {
    if (lineApi('push', { to: to, messages: [orderCard(o)] }) ||
        lineApi('push', { to: to, messages: [{ type: 'text', text: orderText(o) + hint }] })) delivered++;
  });
  return delivered;
}

// Reply = answering a message. Doesn't use the push quota. From 1 Feb 2027 LINE allows 25,000 free replies a month
// per account, and the account must be registered through a LINE partner to keep using replies (see SETUP.md).
function reply(replyToken, messages) {
  const list = typeof messages === 'string' ? [{ type: 'text', text: messages }] : messages;
  lineApi('reply', { replyToken: replyToken, messages: list });
}

// Answer with the board (and a short text first when something was refused).
function replyBoard(replyToken, note, page) {
  const orders = activeOrders();
  const messages = note ? [{ type: 'text', text: note }] : [];
  messages.push(boardMessage(orders, page));
  if (!lineApi('reply', { replyToken: replyToken, messages: messages })) {
    reply(replyToken, [note, boardText(orders, page)].filter(Boolean).join('\n\n'));
  }
}

function replyCard(replyToken, o) {
  if (!lineApi('reply', { replyToken: replyToken, messages: [orderCard(o)] })) reply(replyToken, `#${o.id} → ${o.status} ✓`);
}

// Shortcut chips LINE shows under the last message
const CHIPS = { items: [
  { type: 'action', action: { type: 'message', label: '📋 ออเดอร์ / Orders', text: 'ออเดอร์' } },
  { type: 'action', action: { type: 'message', label: '📊 สรุป / Summary', text: 'สรุป' } },
] };

// Returns true when LINE accepted the message.
function lineApi(kind, payload) {
  if (QUICK_REPLIES) payload.messages[payload.messages.length - 1].quickReply = CHIPS;
  return lineCall('post', `${LINE_API}/message/${kind}`, payload).ok;
}

// Every call to LINE goes through here. Leave body out for calls without one; pass bytes + contentType for images.
function lineCall(method, url, body, contentType) {
  const options = { method: method, headers: { Authorization: 'Bearer ' + props.getProperty('LINE_TOKEN') }, muteHttpExceptions: true };
  if (body !== undefined) {
    options.contentType = contentType || 'application/json';
    options.payload = contentType ? body : JSON.stringify(body);
  }
  const res = UrlFetchApp.fetch(url, options);
  const ok = res.getResponseCode() === 200;
  if (!ok) console.error('LINE error', res.getResponseCode(), res.getContentText());
  return { ok: ok, text: res.getContentText() };
}

function formatPhone(p) {
  return p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Run this from the editor after setup to check LINE works without placing an order.
function testLineMessage() {
  pushToAdmins('ทดสอบ ✓ ระบบออเดอร์เชื่อมกับ LINE แล้ว\nTest ✓ The order system is connected to LINE');
}
