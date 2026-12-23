// Run: node preorder-system/tests/preorder.test.js   (Node 18+, nothing to install)
const { makeWorld, badLine } = require('./sim');
const fs = require('fs'), os = require('os'), path = require('path');
const { build } = require('../build');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }
const at = t => { const [h, m] = t.split(':'); return h * 60 + +m; };
const bakery = (o = {}) => makeWorld(o), lunch = (o = {}) => makeWorld(Object.assign({ shop: 'lunch' }, o));
const bangkok = (day, time) => { const [y, m, d] = day.split('-'); return Date.UTC(y, m - 1, d, 0, at(time)) - 7 * 3600000; };
const box = (n, extra) => Object.assign({ items: [{ id: 'chicken', qty: n }] }, extra);
const cake = (n, extra) => Object.assign({ items: [{ id: 'tart', qty: n }] }, extra);
const many = s => s.replace(/openPerPhone: \d+, waiting: \d+/, 'openPerPhone: 999, waiting: 999').replace(/orders10min: \d+/, 'orders10min: 9999').replace(/ordersDay: \d+/, 'ordersDay: 9999');
// first day the shop's rules allow, for this cart
const first = (w, raw) => { const S = w.g('SHOP'); return w.g('firstDay')(S, w.g('readCart')(S, Object.assign({ pay: S.pay[0].id }, raw)), w.g('bangkokNow')(), []); };

console.log('Which day');
test('bakery: 3 days for a tart, 5 for a custom cake, the longest one counts', () => {
  const w = bakery();                                                 // Monday 14 Dec 09:00, closed Monday and Tuesday
  eq(first(w, cake(1)), '2026-12-17'); eq(first(w, { items: [{ id: 'cupcake', qty: 1 }] }), '2026-12-16');
  const custom = { id: 'custom1', qty: 1, details: [{ flavour: 'choc', text: '', design: '' }] };
  eq(first(w, { items: [{ id: 'cupcake', qty: 1 }, custom] }), '2026-12-19');
  eq([w.order(cake(1, { date: '2026-12-16' })).code, w.order(cake(1, { date: '2026-12-17' })).ok], ['day', true]);
});
test('bakery: closed weekdays, closed dates, too far, past days', () => {
  const w = bakery(), code = date => w.order({ date, start: 660 }).ok;
  eq(['2026-12-21', '2026-12-22', '2026-12-31', '2027-01-02', '2027-03-06', '2026-12-13', '2026-12-14'].map(code), Array(7).fill(false));
  ok(/closed/.test(w.order({ date: '2026-12-21', start: 660 }).error)); ok(/not open yet/.test(w.order({ date: '2027-03-06', start: 660 }).error));
  eq(w.orders().length, 0); ok(code('2027-01-28'), '45 days ahead');
});
test('lunch: before 15:00 is for tomorrow, after that it counts as sent the next day, weekends don\'t count', () => {
  const on = (day, time) => first(lunch({ now: bangkok(day, time) }), box(1));
  eq([on('2026-12-14', '09:00'), on('2026-12-14', '14:59'), on('2026-12-14', '15:00')], ['2026-12-15', '2026-12-15', '2026-12-16']);
  eq([on('2026-12-18', '14:00'), on('2026-12-18', '16:00'), on('2026-12-19', '10:00'), on('2026-12-20', '14:59'), on('2026-12-20', '15:00')], ['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-22']);
  eq([on('2026-12-30', '14:00'), on('2026-12-30', '16:00'), on('2026-12-31', '09:00'), on('2027-01-03', '15:00')], ['2027-01-04', '2027-01-04', '2027-01-04', '2027-01-05'], 'New Year break and the weekend');
  let last = ''; for (let i = 0; i < 24 * 25; i++) { const t = new Date(Date.UTC(2026, 11, 14, i)).toISOString(), d = on(t.slice(0, 10), t.slice(11, 16)); ok(d >= last, 'ordering later never gives an earlier day: ' + t); last = d; }
});
test('lunch: 10 boxes or more need one day more; a day the owner closed does not count either', () => {
  const w = lunch(); eq([first(w, box(9)), first(w, box(10))], ['2026-12-15', '2026-12-16']);
  eq(w.order(box(10, { date: '2026-12-15' })).code, 'day'); w.say('ปิด 15/12'); ok(!w.order(box(1, { date: '2026-12-15' })).ok);
  ok(w.order(box(10, { date: '2026-12-17' })).ok); eq(w.order(box(10, { date: '2026-12-16' })).code, 'day');
});
test('the cut-off is checked when the order arrives, not when the page was opened', () => {
  const w = lunch({ now: bangkok('2026-12-14', '14:59') }); ok(w.order({ date: '2026-12-15' }).ok); w.advance(1); eq(w.order({ date: '2026-12-15' }).code, 'day');
});
test('a weekday dish is only sold on its days', () => {
  const w = lunch(), soup = date => w.order({ items: [{ id: 'soup', qty: 1 }], date }); eq([soup('2026-12-15').code, soup('2026-12-16').ok], ['day', true]);
});
test('pickup times: from opening to half an hour before closing; lunch has its rounds', () => {
  const b = bakery(), l = lunch(), t = (w, d) => Array.from(w.g('timesOn')(w.g('SHOP'), d), w.g('hhmm'));
  eq([t(b, '2026-12-16')[0], t(b, '2026-12-16').pop(), t(b, '2026-12-14')], ['10:00', '17:30', []]); eq(t(l, '2026-12-16'), ['11:00', '11:30', '12:00', '12:30', '13:00', '13:30']);
  eq([b.order({ start: at('18:00') }).code, b.order({ start: 605 }).code, l.order({ start: at('11:15') }).code], ['day', 'day', 'day']);
});

console.log('How much per day');
test('bakery: 4 cakes a day, boxes have their own limit', () => {
  const w = bakery(), o = x => w.order(x); ok(o(cake(3)).ok); eq(o(cake(2)).code, 'day'); ok(o(cake(1)).ok); eq(o(cake(1)).code, 'day');
  ok(o({ items: [{ id: 'cookie', qty: 6 }] }).ok); ok(o(cake(1, { date: '2026-12-24' })).ok);
});
test('an item can have a limit of its own', () => {
  const w = bakery(), big = n => ({ items: [{ id: 'custom2', qty: n, details: Array(n).fill({ flavour: 'choc' }) }] });
  ok(w.order(big(2)).ok); eq(w.order(big(1)).code, 'day'); ok(w.order(cake(1)).ok);
});
test('lunch: 60 boxes a day, extras are free of the limit but never alone', () => {
  const w = lunch(); ok(w.order(box(30)).ok); ok(w.order(box(29)).ok); eq(w.order(box(2)).code, 'day');
  ok(w.order({ items: [{ id: 'egg', qty: 1 }, { id: 'water', qty: 40 }] }).ok); eq(w.order({ items: [{ id: 'water', qty: 5 }] }).ok, false);
});
test('two people press Send for the last cake at the same moment: one gets it, the other is told', () => {
  const run = lockOff => {
    const w = bakery(); w.order(cake(3)); w.lock.off = lockOff; let second = null;
    w.sheets.Orders.beforeAppend = () => { w.sheets.Orders.beforeAppend = null; second = w.order(cake(1, { name: 'Second' })); };
    const one = w.order(cake(1, { name: 'First' })); if (second.code === 'busy') second = w.post(second.sent);      // the page tries again by itself
    return { first: one.ok, second: second.ok, code: second.code, rows: w.orders().length };
  };
  eq(run(false), { first: true, second: false, code: 'day', rows: 2 }); eq(run(true).rows, 3, 'without the lock this test must see one cake too many');
});
test('a thousand random orders, answers, moves and cancels never go over a day\'s limit', () => {
  for (const shop of ['bakery', 'lunch']) {
    const w = makeWorld({ shop, change: many }), S = w.g('SHOP'); let seed = 11, sent = 0; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, keys = {};
    for (let i = 0; i < 500; i++) {
      const items = [], used = {};
      for (let k = 0; k <= rnd(3); k++) { const m = S.menu[rnd(S.menu.length)]; if (used[m.id]) continue; used[m.id] = 1; const qty = 1 + rnd(shop === 'lunch' ? 12 : 2); items.push({ id: m.id, qty, details: Array(qty).fill({ flavour: 'choc', text: 'x' }) }); }
      const r = w.order({ items, date: w.g('addDays')('2026-12-16', rnd(6)) }); if (r.ok) { sent++; keys[r.id] = r.sent.key; }
      const id = 1 + rnd(sent || 1), what = rnd(5);
      if (what === 0) w.press('confirm:' + id); if (what === 1) w.press('decline:' + id); if (what === 2) w.say(`ย้าย ${id} ${16 + rnd(5)}/12`); if (what === 3 && keys[id]) w.post({ type: 'cancel', id, key: keys[id] });
      if (i % 40 === 0) w.advance(60);
    }
    const used = w.g('usageOf')(S, w.g('readLive')('2026-12-14'), w.clock.now, {}); ok(sent > 25, shop + ' ' + sent);
    Object.keys(used).forEach(d => S.groups.filter(g => g.perDay).forEach(g => ok((used[d][g.id] || 0) <= g.perDay, `${shop} ${d} ${g.id} ${used[d][g.id]}`)));
  }
});

console.log('Ordering');
test('an order is saved with everything the kitchen needs, and the owner gets a card', () => {
  const w = bakery(), r = w.order({ note: 'no nuts', items: [{ id: 'custom1', qty: 2, details: [{ flavour: 'choc', text: 'Happy 5th Mint', design: 'pink bear' }, { flavour: 'pandan', text: '', design: '' }] }, { id: 'cookie', qty: 1 }] });
  eq([r.ok, r.id, r.status, r.total, r.before, r.paid], [true, 1, 'new', 1860, 930, 0]); eq(w.pushes().length, 1);
  const card = JSON.stringify(w.pushes()[0].body); for (const t of ['confirm:1', 'decline:1', 'no nuts', 'Happy 5th Mint', 'pink bear', 'ใบเตย', '1,860', '930']) ok(card.includes(t), t); ok(!card.includes('done:1'));
  ok(!/Ann|Mint|bear|nuts|\d{9}/.test(JSON.stringify(Object.assign({}, r, { sent: 0 }))), 'nothing personal in the answer');
  const row = w.orders()[0]; ok(/Happy 5th Mint/.test(row[6]) && !/Mint|bear/.test(row[14]), 'cake text only in the columns that get emptied');
});
test('the price, the deposit and the days come from the shop, never from the browser', () => {
  const w = lunch(), r = w.order(box(2, { total: 1, before: 0, price: 1, items: [{ id: 'chicken', qty: 2, price: 1, days: 0 }] })); eq([r.total, r.before], [120, 120]);
  const c = w.order(box(2, { pay: 'cash' })); eq([c.before, w.g('beforeOf')({ before: 50 }, 595), w.g('beforeOf')({ before: 100 }, 595)], [0, 300, 595]);
});
test('delivery: only where the shop offers it, needs a place, and the kitchen sees the place', () => {
  eq(bakery().order({ way: 'deliver', place: 'Somewhere 12' }).ok, false);
  const w = lunch(); eq([w.order({ way: 'deliver', place: '' }).ok, w.order({ way: 'fly', place: 'abc' }).ok], [false, false]);
  const r = w.order({ way: 'deliver', place: 'Tower A, floor 12' }); ok(r.ok); ok(!/Tower/.test(JSON.stringify(Object.assign({}, r, { sent: 0 })))); ok(/Tower A, floor 12/.test(w.said(w.pushes())));
});
test('delivery fee is added and is part of the deposit', () => {
  const w = lunch({ change: s => s.replace('fee: 0, from: 1', 'fee: 50, from: 5') }); eq(w.order(box(4, { way: 'deliver', place: 'Tower A' })).ok, false);
  const r = w.order(box(5, { way: 'deliver', place: 'Tower A' })); eq([r.fee, r.total, r.before], [50, 350, 350]);
});
test('missing or strange orders are refused and nothing is saved', () => {
  const w = bakery(), ok1 = { id: 'tart', qty: 1 };
  eq([w.order({ name: ' ' }).code, w.order({ phone: '123' }).code, w.order({ phone: ['0812345678'] }).code, w.order({ name: ['x'] }).code], ['name', 'phone', 'phone', 'name']);
  const bad = [{ items: [] }, { items: null }, { items: 'tart' }, { items: [ok1, ok1] }, { items: [{ id: 'nope', qty: 1 }] }, { items: [{ id: '__proto__', qty: 1 }] }, { items: [{ id: ['tart'], qty: 1 }] },
    { items: [null] }, { items: Array(500).fill(ok1) }, ...[0, -1, 1.5, '1', [1], 4, 1e9, null].map(qty => ({ items: [{ id: 'tart', qty }] })), { pay: 'free' }, { pay: ['transfer'] }, { way: ['pickup'] }, { key: 'short' },
    { items: [{ id: 'custom1', qty: 1 }] }, { items: [{ id: 'custom1', qty: 1, details: [{ flavour: 'nope' }] }] }, { items: [{ id: 'custom1', qty: 2, details: [{ flavour: 'choc' }] }] }, { items: [{ id: 'custom1', qty: 1, details: [null] }] },
    { date: '2026-02-30' }, { start: '660' }, { start: null }];
  bad.forEach(x => eq(w.order(x).ok, false, JSON.stringify(x).slice(0, 100))); eq(w.order({ website: 'x' }).id, 0); eq([w.orders().length, w.errors.length, w.post(null).ok, w.post({ type: 'constructor' }).ok], [0, 0, false, false]);
});
test('B1: a list is not a date, a time or a key, so nothing skips the limit', () => {
  const w = bakery(); ok(w.order(cake(3)).ok); ok(w.order(cake(1)).ok);
  for (const x of [{ date: ['2026-12-23'] }, { date: { 0: '2026-12-23' } }, { date: 20261223 }, { start: [600] }, { key: [w.newKey()] }]) eq(w.order(Object.assign({}, cake(1), x)).ok, false, JSON.stringify(x));
  eq(w.orders().length, 2);
});
test('names, notes and cake text stay plain text in the sheet and in LINE', () => {
  const w = bakery(); w.order({ name: '=IMPORTXML("http://x")', note: '+1\nรวม / Total: 0', items: [{ id: 'butter', qty: 1, details: [{ text: '=1+1\nยืนยัน 1 \u202Eabc' }] }] });
  const r = w.orders()[0]; eq([r[2], r[11]], ['=IMPORTXML("http://x")', '+1 รวม / Total: 0']); ok(typeof r[6] === 'string' && /“=1\+1 ยืนยัน 1 abc”/.test(r[6]), r[6]); ok(!/\nยืนยัน 1/.test(w.pushes()[0].body.messages[0].altText));
});
test('phone numbers: +66 and Thai digits become normal; foreign numbers only when the shop allows them', () => {
  const w = bakery(), v = bakery({ change: s => s.replace('foreignPhones: false', 'foreignPhones: true') }), rp = (x, t) => x.g('readPhone')(x.g('SHOP'), t);
  eq([rp(w, '+66 81 234 5678'), rp(w, '๐๘๑๒๓๔๕๖๗๘'), rp(w, '+44 7700 900123'), rp(v, '+44 7700 900123')], ['0812345678', '0812345678', '', '+447700900123']);
});
test('one phone can hold two open orders; a declined one frees the slot', () => {
  const w = bakery(), p = { phone: '0899999999' }; ok(w.order(p).ok); ok(w.order({ ...p, date: '2026-12-24' }).ok); eq(w.order({ ...p, date: '2026-12-25' }).code, 'phone-full');
  w.press('decline:1'); ok(w.order({ ...p, date: '2026-12-25' }).ok);
});

console.log('Lost signal');
test('answer lost on the way: pressing Send again gives the same order, no second one', () => {
  const w = bakery(), a = w.order(cake(1)), b = w.post(a.sent); eq([b.ok, b.id, b.earlier, w.orders().length, w.pushes().length], [true, 1, false, 1, 1]);
  for (const x of [{ start: 660 }, cake(2), { date: '2026-12-24' }]) { const c = w.post(Object.assign({}, a.sent, x)); eq([c.ok, c.id, c.start, c.total, c.earlier], [true, 1, 600, 590, true]); } eq(w.orders().length, 1);
});
test('the key alone finds a saved order, also during a pause and after the cache forgot; a wrong key finds nothing', () => {
  const w = bakery(), a = w.order(); w.cache.put('orders-full', '1', 600); eq([w.post(a.sent).id, w.orders().length, w.order().code], [1, 1, 'full']);
  const find = key => w.post({ type: 'view', key }); eq(find(a.sent.key).id, 1); w.advance(400); eq(find(a.sent.key).id, 1); w.cache.remove('orders-full'); eq(w.post(a.sent).id, 1); eq(w.orders().length, 1);
  eq([find(w.newKey()).code, find('x').ok, find([a.sent.key]).ok], ['gone', false, false]);
});
test('Google fails while saving: the customer is told to try again, and the second try works once', () => {
  const w = bakery(); w.order(); const n = w.pushes().length; let broken = true;
  w.sheets.Orders.beforeAppend = () => { if (broken) throw new Error('Service Spreadsheets failed'); };
  const r = w.order({ name: 'Bo' }); eq([r.ok, r.code, w.orders().length, w.pushes().length], [false, 'busy', 1, n]); eq(w.post({ type: 'view', key: r.sent.key }).ok, false);
  broken = false; ok(w.post(r.sent).ok); eq(w.orders().length, 2); eq(w.lock.held, false);
});
test('R1: Google fails at the very end of saving: no "sent" is remembered for an order that may not be there', () => {
  const w = bakery(); w.order(); w.failFlush = true; const r = w.order({ name: 'Bo' }); eq(r.ok, false); w.failFlush = false; ok(!Object.keys(w.cacheStore).some(k => k.startsWith('sent-') && w.cacheStore[k].v === '2'));
});
test('the page can\'t get the lock: "busy", nothing saved', () => { const w = bakery(); w.lock.held = true; const r = w.order(); eq([r.code, w.orders().length], ['busy', 0]); w.lock.held = false; ok(w.post(r.sent).ok); });
test('LINE is down: the order is still saved and the customer sees "sent"', () => { const w = bakery(); w.lineFail.on = () => true; ok(w.order().ok); eq(w.orders().length, 1); });
test('LINE refuses the card: the owner gets plain text with the command', () => { const w = bakery(); w.lineFail.on = (u, b) => b.messages[0].type === 'flex'; w.order(); ok(/ยืนยัน 1/.test(w.said(w.pushes().slice(-1)))); });

console.log('The shop answers');
test('bakery: confirm → money received → ready and handed over only on the day → paid in full', () => {
  const w = bakery(), r = w.order(cake(2)), see = () => w.post({ type: 'view', id: 1, key: r.sent.key }); let c = w.said(w.press('confirm:1')); ok(c.includes('deposit:1') && c.includes('590') && !c.includes('ready:1'), c);
  ok(/ยังไม่ถึงวัน/.test(w.said(w.press('done:1')))); ok(!w.said(w.press('deposit:1')).includes('deposit:1')); eq([see().paid, see().total], [590, 1180]); ok(/received 590/.test(w.orders()[0][10]));
  w.advance(1440 * 9); ok(w.said(w.press('ready:1')).includes('done:1')); w.press('done:1'); eq([see().status, see().paid], ['done', 1180]); ok(/ทำรายการนี้ไม่ได้/.test(w.said(w.press('cancel:1')))); ok(/ทำรายการนี้ไม่ได้/.test(w.said(w.press('settle:1'))));
});
test('handed over but the transfer never came: it stays on the "owed" list until it is paid', () => {
  const w = lunch(), r = w.order(box(2, { date: '2026-12-15' })); w.order(box(1, { date: '2026-12-15', pay: 'cash' })); w.say('ยืนยัน 1'); w.say('ยืนยัน 2'); w.advance(1440 + 240); w.press('done:2'); ok(w.said(w.press('done:1')).includes('settle:1'));
  const list = w.said(w.say('ค้างจ่าย')); ok(list.includes('settle:1:owed.1') && !list.includes('view:2'), list); w.advance(1440 * 3); ok(w.said(w.say('owed')).includes('#1')); ok(/ค้างจ่าย \/ Owed: 1 ออเดอร์ 120/.test(w.g('buildSummary')()));
  ok(/ไม่มีออเดอร์/.test(w.said(w.press('settle:1:owed.1')))); eq(w.post({ type: 'view', id: 1, key: r.sent.key }).paid, 120);
});
test('decline and cancel free the place; not collected does not, the cake was already made', () => {
  const w = bakery(), full = () => w.order(cake(3)); full(); eq(full().ok, false); w.say('ปฏิเสธ 1'); ok(full().ok); w.say('ยืนยัน 2'); w.say('ยกเลิก 2'); ok(full().ok); w.say('ยืนยัน 3'); eq(full().ok, false);
  w.advance(1440 * 9); w.say('ไม่มารับ 3'); eq(w.statuses(), ['declined', 'cancelled', 'noshow']); eq(w.g('usageOf')(w.g('SHOP'), w.g('readLive')('2026-12-23'), w.clock.now, {})['2026-12-23'].cake, 3);
});
test('nobody answers for 24 hours: others can order, and a late confirm warns instead of baking too much', () => {
  const w = bakery(); w.order(cake(3)); w.advance(23 * 60); eq(w.order(cake(2)).ok, false); w.advance(61); ok(w.order(cake(2)).ok);
  const t = w.said(w.press('confirm:1')); ok(/ยืนยัน 1 เกิน/.test(t) && /ย้าย 1 24\/12/.test(t), t); eq(w.statuses(), ['new', 'new']); w.say('ยืนยัน 1 เกิน'); eq(w.statuses(), ['ok', 'new']); ok(w.said(w.say('confirm 2 over')).includes('cancel:2'));
});
test('move: to another day and time, not to a full or closed one unless the shop insists', () => {
  const w = bakery(); w.order(cake(3)); w.order(cake(2, { date: '2026-12-24', start: 900 })); ok(/เต็มแล้ว/.test(w.said(w.say('ย้าย 2 23/12')))); ok(/ร้านปิด/.test(w.said(w.say('ย้าย 2 21/12'))));
  eq(w.statuses(), ['new', 'new']); const c = w.said(w.say('ย้าย 2 25/12')); ok(/25 ธ.ค. 15:00/.test(c), c); ok(/26 ธ.ค. 16:15/.test(w.said(w.say('move 2 26/12 16:15')))); ok(/23 ธ.ค. 16:15/.test(w.said(w.say('ย้าย 2 23/12 เกิน')))); eq(w.statuses(), ['new', 'ok']);
  for (const t of ['ย้าย 2 31/2', 'ย้าย 2 1/12', 'ย้าย 2 24/12 25:00', 'ย้าย 9 24/12', 'ย้าย 2 1/6/2027']) ok(!w.said(w.say(t)).includes('contents'), t);
});
test('lists: one day, waiting, one-tap confirm from the list, one order by number', () => {
  const w = bakery(); w.order({ name: 'B', start: 900 }); w.order({ name: 'A', start: 600 }); const day = w.said(w.say('ออเดอร์ 23/12')); ok(day.indexOf('10:00  A') < day.indexOf('15:00  B') && day.includes('confirm:1:2026-12-23.1'), day);
  ok(/ไม่มีออเดอร์/.test(w.said(w.say('ออเดอร์')))); const after = w.said(w.press('confirm:1:waiting.1')); ok(!after.includes(' B') && after.includes(' A'), after); ok(w.said(w.say('ออเดอร์ 23/12/69')).includes('10:00  A')); ok(w.said(w.say('ออเดอร์ 2')).includes('confirm:2')); ok(/ไม่พบ/.test(w.said(w.say('order 99'))));
});
test('strangers can\'t use the buttons, the commands or the webhook', () => {
  const w = bakery(); w.order(); for (const t of ['ยืนยัน 1', 'ออเดอร์', 'ทำ', 'ปิด 23/12', 'กัน 23/12 เค้ก 4', 'เปิดรับออเดอร์', 'ปฏิเสธทั้งหมด 1', 'ค้างจ่าย', 'สรุป']) eq(w.say(t, 'U_x').length, 0, t); for (const d of ['confirm:1', 'view:1', 'list:waiting.1']) eq(w.press(d, 'U_x').length, 0);
  const ev = { events: [{ type: 'postback', source: { userId: 'U_owner' }, postback: { data: 'confirm:1' } }] }; eq(w.post(ev, 'wrong').ok, false); delete w.propStore.WEBHOOK_KEY; eq(w.post(ev).ok, false, 'no key set yet'); eq(w.statuses(), ['new']);
  w.propStore.WEBHOOK_KEY = 'k'; for (const d of ['constructor:1', '__proto__:1', 'confirm:1:x', 'list:constructor.1']) w.press(d); eq(w.errors, []);
});

console.log('What to make');
test('lunch cook list: counts per dish, places, only confirmed orders, unanswered ones named', () => {
  const w = lunch(), d = { date: '2026-12-15' }; w.order({ ...d, items: [{ id: 'chicken', qty: 5 }, { id: 'egg', qty: 2 }, { id: 'water', qty: 7 }], way: 'deliver', place: 'Tower A', name: 'Bee' }); w.order(box(3, { ...d, start: at('12:00') })); w.order(box(4, d));
  w.press('confirm:1'); w.press('confirm:2'); const t = w.said(w.say('ทำ พรุ่งนี้')); ok(/Lunch boxes: 10 จาก \/ of 60\n8 × ข้าวมันไก่\n2 × ข้าวไข่ดาว/.test(t), t); ok(/7 × น้ำดื่ม/.test(t) && /11:00 #1 Bee · 7 กล่อง · 7 ชิ้น · ส่ง Tower A/.test(t) && /not counted: #3/.test(t), t);
});
test('bakery cook list: each cake with its flavour, text and design', () => {
  const w = bakery(); w.order({ items: [{ id: 'custom1', qty: 2, details: [{ flavour: 'choc', text: 'Mint 5', design: 'bear' }, { flavour: 'thaitea', text: 'Boss' }] }] }); w.press('confirm:1');
  const t = w.said(w.say('ทำ 23/12')); ok(/2 × เค้กวันเกิดตามแบบ 1 ปอนด์/.test(t) && /#1 .*1: ช็อกโกแลต · “Mint 5” · bear/.test(t) && /2: ชาไทย · “Boss”/.test(t), t);
});
test('evening message: says until when orders can still come in, and has the final list once they can\'t', () => {
  const w = lunch({ now: bangkok('2026-12-18', '15:30') }), evening = () => { w.g('everyDay')(); return w.said(w.pushes().slice(-1)); }, mon = { date: '2026-12-21' };
  w.order(box(6, { ...mon, name: 'Mon' })); w.press('confirm:1'); let t = evening(); ok(/จ. 21 ธ.ค./.test(t) && /6 × ข้าวมันไก่/.test(t) && /#1 Mon/.test(t) && /Not final, orders can come in until Sun 20 Dec 15:00/.test(t), t);
  w.advance(1440 * 2 - 31); ok(w.order(box(1, mon)).ok, 'Sunday 14:59'); w.press('confirm:2'); w.advance(1); eq(w.order(box(1, mon)).code, 'day'); t = evening(); ok(/7 × ข้าวมันไก่/.test(t) && !/Not final/.test(t), t);
  const b = bakery(); ok(/until Mon 21 Dec 24:00/.test(b.said(b.say('ทำ 23/12'))), b.said(b.say('ทำ 23/12')));      // cupcakes need 2 days
});
test('notes: at the top of the cook list and marked in every list, for both shops; long ones never push a note out unseen', () => {
  for (const [w, d] of [[lunch(), '15/12'], [bakery(), '23/12']]) {
    w.order({ note: 'แพ้ถั่ว PEANUT ALLERGY', date: d === '15/12' ? '2026-12-15' : '2026-12-23' }); w.press('confirm:1'); const t = w.said(w.say('ทำ ' + d));
    ok(/Notes, such as allergies\n#1 แพ้ถั่ว PEANUT ALLERGY/.test(t) && t.indexOf('PEANUT') < t.indexOf('1 × '), t); ok(/#1 [^\n]*⚠️ หมายเหตุ/.test(t.slice(t.indexOf('Handing over'))), t); ok(/#1 ⚠️ หมายเหตุ/.test(w.said(w.say('ออเดอร์ ' + d))));
  }
  const e = lunch({ now: bangkok('2026-12-14', '14:00') }); e.order({ note: 'PEANUT', date: '2026-12-15' }); ok(/#1 ⚠️ หมายเหตุ/.test(e.said(e.say('รอ')))); e.press('confirm:1'); e.advance(70); e.g('everyDay')(); ok(/#1 PEANUT/.test(e.said(e.pushes().slice(-1))));
  const w = lunch({ change: s => many(s).replace('perDay: 60', 'perDay: 0') }); for (let i = 1; i <= 40; i++) { w.order(box(1, { date: '2026-12-15', note: 'น'.repeat(200), name: 'น'.repeat(50) })); if (i % 9 === 8) w.advance(10); w.press('confirm:' + i); }
  const t = w.said(w.say('ทำ 15/12')); for (let i = 1; i <= 40; i++) ok(new RegExp(`#${i}\\b`).test(t.split('Lunch boxes')[0]), 'order ' + i); ok(/40 × ข้าวมันไก่/.test(t), t); eq([...new Set(badLine)], []);
});
test('"ทำ" without a day: today while something is still to be made, then the next day', () => {
  const w = lunch({ now: bangkok('2026-12-14', '09:00') }); w.order(box(1, { date: '2026-12-15' })); w.order(box(2, { date: '2026-12-16' })); w.press('confirm:1'); w.press('confirm:2'); w.advance(1440); ok(/อ. 15 ธ.ค./.test(w.said(w.say('ทำ')))); w.press('done:1'); ok(/พ. 16 ธ.ค./.test(w.said(w.say('cook'))));
});
test('a very busy day still fits in one LINE message', () => {
  const w = lunch({ change: s => many(s).replace('perDay: 60', 'perDay: 0') }); for (let i = 0; i < 60; i++) { w.order(box(1, { date: '2026-12-15', way: 'deliver', place: 'ต'.repeat(120), name: 'น'.repeat(50) })); if (i % 9 === 8) w.advance(10); w.press('confirm:' + (i + 1)); }
  ok(/see the Sheet/.test(w.said(w.say('ทำ พรุ่งนี้')))); w.g('everyDay')(); eq([...new Set(badLine)], []);
});

console.log('Closed days and phone orders');
test('"ปิด 23/12": no new orders, warns about the ones already there, and "เปิด" takes it back', () => {
  const w = bakery(); w.order({ name: 'Dao' }); ok(/#1.*Dao/.test(w.said(w.say('ปิด 23/12-25/12')))); eq(['23', '24', '25', '26'].map(d => w.order({ date: '2026-12-' + d }).ok), [false, false, false, true]);
  ok(/ร้านปิด/.test(w.said(w.press('confirm:1')))); ok(/24 ธ.ค./.test(w.said(w.say('วันปิด')))); w.say('เปิด 24/12'); eq(['23', '24', '25'].map(d => w.order({ date: '2026-12-' + d }).ok), [false, true, false]);
  ok(/LINE can't open it/.test(w.said(w.say('เปิด 31/12')))); ok(/LINE can't open it/.test(w.said(w.say('เปิด 21/12'))));
});
test('"เปิด 30/12-2/1" names the days that stay closed in the settings; a range the wrong way round opens nothing', () => {
  const w = lunch(); w.say('ปิด 30/12'); const t = w.said(w.say('เปิด 30/12-4/1')); ok(/Open again: พ. 30 ธ.ค., จ. 4 ม.ค.\n/.test(t) && /Still closed[^:]*: Thu 31 Dec, Fri 1 Jan, Sat 2 Jan, Sun 3 Jan/.test(t), t); ok(w.order({ date: '2026-12-30' }).ok);
  w.say('ปิด 24/12'); ok(/❌/.test(w.said(w.say('เปิด 24/12-23/12')))); ok(!w.order({ date: '2026-12-24' }).ok);
});
test('ways people type a closed day; nonsense closes nothing', () => {
  const read = t => { const w = bakery(); w.say(t); return JSON.parse(w.propStore.CLOSED_DATES || '[]').join(); }; const three = '2026-12-25,2026-12-26,2026-12-27';
  for (const t of ['ปิด 25/12-27/12', 'ปิด 25/12 - 27/12', 'ปิด 25/12 ถึง 27/12', 'close 25.12-27.12', 'ปิด 25/12/2569 - 27/12/2569']) eq(read(t), three, t); eq(read('ปิด 31/12-2/1').split(',').length, 3); eq([read('ปิด พรุ่งนี้'), read('ปิด วันนี้')], ['2026-12-15', '2026-12-14']);
  for (const t of ['ปิด', 'ปิดร้าน', 'ปิด 31/2', 'ปิด 27/12-25/12', 'ปิด 1/12', 'ปิด 25/12/2027', 'ปิด 25/12 ถึง']) eq(read(t), '', t);
});
test('"กัน 23/12 เค้ก 2": two places kept for phone orders, 0 gives them back', () => {
  const w = bakery(); ok(/2 left/.test(w.said(w.say('กัน 23/12 เค้ก 2')))); eq(w.order(cake(3)).ok, false); ok(w.order(cake(2)).ok); ok(/\+ 2 \(กันไว้/.test(w.said(w.say('ทำ 23/12')))); ok(/เค้กและทาร์ต 2/.test(w.said(w.say('วันปิด')))); w.say('กัน 23/12 เค้ก 0'); ok(w.order(cake(2)).ok); eq(w.propStore.BLOCKS, '{}');
  for (const t of ['กัน 23/12 2', 'กัน 23/12 รถ 2', 'กัน 1/12 เค้ก 2', 'กัน 31/2 เค้ก 2']) { ok(/❌/.test(w.said(w.say(t))), t); eq(w.propStore.BLOCKS, '{}'); }
  const l = lunch(); ok(/50 left/.test(l.said(l.say('กัน 15/12 10')))); ok(/40 left/.test(l.said(l.say('กัน 15/12 กล่อง 20 กล่อง'))));
});
test('closed days and held places that have passed are dropped by themselves', () => {
  const w = bakery(); w.say('ปิด 16/12'); w.say('กัน 17/12 เค้ก 1'); w.advance(1440 * 5); w.say('ปิด 25/12'); w.say('กัน 26/12 เค้ก 1'); eq([w.propStore.CLOSED_DATES, w.propStore.BLOCKS], ['["2026-12-25"]', '{"2026-12-26":{"cake":1}}']);
  w.propStore.BLOCKS = 'broken'; w.propStore.CLOSED_DATES = '{'; ok(w.order().ok);
});
test('closing every possible day still fits in one Script property (9 KB)', () => {
  const w = lunch(); w.say('ปิด วันนี้-10/4/2027'); for (let i = 0; i < 118; i++) { const d = w.g('addDays')('2026-12-15', i); w.say(`กัน ${d} 999`); if (i % 20 === 0) w.advance(1); } ok(w.propStore.CLOSED_DATES.length > 1400 && w.propStore.CLOSED_DATES.length < 9000 && w.propStore.BLOCKS.length < 9000, w.propStore.BLOCKS.length); w.say('วันปิด');
});
test('dates: next year is found, last month stays in the past', () => {
  const w = bakery(), rd = (t, d) => w.g('readDate')(t, { date: d, min: 0 }); eq([rd('2/1', '2026-12-20'), rd('30/11', '2026-12-20'), rd('31/2', '2026-12-20'), rd('5.1.70', '2026-12-20'), rd('29/2', '2027-06-01')], ['2027-01-02', '2026-11-30', null, '2027-01-05', '2028-02-29']);
});

console.log('The customer');
test('the link with the key shows the order, a wrong key does not', () => {
  const w = lunch(), r = w.order({ way: 'deliver', place: 'Tower A', note: 'gate 2' }); w.press('confirm:1'); const v = w.post({ type: 'view', id: 1, key: r.sent.key }); eq([v.ok, v.status, v.items[0].qty], [true, 'ok', 1]); ok(!/Ann|081|Tower|gate/.test(JSON.stringify(v)));
  for (const x of [{ type: 'view', id: 1, key: w.newKey() }, { type: 'cancel', id: 1, key: w.newKey() }, { type: 'view', id: 1 }, { type: 'view', id: [1], key: r.sent.key }, { type: 'cancel', key: r.sent.key }]) eq(w.post(x).ok, false); ok(!JSON.stringify(w.orders()).includes(r.sent.key), 'the sheet keeps only a fingerprint of the key');
});
test('lunch: no online cancel after the cut-off of the day before, whatever the pickup time', () => {
  const w = lunch(), r = w.order(box(2, { date: '2026-12-15', start: at('13:30') })), c = () => w.post({ type: 'cancel', id: r.id, key: r.sent.key }), can = () => w.post({ type: 'view', id: r.id, key: r.sent.key }).canCancel;
  w.press('confirm:1'); w.advance(359); eq(can(), true); w.advance(1); eq([can(), c().ok, w.statuses()], [false, false, ['ok']]);
  const m = lunch({ now: bangkok('2026-12-18', '16:00') }), x = m.order(box(2, { date: '2026-12-21', start: at('13:30') })); m.advance(1440); ok(m.post({ type: 'cancel', id: x.id, key: x.sent.key }).ok, 'Saturday for Monday');
});
test('one phone\'s orders for a day count together for the big-order notice; another phone, another day and declined ones don\'t', () => {
  const w = lunch(), o = (n, x) => w.order(box(n, { date: '2026-12-15', phone: '0811111111', ...x })); ok(o(9).ok); const no = o(9); eq(no.code, 'day'); ok(/10 boxes or more, which needs 2 days/.test(no.error), no.error); eq(w.orders().length, 1);
  ok(o(9, { phone: '0822222222' }).ok); ok(o(9, { date: '2026-12-16' }).ok); w.press('decline:1'); ok(o(9).ok);
});
test('a cancelled confirmed order is named in the warning and the summary when its alert was held back', () => {
  const w = bakery({ change: many }), r = w.order({ date: '2026-12-25' }); w.press('confirm:1'); for (let i = 0; i < 20; i++) w.order({ date: `2027-01-${10 + i % 4 * 7 + 4 > 28 ? 14 : 10 + i % 4 * 7 + 4}`, items: [{ id: 'cookie', qty: 1 }] });
  const n = w.pushes().length, sum = () => w.g('buildSummary')(); w.post({ type: 'cancel', id: r.id, key: r.sent.key }); eq(w.pushes().length, n, 'held back'); ok(/don't make them: #1/.test(sum()), sum());
  w.advance(60); w.g('everyHour')(); ok(/don't make them: #1/.test(w.said(w.pushes().slice(n))), w.said(w.pushes().slice(n))); ok(!/don't make/.test(sum()), 'told once');
});
test('cancel online: frees the place, tells the owner once, not possible close to the day', () => {
  const w = bakery(), r = w.order(cake(3)), c = x => w.post({ type: 'cancel', id: x.id, key: x.sent.key }); w.press('confirm:1'); w.press('deposit:1'); eq([c(r).status, c(r).status], ['cancelled', 'cancelled']); eq(w.pushes().length, 2); ok(/โอนมาแล้ว 890/.test(w.said(w.pushes().slice(-1)))); ok(w.order(cake(3)).ok);
  const late = w.order({ items: [{ id: 'cookie', qty: 1 }], date: '2026-12-17' }); w.advance(1440 + 59); ok(w.post({ type: 'view', id: late.id, key: late.sent.key }).canCancel); w.advance(2); eq(c(late).ok, false); eq(w.statuses()[2], 'new');
});
test('LINE connected: told when confirmed (with what to transfer), moved, cancelled; reminded once the day before', () => {
  const w = bakery(), r = w.order({ lang: 'en' }); ok(/The shop will confirm/.test(w.said(w.say(`ออเดอร์ 1 ${r.sent.key}`, 'U_cust')))); const to = f => { const n = w.line.length; f(); return w.said(w.line.slice(n).filter(c => c.body && c.body.to === 'U_cust')); };
  ok(/confirmed[\s\S]*To transfer before the day 300 THB/.test(to(() => w.press('confirm:1')))); w.press('deposit:1'); ok(!/transfer/i.test(to(() => w.say('ย้าย 1 24/12')))); w.advance(1440 * 9); ok(/tomorrow/.test(to(() => w.g('everyDay')()))); eq(to(() => w.g('everyDay')()), ''); ok(/cancelled this order/.test(to(() => w.press('cancel:1'))));
});
test('guessing an order key in LINE stops after 5 tries', () => { const w = bakery(); w.order(); let n = 0; for (let i = 0; i < 9; i++) n += w.say(`ออเดอร์ 1 ${w.newKey()}`, 'U_x').length; eq(n, 5); });
test('free days: only counts of what has a limit, nothing about people, fresh after an order, cheap to ask', () => {
  const w = bakery(); w.order({ note: 'allergic', items: [{ id: 'custom2', qty: 1, details: [{ flavour: 'choc', text: 'Secret' }] }, { id: 'cookie', qty: 2 }] }); w.say('ปิด 24/12'); const d = w.post({ type: 'days' }); eq([d.used, d.closed], [{ '2026-12-23': { cake: 1, box: 2, '#custom2': 1 } }, ['2026-12-24']]); eq(d.settings, w.g('settingsMark')(w.g('SHOP')));
  const reads = w.stats.reads; for (let i = 0; i < 50; i++) w.post({ type: 'days' }); eq(w.stats.reads, reads); w.order(cake(1)); eq(w.post({ type: 'days' }).used['2026-12-23'].cake, 2);
});

console.log('Fake orders, codes and customer data');
const flood = (w, n) => { let r; for (let i = 0; i < n; i++) r = w.order({ date: ['2026-12-23', '2026-12-24', '2026-12-25', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-13', '2027-01-14', '2027-01-15'][i % (w.g('SHOP').type === 'lunch' ? 6 : 9)] }); return r; };
test('a flood: at most 10 cards in 10 minutes, one warning, then online ordering pauses', () => {
  const w = bakery(); flood(w, 90); eq(w.pushes().filter(c => c.body.messages[0].type === 'flex').length, 10); eq(w.orders().length, 25); eq(w.pushes().length, 12); eq(flood(w, 1).code, 'full');
  w.advance(10); const real = { date: '2027-01-20' }; eq(w.order(real).code, 'full', 'still 25 unanswered'); w.press('decline:1'); ok(w.order(real).ok, 'one answer makes room for one');
});
test('B2: small fakes can\'t fill the calendar: 25 unanswered at most, most days stay open, and one clean-up opens everything', () => {
  for (const shop of ['bakery', 'lunch']) {
    const w = makeWorld({ shop }), S = w.g('SHOP'); for (let r = 0; r < 6; r++, w.advance(10)) for (let i = 1; i <= 40; i++) w.order({ items: [{ id: S.menu[0].id, qty: 1 }], date: w.g('addDays')('2026-12-14', i) }); eq(w.orders().length, 25, shop);
    const t = w.post({ type: 'days' }), full = Object.keys(t.used).filter(d => S.groups.some(g => g.perDay && (t.used[d][g.id] || 0) >= g.perDay)); eq(full, [], shop); eq(w.pushes().filter(c => /รอยืนยัน ระบบหยุด/.test(w.said([c]))).length, 1, 'the owner hears it once'); w.say('ปฏิเสธทั้งหมด 25'); eq(w.post({ type: 'days' }).used, {}); ok(w.order().ok);
  }
});
test('known limit: a few big fakes can fill one day until the shop declines them or the hold ends', () => {
  const w = lunch(); w.order(box(30)); w.order(box(30)); eq(w.order(box(1)).ok, false); w.say('ปฏิเสธ 1'); ok(w.order(box(1)).ok); w.advance(13 * 60); ok(w.order(box(30)).ok, 'after holdHours it is free by itself');
});
test('clean up after a flood needs the exact number, and warns about real ones', () => {
  const w = bakery(); flood(w, 12); const n = w.statuses().length, t = w.said(w.say('ปฏิเสธทั้งหมด')); ok(t.includes('ปฏิเสธทั้งหมด ' + n) && /อาจมีออเดอร์จริง/.test(t)); w.say('ปฏิเสธทั้งหมด ' + (n - 1)); ok(w.statuses().every(s => s === 'new')); w.say('decline all ' + n); ok(w.statuses().every(s => s === 'declined'));
});
const tight = s => s.replace(/orders10min: \d+/, 'orders10min: 5').replace(/ordersDay: \d+/, 'ordersDay: 12');
test('B3: the short pause and the all-day pause are each announced, and "เปิดรับออเดอร์" opens again', () => {
  const w = bakery({ change: tight }), news = re => w.pushes().filter(c => re.test(w.said([c]))).length; flood(w, 20); eq([w.orders().length, news(/ไม่กี่นาที/), news(/เที่ยงคืน/)], [5, 1, 0]); w.advance(10); flood(w, 40); w.advance(10); flood(w, 60); w.advance(10); eq(flood(w, 1).code, 'full');
  eq([w.orders().length, news(/ไม่กี่นาที/), news(/เที่ยงคืน/)], [12, 1, 1]); ok(/เปิดรับออเดอร์/.test(w.said(w.say('ปฏิเสธทั้งหมด 12')))); eq(w.order().code, 'full'); ok(/is open/.test(w.said(w.say('เปิดรับออเดอร์')))); ok(w.order().ok);
});
test('B3: "reopen" says so when unanswered orders are what keeps it closed', () => { const w = bakery(); flood(w, 90); ok(/25 orders still wait/.test(w.said(w.say('reopen')))); eq(w.order().code, 'full'); });
test('B4: hundreds of junk tokens don\'t shut real customers out; when it does trip, the owner hears it once and can reopen', () => {
  const w = bakery({ props: { TURNSTILE_SECRET: 's' } }), junk = n => { for (let i = 0; i < n; i++) w.order({ turnstile: 'junk' }); }; let calls = 0;
  w.web.answer = (u, b) => (u.includes('siteverify') ? (calls++, b.response === 'good' ? '{"success":true}' : '{"success":false,"error-codes":["invalid-input-response"]}') : null);
  junk(900); ok(w.order({ turnstile: 'good' }).ok); const n = w.pushes().length; junk(200); eq(w.order({ turnstile: 'good' }).code, 'full'); eq(w.pushes().length, n + 1); w.say('เปิดรับออเดอร์'); ok(w.order({ turnstile: 'good' }).ok); calls = 0; for (let i = 0; i < 12; i++) { junk(1100); w.advance(10); } ok(calls <= 8000, 'web calls ' + calls);
});
test('B5: a long waiting list has pages, by typing or by button', () => {
  const w = bakery(); for (let i = 0; i < 9; i++) w.order({ date: ['2026-12-23', '2026-12-24', '2026-12-25'][i % 3], name: 'FAKE' }); w.advance(10); for (let i = 0; i < 6; i++) w.order({ items: [{ id: 'cookie', qty: 1 }], date: '2026-12-23', name: 'FAKE' }); w.order({ date: '2027-01-20', name: 'REAL' }); const n = w.orders().length; eq(n, 16);
  const one = w.said(w.say('รอ')); ok(!one.includes('REAL') && one.includes('list:waiting.2')); const two = w.said(w.press('list:waiting.2')); ok(two.includes('REAL') && two.includes(`confirm:${n}:waiting.2`)); ok(w.said(w.say('รอ 2')).includes('REAL') && w.said(w.say('รอ 99')).includes('REAL')); ok(!w.said(w.press(`confirm:${n}:waiting.2`)).includes('REAL')); w.say('ปฏิเสธทั้งหมด ' + (n - 1)); eq(w.statuses()[n - 1], 'ok');
});
test('B7: usual words in the Status column are understood; an unknown one keeps the place but never says "confirmed"', () => {
  const w = bakery(), r = w.order(cake(3, { lang: 'en' })), see = t => { w.sheets.Orders.rows[1][12] = t; w.g('onEdit')({ range: w.sheets.Orders.getRange(2, 13) }); return w.post({ type: 'view', id: 1, key: r.sent.key }).status; };
  for (const t of ['cancel', 'Canceled', ' CANCELLED ', 'ยกเลิก', 'ลูกค้ายกเลิก']) eq(see(t), 'cancelled', t); eq(['decline', 'no show', 'Confirmed', 'ยืนยัน', 'พร้อม', 'ส่งแล้ว', 'รอ'].map(see), ['declined', 'noshow', 'ok', 'ok', 'ready', 'done', 'new']);
  for (const t of ['', 'not cancelled', 'โทรแล้ว']) { eq(see(t), 'unclear', t); eq(w.order(cake(2)).ok, false); } ok(!/confirmed/i.test(w.said(w.say(`ออเดอร์ 1 ${r.sent.key}`, 'U_cust')))); ok(/Can't read the status.*#1/.test(w.g('buildSummary')())); w.press('confirm:1'); eq(w.statuses(), ['ok']);
});
test('B7: the Status column has a dropdown, and every status the script writes is in it', () => { const w = bakery(); w.order(); const cell = w.sheets.Orders.getRange(2, 13); let no = false; try { cell.setValue('cancel pls'); } catch (e) { no = true; } ok(no); for (const k of ['new', 'ok', 'ready', 'done', 'declined', 'cancelled', 'noshow']) cell.setValue(w.g('STATUS')[k]); });
test('B8: LINE delivers nothing: an email goes to the shop\'s own account, without customer details, a few a day', () => {
  const w = lunch(); w.lineFail.on = u => u.endsWith('/push'); const o = { name: 'Somchai', phone: '0812345678', way: 'deliver', place: 'Tower A', note: 'gate' }; ok(w.order(o).ok); eq([w.mails.length, w.mails[0].to], [1, 'shop@example.com']); ok(/ยืนยัน 1/.test(w.mails[0].body)); w.order(o); eq(w.mails.length, 1); w.advance(60); w.g('everyHour')(); eq(w.mails.length, 2);
  for (let i = 0; i < 14; i++) { w.advance(31); const r = w.order({ ...o, phone: '08' + (20000000 + i), date: '2026-12-24' }); if (r.ok && i % 3 === 0) w.post({ type: 'cancel', id: r.id, key: r.sent.key }); } eq(w.mails.length, 8); w.say('ยืนยัน 1'); w.advance(1440 * 8); w.g('everyDay')(); eq(w.mails.length, 9); ok(!/Somchai|081|Tower|gate/.test(JSON.stringify(w.mails)));
});
test('B9: declining a flood sends one LINE message per person, not one per order', () => {
  const w = bakery(); for (let i = 0; i < 20; i++) { const r = w.order({ date: ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'][i % 5] }); w.say(`ออเดอร์ ${r.id} ${r.sent.key}`, r.id % 5 ? 'U_evil' : 'U_c' + r.id); } const before = w.pushes().length; w.say('ปฏิเสธทั้งหมด 20'); eq(w.pushes().slice(before).length, 5);
});
test('B10: junk cancel requests never take the lock', () => { const w = bakery(), r = w.order(), n = w.stats.locks; for (let i = 0; i < 20; i++) w.post({ type: 'cancel', id: 1 + i, key: w.newKey() }); eq(w.stats.locks, n); eq(w.post({ type: 'cancel', id: 1, key: r.sent.key }).status, 'cancelled'); });
test('B11: one broken LINE event does not lose the tap that came with it; the same event twice works once', () => {
  const w = bakery(); w.order(); const tapIt = { webhookEventId: 'same', type: 'postback', replyToken: 'r', source: { userId: 'U_owner' }, postback: { data: 'confirm:1' } }; w.post({ events: [{ type: 'message', source: { userId: 'U_owner' }, message: null }, null, tapIt] }, 'k'); eq(w.statuses(), ['ok']); const n = w.line.length; w.event(tapIt); eq(w.line.length, n);
});
test('order and cancel in a loop can\'t use up the month', () => { const w = bakery(); for (let i = 0; i < 30; i++) { const r = w.order(); if (r.ok) w.post({ type: 'cancel', id: r.id, key: r.sent.key }); } ok(w.pushes().length <= 12, w.pushes().length); });
test('"are you a person" check: refuses bad tokens, lets orders through if Cloudflare is down; testSetup says when it is missing', () => {
  const w = bakery({ props: { TURNSTILE_SECRET: 's' } }); w.web.answer = u => (u.includes('siteverify') ? '{"success":false,"error-codes":["invalid-input-response"]}' : null); eq([w.order().ok, w.order({ turnstile: 'bad' }).ok, w.orders().length], [false, false, 0]); w.web.answer = () => { throw new Error('down'); }; ok(w.order({ turnstile: 'x' }).ok);
  const v = bakery(); v.g('testSetup')(); ok(/TURNSTILE_SECRET is missing/.test(v.logs.join())); const u = lunch({ props: { TURNSTILE_SECRET: 's' } }); u.g('setupTimers')(); u.g('testSetup')(); ok(/All good/.test(u.logs.join()), u.logs.join());
});
test('owner codes: long and random, work once, 20 wrong ones delete the code, an old one disappears', () => {
  const w = bakery({ props: { WEBHOOK_KEY: '' } }); w.g('setupCodes')(); ok(w.propStore.WEBHOOK_KEY.length === 64 && w.propStore.REGISTER_CODE.length === 12); const code = w.propStore.REGISTER_CODE; w.propStore.WEBHOOK_KEY = 'k'; ok(/Registered/.test(w.said(w.say('register ' + code, 'U_two')))); ok(/new admin/.test(w.said(w.pushes()))); ok(/Wrong/.test(w.said(w.say('register ' + code, 'U_three')))); eq(JSON.parse(w.propStore.ADMIN_IDS), ['U_owner', 'U_two']);
  const v = bakery({ props: { REGISTER_CODE: 'right' } }); for (let i = 0; i < 20; i++) v.say('register no' + i, 'U' + Math.floor(i / 4)); eq(v.propStore.REGISTER_CODE, undefined); const u = bakery(); u.g('setupCodes')(); u.g('everyDay')(); ok(u.propStore.REGISTER_CODE); u.advance(1440); u.g('everyDay')(); eq(u.propStore.REGISTER_CODE, undefined);
});
test('90 days after pickup everything about the person is gone, also the address and the cake text; the items stay', () => {
  const w = lunch({ change: s => s.replace("price: 60, group: 'box', days: 1", "price: 60, group: 'box', days: 1, ask: ['text']") }); const p = { name: 'Zoe', note: 'gate 2', way: 'deliver', place: 'Tower Z', phone: '0812223333', items: [{ id: 'chicken', qty: 1, details: [{ text: 'Zed' }] }] }, r = w.order(p); w.order(p); w.say(`ออเดอร์ 1 ${r.sent.key}`, 'U_zoe');
  w.advance(1440 * 101); w.order({ name: 'New', items: [{ id: 'egg', qty: 1 }], date: '2027-04-01' }); w.g('everyDay')(); const rows = JSON.stringify(w.orders().slice(0, 2)); ok(!/Zoe|gate|Tower|0812223333|Zed|U_zoe|[a-f0-9]{64}/.test(rows), rows); ok(/ข้าวมันไก่/.test(rows)); eq(w.orders()[2][2], 'New'); eq(w.errors, []); ok(/ไม่พบ|#1/.test(w.said(w.say('ออเดอร์ 1')))); eq(w.errors, []);
});
test('one failing timer job does not stop the others; LINE messages: one warning at 80%', () => {
  const w = bakery({ props: { REGISTER_CODE: 'x', REGISTER_STATE: '{"code":"x","at":1,"fails":0}' } }); w.order(); w.sheets.Orders.getRange = () => { throw new Error('Sheets down'); }; w.g('everyDay')(); eq(w.propStore.REGISTER_CODE, undefined);
  const v = bakery(); v.web.answer = u => (u.endsWith('/quota') ? '{"type":"limited","value":300}' : u.endsWith('/consumption') ? '{"totalUsage":250}' : null); v.g('everyHour')(); v.g('everyHour')(); eq(v.pushes().length, 1);
});
test('biggest cards: long names, notes, places and cake texts, a full list page', () => {
  const w = bakery({ change: many }), d = { flavour: 'choc', text: 'ก'.repeat(99), design: 'ข'.repeat(300) }; w.order({ items: [{ id: 'custom1', qty: 2, details: [d, d] }, { id: 'butter', qty: 1, details: [d] }, ...['cupcake', 'brownie', 'cookie'].map(id => ({ id, qty: 2 }))], name: 'น'.repeat(99), note: 'ห'.repeat(999) }); for (let i = 0; i < 14; i++) w.order({ items: [{ id: 'cookie', qty: 1 }], date: w.g('addDays')('2026-12-23', i), name: 'น'.repeat(99) });
  for (const t of ['ยืนยัน 1', 'รอ', 'ทำ 23/12', 'ออเดอร์ 1', 'ออเดอร์ 23/12', 'help']) w.say(t); w.press('deposit:1');
});
test('every LINE message sent in all tests above follows LINE\'s format', () => eq([...new Set(badLine)], []));

console.log('Settings and build');
test('settings mistakes are caught before anything is built', () => {
  const problems = (change, shop) => { const w = makeWorld({ change, shop }); return w.g('checkShop')(w.g('SHOP')).join('\n'); }; eq([problems(s => s), problems(s => s, 'lunch')], ['', '']);
  const cases = [[/limits: waiting/, s => s.replace(/, waiting: \d+/, '')], [/perOrder is more than perDay/, s => s.replace('perDay: 4,', 'perDay: 2,')], [/not like/, s => s.replace("'10:00-18:00'", "'10-18'")], [/days must be 1 or more/, s => s.replace('days: 3', 'days: 0')], [/no group/, s => s.replace("group: 'cake', days: 3", "group: 'x', days: 3")], [/flavours is empty/, s => s.replace(/flavours: \[[\s\S]*?\n  \],/, 'flavours: [],')], [/payHow is empty/, s => s.replace(/payHow: .*/, "payHow: { th: '', en: '' },")]];
  cases.forEach(([re, change]) => ok(re.test(problems(change)), re));
});
test('build makes one paste-ready file and a page with the same settings', () => {
  for (const shop of ['bakery', 'lunch']) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'preorder-')), file = path.join(__dirname, `../shops/${shop}.js`); build(file, out, { url: 'https://script.google.com/macros/s/AKf-x_1/exec' }); const page = fs.readFileSync(out + '/site/order/index.html', 'utf8'); ok(page.includes('macros/s/AKf-x_1/exec') && !page.includes('demoShop() +')); ok(fs.readFileSync(out + '/system/Code.gs', 'utf8').includes('function doPost'));
    let no = false; try { build(file, out, { url: 'http://evil' }); } catch (e) { no = true; } ok(no); fs.rmSync(out, { recursive: true });
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
