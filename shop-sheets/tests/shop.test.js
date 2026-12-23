// Run: node shop-sheets/tests/shop.test.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..');
const src = f => fs.readFileSync(path.join(dir, f), 'utf8');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + e.message); }
}
const plain = v => JSON.parse(JSON.stringify(v));

// A small fake of the Google services Code.gs uses.
function world(opts = {}) {
  const sent = [], props = Object.assign({ LINE_TOKEN: 't', LINE_TO: 'U1' }, opts.props);
  const sheets = {}, triggers = [], state = { code: 200, answer: 'YES' };
  function sheet(name, rows) {
    const sh = {
      rows, getName: () => name, getLastRow: () => {
        let n = rows.length; while (n > 0 && rows[n - 1].every(v => v === '' || v === undefined)) n--; return n;
      },
      getRange(r, c, nr = 1, nc = 1) {
        if (typeof r === 'string') { const col = r.charCodeAt(0) - 64; r = Number(r.slice(1)); c = col; }
        const get = (i, j) => { const v = (rows[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; };
        const set = (i, j, v) => { while (rows.length < r + i) rows.push([]); rows[r - 1 + i][c - 1 + j] = v; };
        return {
          getSheet: () => sh, getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
          getValue: () => get(0, 0), setValue: v => set(0, 0, v),
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => get(i, j))),
          setValues: a => a.forEach((row, i) => row.forEach((v, j) => set(i, j, v))),
          clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) set(i, j, ''); },
        };
      },
    };
    return sh;
  }
  sheets['สินค้า'] = sheet('สินค้า', [['h'],
    ['P01', 'ทรายแมว', 'ของใช้', 'ถุง', 95, 149, 8, 10],
    ['P02', 'ขนมแมว', 'ขนม', 'แพ็ก', 28, 45, 5, 30]]);
  sheets['รายการ'] = sheet('รายการ', [['h']]);
  sheets['รายรับรายจ่าย'] = sheet('รายรับรายจ่าย', [['h']]);
  sheets['สรุป'] = sheet('สรุป', [['h']]);
  const ss = { getSheetByName: n => sheets[n], toast: m => { state.toast = m; } };
  const builder = fn => {
    const b = { forSpreadsheet: () => b, onEdit: () => b, timeBased: () => b, atHour: () => b, everyDays: () => b,
      inTimezone: () => b, create: () => triggers.push({ getHandlerFunction: () => fn }) };
    return b;
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    SpreadsheetApp: { getActive: () => ss, getUi: () => ({ ButtonSet: {}, Button: { YES: 'YES' }, alert: () => state.answer }) },
    ScriptApp: { getProjectTriggers: () => triggers.slice(), deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: builder },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d) },
    UrlFetchApp: { fetch: (url, o) => {
      if (state.code === 200) sent.push(JSON.parse(o.payload));
      return { getResponseCode: () => state.code, getContentText: () => '' };
    } },
  };
  vm.createContext(ctx);
  vm.runInContext(src('Logic.gs') + '\n' + src('Code.gs'), ctx);
  // Type values into a row and fire the edit trigger, like a person would.
  function type(tab, row, col, ...values) {
    const range = sheets[tab].getRange(row, col, 1, values.length);
    range.setValues([values]);
    ctx.onShopEdit({ range });
  }
  return { ctx, sheets, sent, props, triggers, state, type, row: (tab, r) => sheets[tab].rows[r - 1] };
}

const Shop = new Function(src('Logic.gs') + ';return Shop')();

test('sample: ends on the designed stock and never goes negative, on any date', () => {
  for (const today of ['2026-12-01', '2026-12-09', '2026-12-23', '2027-01-31', '2027-02-28']) {
    const d = Shop.sample(today), running = {};
    d.products.forEach(p => { running[p.code] = p.opening; assert(p.opening >= 0, today); });
    d.moves.forEach(m => { running[m.code] += Shop.delta(m); assert(running[m.code] >= 0, today + ' ' + m.code); });
    assert.strictEqual(running.P03, 9, today);
    assert.strictEqual(running.P09, 0, today);
    assert(d.moves.every(m => m.date <= today));
  }
});

test('sample: a normal month makes a profit', () => {
  const d = Shop.sample('2026-12-23');
  assert(Shop.summary(d.products, d.moves, d.money, '2026-12').profit > 1000);
});

test('summary: profit counts the cost of goods sold, not restocking', () => {
  const products = [{ code: 'A', name: 'a', min: 0, opening: 0 }];
  const moves = [
    { date: '2026-12-01', type: 'รับเข้า', code: 'A', qty: 10, price: 50, cost: 50 },
    { date: '2026-12-02', type: 'ขาย', code: 'A', qty: 4, price: 80, cost: 50 },
    { date: '2026-11-30', type: 'ขาย', code: 'A', qty: 9, price: 80, cost: 50 },
  ];
  const money = [{ date: '2026-12-03', type: 'รายจ่าย', cat: 'ค่าเช่า', amount: 100 },
    { date: '2026-12-03', type: 'รายรับ', cat: 'อื่นๆ', amount: 20 }];
  const s = Shop.summary(products, moves, money, '2026-12');
  assert.deepStrictEqual([s.sales, s.cogs, s.profit, s.cashIn, s.cashOut], [320, 200, 40, 340, 600]);
});

test('low items: at the minimum counts, and the order fills to twice the minimum', () => {
  const low = Shop.lowItems([{ code: 'A', name: 'a', unit: 'ถุง', min: 5, opening: 5 }, { code: 'B', min: 5, opening: 6 }], []);
  assert.deepStrictEqual(low.map(i => [i.code, i.order, i.status]), [['A', 5, 'ใกล้หมด']]);
});

test('a sale row is filled in from the product list', () => {
  const w = world();
  w.type('รายการ', 2, 2, 'ขาย', 'P02', '', 3);
  const r = w.row('รายการ', 2);
  assert.match(r[0], /^\d{4}-\d\d-\d\d$/);
  assert.deepStrictEqual(r.slice(1, 8), ['ขาย', 'P02', 'ขนมแมว', 3, 45, 135, 28]);
  assert.strictEqual(w.sent.length, 0);
});

test('receiving uses the cost, and a hand-typed price is kept when the quantity changes', () => {
  const w = world();
  w.type('รายการ', 2, 2, 'รับเข้า', 'P02', '', 10);
  assert.deepStrictEqual(w.row('รายการ', 2).slice(5, 8), [28, 280, 28]);
  w.type('รายการ', 2, 6, 25);
  w.type('รายการ', 2, 5, 12);
  assert.deepStrictEqual(w.row('รายการ', 2).slice(4, 7), [12, 25, 300]);
});

test('changing the product on a row reprices it', () => {
  const w = world();
  w.type('รายการ', 2, 2, 'ขาย', 'P02', '', 1);
  w.type('รายการ', 2, 3, 'P01');
  assert.deepStrictEqual(w.row('รายการ', 2).slice(3, 8), ['ทรายแมว', 1, 149, 149, 95]);
});

test('an unknown code is pointed out', () => {
  const w = world();
  w.type('รายการ', 2, 3, 'ZZ');
  assert.strictEqual(w.row('รายการ', 2)[3], 'ไม่พบรหัสนี้');
});

test('LINE: one alert when low, silent after, one more when out, again after restocking', () => {
  const w = world();
  w.type('รายการ', 2, 2, 'ขาย', 'P01', '', 2);   // 8 left = minimum
  assert.strictEqual(w.sent.length, 1);
  assert.match(w.sent[0].messages[0].text, /ทรายแมว เหลือ 8 ถุง \(ควรสั่ง 8\)/);
  w.type('รายการ', 3, 2, 'ขาย', 'P01', '', 1);
  assert.strictEqual(w.sent.length, 1);
  w.type('รายการ', 4, 2, 'ขาย', 'P01', '', 7);
  assert.strictEqual(w.sent.length, 2);
  assert.match(w.sent[1].messages[0].text, /หมดแล้ว/);
  w.type('รายการ', 5, 2, 'รับเข้า', 'P01', '', 20);
  w.type('รายการ', 6, 2, 'ขาย', 'P01', '', 13);
  assert.strictEqual(w.sent.length, 3);
});

test('LINE: a failed send is tried again on the next edit', () => {
  const w = world();
  w.state.code = 429;
  w.type('รายการ', 2, 2, 'ขาย', 'P01', '', 2);
  w.state.code = 200;
  w.type('รายการ', 3, 2, 'ขาย', 'P02', '', 1);
  assert.strictEqual(w.sent.length, 1);
});

test('LINE: nothing is sent without a token', () => {
  const w = world({ props: { LINE_TOKEN: '' } });
  w.type('รายการ', 2, 2, 'ขาย', 'P01', '', 5);
  w.ctx.sendDaily();
  assert.strictEqual(w.sent.length, 0);
});

test('expense rows get today\'s date and show in the daily summary', () => {
  const w = world();
  w.type('รายรับรายจ่าย', 2, 2, 'รายจ่าย', 'ค่าแรง', '', 400);
  w.type('รายการ', 2, 2, 'ขาย', 'P02', '', 2);
  w.ctx.sendDaily();
  const text = w.sent[0].messages[0].text;
  assert.match(text, /ยอดขาย ฿90/);
  assert.match(text, /กำไรจากการขาย ฿34/);
  assert.match(text, /รายจ่ายวันนี้ ฿400/);
  assert.match(text, /สต๊อกพอทุกรายการ/);
});

test('setup can run twice without doubling triggers', () => {
  const w = world();
  w.ctx.setup(); w.ctx.setup();
  assert.deepStrictEqual(plain(w.triggers.map(t => t.getHandlerFunction())), ['onShopEdit', 'sendDaily']);
});

test('clearing the sample data asks first and keeps the headers', () => {
  const w = world();
  w.type('รายการ', 2, 2, 'ขาย', 'P02', '', 1);
  w.state.answer = 'NO'; w.ctx.clearSample();
  assert.strictEqual(w.row('รายการ', 2)[2], 'P02');
  w.state.answer = 'YES'; w.ctx.clearSample();
  assert.strictEqual(w.row('รายการ', 2)[2], '');
  assert.strictEqual(w.row('รายการ', 1)[0], 'h');
});

console.log(`${passed} passed` + (failed ? `, ${failed} failed` : ''));
process.exit(failed ? 1 : 0);
