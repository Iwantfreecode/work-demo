// Google Sheets side of the shop system. Paste this and Logic.gs into Extensions > Apps Script.
// Secrets live in Script Properties (LINE_TOKEN, LINE_TO), never in this file.
var TAB = { products: 'สินค้า', moves: 'รายการ', money: 'รายรับรายจ่าย', summary: 'สรุป' };
var TZ = 'Asia/Bangkok';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ร้านค้า')
    .addItem('1. เปิดใช้แจ้งเตือน', 'setup')
    .addItem('ส่งสรุปวันนี้เข้า LINE', 'sendDaily')
    .addItem('ล้างข้อมูลตัวอย่าง', 'clearSample')
    .addToUi();
}

// Run once. Safe to run again: it replaces its own triggers.
function setup() {
  var ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'onShopEdit' || f === 'sendDaily') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onShopEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('sendDaily').timeBased().atHour(20).everyDays(1).inTimezone(TZ).create();
  ss.toast(lineReady_() ? 'เปิดแจ้งเตือนแล้ว สรุปส่งทุกวันประมาณ 20:00' : 'บันทึกอัตโนมัติพร้อมแล้ว ยังไม่ได้ใส่ LINE_TOKEN / LINE_TO');
}

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

function day_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v || '');
}

function rows_(name, width) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  var n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, width).getValues() : [];
}

function products_() {
  return rows_(TAB.products, 8).filter(function (r) { return r[0] !== ''; }).map(function (r) {
    return { code: String(r[0]), name: r[1], cat: r[2], unit: r[3], cost: Number(r[4]) || 0, price: Number(r[5]) || 0,
      min: Number(r[6]) || 0, opening: Number(r[7]) || 0 };
  });
}

function read_() {
  var products = products_();
  var moves = rows_(TAB.moves, 9).filter(function (r) { return r[2] !== '' && r[4] !== ''; }).map(function (r) {
    return { date: day_(r[0]), type: r[1], code: String(r[2]), qty: Number(r[4]) || 0, price: Number(r[5]) || 0, cost: Number(r[7]) || 0 };
  });
  var money = rows_(TAB.money, 5).filter(function (r) { return r[4] !== ''; }).map(function (r) {
    return { date: day_(r[0]), type: r[1], cat: r[2], note: r[3], amount: Number(r[4]) || 0 };
  });
  return { products: products, moves: moves, money: money };
}

// Installable trigger (a simple onEdit is not allowed to send LINE messages).
function onShopEdit(e) {
  var sh = e.range.getSheet(), name = sh.getName();
  if (name !== TAB.moves && name !== TAB.money && name !== TAB.products) return;
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) return;
  try {
    var first = Math.max(e.range.getRow(), 2), last = e.range.getRow() + e.range.getNumRows() - 1;
    var firstCol = e.range.getColumn(), lastCol = firstCol + e.range.getNumColumns() - 1;
    for (var row = first; row <= last; row++) {
      if (name === TAB.moves) fillMove_(sh, row, firstCol, lastCol);
      if (name === TAB.money) fillDate_(sh, row, 5);
    }
    checkAlerts_();
  } finally {
    lock.releaseLock();
  }
}

function fillDate_(sh, row, keyColumn) {
  var date = sh.getRange(row, 1);
  if (date.getValue() === '' && sh.getRange(row, keyColumn).getValue() !== '') date.setValue(today_());
}

// Columns: date, type, code, name, qty, unit price, amount, unit cost, note.
function fillMove_(sh, row, firstCol, lastCol) {
  var v = sh.getRange(row, 1, 1, 9).getValues()[0];
  var type = v[1] || Shop.SELL, code = String(v[2]).trim();
  if (!code) return;
  var p = products_().filter(function (x) { return x.code === code; })[0];
  if (!p) { sh.getRange(row, 4).setValue('ไม่พบรหัสนี้'); return; }
  // A new type or code means the old price no longer applies. A hand-typed price is kept otherwise.
  var changed = firstCol <= 3 && lastCol >= 2;
  var price = v[5], cost = v[7];
  if (changed && !(lastCol >= 6 && price !== '')) price = '';
  if (changed) cost = '';
  if (price === '') price = type === Shop.SELL ? p.price : type === Shop.RECEIVE ? p.cost : 0;
  if (cost === '') cost = p.cost;
  var qty = v[4];
  sh.getRange(row, 1, 1, 8).setValues([[v[0] === '' ? today_() : v[0], type, code, p.name, qty, price,
    qty === '' ? '' : qty * price, cost]]);
}

function lineReady_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty('LINE_TOKEN') && p.getProperty('LINE_TO'));
}

function push_(text) {
  var p = PropertiesService.getScriptProperties();
  if (!lineReady_()) return false;
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + p.getProperty('LINE_TOKEN') },
    payload: JSON.stringify({ to: p.getProperty('LINE_TO'), messages: [{ type: 'text', text: text.slice(0, 4900) }] })
  });
  if (res.getResponseCode() !== 200) { console.error('LINE ' + res.getResponseCode() + ' ' + res.getContentText()); return false; }
  return true;
}

function checkAlerts_() {
  var d = read_(), p = PropertiesService.getScriptProperties();
  var next = Shop.newAlerts(Shop.lowItems(d.products, d.moves), JSON.parse(p.getProperty('ALERTED') || '[]'));
  // If the message fails, keep the old memory so the next edit tries again.
  if (next.items.length && !push_(Shop.alertText(next.items, shopName_()))) return;
  p.setProperty('ALERTED', JSON.stringify(next.keys));
}

function shopName_() { return PropertiesService.getScriptProperties().getProperty('SHOP_NAME') || Shop.SHOP_NAME; }

function sendDaily() {
  var d = read_();
  var sent = push_(Shop.dailyText(d.products, d.moves, d.money, today_(), shopName_()));
  if (!sent) console.warn('Daily summary not sent. Check LINE_TOKEN and LINE_TO.');
}

// Empties the sample rows before the shop starts. Products stay, so edit that tab by hand.
function clearSample() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('ล้างรายการขายและรายจ่ายทั้งหมด?', 'กู้คืนได้จากประวัติเวอร์ชันของชีต', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var ss = SpreadsheetApp.getActive();
  [[TAB.moves, 9], [TAB.money, 5]].forEach(function (t) {
    var sh = ss.getSheetByName(t[0]), n = sh.getLastRow() - 1;
    if (n > 0) sh.getRange(2, 1, n, t[1]).clearContent();
  });
  PropertiesService.getScriptProperties().deleteProperty('ALERTED');
  ss.getSheetByName(TAB.summary).getRange('B2').setValue(today_().slice(0, 8) + '01');
}
