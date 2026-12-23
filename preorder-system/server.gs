/**
 * Pre-order system, the part that runs in the shop's Google Sheet: page → Sheet → LINE card → shop taps → customer sees it.
 *
 * Don't paste this file by itself. `node preorder-system/build.js` joins the shop's settings, logic.js, server.gs and
 * common.gs into ONE Code.gs to paste into Extensions → Apps Script. Full steps: SETUP.md
 *
 * The page only suggests days. This script decides: every order is checked again here, one at a time (withLock),
 * so two customers can never both get the last cake or the last box of a day.
 */

const TZ = 'Asia/Bangkok';

// ---------- The sheet ----------
// The first 13 columns are for people. The grey ones after them belong to the script: change orders in LINE, not there.
const SHEET_NAME = 'Orders';
const HEADERS = ['เลขที่ / No.', 'สั่งเมื่อ / Ordered at', 'ชื่อ / Name', 'เบอร์โทร / Phone', 'วันรับ / For', 'รายการ / Items',
  'รายละเอียด / Details', 'รับหรือส่ง / Way', 'จุดส่ง / Deliver to', 'รวม / Total', 'การจ่าย / Payment', 'หมายเหตุ / Note', 'สถานะ / Status',
  'เริ่ม (ระบบ) / Start', 'ข้อมูล (ระบบ) / Data', 'รายละเอียด (ระบบ) / Private', 'รหัส (ระบบ) / Key', 'LINE ลูกค้า (ระบบ) / Customer LINE', 'เตือนแล้ว (ระบบ) / Reminded'];
const COL = { id: 1, orderedAt: 2, name: 3, phone: 4, when: 5, items: 6, details: 7, way: 8, place: 9, total: 10, payment: 11, note: 12, status: 13,
  start: 14, data: 15, private: 16, key: 17, line: 18, reminded: 19 };
// Everything about a person. Emptied keepDays after the pickup day.
const PRIVATE_COLS = [COL.name, COL.phone, COL.details, COL.place, COL.note, COL.private, COL.key, COL.line];

const props = PropertiesService.getScriptProperties();


// ========== Entry point: every request comes in here ==========
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json({ ok: false, error: 'bad request' });
  }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'bad request' });

  // Whatever crashes below, the page still gets JSON and can say something useful.
  try {
    // LINE sends {"events":[...]}. Apps Script can't read LINE's signature header, so the secret key in the webhook URL
    // is what proves the request came from our LINE setup.
    if (Array.isArray(body.events)) {
      const key = props.getProperty('WEBHOOK_KEY');
      if (!key || e.parameter.key !== key) return json({ ok: false });
      // One event that breaks must not lose the others that came with it
      body.events.forEach(ev => {
        try { handleLineEvent(ev); } catch (err) { console.error('LINE event failed', err && err.stack || err); }
      });
      return json({ ok: true });
    }
    if (body.type === 'days') return json(handleDays());
    if (body.type === 'order') return json(handleOrder(body));
    if (body.type === 'view') return json(handleView(body));
    if (body.type === 'cancel') return json(handleCancel(body));
    return json({ ok: false, error: 'unknown request' });
  } catch (err) {
    console.error('doPost failed', err && err.stack || err);
    return json({ ok: false, code: 'busy', error: BUSY_TEXT });
  }
}


// ========== What the page asks ==========

// How full the coming days are. Only counts of things with a daily limit. Never a name, a phone or an order.
function handleDays() {
  const now = bangkokNow(), cache = CacheService.getScriptCache();
  let days = cache.get('days-' + now.date);
  if (!days) {
    const last = addDays(now.date, SHOP.daysAhead), taken = takenBy(readLive(now.date), now), used = {};
    const limited = SHOP.groups.filter(g => g.perDay).map(g => g.id).concat(SHOP.menu.filter(m => m.perDay).map(m => '#' + m.id));
    Object.keys(taken.used).filter(d => d <= last).forEach(d => {
      limited.filter(k => taken.used[d][k]).forEach(k => { (used[d] = used[d] || {})[k] = taken.used[d][k]; });
    });
    days = JSON.stringify({ used: used, closed: taken.closed });
    try { cache.put('days-' + now.date, days, 60); } catch (err) { console.warn('Days not cached', err); }
  }
  return Object.assign({ ok: true, now: now, settings: settingsMark(SHOP) }, JSON.parse(days));
}

// After every change: the days are counted again, and "too many waiting" is checked again.
function forgetTaken() {
  try { ['days-' + bangkokNow().date, 'waiting-full'].forEach(k => CacheService.getScriptCache().remove(k)); } catch (err) { /* both are gone in 60 seconds anyway */ }
}

const DAY_TEXT = {
  closed: 'ร้านปิดวันนั้น เลือกวันอื่น / The shop is closed that day, please pick another',
  soon: 'วันนั้นเตรียมไม่ทันแล้ว เลือกวันถัดไป / It is too late to order for that day, please pick a later one',
  far: 'ยังไม่เปิดรับออเดอร์ของวันนั้น / Orders for that day are not open yet',
  menu: 'บางเมนูไม่มีในวันนั้น เลือกวันอื่น / Something in the order is not made on that day, please pick another',
  full: 'วันนั้นเต็มแล้ว เลือกวันอื่น / That day is full, please pick another',
};
function bigText() {
  const b = SHOP.big, unit = SHOP.groups.find(g => g.id === b.group).unit;
  return `รวมกับออเดอร์อื่นของเบอร์นี้ในวันนั้นแล้วครบ ${b.from} ${unit.th}ขึ้นไป ต้องสั่งล่วงหน้า ${b.days} วัน เลือกวันอื่นหรือติดต่อร้าน / ` +
    `With this number's other orders for that day it is ${b.from} ${unit.en} or more, which needs ${b.days} days. Pick another day or contact the shop`;
}
const NOT_FOUND = 'ไม่พบออเดอร์นี้ / Order not found';
const TOO_LATE = 'ใกล้วันรับแล้ว ยกเลิกผ่านหน้านี้ไม่ได้ กรุณาติดต่อร้าน / Too close to the day to cancel here, please contact the shop';

function handleOrder(raw) {
  // People don't see this field, programs fill it in.
  if (raw.website) return { ok: true, id: 0 };

  const name = oneLine(raw.name, 50), note = oneLine(raw.note, NOTE_MAX), phone = readPhone(SHOP, typeof raw.phone === 'string' ? raw.phone.slice(0, 40) : '');
  const cart = readCart(SHOP, raw), lang = raw.lang === 'en' ? 'en' : 'th';
  if (!name) return { ok: false, code: 'name', error: 'กรุณาใส่ชื่อ / Please enter your name' };
  if (!phone) return { ok: false, code: 'phone', error: 'เบอร์โทรไม่ถูกต้อง / Invalid phone number' };
  // The page makes this random key. It opens the customer's own order later, and it makes "Send" safe to press twice.
  if (!cart || !isKey(raw.key) || !toDay(raw.date) || !Number.isInteger(raw.start)) {
    return { ok: false, error: 'ข้อมูลไม่ครบ รีเฟรชหน้าแล้วลองใหม่ / Something is missing, please refresh and try again' };
  }

  // The same key again: the first try was saved but the answer got lost on the way (bad signal). Show that order,
  // also while online ordering is paused.
  const hash = sha256(raw.key), before = savedWith(hash);
  if (before) return sameAgain(before, raw, cart);

  const cache = CacheService.getScriptCache();
  if (cache.get('orders-full') || cache.get('waiting-full')) return { ok: false, code: 'full', error: FULL_TEXT };
  const human = checkTurnstile(raw.turnstile);
  if (!human.ok) return human;

  const saved = withLock(() => {
    const now = bangkokNow(), live = readLive(now.date);

    const twin = live.find(o => o.keyHash === hash);                // the first try arrived a moment ago
    if (twin) return { twin: twin };

    const guard = readGuard(), full = ordersFull(guard, countWaiting(live));
    if (full) return full;

    if (live.filter(o => o.phone === phone && COMING.includes(o.status) && holdsPlace(SHOP, o, Date.now())).length >= SHOP.limits.openPerPhone) {
      return { code: 'phone-full', error: 'เบอร์นี้มีออเดอร์ที่ยังไม่ได้รับครบจำนวนแล้ว ติดต่อร้านเพื่อสั่งเพิ่ม / This number already has the most open orders allowed, please contact the shop' };
    }

    const taken = takenBy(live, now), others = live.filter(o => o.phone === phone && o.date === raw.date && holdsPlace(SHOP, o, Date.now()));
    const problem = dayProblem(SHOP, cart, raw.date, now, taken);
    if (!problem && dayProblem(SHOP, withOthers(SHOP, cart, others), raw.date, now, taken)) return { code: 'day', error: bigText() };
    if (problem) return { code: 'day', error: DAY_TEXT[problem] };
    if (!timesOn(SHOP, raw.date).includes(raw.start)) return { code: 'day', error: 'เวลานี้เลือกไม่ได้ เลือกเวลาอื่น / That time is not possible, please pick another' };

    const id = Number(props.getProperty('LAST_ID') || 0) + 1;      // a counter, so deleting a row never repeats a number
    props.setProperty('LAST_ID', String(id));
    const o = { id: id, orderedAt: Date.now(), name: name, phone: phone, note: note, lang: lang, date: raw.date, start: raw.start,
      items: cart.items, details: cart.details, way: cart.way, place: cart.place, pay: cart.pay, fee: cart.fee, total: cart.total, before: cart.before,
      paid: 0, status: 'new', keyHash: hash, line: '' };
    getSheet().appendRow(toRow(o));

    guard.orders++; guard.slotOrders++;
    const send = takeAlert(guard), warn = takeWarning(guard);
    saveGuard(guard);
    return { order: o, send: send, warn: warn };
  });

  if (!saved) return { ok: false, code: 'busy', error: BUSY_TEXT };
  if (saved.twin) return sameAgain(saved.twin, raw, cart);
  if (saved.full) {
    if (saved.tell) tellOwners(saved.tell);
    return { ok: false, code: 'full', error: FULL_TEXT };
  }
  if (!saved.order) return { ok: false, code: saved.code, error: saved.error };

  // Saved. Even if LINE fails now, the customer must see "sent": an error would make them order twice.
  forgetTaken();
  try { cache.put('sent-' + hash, String(saved.order.id), 21600); } catch (err) { console.warn('Key not cached', err); }
  if (saved.send) try { pushCard(saved.order); } catch (err) { console.error(`Order #${saved.order.id} saved, LINE alert failed`, err); }
  if (saved.warn) tellOwners(warnText(saved.warn));
  return Object.assign(forCustomer(saved.order), { ok: true, earlier: false });
}

// earlier = they changed something before pressing Send again, so the page must say which order was saved.
function sameAgain(o, raw, cart) {
  const list = items => items.map(i => i.id + i.qty).sort().join();
  return Object.assign(forCustomer(o), { ok: true, earlier: o.date !== raw.date || o.start !== raw.start || o.way !== cart.way || o.pay !== cart.pay ||
    o.place !== cart.place || list(o.items) !== list(cart.items) || JSON.stringify(o.details) !== JSON.stringify(cart.details) });
}

// The order this key was just saved with, if the cache still knows it. One quick look, no lock, no search.
function savedWith(hash) {
  const id = CacheService.getScriptCache().get('sent-' + hash), o = id && findOrder(Number(id));
  return o && o.keyHash === hash ? o : null;
}

// Unanswered orders that keep a place from other customers.
function countWaiting(orders) {
  return orders.filter(o => o.status === 'new' && holdsPlace(SHOP, o, Date.now())).length;
}

// The customer opens their own order with its number and key. Only a key = "did my order arrive?", after a lost answer.
function handleView(raw) {
  let o = null;
  if (raw.id === undefined && isKey(raw.key)) {
    const hash = sha256(raw.key);
    o = savedWith(hash) || readLive(bangkokNow().date).find(x => x.keyHash === hash);
  } else o = findByKey(raw);
  return o ? Object.assign(forCustomer(o), { ok: true }) : { ok: false, code: 'gone', error: NOT_FOUND };
}

function handleCancel(raw) {
  // Looked up before the lock, so junk requests can't keep real customers waiting. Checked again inside it.
  if (!findByKey(raw)) return { ok: false, code: 'gone', error: NOT_FOUND };
  const result = withLock(() => {
    const o = findByKey(raw), now = bangkokNow();
    if (!o) return { error: NOT_FOUND };
    if (o.status === 'cancelled') return { order: o };             // pressed twice
    if (!canCancel(SHOP, o, now)) return { error: TOO_LATE };
    const counted = o.status === 'ok';                             // the shop was going to make it
    setStatus(o, 'cancelled');
    const guard = readGuard(), send = takeAlert(guard);
    if (!send && counted) guard.lost.push(o.id);
    saveGuard(guard);
    return { order: o, send: send };
  });
  if (!result) return { ok: false, code: 'busy', error: BUSY_TEXT };
  if (!result.order) return { ok: false, error: result.error };
  forgetTaken();
  const o = result.order;
  if (result.send) {
    const text = who => `❌ ลูกค้ายกเลิกออเดอร์ #${o.id} / Customer cancelled #${o.id}\n${who}${itemsText(o, 'th')}\n${wayText(o, 'th')} ${whenText(o, 'th')}` +
      (o.paid ? `\n⚠️ โอนมาแล้ว ${baht(o.paid)} บาท / Money was already received` : '');
    tellOwners(text(`${o.name} ${phoneText(o.phone)}\n`), { mail: text('') });
  }
  return Object.assign(forCustomer(o), { ok: true });
}

// What the customer's page gets. No name, phone, address, cake text or note: a forwarded link shows only the day and the items.
function forCustomer(o) {
  return { id: o.id, status: o.status, date: o.date, start: o.start, items: o.items, way: o.way, pay: o.pay, fee: o.fee, total: o.total,
           before: o.before, paid: o.paid, canCancel: canCancel(SHOP, o, bangkokNow()), linked: Boolean(o.line) };
}

function isKey(k) {
  return typeof k === 'string' && /^[a-f0-9]{32}$/.test(k);
}

function findByKey(raw) {
  if (!isKey(raw.key) || !Number.isInteger(raw.id)) return null;
  const o = findOrder(raw.id);
  return o && o.keyHash === sha256(raw.key) ? o : null;
}


// ========== The Orders sheet ==========
function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.getRange(1, COL.start, 1, HEADERS.length - COL.start + 1).setBackground('#DDDDDD');
    // A dropdown for the status, so nobody has to guess the words
    const words = Object.keys(STATUS).filter(k => k !== 'unclear').map(k => STATUS[k]);
    sheet.getRange(2, COL.status, sheet.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(words, true).setAllowInvalid(false).setHelpText('เลือกจากรายการ / Please pick from the list').build());
  }
  return sheet;
}

// Order → sheet row. Cells that could turn into a date, a number or a formula start with ' (Sheets hides it).
// Data has nothing about the person, Private does: that one is emptied with the name and phone.
function toRow(o) {
  const data = { items: o.items, way: o.way, pay: o.pay, fee: o.fee, total: o.total, before: o.before, paid: o.paid, lang: o.lang };
  const secret = o.place || o.details.length ? JSON.stringify({ place: o.place, details: o.details }) : '';
  return [o.id, new Date(o.orderedAt), sheetText(o.name), "'" + o.phone, "'" + whenText(o, 'th'), sheetText(itemsText(o, 'th')),
    sheetText(detailsText(SHOP, o, 'th').join('\n')), wayText(o, 'th'), sheetText(o.place), o.total, moneyText(o, 'th') + ' / ' + moneyText(o, 'en'), sheetText(o.note), STATUS[o.status],
    "'" + o.date + ' ' + hhmm(o.start), JSON.stringify(data), secret, "'" + o.keyHash, o.line || '', o.reminded ? 'yes' : ''];
}

// Sheet row → order, or null for a row the script didn't write.
function toOrder(r, row) {
  const at = cellText(r[COL.start - 1]).match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/), read = c => { try { return JSON.parse(r[c - 1]); } catch (err) { return null; } };
  const data = read(COL.data), secret = read(COL.private) || {};
  if (!at || !data || !Array.isArray(data.items) || !toDay(at[1])) return null;
  return Object.assign(data, { row: row, id: Number(r[COL.id - 1]), orderedAt: r[COL.orderedAt - 1] instanceof Date ? r[COL.orderedAt - 1].getTime() : 0,
    name: String(r[COL.name - 1]), phone: String(r[COL.phone - 1]), note: String(r[COL.note - 1]), status: readStatus(r[COL.status - 1]),
    place: secret.place || '', details: secret.details || [], date: at[1], start: toMin(at[2]), keyHash: String(r[COL.key - 1]),
    line: String(r[COL.line - 1]), reminded: r[COL.reminded - 1] === 'yes' });
}

// Every order for this day or later. Rows are in the order they came in, not by pickup day, so the start column is read whole
// (one quick call) to see which rows matter.
function readLive(from) {
  const sheet = getSheet(), last = sheet.getLastRow();
  if (last < 2) return [];
  const starts = sheet.getRange(2, COL.start, last - 1, 1).getValues();
  let first = -1, end = -1;
  starts.forEach((r, i) => { if (cellText(r[0]).slice(0, 10) >= from) { if (first < 0) first = i; end = i; } });
  if (first < 0) return [];
  return sheet.getRange(first + 2, 1, end - first + 1, HEADERS.length).getValues()
    .map((r, i) => toOrder(r, first + 2 + i)).filter(o => o && o.date >= from);
}

function takenBy(orders, now) {
  return { used: usageOf(SHOP, orders, Date.now(), readBlocks(now)), closed: readClosed(now) };
}

function findOrder(id) {
  const sheet = getSheet(), last = sheet.getLastRow();
  if (last < 2) return null;
  const ids = sheet.getRange(2, COL.id, last - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (Number(ids[i][0]) === id) return toOrder(sheet.getRange(i + 2, 1, 1, HEADERS.length).getValues()[0], i + 2);
  }
  return null;
}

function setStatus(o, status) {
  o.status = status;
  getSheet().getRange(o.row, COL.status).setValue(STATUS[status]);
}

function setPaid(o, paid) {
  o.paid = paid;
  const row = toRow(o);
  [COL.payment, COL.data].forEach(c => getSheet().getRange(o.row, c).setValue(row[c - 1]));
}


// ========== What the shop does (buttons and typed commands both end here) ==========
const TYPED = {
  'ยืนยัน': 'confirm', 'confirm': 'confirm', 'ปฏิเสธ': 'decline', 'decline': 'decline', 'มัดจำ': 'deposit', 'โอนแล้ว': 'deposit', 'deposit': 'deposit',
  'พร้อม': 'ready', 'ready': 'ready', 'ส่งมอบ': 'done', 'done': 'done', 'รับเงินครบ': 'settle', 'settle': 'settle',
  'ไม่มารับ': 'noshow', 'noshow': 'noshow', 'ยกเลิก': 'cancel', 'cancel': 'cancel',
};

// An order that is already in the sheet, in the shape dayProblem() reads
function cartOf(o) {
  const counts = {};
  o.items.forEach(i => { counts[i.group] = (counts[i.group] || 0) + i.qty; });
  return { items: o.items, counts: counts, on: [], days: 0 };
}

// Would this order fit on that day, next to all the others? '' or the reason
function shopProblem(o, date, now) {
  return dayProblem(SHOP, cartOf(o), date, now, takenBy(readLive(now.date).filter(x => x.id !== o.id), now), true);
}

// Returns { order } or { text } with the reason why not. anyway = "ยืนยัน 12 เกิน": over the daily limit, or on a closed day.
function applyAction(action, id, anyway) {
  const result = withLock(() => {
    const now = bangkokNow(), o = findOrder(id);
    if (!o) return { text: `ไม่พบออเดอร์ / Order not found #${id}` };
    if (!canAct(o, action, now)) {
      const early = own(ACTIONS, action) && ACTIONS[action].day && o.date > now.date && ['ok', 'ready'].includes(o.status);
      return { text: early ? `#${id} รับวันที่ ${dayText(o.date, 'th')} ยังไม่ถึงวัน / It is for ${dayText(o.date, 'en')}`
        : `#${id} ตอนนี้ / now: ${STATUS[o.status]}\nทำรายการนี้ไม่ได้ / Can't do that now` };
    }
    if (action === 'confirm') {
      if (o.date < now.date) return { text: `#${id} เลยวันรับแล้ว / That day has passed` };
      // Normally its place is kept. It isn't when nobody answered for holdHours, or when the owner closed the day or held places since.
      const problem = anyway ? '' : shopProblem(o, o.date, now);
      if (problem) {
        return { text: `#${id} ${dayText(o.date, 'th')} ${problem === 'closed' ? 'ร้านปิด / the shop is closed that day' : 'เต็มแล้ว / that day is full now'}\n` +
          `ถ้าทำได้ พิมพ์ / If you can still make it, type:\nยืนยัน ${id} เกิน\nหรือย้ายวัน / or move it:\nย้าย ${id} ${shortDate(addDays(o.date, 1))}` };
      }
    }
    if (action === 'deposit') setPaid(o, Math.max(o.paid, o.before));
    else if (action === 'settle') setPaid(o, o.total);
    else setStatus(o, ACTIONS[action].to);
    // Handed over = the rest was paid at the same moment. Unless the transfer never came: then it stays open as owed.
    if (action === 'done' && !owedBefore(o)) setPaid(o, o.total);
    return { order: o };
  });
  if (!result) return { text: BUSY_TEXT };
  if (result.order) {
    forgetTaken();
    if (['confirm', 'decline', 'cancel'].includes(action)) tellCustomer(result.order, action);
  }
  return result;
}

// "ย้าย 12 26/12", "ย้าย 12 26/12 15:00", with "เกิน" at the end to go over the limit. The shop decided, so it is confirmed at once.
function moveOrder(id, dateText, timeText, anyway) {
  const result = withLock(() => {
    const now = bangkokNow(), o = findOrder(id), date = readDate(dateText, now);
    if (!o) return { text: `ไม่พบออเดอร์ / Order not found #${id}` };
    if (!COMING.includes(o.status)) return { text: `#${id} ตอนนี้ / now: ${STATUS[o.status]}\nย้ายไม่ได้ / Can't move it` };
    const start = timeText ? toMin(timeText) : o.start;
    if (!date || start === null) return { text: 'อ่านวันหรือเวลาไม่ได้ เช่น / I can\'t read the day or time. Example:\nย้าย 12 26/12 15:00' };
    if (date < now.date || daysBetween(now.date, date) > FAR_DAYS) return { text: `#${id} ย้ายไป ${dayText(date, 'th')} ไม่ได้ / Can't move it to that day` };
    const problem = anyway ? '' : shopProblem(o, date, now);
    if (problem) {
      return { text: `#${id} ${dayText(date, 'th')} ${problem === 'closed' ? 'ร้านปิด / the shop is closed that day' : 'เต็มแล้ว / that day is full'}\n` +
        `ถ้าทำได้ พิมพ์ / If you can still make it, type:\nย้าย ${id} ${shortDate(date)} ${hhmm(start)} เกิน` };
    }
    Object.assign(o, { date: date, start: start, status: 'ok', reminded: false });
    getSheet().getRange(o.row, 1, 1, HEADERS.length).setValues([toRow(o)]);
    return { order: o };
  });
  if (!result) return { text: BUSY_TEXT };
  if (result.order) {
    forgetTaken();
    tellCustomer(result.order, 'move');
  }
  return result;
}

// After a flood of fake orders: "ปฏิเสธทั้งหมด 14". The number must match, so it can't happen by accident.
// Each customer gets one LINE message, however many of their orders were declined, and at most BULK_TELL go out:
// one stranger with 90 fakes must not use up the month's messages here.
const BULK_TELL = 10;
function declineAll(count) {
  const result = withLock(() => {
    const waiting = readLive(bangkokNow().date).filter(o => o.status === 'new');
    if (waiting.length !== count) return { text: waiting.length ? `มี ${waiting.length} ออเดอร์รอยืนยัน ถ้าจะปฏิเสธทั้งหมด พิมพ์\n${waiting.length} are waiting. To decline them all, type:\nปฏิเสธทั้งหมด ${waiting.length}\n\n⚠️ อาจมีออเดอร์จริงปนอยู่ พิมพ์ "รอ" ดูให้ครบทุกหน้า แล้วกดยืนยันออเดอร์จริงก่อน\nReal orders may be in there. Type "waiting", look at every page and confirm the real ones first.` : 'ไม่มีออเดอร์รอยืนยัน / Nothing is waiting ✓' };
    waiting.forEach(o => setStatus(o, 'declined'));
    const guard = readGuard();
    delete guard.told.waiting;                                     // if they come back, the owner should hear it again
    saveGuard(guard);
    return { list: waiting, paused: guard.orders >= SHOP.limits.ordersDay };
  });
  if (!result) return BUSY_TEXT;
  if (!result.list) return result.text;
  forgetTaken();
  const people = [...new Set(result.list.map(o => o.line).filter(Boolean))];
  people.slice(0, BULK_TELL).forEach(line => {
    const mine = result.list.filter(o => o.line === line);
    tellCustomer(mine[0], 'decline', mine.length > 1 ? `\n(+${mine.length - 1})` : '');
  });
  return `ปฏิเสธแล้ว ${count} ออเดอร์ / Declined ${count} ✓` +
    (people.length > BULK_TELL ? `\nลูกค้า ${people.length - BULK_TELL} คนไม่ได้รับข้อความ LINE แต่หน้าออเดอร์ของเขาบอกแล้ว / ${people.length - BULK_TELL} customers got no LINE message, but their order page shows it` : '') +
    (result.paused ? '\n\nวันนี้ยังหยุดรับออเดอร์ออนไลน์อยู่ พิมพ์ "เปิดรับออเดอร์" เพื่อเปิดอีกครั้ง\nOnline ordering is still paused today. Type "reopen" to open it again.' : '');
}


// ========== Closed days and places held for phone orders ==========
// Both are small lists in Script properties, changed from LINE. Days that have passed drop out by themselves.
const FAR_DAYS = 120;             // the furthest day the shop can move an order to, close, or hold places on

function readJson(name, empty) {
  try { return JSON.parse(props.getProperty(name)) || empty; } catch (err) { return empty; }
}

function readClosed(now) {
  return readJson('CLOSED_DATES', []).filter(d => toDay(d) && d >= now.date);
}

// { '2026-12-25': { cake: 2 } }: places the owner took for orders that came by phone or in the shop
function readBlocks(now) {
  const all = readJson('BLOCKS', {}), out = {};
  Object.keys(all).filter(d => toDay(d) && d >= now.date).forEach(d => { out[d] = all[d]; });
  return out;
}

// 'วันนี้', 'today', '25/12', '25/12/2026', '25/12/69', '2026-12-25' → '2026-12-25', or null.
// Without a year it is the next such day (a date up to a month back stays in the past, so a slip isn't read as next year).
function readDate(text, now) {
  const t = String(text || '').trim().toLowerCase();
  if (t === 'วันนี้' || t === 'today') return now.date;
  if (t === 'พรุ่งนี้' || t === 'tomorrow') return addDays(now.date, 1);
  if (toDay(t)) return t;
  const m = t.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/);
  if (!m) return null;
  const date = y => { const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return toDay(d) ? d : null; };
  if (m[3]) {
    let y = +m[3];
    if (y < 100) y += y >= 60 ? 2500 : 2000;                        // 69 = 2569, 26 = 2026
    return date(y > 2400 ? y - 543 : y);                            // Thai year
  }
  const y = +now.date.slice(0, 4), d = date(y) || date(y + 1);
  return d && d < addDays(now.date, -31) ? date(y + 1) : d;
}

function shortDate(date) {
  return `${+date.slice(8)}/${+date.slice(5, 7)}`;
}

// "ปิด 31/12" or "ปิด 31/12-2/1"
function closeDays(replyToken, fromText, toText) {
  const now = bangkokNow(), from = readDate(fromText, now), to = toText ? readDate(toText, now) : from;
  if (!from || !to) return reply(replyToken, '❌ อ่านวันที่ไม่ได้ เช่น / I can\'t read the date. Example:\nปิด 31/12\nปิด 31/12-2/1');
  if (from < now.date || to < from || daysBetween(now.date, to) > FAR_DAYS) return reply(replyToken, `❌ ปิดได้ตั้งแต่วันนี้ ถึง ${FAR_DAYS} วันข้างหน้า / Days can be closed from today up to ${FAR_DAYS} days ahead`);
  const hit = withLock(() => {
    const list = readClosed(now);
    for (let d = from; d <= to; d = addDays(d, 1)) if (!list.includes(d)) list.push(d);
    props.setProperty('CLOSED_DATES', JSON.stringify(list.sort()));
    return readLive(now.date).filter(o => COMING.includes(o.status) && o.date >= from && o.date <= to);
  });
  if (!hit) return reply(replyToken, BUSY_TEXT);
  forgetTaken();
  reply(replyToken, `✓ ปิดรับออเดอร์แล้ว / Closed: ${dayText(from, 'th')}${to > from ? ' – ' + dayText(to, 'th') : ''}\nเปิดอีกครั้ง / To open again: เปิด ${shortDate(from)}${to > from ? '-' + shortDate(to) : ''}` +
    (hit.length ? `\n\n⚠️ มีออเดอร์อยู่แล้วในวันนั้น ย้ายหรือยกเลิกเอง\nThese orders are for those days. Move or cancel them:\n` +
      hit.slice(0, 10).map(o => `#${o.id} ${dayText(o.date, 'th')} ${hhmm(o.start)} ${o.name} ${phoneText(o.phone)}`).join('\n') + (hit.length > 10 ? `\n+${hit.length - 10}` : '') : ''));
}

function openDays(replyToken, fromText, toText) {
  const now = bangkokNow(), from = readDate(fromText, now), to = toText ? readDate(toText, now) : from;
  if (!from || !to) return reply(replyToken, '❌ อ่านวันที่ไม่ได้ เช่น / I can\'t read the date. Example:\nเปิด 31/12');
  if (from < now.date || to < from || daysBetween(now.date, to) > FAR_DAYS) return reply(replyToken, `❌ เปิดได้ตั้งแต่วันนี้ ถึง ${FAR_DAYS} วันข้างหน้า / Days can be opened from today up to ${FAR_DAYS} days ahead`);
  const done = withLock(() => {
    props.setProperty('CLOSED_DATES', JSON.stringify(readClosed(now).filter(d => d < from || d > to)));
    return true;
  });
  if (!done) return reply(replyToken, BUSY_TEXT);
  forgetTaken();
  // A day off in the settings file, or a weekday the shop is closed, can't be opened from LINE
  const open = [], still = [], names = (list, lang) => list.slice(0, 15).map(d => dayText(d, lang)).join(', ') + (list.length > 15 ? ` +${list.length - 15}` : '');
  for (let d = from; d <= to; d = addDays(d, 1)) (whyClosed(SHOP, [], d) ? still : open).push(d);
  reply(replyToken, [open.length ? `✓ เปิดรับออเดอร์แล้ว / Open again: ${names(open, 'th')}` : '',
    still.length ? `⚠️ ยังปิดอยู่ตามการตั้งค่าของร้าน เปิดจาก LINE ไม่ได้ ถามคนทำเว็บ: ${names(still, 'th')}\nStill closed in the shop's settings, so LINE can't open it. Ask the person who made the page: ${names(still, 'en')}` : ''].filter(Boolean).join('\n\n'));
}

function closedText() {
  const now = bangkokNow(), blocks = readBlocks(now), days = readClosed(now).concat(Object.keys(SHOP.closed).filter(d => d >= now.date));
  const list = [...new Set(days)].sort();
  const held = Object.keys(blocks).sort().map(d => `${dayText(d, 'th')}: ` + Object.keys(blocks[d]).map(g => { const x = SHOP.groups.find(y => y.id === g); return `${x ? x.th : g} ${blocks[d][g]}`; }).join(', '));
  return `วันปิดพิเศษ / Extra closed days\n${list.slice(0, 40).map(d => dayText(d, 'th')).join('\n') || 'ไม่มี / none'}` +
    (list.length > 40 ? `\n+${list.length - 40}` : '') +
    (held.length ? `\n\nกันไว้ให้ออเดอร์ทางโทรศัพท์ / Held for phone orders\n${held.slice(0, 40).join('\n')}` : '');
}

// "กัน 25/12 เค้ก 2": two cakes were ordered by phone, so the page may sell two fewer. The number replaces the one before, 0 = none.
function holdPlaces(replyToken, dateText, name, count) {
  const now = bangkokNow(), date = readDate(dateText, now), limited = SHOP.groups.filter(g => g.perDay), t = (name || '').trim().toLowerCase();
  const example = `กัน 25/12 ${limited.length > 1 ? limited[0].th + ' ' : ''}2`;
  if (!limited.length) return reply(replyToken, 'ร้านนี้ไม่ได้จำกัดจำนวนต่อวัน / This shop has no daily limit');
  const found = !t ? (limited.length === 1 ? limited : []) : limited.filter(g => [g.id, g.th, g.en, g.unit.th, g.unit.en].some(w => w.toLowerCase().startsWith(t) || t.startsWith(w.toLowerCase())));
  if (!date || found.length !== 1) return reply(replyToken, `❌ เช่น / Example: ${example}\n${limited.map(g => `${g.th} / ${g.en}`).join('\n')}`);
  if (date < now.date || daysBetween(now.date, date) > FAR_DAYS || count > 999) return reply(replyToken, '❌ วันหรือจำนวนไม่ถูก / Check the day and the number');
  const g = found[0];
  const day = withLock(() => {
    const blocks = readBlocks(now);
    blocks[date] = blocks[date] || {};
    if (count) blocks[date][g.id] = count; else delete blocks[date][g.id];
    if (!Object.keys(blocks[date]).length) delete blocks[date];
    props.setProperty('BLOCKS', JSON.stringify(blocks));
    return { left: leftOn(SHOP, takenBy(readLive(now.date), now), date, g.id) };
  });
  if (!day) return reply(replyToken, BUSY_TEXT);
  forgetTaken();
  reply(replyToken, `✓ ${dayText(date, 'th')} ${g.th}: กันไว้ ${count} ${g.unit.th} เหลือให้สั่งออนไลน์ ${day.left}\nHeld ${count}, ${day.left} left to order online`);
}

// Google runs this by itself when someone edits the sheet by hand, for example the status.
function onEdit(e) {
  if (e.range.getSheet().getName() === SHEET_NAME) forgetTaken();
}


// ========== LINE: the shop and the customers ==========
function handleLineEvent(ev) {
  // LINE may send the same event twice, so each event works once.
  const cache = CacheService.getScriptCache();
  if (ev.webhookEventId) {
    if (cache.get('ev-' + ev.webhookEventId)) return;
    cache.put('ev-' + ev.webhookEventId, '1', 3600);
  }
  const userId = ev.source && ev.source.userId;
  if (!userId) return;
  if (ev.type === 'postback') return handlePostback(ev, userId);
  if (ev.type !== 'message' || ev.message.type !== 'text') return;
  const text = ev.message.text.trim(), lower = text.toLowerCase().replace(/\s+/g, ' ');
  if (text.startsWith('✓')) return;                                 // echo of a button tap, the postback does the work

  const reg = text.match(/^(?:ลงทะเบียน|register)\s*(\S+)$/i);
  if (reg) return handleRegister(ev, userId, reg[1], getAdmins());

  // A customer connects an order to their LINE: the page opens the chat with this text ready ("ออเดอร์ 12 <key>")
  const link = text.match(/^(?:ออเดอร์|order)\s*#?(\d+)\s+([a-f0-9]{32})$/i);
  if (link) return linkCustomer(ev.replyToken, userId, Number(link[1]), link[2].toLowerCase());

  if (!getAdmins().includes(userId)) return;                         // other customer messages: the shop answers in its normal LINE chat

  const all = lower.match(/^(?:ปฏิเสธทั้งหมด|decline all)(?: (\d+))?$/);
  if (all) return reply(ev.replyToken, declineAll(Number(all[1] || -1)));

  const cmd = lower.match(/^([^\s\d#]+)\s*#?(\d+)(?: (เกิน|over))?$/);
  if (cmd && own(TYPED, cmd[1])) return runAction(ev.replyToken, TYPED[cmd[1]], Number(cmd[2]), '', Boolean(cmd[3]));

  const move = lower.match(/^(?:ย้าย|move)\s*#?(\d+) (\S+)(?: (\d{1,2}[:.]\d{2}))?(?: (เกิน|over))?$/);
  if (move) return answerWithCard(ev.replyToken, moveOrder(Number(move[1]), move[2], move[3], Boolean(move[4])));

  const now = bangkokNow();
  const one = lower.match(/^(?:ออเดอร์|orders?)\s*#?(\d+)$/);
  if (one) return view(ev.replyToken, Number(one[1]));
  const orders = lower.match(/^(?:ออเดอร์|orders?)(?: (\S+))?$/);
  if (orders) {
    const date = orders[1] ? readDate(orders[1], now) : now.date;
    return date ? replyList(ev.replyToken, date) : reply(ev.replyToken, helpText());
  }
  const list = lower.match(/^(รอยืนยัน|รอ|waiting|ค้างจ่าย|owed)(?: ?(\d{1,3}))?$/);
  if (list) return replyList(ev.replyToken, (['ค้างจ่าย', 'owed'].includes(list[1]) ? 'owed.' : 'waiting.') + (list[2] || 1));

  const cook = lower.match(/^(?:ทำ|cook)(?: ?(\S+))?$/);
  if (cook) {
    const live = readLive(now.date), date = cook[1] ? readDate(cook[1], now) : cookDay(live, now);
    if (!date) return reply(ev.replyToken, helpText());
    return reply(ev.replyToken, cookText(SHOP, date < now.date ? readLive(date) : live, date, readBlocks(now), now, readClosed(now)));
  }
  const days = lower.replace(/\s*(?:[-–]|ถึง)\s*(?=\d)/, '-').match(/^(ปิด|close|เปิด|open) ?(\d[\d/.]*|วันนี้|พรุ่งนี้|today|tomorrow)(?:-(\d[\d/.]*))?$/);
  if (days) return (['ปิด', 'close'].includes(days[1]) ? closeDays : openDays)(ev.replyToken, days[2], days[3]);
  const hold = lower.match(/^(?:กัน|hold) ?(\S+)(?: (\D+?))? (\d{1,4})(?: \D+)?$/);
  if (hold) return holdPlaces(ev.replyToken, hold[1], hold[2], Number(hold[3]));

  if (['เปิดรับออเดอร์', 'reopen'].includes(lower)) return reply(ev.replyToken, reopenOrders());
  if (['วันปิด', 'closed'].includes(lower)) return reply(ev.replyToken, closedText());
  if (['สรุป', 'summary'].includes(lower)) return reply(ev.replyToken, buildSummary());
  return reply(ev.replyToken, helpText());
}

const LIST = '(?:waiting|owed|\\d{4}-\\d{2}-\\d{2})';
function handlePostback(ev, userId) {
  if (!getAdmins().includes(userId)) return;
  const data = String(ev.postback.data);
  const next = data.match(new RegExp(`^list:(${LIST}\\.\\d{1,3})$`));
  if (next) return replyList(ev.replyToken, next[1]);
  const m = data.match(new RegExp(`^([a-z]+):(\\d+)(?::(${LIST}(?:\\.\\d{1,3})?))?$`));
  if (!m) return;
  if (m[1] === 'view') return view(ev.replyToken, Number(m[2]));
  if (own(ACTIONS, m[1])) runAction(ev.replyToken, m[1], Number(m[2]), m[3]);
}

function view(replyToken, id) {
  const o = findOrder(id);
  return o ? replyCard(replyToken, o) : reply(replyToken, `ไม่พบออเดอร์ / Order not found #${id}`);
}

// list = the list the button was in: answer with that list again, refreshed.
function runAction(replyToken, action, id, list, anyway) {
  const result = applyAction(action, id, anyway);
  if (list) return replyList(replyToken, list, result.text);
  answerWithCard(replyToken, result);
}

function answerWithCard(replyToken, result) {
  return result.order ? replyCard(replyToken, result.order) : reply(replyToken, result.text);
}

function helpText() {
  const g = SHOP.groups.filter(x => x.perDay);
  return 'คำสั่ง / Commands (หรือกดปุ่มในการ์ด / or tap the buttons)\n' +
    'รอ / waiting = ออเดอร์ที่รอยืนยัน / to confirm\n' +
    'ออเดอร์ / orders = ออเดอร์วันนี้ / today\n' +
    'ออเดอร์ พรุ่งนี้, ออเดอร์ 25/12 = วันอื่น / other days\n' +
    'ทำ / cook, ทำ 25/12 = รายการที่ต้องทำ / what to make\n' +
    'ค้างจ่าย / owed = ส่งมอบแล้วแต่ยังไม่ได้เงิน / not paid yet\n' +
    'ย้าย 12 26/12 15:00 = ย้ายออเดอร์ / move an order\n' +
    (g.length ? `กัน 25/12 ${g.length > 1 ? g[0].th + ' ' : ''}2 = กันที่ไว้ให้ออเดอร์ทางโทรศัพท์ / hold places for a phone order\n` : '') +
    'ปิด 31/12, เปิด 31/12 = ปิดหรือเปิดรับออเดอร์วันนั้น / close or open a day\n' +
    'วันปิด / closed = ดูวันปิด / see closed days\n' +
    'เปิดรับออเดอร์ / reopen = เปิดอีกครั้งหลังระบบหยุด / after a pause\n' +
    'สรุป / summary = สรุปวันนี้ / today so far';
}

const OWED_DAYS = 14;
function listFor(list, now) {
  const pick = {
    waiting: () => readLive(now.date).filter(o => o.status === 'new'),
    owed: () => readLive(addDays(now.date, -OWED_DAYS)).filter(o => o.status === 'done' && o.total > o.paid),
  }[list] || (() => readLive(list).filter(o => o.date === list && !['declined', 'cancelled', 'noshow'].includes(o.status)));
  return pick().sort((a, b) => (a.date + hhmm(a.start) < b.date + hhmm(b.start) ? -1 : 1));
}

// which = the list and its page: 'waiting.2', '2026-12-25.1', or without a page
function replyList(replyToken, which, note) {
  const [list, page] = which.split('.'), now = bangkokNow(), orders = listFor(list, now);
  const title = list === 'waiting' ? 'รอยืนยัน / Waiting' : list === 'owed' ? 'ค้างจ่าย / Owed' : `ออเดอร์ ${dayText(list, 'th')} / ${dayText(list, 'en')}`;
  const messages = (note ? [{ type: 'text', text: note }] : []).concat(listCard(SHOP, title, orders, now, list, Number(page)));
  if (lineApi('reply', { replyToken: replyToken, messages: messages })) return;
  reply(replyToken, [note, title].concat(listPage(orders, Number(page)).rows.map(o => dayText(o.date, 'th') + ' ' + lineOf(SHOP, o)), orders.length > LIST_MAX ? `(${orders.length})` : '').filter(Boolean).join('\n').slice(0, 5000));
}

function replyCard(replyToken, o) {
  if (!lineApi('reply', { replyToken: replyToken, messages: [orderCard(SHOP, o, bangkokNow())] })) reply(replyToken, orderText(SHOP, o));
}

// The alert for a new order, to every owner. If LINE refuses the card they get plain text with the command to type.
// If nobody gets either (the month's messages are used up), an email goes out, without anything about the customer.
function pushCard(o) {
  const answer = `ตอบใน LINE / Reply in LINE: "ยืนยัน ${o.id}" หรือ / or "ปฏิเสธ ${o.id}"`;
  const got = getAdmins().filter(to => push(to, orderCard(SHOP, o, bangkokNow())) || push(to, { type: 'text', text: `${orderText(SHOP, o)}\n\n${answer}` }));
  if (!got.length) emailOwner(`ออเดอร์ใหม่ / New order #${o.id}\n${itemsText(o, 'th')}\n${wayText(o, 'th')} ${whenText(o, 'th')}\n\n${answer}`);
}


// ---------- Customers who connected their LINE ----------
function linkCustomer(replyToken, userId, id, key) {
  const cache = CacheService.getScriptCache(), triesKey = 'link-' + userId, tries = Number(cache.get(triesKey) || 0);
  if (tries >= 5) return;
  const result = withLock(() => {
    const o = findByKey({ id: id, key: key });
    if (o && o.line !== userId) getSheet().getRange(o.row, COL.line).setValue(userId);
    return { order: o };
  });
  if (!result) return reply(replyToken, BUSY_TEXT);
  if (!result.order) {
    cache.put(triesKey, String(tries + 1), 3600);
    return reply(replyToken, NOT_FOUND);
  }
  reply(replyToken, customerText(SHOP, result.order, 'link'));
}

// One LINE message (it counts toward the month). Only customers who connected their LINE get it. Never throws.
function tellCustomer(o, what, extra) {
  if (!o.line) return false;
  try {
    return lineApi('push', { to: o.line, messages: [{ type: 'text', text: customerText(SHOP, o, what) + (extra || '') }] });
  } catch (err) {
    console.error(`Message to the customer of #${o.id} failed`, err);
    return false;
  }
}


// ========== Timers ==========
// Run setupTimers ONE time from the editor (again after changing summaryHour).
function setupTimers() {
  ScriptApp.getProjectTriggers().filter(t => ['everyDay', 'everyHour'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('everyDay').timeBased().atHour(SHOP.summaryHour).everyDays(1).inTimezone(TZ).create();
  ScriptApp.newTrigger('everyHour').timeBased().everyHours(1).create();
  console.log('Timers on.');
}

// Each job has its own try, so one that fails can't stop the others.
function everyDay() {
  [() => tellOwners(buildSummary(true), { mail: () => buildSummary() }), remindCustomers, expireRegisterCode, forgetOldCustomers].forEach(runJob);
}

function everyHour() {
  [reportHeldBack, reportUnsent, warnQuota].forEach(runJob);
}

function runJob(job) {
  try {
    job();
  } catch (err) {
    console.error('Timer job failed', err);
  }
}

// Tomorrow's confirmed customers who connected their LINE. Marked first, so running twice never reminds twice.
function remindCustomers() {
  const now = bangkokNow(), tomorrow = addDays(now.date, 1);
  const list = withLock(() => {
    const due = readLive(now.date).filter(o => o.date === tomorrow && o.status === 'ok' && o.line && !o.reminded);
    due.forEach(o => getSheet().getRange(o.row, COL.reminded).setValue('yes'));
    return due;
  });
  (list || []).forEach(o => tellCustomer(o, 'remind'));
}

// The next day with work: open, or closed with an order the shop put there.
function nextWorkDay(live, now) {
  for (let i = 1; i <= FAR_DAYS; i++) {
    const d = addDays(now.date, i);
    if (!whyClosed(SHOP, readClosed(now), d) || live.some(o => o.date === d && COMING.includes(o.status))) return d;
  }
  return addDays(now.date, 1);
}

// "ทำ" without a day: today while something is still to be made, otherwise the next day with work.
function cookDay(live, now) {
  return live.some(o => o.date === now.date && ['ok', 'unclear'].includes(o.status)) ? now.date : nextWorkDay(live, now);
}

function buildSummary(evening) {
  const now = bangkokNow(), all = readLive(addDays(now.date, -OWED_DAYS)), live = all.filter(o => o.date >= now.date);
  const today = live.filter(o => o.date === now.date), count = s => today.filter(o => o.status === s).length;
  const sold = today.filter(o => o.status === 'done').reduce((sum, o) => sum + o.total, 0);
  const owed = all.filter(o => o.status === 'done' && o.total > o.paid), waiting = live.filter(o => o.status === 'new'), unclear = live.filter(o => o.status === 'unclear');
  let text = `📊 ${SHOP.name.th} ${dayText(now.date, 'th')}\n` +
    `ส่งมอบแล้ว / Handed over: ${count('done')} (${baht(sold)} บาท)\n` +
    `ยังไม่ส่งมอบ / Still here: ${count('ok') + count('ready')} · ไม่มารับ / Not collected: ${count('noshow')}`;
  if (waiting.length) text += `\n⚠️ รอยืนยัน / Waiting for you: ${waiting.length} (พิมพ์ / type "รอ")`;
  if (owed.length) text += `\n⚠️ ค้างจ่าย / Owed: ${owed.length} ออเดอร์ ${baht(owed.reduce((sum, o) => sum + o.total - o.paid, 0))} บาท (พิมพ์ / type "ค้างจ่าย")`;
  if (unclear.length) text += `\n⚠️ อ่านสถานะในชีตไม่ได้ เลือกจากรายการ / Can't read the status in the Sheet, pick from the list: ${unclear.slice(0, 10).map(o => '#' + o.id).join(', ')}`;
  const lost = readGuard().lost;                                   // cancelled while alerts were held back, and not told yet
  if (lost.length) text += '\n' + lostText(lost);
  text += quotaLine();
  if (evening) text += '\n\n' + cookText(SHOP, live, nextWorkDay(live, now), readBlocks(now), now, readClosed(now));
  return text;
}

// Empty the columns about the person once the pickup day is keepDays ago. The items and prices stay for the shop's history.
function forgetOldCustomers() {
  if (!(SHOP.keepDays > 0)) return;
  const cutoff = addDays(bangkokNow().date, -SHOP.keepDays);
  withLock(() => {
    const sheet = getSheet(), last = sheet.getLastRow();
    if (last < 2) return;
    const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
    const old = r => r && /^\d{4}-/.test(cellText(r[COL.start - 1])) && cellText(r[COL.start - 1]).slice(0, 10) < cutoff && PRIVATE_COLS.some(c => r[c - 1] !== '');
    for (let i = 0; i < rows.length; i++) {
      if (!old(rows[i])) continue;
      let end = i;
      while (old(rows[end + 1])) end++;
      PRIVATE_COLS.forEach(c => sheet.getRange(i + 2, c, end - i + 1, 1).clearContent());    // whole blocks at once: quicker
      i = end;
    }
  });
}

// Run this from the editor after setup. It checks the settings and LINE without making an order.
function testSetup() {
  const problems = checkShop(SHOP);
  if (!getAdmins().length) problems.push('No owner is registered yet. Send "register <code>" to the LINE OA first.');
  if (!props.getProperty('WEBHOOK_KEY')) problems.push('Run setupCodes first.');
  if (!ScriptApp.getProjectTriggers().length) problems.push('Run setupTimers.');
  if (!props.getProperty('TURNSTILE_SECRET')) problems.push('TURNSTILE_SECRET is missing: a program could fill the days with fake orders. See SETUP.md, step 11.');
  if (!Session.getEffectiveUser().getEmail()) problems.push('Google does not give this account\'s email, so there is no backup when LINE messages run out.');
  getSheet();
  if (getAdmins().length && !pushToAdmins('ทดสอบ ✓ ระบบสั่งล่วงหน้าเชื่อมกับ LINE แล้ว\nTest ✓ The pre-order system is connected to LINE')) problems.push('LINE refused the message. Check LINE_TOKEN.');
  console.log(problems.length ? 'Fix these:\n- ' + problems.join('\n- ') : 'All good ✓');
}
