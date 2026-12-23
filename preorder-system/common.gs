/**
 * Parts that work the same in the booking system (booking-system/common.gs) and the café's order system (order-system/Code.gs):
 * fake-order limits, owner registration, the LINE quota warning, the lock and the small helpers. If you fix something here, check it there too.
 *
 * Script properties: LINE_TOKEN (from LINE Developers). setupCodes makes WEBHOOK_KEY and REGISTER_CODE.
 * TURNSTILE_SECRET turns on the "are you a person" check (needed for a real shop). The script itself saves ADMIN_IDS, LAST_ID, GUARD,
 * REGISTER_STATE, QUOTA_TOLD, CLOSED_DATES and BLOCKS.
 */

const LINE_API = 'https://api.line.me/v2/bot';
const BUSY_TEXT = 'ระบบไม่ว่าง ลองอีกครั้ง / Busy, please try again';

// ========== Fake-order protection ==========
// The script URL is public, so a stranger can send orders in a loop. SHOP.limits stops that from using up the shop's
// LINE messages for the month (over alerts...: orders are still saved, one warning an hour instead of a card each)
// and from filling the whole calendar (over orders...: the page says "please contact the shop").
const WARN_MAX_DAY = 10;
const MAIL_MAX_DAY = 8;           // emails a day when LINE doesn't deliver
const MAIL_GAP = 1800000;         // and at least 30 minutes between two of them
// Failed "are you a person" checks before the page says "contact the shop". Each one is a web call, and Google allows 20,000
// a day for everything together. High enough that a stranger with junk tokens can't easily close the shop.
const CHECK_FAILS_10MIN = 1000;
const CHECK_FAILS_DAY = 8000;
const FULL_TEXT = 'ตอนนี้สั่งออนไลน์ไม่ได้ชั่วคราว กรุณาติดต่อร้าน / Online ordering is paused right now, please contact the shop';

// Why online ordering paused, one text per reason. Each is sent once a day (again after the owner cleans up or types "เปิดรับออเดอร์").
const PAUSE_ALERT = {
  slot: () => '⚠️ มีออเดอร์เข้ามาเยอะผิดปกติ ระบบหยุดรับออเดอร์ออนไลน์ไม่กี่นาที แล้วเปิดเอง พิมพ์ "รอ" เพื่อดู\n' +
    'Unusually many orders, so online ordering is paused for a few minutes. Type "waiting" to see them.',
  day: () => '⚠️ วันนี้มีออเดอร์เยอะผิดปกติมาก ระบบหยุดรับออเดอร์ออนไลน์ถึงเที่ยงคืน อาจเป็นออเดอร์ปลอม พิมพ์ "รอ" เพื่อดู แล้วพิมพ์ "เปิดรับออเดอร์" ถ้าจะเปิดอีกครั้ง\n' +
    'Far too many orders today, so online ordering is paused until midnight. They may be fake. Type "waiting" to see them, then "reopen" to open again.',
  waiting: () => `⚠️ มี ${SHOP.limits.waiting} ออเดอร์รอยืนยัน ระบบหยุดรับออเดอร์ออนไลน์จนกว่าร้านจะตอบ พิมพ์ "รอ" เพื่อดูและยืนยัน ถ้าเป็นออเดอร์ปลอม พิมพ์ "ปฏิเสธทั้งหมด"\n` +
    `${SHOP.limits.waiting} orders are waiting for you, so online ordering is paused until you answer some. Type "waiting" to see them. If they are fake: "decline all".`,
  check: () => '⚠️ มีโปรแกรมส่งคำขอปลอมเข้ามามาก ลูกค้าอาจสั่งออนไลน์ไม่ได้ชั่วคราว พิมพ์ "เปิดรับออเดอร์" เพื่อลองเปิดอีกครั้ง\n' +
    'A program is sending a lot of junk, so customers may not be able to order online for a while. Type "reopen" to try to open again.',
};

// Confirmed orders the customer cancelled while alerts were held back: the shop would still make them.
function lostText(ids) {
  const list = ids.slice(-30).map(id => '#' + id).join(' ') + (ids.length > 30 ? ` +${ids.length - 30}` : '');
  return `❌ ลูกค้ายกเลิกออเดอร์ที่ยืนยันแล้ว ไม่ต้องทำ / Confirmed orders the customer cancelled, don't make them: ${list}`;
}

function warnText(warn) {
  const count = warn.count;
  return `⚠️ ออเดอร์เข้าเยอะผิดปกติ มี ${count} การแจ้งเตือนที่ไม่ได้ส่งแยก\n` +
    'ออเดอร์บันทึกครบทุกรายการ พิมพ์ "รอ" เพื่อดูและยืนยัน\n' +
    `Unusually many orders: ${count} alert(s) were not sent one by one.\n` +
    'Every order is saved. Type "waiting" to see and confirm them.' + (warn.lost.length ? '\n\n' + lostText(warn.lost) : '');
}

// The counters live in one Script property, not the cache: the cache can drop a value at any time and forgets
// after 6 hours, so a day count there could quietly start again from 0.
// Only use readGuard ... saveGuard inside withLock, so two orders can't both write the same count.
// slot = which 10 minutes we are in. muted = alerts held back that no warning has mentioned yet.
// lost = confirmed orders cancelled among those.
// told = the pauses the owner has heard about today. unsent = messages LINE didn't deliver and no email has mentioned yet.
function readGuard() {
  let g = {};
  try { g = JSON.parse(props.getProperty('GUARD')) || {}; } catch (err) { /* broken value: start again */ }
  const day = bangkokNow().date, slot = Math.floor(Date.now() / 600000);
  if (g.day !== day || !g.told) {
    g = { day: day, orders: 0, alerts: 0, warns: 0, told: {}, mails: 0, muted: g.muted || 0, lost: g.lost, warnAt: g.warnAt || 0,
      unsent: g.unsent || 0, mailAt: g.mailAt || 0 };
  }
  if (!Array.isArray(g.lost)) g.lost = [];
  if (g.slot !== slot) Object.assign(g, { slot: slot, slotOrders: 0, slotAlerts: 0 });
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

// The held-back alerts to warn about now: { count, lost }. null = no warning (nothing held back, or warned less than an hour ago).
function takeWarning(g) {
  if (!g.muted || g.warns >= WARN_MAX_DAY || Date.now() - g.warnAt < 3600000) return null;
  const warn = { count: g.muted, lost: g.lost };
  Object.assign(g, { muted: 0, lost: [], warnAt: Date.now(), warns: g.warns + 1 });
  return warn;
}

// Over a limit? Returns null, or { full: true, tell } (tell = the text for the owner, '' if they already heard it).
// waiting = unanswered orders that hold a time now. The cache notes let the next requests be refused without the lock.
function ordersFull(g, waiting) {
  const why = g.orders >= SHOP.limits.ordersDay ? 'day' : waiting >= SHOP.limits.waiting ? 'waiting' : g.slotOrders >= SHOP.limits.orders10min ? 'slot' : '';
  if (!why) return null;
  const cache = CacheService.getScriptCache();
  if (why === 'waiting') cache.put('waiting-full', '1', 60);          // short: it ends as soon as the shop answers
  else {
    const left = why === 'day' ? (1440 - bangkokNow().min) * 60 : Math.ceil(((g.slot + 1) * 600000 - Date.now()) / 1000);
    cache.put('orders-full', '1', Math.max(1, Math.min(left, 21600)));
  }
  return { full: true, tell: pauseNews(g, why) };
}

// The text about this pause the first time, '' after that.
function pauseNews(g, why) {
  if (g.told[why]) return '';
  g.told[why] = true;
  saveGuard(g);
  return PAUSE_ALERT[why]();
}

// "เปิดรับออเดอร์": the owner has looked and wants online ordering back. The LINE alert limits stay, they protect the month's messages.
function reopenOrders() {
  const waiting = withLock(() => {
    const g = readGuard(), cache = CacheService.getScriptCache();
    saveGuard(Object.assign(g, { orders: 0, slotOrders: 0, told: {} }));
    ['orders-full', 'waiting-full'].concat(checkFailKeys()).forEach(k => cache.remove(k));
    return { count: countWaiting(readLive(bangkokNow().date)) };
  });
  if (!waiting) return BUSY_TEXT;
  return waiting.count >= SHOP.limits.waiting
    ? `ยังมี ${waiting.count} ออเดอร์รอยืนยัน ตอบบางออเดอร์ก่อน แล้วระบบจะเปิดเอง พิมพ์ "รอ"\n${waiting.count} orders still wait for an answer. Answer some first, then ordering opens by itself. Type "waiting"`
    : 'เปิดรับออเดอร์ออนไลน์แล้ว / Online ordering is open ✓';
}

// A message the shop must get, to every owner (or only opts.to). If LINE delivers it to nobody, it goes by email.
// opts.mail = the email's text (or a function that makes it) when the LINE text has customer details: those stay out of email.
// Never throws: a warning must not break the order or the timer it came from.
function tellOwners(text, opts) {
  const to = (opts && opts.to) || getAdmins(), sent = pushTo(to, text);
  if (!sent && !(opts && opts.to && !to.length)) emailOwner(opts && opts.mail || text);
  return sent;
}

// LINE delivers nothing once the month's messages are used up, so the shop's own Google account gets an email: a few a day at most.
// Too soon after the last one? Then it is only counted, and the hourly timer sends one email about all of them.
function emailOwner(text) {
  const count = takeMail(1);
  if (count) sendMail((typeof text === 'function' ? text() : text) + (count > 1 ? `\n\nและอีก ${count - 1} ข้อความที่ส่งไม่ได้ / and ${count - 1} more message(s) that could not be sent` : ''));
}

function takeMail(add) {
  return withLock(() => {
    const g = readGuard(), now = Date.now();
    g.unsent += add;
    const count = g.mails < MAIL_MAX_DAY && now - g.mailAt >= MAIL_GAP ? g.unsent : 0;
    if (count) Object.assign(g, { unsent: 0, mailAt: now, mails: g.mails + 1 });
    if (add || count) saveGuard(g);
    return count;
  });
}

function reportUnsent() {
  if (!readGuard().unsent) return;
  const count = takeMail(0);
  if (count) sendMail(`มี ${count} ข้อความที่ส่งทาง LINE ไม่ได้ อาจมีออเดอร์ใหม่รออยู่\n${count} message(s) could not be sent on LINE. New orders may be waiting.`);
}

function sendMail(text) {
  try {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), `⚠️ ${SHOP.name.th}: LINE ส่งไม่ได้ / LINE did not deliver`,
      `${text}\n\nข้อความ LINE ของเดือนนี้อาจหมดแล้ว แต่พิมพ์ "รอ" ใน LINE ของร้านเพื่อดูและยืนยันออเดอร์ได้เหมือนเดิม\n` +
      `This month's LINE messages may be used up. Typing "waiting" in the shop's LINE still works, to see and confirm orders.\n\n${SpreadsheetApp.getActiveSpreadsheet().getUrl()}`);
  } catch (err) {
    console.error('Email to the shop failed', err);
  }
}

// Cloudflare Turnstile (free): checks that a person, not a program, sent the order. Off until the TURNSTILE_SECRET
// Script property is set. Set the site key in the order page FIRST, or every order is refused.
// If Cloudflare is down or the secret is wrong, orders go through: a shop must not lose customers because of our setup.
// The alert limits above still protect it.
function checkTurnstile(token) {
  const failed = { ok: false, error: 'ตรวจสอบไม่ผ่าน กดส่งอีกครั้ง / Check failed, please press Send again' };
  const secret = turnstileSecret();
  if (!secret) return { ok: true };
  if (typeof token !== 'string' || !token || token.length > 2048) return failed;

  // Every check is one web call, and Google allows 20,000 a day. LINE alerts use the same allowance,
  // so junk tokens must not eat it up.
  const cache = CacheService.getScriptCache();
  const keys = checkFailKeys(), fails = keys.map(k => Number(cache.get(k) || 0));
  if (fails[0] >= CHECK_FAILS_10MIN || fails[1] >= CHECK_FAILS_DAY) return { ok: false, code: 'full', error: FULL_TEXT };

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
  cache.put(keys[0], String(fails[0] + 1), 600);
  cache.put(keys[1], String(fails[1] + 1), 21600);
  if (fails[0] + 1 >= CHECK_FAILS_10MIN || fails[1] + 1 >= CHECK_FAILS_DAY) {
    const news = withLock(() => pauseNews(readGuard(), 'check'));
    if (news) tellOwners(news);
  }
  return failed;
}

// Where failed checks are counted: these 10 minutes, and today.
function checkFailKeys() {
  return ['check-fails-' + Math.floor(Date.now() / 600000), 'check-fails-' + bangkokNow().date];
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

// Hourly: tell the owner about alerts that were held back after the last warning.
function reportHeldBack() {
  if (!readGuard().muted) return;                   // a quick look without the lock: usually there is nothing to do
  const warn = withLock(() => {
    const guard = readGuard(), w = takeWarning(guard);
    if (w) saveGuard(guard);
    return w;
  });
  if (warn) tellOwners(warnText(warn));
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
  tellOwners('⚠️ มีผู้ดูแลใหม่ลงทะเบียน / A new admin just registered.\nถ้าไม่ใช่คนที่รู้จัก ลบ ADMIN_IDS ใน Script properties\nIf you don\'t know who this is, delete ADMIN_IDS in Script properties.', { to: admins });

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
  tellOwners(`⚠️ ใช้ข้อความ LINE เดือนนี้ไปแล้ว ${q.used}/${q.limit} ถ้าหมด จะไม่มีแจ้งเตือนออเดอร์ใหม่จนถึงเดือนหน้า\n` +
    `${q.used} of ${q.limit} LINE messages used this month. When they run out, new orders arrive without an alert until next month.`);
  props.setProperty('QUOTA_TOLD', month + ':' + level);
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

// Text a customer typed, made safe for the sheet. The ' at the start keeps the cell as plain text (Sheets hides it):
// without it "=1+1" becomes a formula, "25/12" a date and "0812" the number 812.
function sheetText(s) {
  return s ? "'" + s : '';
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
  return list.filter(to => push(to, { type: 'text', text: text })).length;
}

// Never throws: when LINE can't be reached, the next owner still gets a try.
function push(to, message) {
  try {
    return lineApi('push', { to: to, messages: [message] });
  } catch (err) {
    console.error('LINE could not be reached', err);
    return false;
  }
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
