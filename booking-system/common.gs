/**
 * Parts that work the same in the order system (order-system/Code.gs): fake-booking limits, owner registration,
 * the LINE quota warning, the lock and the small helpers. If you fix something here, check it there too.
 *
 * Script properties: LINE_TOKEN (from LINE Developers). setupCodes makes WEBHOOK_KEY and REGISTER_CODE.
 * Optional: TURNSTILE_SECRET turns on the "are you a person" check. The script itself saves ADMIN_IDS, LAST_ID, GUARD,
 * REGISTER_STATE and QUOTA_TOLD.
 */

const LINE_API = 'https://api.line.me/v2/bot';
const BUSY_TEXT = 'ระบบไม่ว่าง ลองอีกครั้ง / Busy, please try again';

// ========== Fake-booking protection ==========
// The script URL is public, so a stranger can send bookings in a loop. SHOP.limits stops that from using up the shop's
// LINE messages for the month (over alerts...: bookings are still saved, one warning an hour instead of a card each)
// and from filling the whole calendar (over bookings...: the page says "please contact the shop").
const WARN_MAX_DAY = 10;
const TURNSTILE_FAIL_MAX = 100;   // failed "are you a person" checks in 10 minutes before the page says "contact the shop"
const FULL_TEXT = 'ตอนนี้จองออนไลน์ไม่ได้ชั่วคราว กรุณาติดต่อร้าน / Online booking is paused right now, please contact the shop';
const FULL_ALERT = '⚠️ มีคนจองเข้ามาเยอะผิดปกติมาก ระบบหยุดรับจองออนไลน์ชั่วคราว อาจเป็นคิวปลอม พิมพ์ "รอ" เพื่อดู หรือ "ปฏิเสธทั้งหมด"\n' +
  'Far too many bookings came in, so online booking is paused for now. They may be fake. Type "waiting" to see them, or "decline all".';

function warnText(count) {
  return `⚠️ คิวเข้าเยอะผิดปกติ มี ${count} การแจ้งเตือนที่ไม่ได้ส่งแยก\n` +
    'คิวบันทึกครบทุกรายการ พิมพ์ "รอ" เพื่อดูและยืนยัน\n' +
    `Unusually many bookings: ${count} alert(s) were not sent one by one.\n` +
    'Every booking is saved. Type "waiting" to see and confirm them.';
}

// The counters live in one Script property, not the cache: the cache can drop a value at any time and forgets
// after 6 hours, so a day count there could quietly start again from 0.
// Only use readGuard ... saveGuard inside withLock, so two bookings can't both write the same count.
// slot = which 10 minutes we are in. muted = alerts held back that no warning has mentioned yet.
function readGuard() {
  let g = {};
  try { g = JSON.parse(props.getProperty('GUARD')) || {}; } catch (err) { /* broken value: start again */ }
  const day = bangkokNow().date, slot = Math.floor(Date.now() / 600000);
  if (g.day !== day) {
    g = { day: day, bookings: 0, alerts: 0, warns: 0, fullTold: false, muted: g.muted || 0, warnAt: g.warnAt || 0 };
  }
  if (g.slot !== slot) Object.assign(g, { slot: slot, slotBookings: 0, slotAlerts: 0 });
  return g;
}

function saveGuard(g) {
  props.setProperty('GUARD', JSON.stringify(g));
}

// May this alert be sent? Counts it either way.
function takeAlert(g) {
  if (g.slotAlerts >= SHOP.limits.alerts10min || g.alerts >= SHOP.limits.alertsDay) {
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

// Over the booking limit? Returns null, or { full: true, tell } (tell = the first time today, so the owner hears it once).
// The cache note lets the next requests be refused without the lock.
function bookingsFull(g) {
  const dayFull = g.bookings >= SHOP.limits.bookingsDay;
  if (!dayFull && g.slotBookings < SHOP.limits.bookings10min) return null;
  const left = dayFull ? (1440 - bangkokNow().min) * 60 : Math.ceil(((g.slot + 1) * 600000 - Date.now()) / 1000);
  CacheService.getScriptCache().put('bookings-full', '1', Math.max(1, Math.min(left, 21600)));
  const tell = !g.fullTold;
  if (tell) {
    g.fullTold = true;
    saveGuard(g);
  }
  return { full: true, tell: tell };
}

// A warning must never break the booking or the timer it came from.
function tellOwners(text, list) {
  try {
    return pushTo(list || getAdmins(), text);
  } catch (err) {
    console.error('Warning to owners failed', err);
    return 0;
  }
}

// Cloudflare Turnstile (free): checks that a person, not a program, sent the booking. Off until the TURNSTILE_SECRET
// Script property is set. Set the site key in the booking page FIRST, or every booking is refused.
// If Cloudflare is down or the secret is wrong, bookings go through: a shop must not lose customers because of our setup.
// The alert limits above still protect it.
function checkTurnstile(token) {
  const failed = { ok: false, error: 'ตรวจสอบไม่ผ่าน กดส่งอีกครั้ง / Check failed, please press Send again' };
  const secret = turnstileSecret();
  if (!secret) return { ok: true };
  if (typeof token !== 'string' || !token || token.length > 2048) return failed;

  // Every check is one web call, and Google allows 20,000 a day. LINE alerts use the same allowance,
  // so junk tokens must not eat it up.
  const cache = CacheService.getScriptCache();
  const failKey = 'turnstile-fail-' + Math.floor(Date.now() / 600000);
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= TURNSTILE_FAIL_MAX) return { ok: false, error: FULL_TEXT };

  let answer;
  try {
    const res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ secret: secret, response: token }),
    });
    answer = JSON.parse(res.getContentText());
  } catch (err) {
    console.error('Turnstile did not answer, booking let through', err);
    return { ok: true };
  }
  if (answer && answer.success === true) return { ok: true };

  const codes = (answer && answer['error-codes']) || [];
  if (!codes.length || codes.some(c => ['missing-input-secret', 'invalid-input-secret', 'internal-error'].includes(c))) {
    console.error('Turnstile is not working, booking let through. Check TURNSTILE_SECRET.', codes);
    return { ok: true };
  }
  cache.put(failKey, String(fails + 1), 600);
  return failed;
}

// Remembered for 5 minutes, so junk bookings don't use up Google's daily Script property reads.
function turnstileSecret() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('turnstile-secret');
  if (hit) return hit === '-' ? '' : hit;
  const secret = props.getProperty('TURNSTILE_SECRET') || '';
  cache.put('turnstile-secret', secret || '-', 300);
  return secret;
}

// Hourly: tell the owner about alerts that were held back after the last warning.
function reportHeldBack() {
  if (!readGuard().muted) return;                   // a quick look without the lock: usually there is nothing to do
  const count = withLock(() => {
    const guard = readGuard(), n = takeWarning(guard);
    if (n) saveGuard(guard);
    return n;
  });
  if (count) tellOwners(warnText(count));
}


// ========== Owner registration ==========
// The code works ONCE. Owners see customers' names and phone numbers, so this door has to stay shut.
const REGISTER_TRIES = 20;        // wrong owner codes from everyone together, then the code is deleted
const REGISTER_HOURS = 23;        // an unused owner code is deleted by the daily timer once it is this old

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

  return reply(ev.replyToken, 'ลงทะเบียนแล้ว ✓ / Registered ✓\nคิวใหม่จะแจ้งมาที่นี่ / New bookings will arrive here\n\n' + helpText());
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

// Runs with the daily timer. A code nobody used is a door left open. Script properties don't say when a value was
// set, so the first run after that writes down the time and the next one deletes the code.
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


// ========== LINE messages left this month ==========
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
  const month = bangkokNow().date.slice(0, 7);
  const [toldMonth, toldLevel] = String(props.getProperty('QUOTA_TOLD') || '').split(':');
  if (toldMonth === month && Number(toldLevel) >= level) return;
  const sent = tellOwners(`⚠️ ใช้ข้อความ LINE เดือนนี้ไปแล้ว ${q.used}/${q.limit} ถ้าหมด จะไม่มีแจ้งเตือนคิวใหม่จนถึงเดือนหน้า\n` +
    `${q.used} of ${q.limit} LINE messages used this month. When they run out, new bookings arrive without an alert until next month.`);
  if (sent > 0) props.setProperty('QUOTA_TOLD', month + ':' + level);
}


// ========== Helpers ==========
// Today's date and minutes since midnight, in Bangkok time (the server's own clock zone doesn't matter).
function bangkokNow() {
  const now = new Date();
  const [h, m] = Utilities.formatDate(now, TZ, 'HH:mm').split(':').map(Number);
  const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  return { date: today, min: h * 60 + m };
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
  return String(text || '').replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\s]+/g, ' ').trim();
}

// Google Sheets quietly turns text that looks like a date into a real date. Turn it back so the board can read it.
function cellText(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm') : String(v || '');
}

function sha256(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(b => (b & 255).toString(16).padStart(2, '0')).join('');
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

// Reply = answering a message. Doesn't use the push quota. From 1 Feb 2027 LINE allows 25,000 free replies a month
// per account, and the account must be registered through a LINE partner to keep using replies (see SETUP.md).
function reply(replyToken, messages) {
  const list = typeof messages === 'string' ? [{ type: 'text', text: messages }] : messages;
  lineApi('reply', { replyToken: replyToken, messages: list });
}

// Returns true when LINE accepted the message.
function lineApi(kind, payload) {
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

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
