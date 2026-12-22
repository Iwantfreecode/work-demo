/**
 * Web -> Google Sheets + LINE alerts.
 * Reads public product pages on a schedule, keeps one row per product in a Sheet,
 * and sends a LINE message only when something changed. Setup: SETUP.md
 */

// One entry per website (up to 3). The patterns match the sample pages; every real site needs its own.
var SITES = [
  { name: 'บ้านเมล็ด', url: 'https://iwantfreecode.github.io/work-demo/web-watch/shop-beans.html' },
  { name: 'ส่งของคาเฟ่', url: 'https://iwantfreecode.github.io/work-demo/web-watch/shop-supply.html' }
];
var PATTERNS = {
  item: /<li class="item"[\s\S]*?<\/li>/g,
  code: /data-sku="([^"]+)"/,
  name: /<h3[^>]*>([\s\S]*?)<\/h3>/,
  price: /class="price"[^>]*>([^<]+)</,
  stock: /class="stock[^"]*"[^>]*>([^<]+)</
};
var OUT_OF_STOCK = /หมด|out of stock/i;
var HEADERS = ['รหัส', 'ร้าน', 'สินค้า', 'ราคา (บาท)', 'ราคาก่อนหน้า', 'สถานะ', 'เปลี่ยนล่าสุด', 'อัปเดตเมื่อ'];
var LOG_HEADERS = ['เวลา', 'ร้าน', 'สินค้า', 'การเปลี่ยนแปลง'];
var TZ = 'Asia/Bangkok';

/** Run once: makes the Sheet tabs, fills the first rows and sets the timers. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkSites').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone(TZ).create();
  checkSites();
}

/** The scheduled job. */
function checkSites() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return run_(new Date()); } finally { lock.releaseLock(); }
}

function run_(now) {
  var sheet = tab_('ราคา', HEADERS);
  var old = {};
  var oldRows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues() : [];
  oldRows.forEach(function (r) { old[r[1] + '|' + r[0]] = r; });

  var rows = [], changes = [], problems = [], added = 0;
  var stamp = Utilities.formatDate(now, TZ, 'dd/MM HH:mm');

  SITES.forEach(function (site) {
    var items = [];
    try { items = readSite_(site); } catch (e) { console.warn(site.name + ': ' + e); }
    var known = oldRows.filter(function (r) { return r[1] === site.name; });
    if (!items.length) {                       // site down or redesigned: keep the old rows, tell the owner
      problems.push(site.name);
      known.forEach(function (r) { rows.push(r); delete old[r[1] + '|' + r[0]]; });
      return;
    }
    items.forEach(function (it) {
      var key = site.name + '|' + it.code;
      var was = old[key];
      delete old[key];
      var status = it.inStock ? 'มีสินค้า' : 'หมด';
      var note = was ? was[6] : '';
      var before = was ? was[4] : '';
      var found = [];
      if (!was) {
        added++;
        if (known.length) found.push({ type: 'new', text: 'สินค้าใหม่ ' + baht_(it.price) });
      } else {
        if (it.price < Number(was[3])) found.push({ type: 'down', text: 'ราคาลด ' + baht_(was[3]) + ' → ' + baht_(it.price) });
        if (it.price > Number(was[3])) found.push({ type: 'up', text: 'ราคาขึ้น ' + baht_(was[3]) + ' → ' + baht_(it.price) });
        if (it.price !== Number(was[3])) before = Number(was[3]);
        if (was[5] !== 'มีสินค้า' && it.inStock) found.push({ type: 'back', text: 'สินค้าเข้าแล้ว' });
        if (was[5] === 'มีสินค้า' && !it.inStock) found.push({ type: 'out', text: 'สินค้าหมด' });
      }
      if (found.length) note = found.map(function (f) { return f.text; }).join(', ');
      found.forEach(function (f) { changes.push({ type: f.type, text: f.text, site: site.name, name: it.name, code: it.code }); });
      rows.push([it.code, site.name, it.name, it.price, before, status, note, stamp]);
    });
  });

  // Products that disappeared from their page stay in the Sheet, marked once.
  Object.keys(old).forEach(function (key) {
    var r = old[key];
    if (r[5] !== 'ไม่พบบนเว็บ') {
      changes.push({ type: 'gone', text: 'หายจากหน้าเว็บ', site: r[1], name: r[2], code: r[0] });
      r = [r[0], r[1], r[2], r[3], r[4], 'ไม่พบบนเว็บ', 'หายจากหน้าเว็บ', stamp];
    }
    rows.push(r);
  });

  if (rows.length) sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows.map(function (r) { return r.map(safeCell_); }));

  var log = tab_('ประวัติ', LOG_HEADERS);
  changes.forEach(function (c) { log.appendRow([now, c.site, c.name, c.text].map(safeCell_)); });

  var message = '';
  if (!oldRows.length && added) message = 'เริ่มติดตามแล้ว ' + added + ' รายการ จาก ' + (SITES.length - problems.length) + ' เว็บ';
  else if (changes.length) message = alertText_(changes, stamp);
  if (problems.length) message += (message ? '\n\n' : '') + '⚠️ อ่านเว็บไม่ได้: ' + problems.join(', ') + '\nข้อมูลเดิมยังอยู่ใน Sheet';
  if (message) push_(message);
  return { changes: changes, problems: problems, message: message };
}

/** Public page -> list of {code, name, price, inStock}. Repeated codes are read once. */
function readSite_(site) {
  var res = UrlFetchApp.fetch(site.url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
  var seen = {}, out = [];
  (res.getContentText().match(PATTERNS.item) || []).forEach(function (block) {
    var code = pick_(block, PATTERNS.code), name = pick_(block, PATTERNS.name);
    var priceText = pick_(block, PATTERNS.price).replace(/[^0-9.]/g, '');
    if (!code || !name || !priceText || seen[code]) return;
    seen[code] = true;
    out.push({ code: code, name: name, price: Number(priceText), inStock: !OUT_OF_STOCK.test(pick_(block, PATTERNS.stock)) });
  });
  return out;
}

function pick_(text, re) {
  var m = text.match(re);
  return m ? m[1].replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim() : '';
}

/** Text from a website must never run as a Sheet formula. */
function safeCell_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function baht_(n) { return '฿' + String(Number(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

var ICONS = { down: '🔻', up: '🔺', back: '✅', out: '⛔', new: '🆕', gone: '❔' };

function alertText_(changes, stamp) {
  var lines = changes.slice(0, 20).map(function (c) { return ICONS[c.type] + ' ' + c.name + '\n     ' + c.text + ' (' + c.site + ')'; });
  if (changes.length > 20) lines.push('และอีก ' + (changes.length - 20) + ' รายการ ดูใน Sheet');
  return '🔔 มีอะไรเปลี่ยน ' + stamp + '\n\n' + lines.join('\n');
}

/** Monday morning: what changed in the last 7 days. */
function weeklySummary() {
  var log = tab_('ประวัติ', LOG_HEADERS);
  var since = new Date().getTime() - 7 * 24 * 60 * 60 * 1000;
  var rows = log.getLastRow() > 1 ? log.getRange(2, 1, log.getLastRow() - 1, 4).getValues() : [];
  var week = rows.filter(function (r) { return new Date(r[0]).getTime() >= since; });
  var count = function (word) { return week.filter(function (r) { return String(r[3]).indexOf(word) === 0; }).length; };
  var message = '📊 สรุป 7 วันที่ผ่านมา\n\nเปลี่ยนแปลง ' + week.length + ' ครั้ง' +
    '\n🔻 ราคาลด ' + count('ราคาลด') + '\n🔺 ราคาขึ้น ' + count('ราคาขึ้น') +
    '\n✅ สินค้าเข้า ' + count('สินค้าเข้า') + '\n🆕 สินค้าใหม่ ' + count('สินค้าใหม่');
  push_(message);
  return message;
}

function tab_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** LINE Messaging API push. Script properties: LINE_TOKEN, LINE_TO (your user or group ID). */
function push_(text) {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('LINE_TOKEN'), to = props.getProperty('LINE_TO');
  if (!token || !to) { console.warn('LINE_TOKEN / LINE_TO not set, message not sent:\n' + text); return; }
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text.slice(0, 5000) }] })
  });
  if (res.getResponseCode() !== 200) console.warn('LINE ' + res.getResponseCode() + ': ' + res.getContentText());
}
