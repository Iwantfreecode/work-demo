/**
 * Booking system, the part that runs in the shop's Google Sheet: page → Sheet → LINE card → shop taps → customer sees it.
 *
 * Don't paste this file by itself. `node booking-system/build.js` joins the shop's settings, logic.js, server.gs and
 * common.gs into ONE Code.gs to paste into Extensions → Apps Script. Full steps: SETUP.md
 *
 * The page only suggests times. This script decides: every booking is checked again here, one at a time (withLock),
 * so two customers can never get the same person or room at the same time.
 */

const TZ = 'Asia/Bangkok';

// ---------- Sheets ----------
// The first 13 columns are for people. The grey ones after them belong to the script: change bookings in LINE, not there.
const SHEET_NAME = 'Bookings';
const HEADERS = ['เลขที่ / No.', 'จองเมื่อ / Booked at', 'ชื่อ / Name', 'เบอร์โทร / Phone', 'วันเวลา / When', 'บริการ / Service',
  'พนักงาน / Staff', 'ที่ / Place', 'ราคา / Price', 'มัดจำ / Deposit', 'หมายเหตุ / Note', 'สถานะ / Status', 'ย้ายจาก / Moved from',
  'เริ่ม (ระบบ) / Start', 'ข้อมูล (ระบบ) / Data', 'รหัส (ระบบ) / Key', 'LINE ลูกค้า (ระบบ) / Customer LINE', 'เตือนแล้ว (ระบบ) / Reminded'];
const COL = { id: 1, bookedAt: 2, name: 3, phone: 4, when: 5, service: 6, staff: 7, place: 8, price: 9, deposit: 10, note: 11, status: 12,
  movedFrom: 13, start: 14, data: 15, key: 16, line: 17, reminded: 18 };

// Days off and blocked times. The owner types here, or in LINE ("หยุด ฝน 25/12").
const OFF_SHEET = 'DaysOff';
const OFF_HEADERS = ['วันที่ / Date', 'ถึงวันที่ / Until', 'ใคร / Who (ร้าน = shop)', 'ตั้งแต่ / From', 'ถึง / To', 'หมายเหตุ / Note', 'ระบบอ่านว่า / Read as', 'รหัส (ระบบ) / Id'];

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
    if (body.type === 'times') return json(handleTimes());
    if (body.type === 'book') return json(handleBook(body));
    if (body.type === 'view') return json(handleView(body));
    if (body.type === 'cancel') return json(handleCancel(body));
    return json({ ok: false, error: 'unknown request' });
  } catch (err) {
    console.error('doPost failed', err && err.stack || err);
    return json({ ok: false, code: 'busy', error: BUSY_TEXT });
  }
}


// ========== What the page asks ==========

// Taken times for the coming days. Only who, where and when. Never a name, a phone or a reason.
function handleTimes() {
  const now = bangkokNow(), cache = CacheService.getScriptCache();
  let taken = cache.get('taken-' + now.date);
  if (!taken) {
    const last = addDays(now.date, SHOP.daysAhead);
    taken = JSON.stringify(readTaken(now).busy.filter(x => x.date <= last));
    try { cache.put('taken-' + now.date, taken, 60); } catch (err) { console.warn('Taken times not cached', err); }
  }
  return { ok: true, now: now, busy: JSON.parse(taken), settings: settingsMark(SHOP) };
}

// After every change: the free times are read again, and "too many waiting" is checked again.
function forgetTaken() {
  try { ['taken-' + bangkokNow().date, 'waiting-full'].forEach(k => CacheService.getScriptCache().remove(k)); } catch (err) { /* both are gone in 60 seconds anyway */ }
}

const TAKEN_TEXT = 'เวลานี้ไม่ว่างแล้ว เลือกเวลาอื่น / That time is no longer free, please pick another';
const NOT_FOUND = 'ไม่พบคิวนี้ / Booking not found';
const TOO_LATE = 'ใกล้เวลานัดแล้ว เปลี่ยนผ่านหน้านี้ไม่ได้ กรุณาติดต่อร้าน / Too close to the time to change it here, please contact the shop';

function handleBook(raw) {
  // People don't see this field, programs fill it in.
  if (raw.website) return { ok: true, id: 0 };

  const name = oneLine(raw.name).slice(0, 50), note = oneLine(raw.note).slice(0, 200), phone = readPhone(SHOP, raw.phone);
  const choice = readChoice(SHOP, raw), lang = raw.lang === 'en' ? 'en' : 'th';
  if (!name) return { ok: false, code: 'name', error: 'กรุณาใส่ชื่อ / Please enter your name' };
  if (!phone) return { ok: false, code: 'phone', error: 'เบอร์โทรไม่ถูกต้อง / Invalid phone number' };
  // The page makes this random key. It opens the customer's own booking later, and it makes "Send" safe to press twice.
  if (!choice || !isKey(raw.key) || !toDay(raw.date) || !Number.isInteger(raw.start)) {
    return { ok: false, error: 'ข้อมูลไม่ครบ รีเฟรชหน้าแล้วลองใหม่ / Something is missing, please refresh and try again' };
  }

  // The same key again: the first try was saved but the answer got lost on the way (bad signal). Show that booking,
  // also while online booking is paused.
  const hash = sha256(raw.key), before = savedWith(hash);
  if (before) return sameAgain(before, raw, choice);

  const cache = CacheService.getScriptCache();
  if (cache.get('bookings-full') || (!raw.replaces && cache.get('waiting-full'))) return { ok: false, code: 'full', error: FULL_TEXT };
  const human = checkTurnstile(raw.turnstile);
  if (!human.ok) return human;

  const saved = withLock(() => {
    const now = bangkokNow(), live = readLive(now);

    const twin = live.find(b => b.keyHash === hash);                // the first try arrived a moment ago
    if (twin) return { twin: twin };

    // Changing the time = a new booking that replaces the old one, in one step.
    let old = null;
    if (raw.replaces) {
      old = isKey(raw.replaces.key) && live.find(b => b.id === raw.replaces.id && b.keyHash === sha256(raw.replaces.key));
      if (!old) return { error: NOT_FOUND };
      if (!canChange(SHOP, old, now)) return { error: TOO_LATE };
    }

    const others = live.filter(b => b !== old);
    const guard = readGuard(), full = bookingsFull(guard, countWaiting(others));
    if (full) return full;

    if (others.filter(b => b.phone === phone && COMING.includes(b.status) && holdsTime(SHOP, b, Date.now())).length >= SHOP.limits.openPerPhone) {
      return { code: 'phone-full', error: 'เบอร์นี้มีคิวที่ยังไม่ถึงครบจำนวนแล้ว ติดต่อร้านเพื่อจองเพิ่ม / This number already has the most open bookings allowed, please contact the shop' };
    }

    const place = fit(SHOP, takenBy(others, now), choice, raw.date, raw.start, now);
    if (!place) return { code: 'taken', error: TAKEN_TEXT };

    const id = Number(props.getProperty('LAST_ID') || 0) + 1;      // a counter, so deleting a row never repeats a number
    props.setProperty('LAST_ID', String(id));
    const b = Object.assign({}, choice, place, { id: id, bookedAt: Date.now(), name: name, phone: phone, note: note, lang: lang,
      date: raw.date, start: raw.start, status: 'new', paid: old ? old.paid : 0, movedFrom: old ? old.id : 0,
      keyHash: hash, line: old ? old.line : '' });
    getSheet().appendRow(toRow(b));
    if (old) setStatus(old, 'moved');

    guard.bookings++; guard.slotBookings++;
    const send = takeAlert(guard), warn = takeWarning(guard);
    saveGuard(guard);
    return { booking: b, send: send, warn: warn };
  });

  if (!saved) return { ok: false, code: 'busy', error: BUSY_TEXT };
  if (saved.twin) return sameAgain(saved.twin, raw, choice);
  if (saved.full) {
    if (saved.tell) tellOwners(saved.tell);
    return { ok: false, code: 'full', error: FULL_TEXT };
  }
  if (!saved.booking) return { ok: false, code: saved.code, error: saved.error };

  // Saved. Even if LINE fails now, the customer must see "sent": an error would make them book twice.
  forgetTaken();
  try { cache.put('sent-' + hash, String(saved.booking.id), 21600); } catch (err) { console.warn('Key not cached', err); }
  if (saved.send) try { pushCard(saved.booking); } catch (err) { console.error(`Booking #${saved.booking.id} saved, LINE alert failed`, err); }
  if (saved.warn) tellOwners(warnText(saved.warn));
  return Object.assign(forCustomer(saved.booking), { ok: true, earlier: false });
}

// earlier = they changed something before pressing Send again, so the page must say which booking was saved.
function sameAgain(b, raw, choice) {
  return Object.assign(forCustomer(b), { ok: true, earlier: b.date !== raw.date || b.start !== raw.start || b.service !== choice.service });
}

// The booking this key was just saved with, if the cache still knows it. One quick look, no lock, no search.
function savedWith(hash) {
  const id = CacheService.getScriptCache().get('sent-' + hash), b = id && findBooking(Number(id));
  return b && b.keyHash === hash ? b : null;
}

// Unanswered bookings that keep a time from other customers.
function countWaiting(bookings) {
  return bookings.filter(b => b.status === 'new' && holdsTime(SHOP, b, Date.now())).length;
}

// The customer opens their own booking with its number and key. Only a key = "did my booking arrive?", after a lost answer.
function handleView(raw) {
  let b = null;
  if (raw.id === undefined && isKey(raw.key)) {
    const hash = sha256(raw.key);
    b = savedWith(hash) || readLive(bangkokNow()).find(x => x.keyHash === hash);
  } else b = findByKey(raw);
  return b ? Object.assign(forCustomer(b), { ok: true }) : { ok: false, code: 'gone', error: NOT_FOUND };
}

function handleCancel(raw) {
  // Looked up before the lock, so junk requests can't keep real customers waiting. Checked again inside it.
  if (!findByKey(raw)) return { ok: false, code: 'gone', error: NOT_FOUND };
  const result = withLock(() => {
    const b = findByKey(raw), now = bangkokNow();
    if (!b) return { error: NOT_FOUND };
    if (b.status === 'cancelled') return { booking: b };           // pressed twice
    if (!canChange(SHOP, b, now)) return { error: TOO_LATE };
    setStatus(b, 'cancelled');
    const guard = readGuard(), send = takeAlert(guard);
    saveGuard(guard);
    return { booking: b, send: send };
  });
  if (!result) return { ok: false, code: 'busy', error: BUSY_TEXT };
  if (!result.booking) return { ok: false, error: result.error };
  forgetTaken();
  const b = result.booking;
  if (result.send) {
    const text = who => `❌ ลูกค้ายกเลิกคิว #${b.id} / Customer cancelled #${b.id}\n${who}${serviceText(SHOP, b, 'th')}\n` +
      `${whenText(b, 'th')} · ${staffText(SHOP, b, 'th')}\nเวลานี้ว่างแล้ว / This time is free again` +
      (b.paid ? `\n⚠️ จ่ายมัดจำแล้ว ${baht(b.paid)} บาท / Deposit was paid` : '');
    tellOwners(text(`${b.name} ${phoneText(b.phone)}\n`), { mail: text('') });
  }
  return Object.assign(forCustomer(b), { ok: true });
}

// What the customer's page gets. No name, phone or note: a forwarded link shows only the time and the service.
// who = what they asked for ("female", one person, anyone), so "Change time" keeps it.
function forCustomer(b) {
  return { id: b.id, status: b.status, date: b.date, start: b.start, min: b.min, service: b.service, options: b.options, people: b.people,
           who: b.who, staff: b.staff, places: b.places, price: b.price, from: b.from, deposit: b.deposit, paid: b.paid,
           canChange: canChange(SHOP, b, bangkokNow()), linked: Boolean(b.line) };
}

function isKey(k) {
  return typeof k === 'string' && /^[a-f0-9]{32}$/.test(k);
}

function findByKey(raw) {
  if (!isKey(raw.key) || !Number.isInteger(raw.id)) return null;
  const b = findBooking(raw.id);
  return b && b.keyHash === sha256(raw.key) ? b : null;
}


// ========== The Bookings sheet ==========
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

// Booking → sheet row. Cells that could turn into a date, a number or a formula start with ' (Sheets hides it).
function toRow(b) {
  const data = { service: b.service, options: b.options, people: b.people, who: b.who, staff: b.staff, places: b.places, min: b.min,
                 price: b.price, from: b.from, deposit: b.deposit, paid: b.paid, lang: b.lang };
  return [b.id, new Date(b.bookedAt), sheetText(b.name), "'" + b.phone, "'" + whenText(b, 'th'), serviceText(SHOP, b, 'th'),
    staffText(SHOP, b, 'th'), placeText(SHOP, b, 'th'), b.price, [depositText(b, 'th'), depositText(b, 'en')].filter(Boolean).join(' / '), sheetText(b.note), STATUS[b.status], b.movedFrom || '',
    "'" + b.date + ' ' + hhmm(b.start), JSON.stringify(data), "'" + b.keyHash, b.line || '', b.reminded ? 'yes' : ''];
}

// Sheet row → booking, or null for a row the script didn't write.
function toBooking(r, row) {
  const at = cellText(r[COL.start - 1]).match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/);
  let data = null;
  try { data = JSON.parse(r[COL.data - 1]); } catch (err) { /* not ours */ }
  if (!at || !data || !toDay(at[1])) return null;
  return Object.assign(data, { row: row, id: Number(r[COL.id - 1]), bookedAt: r[COL.bookedAt - 1] instanceof Date ? r[COL.bookedAt - 1].getTime() : 0,
    name: String(r[COL.name - 1]), phone: String(r[COL.phone - 1]), note: String(r[COL.note - 1]), status: readStatus(r[COL.status - 1]),
    movedFrom: Number(r[COL.movedFrom - 1]) || 0, date: at[1], start: toMin(at[2]), keyHash: String(r[COL.key - 1]),
    line: String(r[COL.line - 1]), reminded: r[COL.reminded - 1] === 'yes' });
}

// Every booking from today on. Rows are in booking order, not visit order, so the start column is read whole (one quick
// call) to see which rows matter.
function readLive(now) {
  const sheet = getSheet(), last = sheet.getLastRow();
  if (last < 2) return [];
  const starts = sheet.getRange(2, COL.start, last - 1, 1).getValues();
  let first = -1, end = -1;
  starts.forEach((r, i) => { if (cellText(r[0]).slice(0, 10) >= now.date) { if (first < 0) first = i; end = i; } });
  if (first < 0) return [];
  return sheet.getRange(first + 2, 1, end - first + 1, HEADERS.length).getValues()
    .map((r, i) => toBooking(r, first + 2 + i)).filter(b => b && b.date >= now.date);
}

// Everything that takes time: these bookings plus the days off. until = also read days off up to this date
// (the shop may move a booking further ahead than customers can book).
function takenBy(bookings, now, until) {
  return bookings.filter(b => holdsTime(SHOP, b, Date.now())).map(b => toBusy(SHOP, b)).concat(offTimes(readDaysOff(now).list, now, until));
}

function readTaken(now) {
  const live = readLive(now);
  return { live: live, busy: takenBy(live, now) };
}

function findBooking(id) {
  const sheet = getSheet(), last = sheet.getLastRow();
  if (last < 2) return null;
  const ids = sheet.getRange(2, COL.id, last - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (Number(ids[i][0]) === id) return toBooking(sheet.getRange(i + 2, 1, 1, HEADERS.length).getValues()[0], i + 2);
  }
  return null;
}

function setStatus(b, status) {
  b.status = status;
  getSheet().getRange(b.row, COL.status).setValue(STATUS[status]);
}


// ========== What the shop does (buttons and typed commands both end here) ==========
const TYPED = {
  'ยืนยัน': 'confirm', 'confirm': 'confirm', 'ปฏิเสธ': 'decline', 'decline': 'decline', 'มัดจำ': 'deposit', 'deposit': 'deposit',
  'มาแล้ว': 'arrive', 'arrived': 'arrive', 'ไม่มา': 'noshow', 'noshow': 'noshow', 'เสร็จ': 'done', 'done': 'done',
  'ยกเลิก': 'cancel', 'cancel': 'cancel',
};

// Returns { booking } or { text } with the reason why not.
function applyAction(action, id) {
  const result = withLock(() => {
    const now = bangkokNow(), b = findBooking(id);
    if (!b) return { text: `ไม่พบคิว / Booking not found #${id}` };
    if (!canAct(b, action, now)) {
      const early = own(ACTIONS, action) && ACTIONS[action].day && b.date > now.date && b.status === 'ok';
      return { text: early ? `#${id} นัดวันที่ ${dayText(b.date, 'th')} ยังไม่ถึงวัน / The visit is on ${dayText(b.date, 'en')}`
        : `#${id} ตอนนี้ / now: ${STATUS[b.status]}\nทำรายการนี้ไม่ได้ / Can't do that now` };
    }
    if (action === 'confirm') {
      if (b.date < now.date) return { text: `#${id} เลยวันนัดแล้ว / That day has passed` };
      // Normally its time is kept. It isn't when nobody answered for holdHours, or when the owner blocked the time since.
      const mine = toBusy(SHOP, b);
      const live = readLive(now).filter(x => x.id !== id);
      const clash = takenBy(live, now, b.date).some(x => x.date === b.date && overlaps(x, mine.start, mine.end) &&
        (x.staff.includes('*') || x.staff.some(s => b.staff.includes(s)) || x.places.some(p => b.places.includes(p))));
      if (clash) return { text: `#${id} เวลานี้มีคิวอื่นหรือวันหยุดแล้ว ย้ายก่อน เช่น\nThis time is taken or blocked now. Move it first, for example:\nย้าย ${id} ${shortDate(b.date)} ${hhmm(b.start)}` };
    }
    if (action === 'deposit') {
      b.paid = b.deposit;
      const row = toRow(b);
      getSheet().getRange(b.row, COL.deposit).setValue(row[COL.deposit - 1]);
      getSheet().getRange(b.row, COL.data).setValue(row[COL.data - 1]);
    } else {
      setStatus(b, ACTIONS[action].to);
    }
    return { booking: b };
  });
  if (!result) return { text: BUSY_TEXT };
  if (result.booking) {
    forgetTaken();
    if (['confirm', 'decline', 'cancel'].includes(action)) tellCustomer(result.booking, action);
  }
  return result;
}

// "ย้าย 12 26/12 15:00" or "ย้าย 12 26/12 15:00 ฝน". The shop decided, so it is confirmed at once.
function moveBooking(id, dateText, timeText, staffName) {
  const result = withLock(() => {
    const now = bangkokNow(), b = findBooking(id), date = readDate(dateText, now), start = toMin(timeText);
    if (!b) return { text: `ไม่พบคิว / Booking not found #${id}` };
    if (!COMING.includes(b.status)) return { text: `#${id} ตอนนี้ / now: ${STATUS[b.status]}\nย้ายไม่ได้ / Can't move it` };
    if (!date || start === null) return { text: 'อ่านวันหรือเวลาไม่ได้ เช่น / I can\'t read the day or time. Example:\nย้าย 12 26/12 15:00' };
    const person = staffName ? findStaff(staffName) : null;
    if (staffName && !person) return { text: `ไม่รู้จัก "${staffName}" / I don't know "${staffName}"` };
    // Someone who asked for a person that has left the shop gets anyone
    if (!['any', 'female'].includes(b.who) && !SHOP.staff.some(s => s.id === b.who)) b.who = 'any';
    const choice = readChoice(SHOP, b);
    if (!choice) return { text: `#${id} บริการนี้ไม่มีในร้านแล้ว / This service is no longer in the settings` };
    choice.min = b.min;                                            // the length that was booked, even if the settings changed

    const busy = takenBy(readLive(now).filter(x => x.id !== id), now, date);
    const attempt = who => fit(SHOP, busy, Object.assign({}, choice, { who: who }), date, start, now, true);
    // The same person if possible. Someone else only when the customer didn't ask for that person.
    const place = person ? attempt(person.id) : attempt(b.staff[0]) || (SHOP.staff.some(s => s.id === b.who) ? null : attempt(b.who));
    if (!place) return { text: `#${id} ย้ายไป ${dayText(date, 'th')} ${hhmm(start)} ไม่ได้ ไม่ว่างหรือร้านปิด\nNot free, or closed, at that time` };

    Object.assign(b, place, { date: date, start: start, status: 'ok', reminded: false });
    if (person) b.who = person.id;
    getSheet().getRange(b.row, 1, 1, HEADERS.length).setValues([toRow(b)]);
    return { booking: b };
  });
  if (!result) return { text: BUSY_TEXT };
  if (result.booking) {
    forgetTaken();
    tellCustomer(result.booking, 'move');
  }
  return result;
}

// After a flood of fake bookings: "ปฏิเสธทั้งหมด 14". The number must match, so it can't happen by accident.
// Each customer gets one LINE message, however many of their bookings were declined, and at most BULK_TELL go out:
// one stranger with 90 fakes must not use up the month's messages here.
const BULK_TELL = 10;
function declineAll(count) {
  const result = withLock(() => {
    const waiting = readLive(bangkokNow()).filter(b => b.status === 'new');
    if (waiting.length !== count) return { text: waiting.length ? `มี ${waiting.length} คิวรอยืนยัน ถ้าจะปฏิเสธทั้งหมด พิมพ์\n${waiting.length} are waiting. To decline them all, type:\nปฏิเสธทั้งหมด ${waiting.length}\n\n⚠️ อาจมีคิวจริงปนอยู่ พิมพ์ "รอ" ดูให้ครบทุกหน้า แล้วกดยืนยันคิวจริงก่อน\nReal bookings may be in there. Type "waiting", look at every page and confirm the real ones first.` : 'ไม่มีคิวรอยืนยัน / Nothing is waiting ✓' };
    waiting.forEach(b => setStatus(b, 'declined'));
    const guard = readGuard();
    delete guard.told.waiting;                                     // if they come back, the owner should hear it again
    saveGuard(guard);
    return { list: waiting, paused: guard.bookings >= SHOP.limits.bookingsDay };
  });
  if (!result) return BUSY_TEXT;
  if (result.list) {
    forgetTaken();
    const people = [...new Set(result.list.map(b => b.line).filter(Boolean))];
    people.slice(0, BULK_TELL).forEach(line => {
      const mine = result.list.filter(b => b.line === line);
      tellCustomer(mine[0], 'decline', mine.length > 1 ? `\n(+${mine.length - 1})` : '');
    });
    return `ปฏิเสธแล้ว ${count} คิว / Declined ${count} ✓` +
      (people.length > BULK_TELL ? `\nลูกค้า ${people.length - BULK_TELL} คนไม่ได้รับข้อความ LINE แต่หน้าคิวของเขาบอกแล้ว / ${people.length - BULK_TELL} customers got no LINE message, but their booking page shows it` : '') +
      (result.paused ? '\n\nวันนี้ยังหยุดรับจองออนไลน์อยู่ พิมพ์ "เปิดจอง" เพื่อเปิดอีกครั้ง\nOnline booking is still paused today. Type "open booking" to open it again.' : '');
  }
  return result.text;
}


// ========== Days off and blocked times ==========
function getOffSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(OFF_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(OFF_SHEET);
    // Plain text, so Sheets doesn't turn 5/12 into the 12th of May
    sheet.getRange(1, 1, sheet.getMaxRows(), OFF_HEADERS.length).setNumberFormat('@');
    sheet.appendRow(OFF_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, OFF_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

// 'วันนี้', 'today', '25/12', '25/12/2026', '25/12/69', '2026-12-25' → '2026-12-25', or null.
// Without a year it is the next such day (a date up to a month back stays in the past, so an old line isn't read as next year).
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

function findStaff(name) {
  const plain = s => String(s).trim().toLowerCase().replace(/^พี่/, '');
  return SHOP.staff.find(s => [s.id, s.th, s.en].some(n => plain(n) === plain(name))) || null;
}

// "ร้าน" → the whole shop, a staff name, or a room. null = unknown.
function readWho(name) {
  const t = String(name || '').trim().toLowerCase();
  if (['', '*', 'ร้าน', 'ทั้งร้าน', 'shop', 'all'].includes(t)) return { staff: ['*'], places: [] };
  const s = findStaff(t);
  if (s) return { staff: [s.id], places: [] };
  const p = SHOP.places.find(x => [x.id, x.th, x.en].some(n => n.toLowerCase() === t));
  return p ? { staff: [], places: [p.id] } : null;
}

function whoText(off) {
  return off.staff.includes('*') ? 'ทั้งร้าน / shop' : off.staff.map(id => nameOf(SHOP.staff, id, 'th')).concat(off.places.map(id => nameOf(SHOP.places, id, 'th'))).join(', ');
}

// One line of the sheet → { from, to, start, end, staff, places } or { error }.
function readOffRow(cells, now) {
  const [dateCell, untilCell, who, fromCell, toCell] = cells;
  const from = readDate(dateCell, now), to = untilCell ? readDate(untilCell, now) : from, target = readWho(who);
  if (!from) return { error: 'อ่านวันที่ไม่ได้ ใช้แบบ 25/12 / can\'t read the date' };
  if (!to || to < from) return { error: 'วันสิ้นสุดไม่ถูก / check the "until" date' };
  if (!target) return { error: `ไม่รู้จัก "${who}" / unknown name` };
  const start = fromCell ? toMin(fromCell) : 0, end = toCell ? toMin(toCell) : 1440;
  if (start === null || end === null || start >= end) return { error: 'อ่านเวลาไม่ได้ ใช้แบบ 13:00 / can\'t read the time' };
  return Object.assign(target, { from: from, to: to, start: start, end: end });
}

function offText(o) {
  return `${whoText(o)} · ${dayText(o.from, 'th')}${o.to !== o.from ? ' – ' + dayText(o.to, 'th') : ''}` +
    (o.start === 0 && o.end === 1440 ? '' : ` ${hhmm(o.start)}–${hhmm(o.end)}`);
}

// Reads every line that isn't over yet. bad = lines we can't read: someone thinks they are off and they are not.
function readDaysOff(now) {
  const sheet = getOffSheet(), last = sheet.getLastRow(), list = [], bad = [];
  if (last < 2) return { list: list, bad: bad };
  const range = sheet.getRange(2, 1, last - 1, OFF_HEADERS.length);
  const zone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const shown = range.getDisplayValues();
  range.getValues().forEach((r, i) => {
    // A cell whose format was changed can still hold a real date or time
    const cells = r.slice(0, 5).map((v, c) => !(v instanceof Date) ? String(v).replace(/^'/, '').trim()
      : c < 2 ? Utilities.formatDate(v, zone, 'yyyy-MM-dd') : clockText(shown[i][c]));
    if (cells.every(c => c === '')) return;
    const off = readOffRow(cells, now);
    if (off.error) bad.push({ row: i + 2, error: off.error });
    else if (off.to >= now.date) list.push(Object.assign(off, { row: i + 2, id: String(r[7] || '') }));
  });
  return { list: list, bad: bad };
}

// '1:00:00 PM' or '13:00:00' → '13:00'
function clockText(text) {
  const m = String(text).match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return String(text);
  const h = m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1];
  return `${h}:${m[2]}`;
}

// Days off as taken times, one per day, for the days people can book (or up to "until", if that is later).
function offTimes(list, now, until) {
  const far = addDays(now.date, SHOP.daysAhead), last = until > far ? until : far, out = [];
  list.forEach(o => {
    for (let d = o.from < now.date ? now.date : o.from; d <= o.to && d <= last; d = addDays(d, 1)) {
      out.push({ date: d, start: o.start, end: o.end, staff: o.staff, places: o.places });
    }
  });
  return out;
}

// Google runs this by itself when someone edits the sheet by hand. It answers next to the line: ✓ and what it understood, or ❌.
function onEdit(e) {
  const sheet = e.range.getSheet(), name = sheet.getName();
  if (name === SHEET_NAME) return forgetTaken();
  if (name !== OFF_SHEET || e.range.getColumn() > 6) return;
  const now = bangkokNow(), read = readDaysOff(now);
  for (let row = Math.max(2, e.range.getRow()); row < e.range.getRow() + e.range.getNumRows(); row++) {
    const good = read.list.find(o => o.row === row), bad = read.bad.find(o => o.row === row);
    sheet.getRange(row, 7).setValue(bad ? '❌ ' + bad.error : good ? '✓ ' + offText(good) : '');
  }
  forgetTaken();
}

// "หยุด ฝน 25/12", "หยุด ฝน 25/12 - 27/12", "กัน ต้น วันนี้ 14:00-15:00", "กัน ต้น 14:00-15:00" (= today), "ปิด 31/12".
// Returns null when it isn't such a command.
const OFF_WORDS = ['หยุด', 'กัน', 'ปิด', 'ปิดร้าน', 'off', 'block', 'close'];
function readOffCommand(text) {
  const parts = text.replace(/\s*(?:[-–]|ถึง)\s*/g, '-').split(/\s+/), word = parts.shift().toLowerCase(), now = bangkokNow();
  if (!OFF_WORDS.includes(word) || !parts.length) return null;
  const isDate = t => t !== undefined && t.split('-').some(x => readDate(x, now)) || Boolean(readDate(t, now));
  let from = '', to = '';
  const time = parts[parts.length - 1].match(/^(\d{1,2}[:.]\d{2})-(\d{1,2}[:.]\d{2})$/);
  // 10.10-12.10 can be two dates or two times: times after กัน, or when the date is already there
  if (time && (time[0].includes(':') || ['กัน', 'block'].includes(word) || isDate(parts[parts.length - 2]))) {
    [from, to] = [time[1], time[2]];
    parts.pop();
    if (!isDate(parts[parts.length - 1])) parts.push('วันนี้');
  }
  const day = parts.pop(), range = day.match(/^(.+?)-(\d{1,2}[/.]\S+)$/);
  return { shopWide: ['ปิด', 'ปิดร้าน', 'close'].includes(word), cells: [range ? range[1] : day, range ? range[2] : '', parts.join(' '), from, to] };
}

function addDayOff(replyToken, cmd) {
  const now = bangkokNow();
  // A missing name must not close the whole shop by accident
  if (!cmd.cells[2] && !cmd.shopWide) return reply(replyToken, 'ใครหยุด? เช่น / Who is off? Example:\nหยุด ' + SHOP.staff[0].th + ' 25/12\nปิดทั้งร้าน / whole shop: ปิด 25/12');
  const off = readOffRow(cmd.cells, now);
  if (off.error) return reply(replyToken, '❌ ' + off.error + '\nเช่น / Example: หยุด ' + SHOP.staff[0].th + ' 25/12 13:00-15:00');
  if (off.to < now.date) return reply(replyToken, '❌ วันนั้นผ่านไปแล้ว / That day has passed');
  off.id = Utilities.getUuid().slice(0, 8);
  const hit = withLock(() => {
    // Written out in full (2026-12-25), so nobody has to guess the year later
    const sheet = getOffSheet();
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, OFF_HEADERS.length).setNumberFormat('@').setValues([[off.from, off.to === off.from ? '' : off.to, whoText(off).split(' / ')[0], cmd.cells[3], cmd.cells[4], 'LINE', '✓ ' + offText(off), off.id]]);
    return readLive(now).filter(b => COMING.includes(b.status) && b.date >= off.from && b.date <= off.to &&
      overlaps({ start: off.start, end: off.end }, b.start, b.start + b.min) &&
      (off.staff.includes('*') || b.staff.some(s => off.staff.includes(s)) || b.places.some(p => off.places.includes(p))));
  });
  if (!hit) return reply(replyToken, BUSY_TEXT);
  forgetTaken();
  const note = hit.length ? `\n\n⚠️ มีคิวอยู่แล้วในช่วงนี้ ย้ายหรือยกเลิกเอง\nThese bookings are in that time. Move or cancel them:\n` +
    hit.slice(0, 10).map(b => `#${b.id} ${dayText(b.date, 'th')} ${hhmm(b.start)} ${b.name} ${phoneText(b.phone)}`).join('\n') : '';
  const card = offCard([off]);
  if (!lineApi('reply', { replyToken: replyToken, messages: [{ type: 'text', text: '✓ บันทึกแล้ว / Saved: ' + offText(off) + note }, card] })) {
    reply(replyToken, '✓ บันทึกแล้ว / Saved: ' + offText(off) + note);
  }
}

function offCard(list) {
  const body = [];
  list.slice(0, 12).forEach((o, i) => {
    if (i) body.push({ type: 'separator' });
    body.push({ type: 'box', layout: 'horizontal', spacing: '12px', alignItems: 'center', contents: [flexText(offText(o), { flex: 1 })].concat(o.id ? [
      { type: 'box', layout: 'vertical', width: '80px', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px', borderWidth: '1px', borderColor: '#D0D0D0',
        action: { type: 'postback', label: 'เอาออก / Remove', data: 'offdel:' + o.id, displayText: '✓ เอาวันหยุดออก' }, contents: [flexText('เอาออก', { size: 'sm', color: '#555555', wrap: false })] }] : []) });
  });
  if (!body.length) body.push(flexText('ไม่มีวันหยุดพิเศษ / No extra days off', { weight: 'bold' }));
  return { type: 'flex', altText: 'วันหยุด / Days off', contents: { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: SHOP.theme.ink, paddingAll: '16px', contents: [flexText('วันหยุดและเวลาที่กันไว้ / Days off', { weight: 'bold', color: '#FFFFFF' })] },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body } } };
}

function removeDayOff(replyToken, id) {
  const gone = withLock(() => {
    const off = readDaysOff(bangkokNow()).list.find(o => o.id === id);
    if (off) getOffSheet().deleteRow(off.row);
    return { off: off };
  });
  if (!gone) return reply(replyToken, BUSY_TEXT);
  forgetTaken();
  reply(replyToken, gone.off ? `✓ เปิดให้จองแล้ว / Open again: ${offText(gone.off)}` : 'เอาออกไปแล้ว / Already removed');
}

function replyDaysOff(replyToken) {
  const read = readDaysOff(bangkokNow());
  const messages = read.bad.length ? [{ type: 'text', text: badOffText(read.bad) }] : [];
  messages.push(offCard(read.list.sort((a, b) => (a.from < b.from ? -1 : 1))));
  if (!lineApi('reply', { replyToken: replyToken, messages: messages })) reply(replyToken, read.list.map(offText).join('\n') || 'ไม่มีวันหยุดพิเศษ / No extra days off');
}

function badOffText(bad) {
  return `⚠️ อ่านวันหยุดในชีต ${OFF_SHEET} ไม่ได้ ลูกค้ายังจองวันนั้นได้อยู่\nThese lines in the ${OFF_SHEET} sheet can't be read, so those days are still open:\n` +
    bad.slice(0, 5).map(b => `แถว / row ${b.row}: ${b.error}`).join('\n');
}


// ========== LINE: the shop and the customers ==========
function handleLineEvent(ev) {
  // LINE may send the same event twice. Adding a day off twice would be wrong, so each event works once.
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

  // A customer connects a booking to their LINE: the page opens the chat with this text ready ("จอง 12 <key>")
  const link = text.match(/^(?:จอง|booking)\s*#?(\d+)\s+([a-f0-9]{32})$/i);
  if (link) return linkCustomer(ev.replyToken, userId, Number(link[1]), link[2].toLowerCase());

  if (!getAdmins().includes(userId)) return;                         // other customer messages: the shop answers in its normal LINE chat

  const all = lower.match(/^(?:ปฏิเสธทั้งหมด|decline all)(?: (\d+))?$/);
  if (all) return reply(ev.replyToken, declineAll(Number(all[1] || -1)));

  const cmd = lower.match(/^(\S+)\s*#?(\d+)$/);
  if (cmd && own(TYPED, cmd[1])) return runAction(ev.replyToken, TYPED[cmd[1]], Number(cmd[2]));

  const move = text.match(/^(?:ย้าย|move)\s*#?(\d+)\s+(\S+)\s+(\d{1,2}[:.]\d{2})(?:\s+(.+))?$/i);
  if (move) return answerWithCard(ev.replyToken, moveBooking(Number(move[1]), move[2], move[3], move[4]));

  const queue = lower.match(/^(?:คิว|queue)\s*(\S*)$/);
  if (queue) {
    const now = bangkokNow(), date = queue[1] ? readDate(queue[1], now) : now.date;
    return date ? replyList(ev.replyToken, date) : reply(ev.replyToken, helpText());
  }
  const waiting = lower.match(/^(?:รอยืนยัน|รอ|waiting)(?: ?(\d{1,3}))?$/);
  if (waiting) return replyList(ev.replyToken, 'waiting.' + (waiting[1] || 1));
  if (['เปิดจอง', 'เปิดรับจอง', 'open booking'].includes(lower)) return reply(ev.replyToken, reopenBooking());
  if (['วันหยุด', 'days off'].includes(lower)) return replyDaysOff(ev.replyToken);
  if (['สรุป', 'summary'].includes(lower)) return reply(ev.replyToken, buildSummary());
  const off = readOffCommand(text);
  if (off) return addDayOff(ev.replyToken, off);
  return reply(ev.replyToken, helpText());
}

function handlePostback(ev, userId) {
  if (!getAdmins().includes(userId)) return;
  const data = String(ev.postback.data);
  const del = data.match(/^offdel:([a-f0-9]{8})$/);
  if (del) return removeDayOff(ev.replyToken, del[1]);
  const next = data.match(/^list:((?:waiting|\d{4}-\d{2}-\d{2})\.\d{1,3})$/);
  if (next) return replyList(ev.replyToken, next[1]);
  const m = data.match(/^([a-z]+):(\d+)(?::((?:waiting|\d{4}-\d{2}-\d{2})(?:\.\d{1,3})?))?$/);
  if (!m) return;
  if (m[1] === 'view') {
    const b = findBooking(Number(m[2]));
    return b ? replyCard(ev.replyToken, b) : reply(ev.replyToken, `ไม่พบคิว / Booking not found #${m[2]}`);
  }
  if (own(ACTIONS, m[1])) runAction(ev.replyToken, m[1], Number(m[2]), m[3]);
}

// list = the list the button was in: answer with that list again, refreshed.
function runAction(replyToken, action, id, list) {
  const result = applyAction(action, id);
  if (list) return replyList(replyToken, list, result.text);
  answerWithCard(replyToken, result);
}

function answerWithCard(replyToken, result) {
  return result.booking ? replyCard(replyToken, result.booking) : reply(replyToken, result.text);
}

function helpText() {
  const who = SHOP.staff[0].th;
  return 'คำสั่ง / Commands (หรือกดปุ่มในการ์ด / or tap the buttons)\n' +
    'คิว / queue = คิววันนี้ / today\n' +
    'คิว พรุ่งนี้, คิว 25/12 = วันอื่น / other days\n' +
    'รอ / waiting = คิวที่รอยืนยัน / to confirm\n' +
    'เปิดจอง / open booking = เปิดรับจองอีกครั้งหลังระบบหยุด / after a pause\n' +
    `ย้าย 12 26/12 15:00 = ย้ายคิว / move a booking\n` +
    `หยุด ${who} 25/12 = พนักงานหยุด / staff day off\n` +
    `กัน ${who} วันนี้ 14:00-15:00 = กันเวลา ลูกค้าเดินเข้าร้าน / block time for a walk-in\n` +
    'ปิด 31/12 = ปิดร้านทั้งวัน / close the shop\n' +
    'วันหยุด / days off = ดูและเอาออก / see and remove\n' +
    'สรุป / summary = สรุปวันนี้ / today so far';
}

function listFor(list) {
  const live = readLive(bangkokNow());
  const day = live.filter(b => list === 'waiting' ? b.status === 'new' : b.date === list && OPEN_STATUS.includes(b.status));
  return day.sort((a, b) => (a.date + hhmm(a.start) < b.date + hhmm(b.start) ? -1 : 1));
}

// which = the list and its page: 'waiting.2', '2026-12-25.1', or without a page
function replyList(replyToken, which, note) {
  const [list, page] = which.split('.');
  const now = bangkokNow(), bookings = listFor(list);
  const title = list === 'waiting' ? 'รอยืนยัน / Waiting' : `คิว ${dayText(list, 'th')} / ${dayText(list, 'en')}`;
  const messages = (note ? [{ type: 'text', text: note }] : []).concat(listCard(SHOP, title, bookings, now, list, Number(page)));
  if (lineApi('reply', { replyToken: replyToken, messages: messages })) return;
  reply(replyToken, [note, title].concat(listPage(bookings, Number(page)).rows.map(lineOf), bookings.length > LIST_MAX ? `(${bookings.length})` : '').filter(Boolean).join('\n'));
}

function lineOf(b) {
  return `${hhmm(b.start)} #${b.id} ${b.name} · ${staffText(SHOP, b, 'th')} · ${serviceText(SHOP, b, 'th')}${b.status === 'new' ? ' (รอยืนยัน / waiting)' : ''}`;
}

function replyCard(replyToken, b) {
  if (!lineApi('reply', { replyToken: replyToken, messages: [bookingCard(SHOP, b, bangkokNow())] })) reply(replyToken, bookingText(SHOP, b));
}

// The alert for a new booking, to every owner. If LINE refuses the card they get plain text with the command to type.
// If nobody gets either (the month's messages are used up), an email goes out, without the customer's name and phone.
function pushCard(b) {
  const answer = `ตอบใน LINE / Reply in LINE: "ยืนยัน ${b.id}" หรือ / or "ปฏิเสธ ${b.id}"`;
  const got = getAdmins().filter(to => push(to, bookingCard(SHOP, b, bangkokNow())) || push(to, { type: 'text', text: `${bookingText(SHOP, b)}\n\n${answer}` }));
  if (!got.length) emailOwner(`คิวใหม่ / New booking #${b.id}\n${serviceText(SHOP, b, 'th')}\n${whenText(b, 'th')} · ${staffText(SHOP, b, 'th')}\n\n${answer}`);
}


// ---------- Customers who connected their LINE ----------
function linkCustomer(replyToken, userId, id, key) {
  const cache = CacheService.getScriptCache(), triesKey = 'link-' + userId, tries = Number(cache.get(triesKey) || 0);
  if (tries >= 5) return;
  const result = withLock(() => {
    const b = findByKey({ id: id, key: key });
    if (b && b.line !== userId) getSheet().getRange(b.row, COL.line).setValue(userId);
    return { booking: b };
  });
  if (!result) return reply(replyToken, BUSY_TEXT);
  if (!result.booking) {
    cache.put(triesKey, String(tries + 1), 3600);
    return reply(replyToken, NOT_FOUND);
  }
  reply(replyToken, customerText(SHOP, result.booking, 'link'));
}

// One LINE message (it counts toward the month). Only customers who connected their LINE get it. Never throws.
function tellCustomer(b, what, extra) {
  if (!b.line) return false;
  try {
    return lineApi('push', { to: b.line, messages: [{ type: 'text', text: customerText(SHOP, b, what) + (extra || '') }] });
  } catch (err) {
    console.error(`Message to the customer of #${b.id} failed`, err);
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
  [remindCustomers, () => tellOwners(buildSummary(true), { mail: () => buildSummary() }), expireRegisterCode, forgetOldCustomers].forEach(runJob);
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
    const due = readLive(now).filter(b => b.date === tomorrow && b.status === 'ok' && b.line && !b.reminded);
    due.forEach(b => getSheet().getRange(b.row, COL.reminded).setValue('yes'));
    return due;
  });
  (list || []).forEach(b => tellCustomer(b, 'remind'));
}

function buildSummary(evening) {
  const now = bangkokNow(), live = readLive(now), today = live.filter(b => b.date === now.date), count = s => today.filter(b => b.status === s).length;
  const earned = today.filter(b => b.status === 'done').reduce((sum, b) => sum + b.price, 0);
  const waiting = live.filter(b => b.status === 'new').length, unclear = live.filter(b => b.status === 'unclear'), bad = readDaysOff(now).bad;
  let text = `📊 ${SHOP.name.th} ${dayText(now.date, 'th')}\n` +
    `เสร็จแล้ว / Done: ${count('done')} (${baht(earned)} บาท ตามราคาในเว็บ / at the website price)\n` +
    `ยังไม่เสร็จ / Still open: ${count('ok') + count('here')} · ไม่มา / No-show: ${count('noshow')}`;
  if (waiting) text += `\n⚠️ รอยืนยัน / Waiting for you: ${waiting} (พิมพ์ / type "รอ")`;
  if (unclear.length) text += `\n⚠️ อ่านสถานะในชีตไม่ได้ เลือกจากรายการ / Can't read the status in the Sheet, pick from the list: ${unclear.slice(0, 10).map(b => '#' + b.id).join(', ')}`;
  if (bad.length) text += '\n' + badOffText(bad);
  if (evening) {
    const tomorrow = addDays(now.date, 1), list = live.filter(b => b.date === tomorrow && COMING.includes(b.status)).sort((a, b) => a.start - b.start);
    text += `\n\nพรุ่งนี้ / Tomorrow ${dayText(tomorrow, 'th')}: ${list.length}` + list.slice(0, 30).map(b => '\n' + lineOf(b)).join('') +
      (list.length > 30 ? `\n+${list.length - 30}` : '');
  }
  return text + quotaLine();
}

// Remove name, phone, note, key and LINE id once the visit is keepDays ago. The rest stays for the shop's history.
function forgetOldCustomers() {
  if (!(SHOP.keepDays > 0)) return;
  const cutoff = addDays(bangkokNow().date, -SHOP.keepDays);
  withLock(() => {
    const sheet = getSheet(), last = sheet.getLastRow();
    if (last < 2) return;
    const cols = [COL.name, COL.phone, COL.note, COL.key, COL.line];
    const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
    const old = r => r && /^\d{4}-/.test(cellText(r[COL.start - 1])) && cellText(r[COL.start - 1]).slice(0, 10) < cutoff && cols.some(c => r[c - 1] !== '');
    for (let i = 0; i < rows.length; i++) {
      if (!old(rows[i])) continue;
      let end = i;
      while (old(rows[end + 1])) end++;
      cols.forEach(c => sheet.getRange(i + 2, c, end - i + 1, 1).clearContent());    // whole blocks at once: quicker
      i = end;
    }
  });
}

// Run this from the editor after setup. It checks the settings and LINE without making a booking.
function testSetup() {
  const problems = checkShop(SHOP);
  if (!getAdmins().length) problems.push('No owner is registered yet. Send "register <code>" to the LINE OA first.');
  if (!props.getProperty('WEBHOOK_KEY')) problems.push('Run setupCodes first.');
  if (!ScriptApp.getProjectTriggers().length) problems.push('Run setupTimers.');
  if (!props.getProperty('TURNSTILE_SECRET')) problems.push('TURNSTILE_SECRET is missing: a program could fill the calendar with fake bookings. See SETUP.md, step 11.');
  if (!Session.getEffectiveUser().getEmail()) problems.push('Google does not give this account\'s email, so there is no backup when LINE messages run out.');
  getSheet(); getOffSheet();
  if (getAdmins().length && !pushToAdmins('ทดสอบ ✓ ระบบจองเชื่อมกับ LINE แล้ว\nTest ✓ The booking system is connected to LINE')) problems.push('LINE refused the message. Check LINE_TOKEN.');
  console.log(problems.length ? 'Fix these:\n- ' + problems.join('\n- ') : 'All good ✓');
}
