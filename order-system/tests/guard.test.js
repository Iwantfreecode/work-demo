// Fake orders, junk codes and old customer data.
// Run from anywhere: node order-system/tests/guard.test.js   (needs Node 18+, nothing to install)
const { makeWorld } = require('./sim');
const dir = process.argv[2] || require('path').join(__dirname, '..');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

const pushes = w => w.line.filter(c => c.url.endsWith('/message/push'));
const cards = w => pushes(w).filter(c => c.body.messages[0].type === 'flex');
const texts = w => pushes(w).filter(c => c.body.messages[0].type === 'text').map(c => c.body.messages[0].text);
let nextPhone = 0;
const phone = () => '08' + String(10000000 + nextPhone++);
const flood = (w, n, extra) => { let last; for (let i = 0; i < n; i++) last = w.order(Object.assign({ phone: phone() }, extra)); return last; };
const later = (date, time) => ({ pickup: { type: 'later', date, time } });
const quota = (used, limit) => url => (url.endsWith('/quota') ? JSON.stringify({ type: 'limited', value: limit })
  : url.endsWith('/consumption') ? JSON.stringify({ totalUsage: used }) : null);

console.log('Alert limit');
test('a normal day: 15 orders in 10 minutes all alert, no warning', () => {
  const w = makeWorld(dir);
  flood(w, 15);
  eq([cards(w).length, texts(w).length], [15, 0]);
});
test('over the limit: every order is still saved, one warning instead of cards', () => {
  const w = makeWorld(dir);
  const r = flood(w, 40);
  eq(r.ok, true);
  eq(w.rows.length - 1, 40, 'saved');
  eq(cards(w).length, 15, 'cards');
  eq(texts(w).length, 1, 'warnings');
  ok(/Unusually many orders/.test(texts(w)[0]));
});
test('alerts come back in the next 10 minutes', () => {
  const w = makeWorld(dir);
  flood(w, 20);
  w.advance(10);
  flood(w, 1);
  eq(cards(w).length, 16);
});
test('orders held back after a warning are reported an hour later by the timer', () => {
  const w = makeWorld(dir);
  flood(w, 40);
  w.advance(30); w.g('sendStartAlerts')();
  eq(texts(w).length, 1, 'too early');
  w.advance(31); w.g('sendStartAlerts')();
  eq(texts(w).length, 2);
  ok(/: 24 alert/.test(texts(w)[1]), texts(w)[1]);       // 25 held back, the first warning told about 1
  w.advance(61); w.g('sendStartAlerts')();
  eq(texts(w).length, 2, 'nothing new to report');
});
test('a flood all day long costs at most 71 LINE messages per owner', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 3, 17, 0) });      // midnight in Bangkok
  for (let t = 0; t < 1439; t++) { flood(w, 3, later('2026-12-07', '10:00')); if (t % 5 === 0) w.g('sendStartAlerts')(); w.advance(1); }
  ok(pushes(w).length <= 71, 'pushes ' + pushes(w).length);
  ok(w.rows.length - 1 <= 1000, 'rows ' + w.rows.length);
});
test('a new day starts from zero', () => {
  const w = makeWorld(dir);
  for (let i = 0; i < 8; i++) { flood(w, 15, later('2026-12-08', '10:00')); w.advance(10); }
  eq(cards(w).length, 60, 'day limit');
  w.advance(1440);
  flood(w, 1);
  eq(cards(w).length, 61);
});
test('fake "later" orders can\'t get around the limit with their second alert', () => {
  const w = makeWorld(dir);
  flood(w, 40, later('2026-12-04', '12:00'));
  w.advance(106);                                         // 11:46, all 40 start alerts are due
  w.g('sendStartAlerts')();
  eq(cards(w).length, 30, '15 first alerts + 15 start alerts');
});
test('an accepted order always gets its start alert, even in a flood', () => {
  const w = makeWorld(dir);
  w.order(later('2026-12-04', '12:00'));
  w.lineText('U_owner', 'accept 1');
  w.advance(106);
  flood(w, 40);
  const before = cards(w).length;
  w.g('sendStartAlerts')();
  eq(cards(w).length, before + 1);
});
test('start alerts LINE refused are retried without using up the day\'s alerts', () => {
  const w = makeWorld(dir);
  w.order(later('2026-12-04', '12:00'));
  w.advance(106);
  w.lineFail.on = true;
  for (let i = 0; i < 10; i++) w.g('sendStartAlerts')();
  eq(JSON.parse(w.propStore.GUARD).alerts, 1);
  w.lineFail.on = false;
  const before = cards(w).length;
  w.g('sendStartAlerts')();
  eq(cards(w).length, before + 1);
});
test('a broken GUARD value does not stop orders', () => {
  ['nonsense', 'null', '5'].forEach(GUARD => {
    const w = makeWorld(dir, { props: { GUARD } });
    eq(w.order().ok, true, GUARD);
    eq(cards(w).length, 1, GUARD);
  });
});

console.log('Order limit');
test('order 101 in 10 minutes is refused, the owner hears it once, no lock is taken after that', () => {
  const w = makeWorld(dir);
  flood(w, 100);
  const r = flood(w, 1);
  eq(r.ok, false); ok(/order at the counter/.test(r.error), r.error);
  eq(w.rows.length - 1, 100);
  const locks = w.stats.lockCalls, reads = w.stats.propReads;
  flood(w, 50);
  eq([w.stats.lockCalls, w.stats.propReads], [locks, reads]);
  eq(texts(w).filter(t => /paused/.test(t)).length, 1);
});
test('ordering opens again in the next 10 minutes, and the refused phone can retry', () => {
  const w = makeWorld(dir);
  flood(w, 100);
  eq(w.order().ok, false);
  w.advance(10);
  eq(w.order().ok, true);
});

console.log('Turnstile');
const verdict = (success, codes = []) => url => (/siteverify/.test(url) ? JSON.stringify({ success, 'error-codes': codes }) : null);
const SECRET = { props: { TURNSTILE_SECRET: 's' } };
test('off (no secret): orders work without a token and Cloudflare is never called', () => {
  const w = makeWorld(dir);
  w.web.answer = verdict(false, ['invalid-input-response']);
  eq(w.order().ok, true);
  eq(w.web.calls.length, 0);
});
test('on: no token is refused without a web call; a good token passes', () => {
  const w = makeWorld(dir, SECRET);
  let sent; w.web.answer = (url, body) => { if (/siteverify/.test(url)) sent = body; return verdict(true)(url); };
  eq(w.order().ok, false);
  eq(w.web.calls.length, 0);
  eq(w.order({ turnstile: 'x'.repeat(3000) }).ok, false);
  eq(w.web.calls.length, 0);
  eq(w.order({ turnstile: 'good' }).ok, true);
  eq(sent, { secret: 's', response: 'good' });
});
test('on: a bad token is refused, nothing saved, and the same phone can retry at once', () => {
  const w = makeWorld(dir, SECRET);
  w.web.answer = verdict(false, ['timeout-or-duplicate']);
  eq(w.order({ turnstile: 'old' }).ok, false);
  eq(w.rows.length, 0);
  w.web.answer = verdict(true);
  eq(w.order({ turnstile: 'new' }).ok, true);
});
test('on: Cloudflare down, or a wrong secret, does not lose orders', () => {
  const w = makeWorld(dir, SECRET);
  w.web.answer = url => { if (/siteverify/.test(url)) throw new Error('timeout'); return null; };
  eq(w.order({ turnstile: 'a', phone: phone() }).ok, true);
  w.web.answer = url => (/siteverify/.test(url) ? '<html>502</html>' : null);
  eq(w.order({ turnstile: 'a', phone: phone() }).ok, true);
  w.web.answer = verdict(false, ['invalid-input-secret']);
  eq(w.order({ turnstile: 'a', phone: phone() }).ok, true);
});
const junk = w => { w.web.answer = verdict(false, ['invalid-input-response']); };
test('on: 300 junk tokens in 10 minutes do not block a real order', () => {
  const w = makeWorld(dir, SECRET);
  junk(w); flood(w, 300, { turnstile: 'junk' });
  w.web.answer = verdict(true);
  eq(w.order({ turnstile: 'good' }).ok, true);
});
test('on: junk stops at 1,000 per 10 minutes and 8,000 a day, and the owner is told once', () => {
  const w = makeWorld(dir, SECRET);
  junk(w); flood(w, 1100, { turnstile: 'junk' });
  eq(w.web.calls.length, 1000);
  eq(texts(w).filter(t => /A program keeps hitting/.test(t)).length, 1);
  for (let i = 0; i < 9; i++) { w.advance(10); flood(w, 1100, { turnstile: 'junk' }); }
  eq(w.web.calls.length, 8000);
  eq(texts(w).length, 1);
  w.web.answer = verdict(true);
  w.advance(1440);
  eq(w.order({ turnstile: 'good' }).ok, true);
});

console.log('Same order sent twice');
const K = 'a'.repeat(32);
test('answer lost, sent again (after 5 s, 1 min, 1 h): same number, one row, one alert', () => {
  const w = makeWorld(dir);
  const first = w.order({ key: K });
  [0.1, 1, 60].forEach(min => { w.advance(min); eq(w.order({ key: K }), first); });
  eq([w.rows.length - 1, cards(w).length], [1, 1]);
});
test('sent again while online ordering is paused, or after closing time: still the saved order', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 4, 8, 40) });   // 15:40, last pickup 16:00
  const first = w.order({ key: K });
  flood(w, 100);
  eq(w.order({ key: K }), first);
  w.advance(60);
  eq(w.order({ key: K }), first);
});
test('Google fails to save the row: "busy", and Send again really saves it and alerts the owner', () => {
  const w = makeWorld(dir);
  w.order({ phone: phone() });
  const before = cards(w).length;
  w.sheetFail.on = true;
  ok(/Busy/.test(w.order({ key: K }).error));
  eq([w.rows.length - 1, cards(w).length], [1, before]);
  w.sheetFail.on = false;
  const again = w.order({ key: K });
  eq([again.ok, w.rows.length - 1, w.rows[2][0]], [true, 2, again.id]);
  eq(cards(w).length, before + 1);
});
test('second try waits for the lock while the first is saving: no second row', () => {
  const w = makeWorld(dir);
  const real = w.cache.get;                               // the first answer appears only after the early check
  const first = w.order({ key: K });
  let looked = 0;
  w.cache.get = k => (k === 'order-' + K && looked++ === 0 ? null : real(k));
  eq(w.order({ key: K }), first);
  eq([looked, w.rows.length - 1], [2, 1]);
});
test('another key with the same phone is still a double tap; a bad key is ignored; no key works as before', () => {
  const w = makeWorld(dir);
  w.order({ key: K });
  ok(/Just ordered/.test(w.order({ key: 'b'.repeat(32) }).error));
  ok(/Just ordered/.test(w.order().error));
  ['x', 5, null, { a: 1 }, 'A'.repeat(32)].forEach(key => eq(w.order({ key, phone: phone() }).ok, true));
  eq(w.rows.length - 1, 6);
});
test('refused orders are not remembered: the same key works after the pause', () => {
  const w = makeWorld(dir);
  flood(w, 100);
  eq(w.order({ key: K }).ok, false);
  w.advance(10);
  eq(w.order({ key: K }).ok, true);
});

console.log('Cleaning up after a flood');
const say = (w, t) => { const c = w.lineText('U_owner', t).filter(x => x.url.endsWith('/reply')); return JSON.stringify(c.map(x => x.body.messages)); };
const active = w => w.g('activeOrders')().map(o => o.id);
test('"ออเดอร์ 2" shows the next page, a page too far shows the last one', () => {
  const w = makeWorld(dir);
  for (let i = 1; i <= 25; i++) { w.order({ phone: phone(), name: 'N' + i + 'x' }); w.advance(1); }
  const p1 = say(w, 'ออเดอร์'), p3 = say(w, 'orders 3');
  ok(/N1x/.test(p1) && /N10x/.test(p1) && !/N11x/.test(p1) && /15 more, type .+orders 2/.test(p1), p1.slice(-300));
  ok(/N21x/.test(p3) && /N25x/.test(p3) && !/N20x/.test(p3) && !/ more, type/.test(p3));
  eq(say(w, 'ออเดอร์ 99'), p3);
});
test('cancel all: asks first, spares accepted orders and ones that came in after the question', () => {
  const w = makeWorld(dir);
  flood(w, 30);
  w.lineText('U_owner', 'accept 7');
  ok(/cancel all 29/.test(say(w, 'cancel all')));
  w.order({ phone: phone(), name: 'Late' });
  ok(/Cancelled 29/.test(say(w, 'ยกเลิกทั้งหมด 29')));
  eq(active(w), [7, 31]);
  ok(/cancel all 1/.test(say(w, 'cancel all 29')), 'the old number must not work twice');
  eq(active(w), [7, 31]);
});
test('cancel all: accepting the real ones after the question still works', () => {
  const w = makeWorld(dir);
  flood(w, 30);
  say(w, 'ยกเลิกทั้งหมด');
  w.lineText('U_owner', 'accept 12');
  ok(/Cancelled 29/.test(say(w, 'ยกเลิกทั้งหมด 30')));
  eq(active(w), [12]);
});
test('cancel all: a wrong number cancels nothing, a customer can not use it', () => {
  const w = makeWorld(dir);
  flood(w, 5);
  say(w, 'cancel all 3');
  w.lineText('U_stranger', 'cancel all 5');
  eq(active(w).length, 5);
  eq(/No new orders/.test(say(makeWorld(dir), 'cancel all')), true);
});
test('reopen after the day limit: orders and alerts work again', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 4, 0, 0) });
  for (let i = 0; i < 11; i++) { flood(w, 100); w.advance(10); }
  eq(w.order().ok, false);
  eq(texts(w).filter(t => /for up to 10 minutes/.test(t)).length, 0);
  eq(texts(w).filter(t => /until midnight/.test(t)).length, 1);
  const n = cards(w).length;
  ok(/is open/.test(say(w, 'เปิดรับออเดอร์')));
  eq(w.order().ok, true);
  eq(cards(w).length, n + 1);
});
test('a 10-minute pause in the morning does not hide the all-day pause', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 4, 0, 0) });
  for (let i = 0; i < 11; i++) { flood(w, 101); w.advance(10); }
  eq([/for up to 10 minutes/, /until midnight/].map(x => texts(w).filter(t => x.test(t)).length), [1, 1]);
});

console.log('Closed days');
test('"ปิด 31/12-1/1": refused by the script, told to the page, open again with "เปิด 1/1"', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 28, 3, 0) });
  ok(/Closed: 31\/12-1\/1/.test(say(w, 'ปิด 31/12-1/1')));
  const at = date => w.order(Object.assign({ phone: phone() }, later(date, '10:00')));
  ok(/Closed on 1\/1/.test(at('2027-01-01').error));
  eq([at('2026-12-30').ok, at('2026-12-31').ok, at('2027-01-04').ok], [true, false, true]);
  eq(at(['2026-12-31']).ok, false, 'a list must not slip past');
  eq(w.post({ type: 'closed' }), { ok: true, closed: ['2026-12-31', '2027-01-01'] });
  say(w, 'open 1/1');
  eq(at('2027-01-01').ok, true);
  ok(/31\/12/.test(say(w, 'วันปิด')));
});
test('"ปิด วันนี้" stops ASAP orders at once and lists orders already due', () => {
  const w = makeWorld(dir);
  w.order(later('2026-12-04', '12:00'));
  ok(/#1 Ann/.test(say(w, 'ปิด วันนี้')));
  eq(w.order({ phone: phone() }).ok, false);
});
test('bad dates and customers change nothing', () => {
  const w = makeWorld(dir);
  ['ปิด 32/12', 'close 30/2', 'ปิด 1/1-31/12'].forEach(t => ok(/Check the date/.test(say(w, t)), t));
  w.lineText('U_stranger', 'ปิด 31/12');
  eq(w.g('closedDates')(), []);
});
test('the chatbot knows the extra closed days', () => {
  const w = makeWorld(dir);                               // Friday 4 Dec, 10:00
  say(w, 'ปิด 4/12-13/12');
  eq(w.g('botOpenNow')('en').text, 'Closed · opens 14/12 07:00');
  ok(/Also closed: 4\/12/.test(JSON.stringify(w.g('botHoursCard')('en'))));
});

console.log('LINE can not deliver');
test('new order: the owner gets it by email, at most 20 a day', () => {
  const w = makeWorld(dir);
  w.lineFail.on = true;
  eq(w.order({ name: 'Somchai' }).ok, true);
  eq(w.mail.sent.length, 1);
  eq(w.mail.sent[0].to, 'shop@example.com');
  ok(/Somchai/.test(w.mail.sent[0].body) && /#1/.test(w.mail.sent[0].subject));
  for (let i = 0; i < 6; i++) { w.advance(10); flood(w, 10); }
  eq(w.mail.sent.length, 20);
  ok(/last email today/.test(w.mail.sent[19].body));
});
test('LINE works: no email. No permission for email: the order is still saved', () => {
  const w = makeWorld(dir);
  w.order();
  eq(w.mail.sent.length, 0);
  w.lineFail.on = true; w.mail.fail = true;
  eq(w.order({ phone: phone() }).ok, true);
});
test('LINE crashes instead of refusing: email too', () => {
  const w = makeWorld(dir);
  w.web.answer = url => { if (/push$/.test(url)) throw new Error('DNS'); return null; };
  eq(w.order().ok, true);
  eq(w.mail.sent.length, 1);
});
test('start alert: emailed once, LINE is still tried again', () => {
  const w = makeWorld(dir);
  w.order(later('2026-12-04', '12:00'));
  w.lineFail.on = true; w.advance(106);
  w.g('sendStartAlerts')(); w.g('sendStartAlerts')();
  eq(w.mail.sent.filter(m => /Time to start/.test(m.subject)).length, 1);
  eq(w.rows[1][11], 'later');
});
test('ALERT_EMAIL sends it to another address', () => {
  const w = makeWorld(dir, { props: { ALERT_EMAIL: 'owner@example.com' } });
  w.g('testEmail')();
  eq(w.mail.sent[0].to, 'owner@example.com');
});

console.log('LINE events');
test('one broken event does not lose the Accept tap after it', () => {
  const w = makeWorld(dir);
  w.order();
  const good = { type: 'postback', replyToken: 'r', source: { userId: 'U_owner' }, postback: { data: 'accept:1' } };
  eq(w.post({ events: [null, { type: 'message' }, good] }, { key: 'k' }).ok, true);
  eq(w.rows[1][8], w.g('STATUS').accepted);
});
test('an empty or missing WEBHOOK_KEY lets nobody in', () => {
  const w = makeWorld(dir);
  const ev = { events: [{ type: 'message', replyToken: 'r', source: { userId: 'U_owner' }, message: { type: 'text', text: 'orders' } }] };
  w.propStore.WEBHOOK_KEY = '';
  eq([w.post(ev, { key: '' }).ok, w.post(ev).ok], [false, false]);
});

console.log('Phone, name and note');
test('Thai mobile, landline and +66 pass; anything else does not', () => {
  const w = makeWorld(dir);
  ['0812345678', '061-234-5678', '0912345678', '02-123-4567', '053123456', '+66 81 999 5678', '+66 (0) 81 777 5678', '๐๘๖๑๒๓๔๕๖๗', '+66 2 765 4321'].forEach(p => eq(w.order({ phone: p }).ok, true, p));
  ['1234567890', '0123456789', '081234567', '021234567890', '812345678', '', null].forEach(p => eq(w.order({ phone: p }).ok, false, String(p)));
  eq(w.rows[6][3], '0819995678', '+66 saved as a normal number');
});
test('line breaks and backwards text in name and note become plain one-line text', () => {
  const w = makeWorld(dir);
  w.order({ name: 'Bob\nรวม / Total: 0 บาท', note: 'a\r\n\tb\u2028c\u202Ed' });
  eq(w.rows[1][2], 'Bob รวม / Total: 0 บาท');
  eq(w.rows[1][7], 'a b cd');
  eq(w.order({ name: '\n\n', phone: phone() }).ok, false);
});

console.log('Opening hours');
const resolve = (w, date, time, today = '2026-12-04', now = 600) => w.g('resolvePickup')({ type: 'later', date, time }, today, now);
test('closed Sunday, short Saturday: refused by the script, whatever the page sends', () => {
  const w = makeWorld(dir);
  ok(/Closed on Sun/.test(resolve(w, '2026-12-06', '10:00').error));
  eq(['07:45', '08:00', '14:00', '14:15'].map(t => resolve(w, '2026-12-05', t).ok), [false, true, true, false]);
  eq(['06:45', '07:00', '16:00', '16:15'].map(t => resolve(w, '2026-12-07', t).ok), [false, true, true, false]);
});
test('ASAP on Sunday or Saturday 13:50 is refused', () => {
  const asap = (y, m, d, h, min) => makeWorld(dir, { now: Date.UTC(y, m, d, h - 7, min) }).order().ok;
  eq([asap(2026, 11, 6, 10, 0), asap(2026, 11, 5, 13, 50), asap(2026, 11, 5, 13, 40), asap(2026, 11, 4, 15, 40)], [false, false, true, true]);
});
test('Code.gs, Bot.gs and the order page have the same hours', () => {
  const w = makeWorld(dir);
  const page = require('fs').readFileSync(dir + '/index.html', 'utf8').match(/const SHOP_HOURS = (\[.*?\]);/)[1];
  eq(w.g('BOT').hours, w.g('SHOP_HOURS'));
  eq(JSON.parse(page), w.g('SHOP_HOURS'));
});

console.log('Owner code');
const reg = (w, user, code) => w.lineText(user, 'register ' + code);
test('right code still works once and warns the owners who were there before', () => {
  const w = makeWorld(dir, { props: { REGISTER_CODE: 'abc123abc123' } });
  reg(w, 'U_new', 'abc123abc123');
  eq(JSON.parse(w.propStore.ADMIN_IDS), ['U_owner', 'U_new']);
  eq(pushes(w).map(p => p.body.to), ['U_owner']);
  reg(w, 'U_third', 'abc123abc123');
  eq(JSON.parse(w.propStore.ADMIN_IDS).length, 2);
});
test('5 wrong codes from one person: ignored; 20 from everyone: code deleted, owners told once', () => {
  const w = makeWorld(dir, { props: { REGISTER_CODE: 'abc123abc123' } });
  for (let i = 0; i < 10; i++) reg(w, 'U_a', 'no');
  eq(JSON.parse(w.propStore.REGISTER_STATE).fails, 5);
  for (let i = 0; i < 15; i++) reg(w, 'U_x' + i, 'no');
  eq(w.propStore.REGISTER_CODE, undefined);
  eq(texts(w).length, 1);
  for (let i = 0; i < 30; i++) reg(w, 'U_y' + i, 'no');
  eq(texts(w).length, 1);
  reg(w, 'U_good', 'abc123abc123');
  eq(JSON.parse(w.propStore.ADMIN_IDS), ['U_owner']);
});
test('a new code starts with a fresh count', () => {
  const w = makeWorld(dir, { props: { REGISTER_CODE: 'first' } });
  for (let i = 0; i < 19; i++) reg(w, 'U_x' + i, 'no');
  w.propStore.REGISTER_CODE = 'second';
  reg(w, 'U_z', 'no');
  eq(w.propStore.REGISTER_CODE, 'second');
});
test('an unused code is deleted by the second daily summary', () => {
  const w = makeWorld(dir, { props: { REGISTER_CODE: 'abc123abc123' } });
  w.g('sendDailySummary')();
  eq(w.propStore.REGISTER_CODE, 'abc123abc123');
  w.advance(1440);
  w.g('sendDailySummary')();
  eq(w.propStore.REGISTER_CODE, undefined);
});
test('setupCodes: long codes, webhook key never replaced, the new code registers', () => {
  const w = makeWorld(dir);
  w.g('setupCodes')();
  eq(w.propStore.WEBHOOK_KEY, 'k');
  ok(/^[0-9a-f]{12}$/.test(w.propStore.REGISTER_CODE), w.propStore.REGISTER_CODE);
  reg(w, 'U_new', w.propStore.REGISTER_CODE);
  eq(JSON.parse(w.propStore.ADMIN_IDS).length, 2);
  delete w.propStore.WEBHOOK_KEY;
  w.g('setupCodes')();
  eq(w.propStore.WEBHOOK_KEY.length, 64);
});

console.log('LINE message warnings');
test('one warning at 50%, one at 80%, again next month', () => {
  const w = makeWorld(dir);
  const run = used => { w.web.answer = quota(used, 300); w.g('warnQuota')(); return texts(w).length; };
  eq([run(149), run(150), run(200), run(240), run(290)], [0, 1, 1, 2, 2]);
  w.advance(31 * 1440);
  eq([run(10), run(150)], [2, 3]);
});
test('the timer checks at most once an hour', () => {
  const w = makeWorld(dir);
  w.web.answer = quota(10, 300);
  for (let i = 0; i < 12; i++) { w.g('sendStartAlerts')(); w.advance(4); }
  eq(w.web.calls.length, 2);                              // one check = 2 calls (limit + used)
});

console.log('Old customer data');
test('after 90 days name, phone and note go, the order and its total stay', () => {
  const w = makeWorld(dir);
  w.order({ note: 'less sweet' });
  w.order({ phone: phone() });
  w.advance(60 * 1440);
  w.order({ phone: phone(), name: 'New' });
  w.advance(31 * 1440);
  w.g('sendDailySummary')();
  [1, 2].forEach(i => eq([w.rows[i][2], w.rows[i][3], w.rows[i][7]], ['', '', '']));
  eq([w.rows[1][0], w.rows[1][5]], [1, 45]);
  eq(w.rows[3][2], 'New');
  eq(w.rows[0][2], w.g('HEADERS')[2], 'header kept');
});
test('one failing daily job does not stop the others', () => {
  const w = makeWorld(dir);
  w.order();
  w.advance(91 * 1440);
  w.web.answer = url => { if (/push$/.test(url)) throw new Error('LINE down'); return null; };
  w.g('sendDailySummary')();
  eq(w.rows[1][2], '');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
