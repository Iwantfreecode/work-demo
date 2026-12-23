// Run from anywhere: node order-system/tests/board.test.js   (needs Node 18+, nothing to install)
const { makeWorld } = require('./sim');
const dir = process.argv[2] || require('path').join(__dirname, '..');   // the folder with Code.gs and Board.gs

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

// Owner types "board" → returns the code shown in the LINE reply
function getCode(w, who = 'U_owner') {
  const calls = w.lineText(who, 'board');
  const txt = calls.map(c => c.body && c.body.messages && c.body.messages[0].text).join('\n');
  const m = txt.match(/Board code: ([A-Z0-9]{4}-[A-Z0-9]{4})/);
  return m && m[1];
}
function pair(w) {
  const r = w.post({ type: 'board', op: 'pair', code: getCode(w) });
  if (!r.ok) throw new Error('pair failed ' + JSON.stringify(r));
  return r.token;
}

console.log('Pairing');
test('owner gets a code; code uses only the 32 safe letters', () => {
  const w = makeWorld(dir);
  const c = getCode(w);
  ok(c, 'no code in reply');
  ok(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{4}$/.test(c), c);
  ok(!w.propStore.BOARD_PAIR.includes(c.replace('-', '')), 'code stored in plain text');
});
test('a customer (not admin) typing "board" gets no board code (only the chatbot answers)', () => {
  const w = makeWorld(dir);
  const calls = w.lineText('U_stranger', 'board');
  ok(!JSON.stringify(calls).match(/[A-Z0-9]{4}-[A-Z0-9]{4}/), 'a code leaked to a customer');
  ok(calls.every(c => c.url.endsWith('/message/reply')), 'a customer message caused a push');
  eq(w.propStore.BOARD_PAIR, undefined);
});
test('right code → token; lower case and no dash also work', () => {
  const w = makeWorld(dir);
  const c = getCode(w).toLowerCase().replace('-', ' ');
  const r = w.post({ type: 'board', op: 'pair', code: c });
  ok(r.ok && r.token.length === 64, JSON.stringify(r));
});
test('code works only once', () => {
  const w = makeWorld(dir);
  const c = getCode(w);
  ok(w.post({ type: 'board', op: 'pair', code: c }).ok);
  eq(w.post({ type: 'board', op: 'pair', code: c }).ok, false);
});
test('code dies after 10 minutes', () => {
  const w = makeWorld(dir);
  const c = getCode(w);
  w.advance(10.1);
  eq(w.post({ type: 'board', op: 'pair', code: c }).ok, false);
});
test('a new "board" kills the old code', () => {
  const w = makeWorld(dir);
  const old = getCode(w);
  const now = getCode(w);
  eq(w.post({ type: 'board', op: 'pair', code: old }).ok, old === now);
  ok(w.post({ type: 'board', op: 'pair', code: now }).ok);
});
test('wrong codes take no lock and no property write', () => {
  const w = makeWorld(dir);
  getCode(w);
  const locks = w.stats.lockCalls, writes = w.stats.propWrites;
  for (let i = 0; i < 5; i++) eq(w.post({ type: 'board', op: 'pair', code: 'AAAA-AAAA' }).ok, false);
  eq(w.stats.lockCalls, locks, 'locks');
  eq(w.stats.propWrites, writes, 'writes');
});
test('100 wrong codes do NOT kill the owner\'s code (no lock-out rule)', () => {
  const w = makeWorld(dir);
  const c = getCode(w);
  for (let i = 0; i < 100; i++) w.post({ type: 'board', op: 'pair', code: 'AAAA-AAAA' });
  ok(w.post({ type: 'board', op: 'pair', code: c }).ok);
});
test('wrong codes read Script properties at most once (cache answers)', () => {
  const w = makeWorld(dir);
  getCode(w);
  w.post({ type: 'board', op: 'pair', code: 'AAAA-AAAA' });
  const reads = w.stats.propReads;
  for (let i = 0; i < 50; i++) w.post({ type: 'board', op: 'pair', code: 'AAAA-AAAA' });
  eq(w.stats.propReads - reads, 0);
});
test('garbage input: null, number, object, long string', () => {
  const w = makeWorld(dir);
  getCode(w);
  [null, 12345678, { a: 1 }, 'A'.repeat(5000), ''].forEach(code => eq(w.post({ type: 'board', op: 'pair', code }).ok, false));
});
test('busy lock on a right code → busy answer, code still usable', () => {
  const w = makeWorld(dir);
  const c = getCode(w);
  w.lock.busy = true;
  const r = w.post({ type: 'board', op: 'pair', code: c });
  eq(r.ok, false); ok(/Busy/.test(r.error));
  w.lock.busy = false;
  ok(w.post({ type: 'board', op: 'pair', code: c }).ok);
});

console.log('Tokens');
test('no token / bad token / short token → login:true', () => {
  const w = makeWorld(dir);
  [undefined, 'x', 'a'.repeat(64), 123].forEach(t => {
    const r = w.post({ type: 'board', op: 'list', token: t });
    eq([r.ok, r.login], [false, true]);
  });
});
test('tokens stored only as hashes', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  ok(!w.propStore.BOARD_TOKENS.includes(t));
});
test('6th device pushes out the oldest; 2nd–6th still work', () => {
  const w = makeWorld(dir);
  const toks = [];
  for (let i = 0; i < 6; i++) { toks.push(pair(w)); w.advance(1); }
  eq(w.post({ type: 'board', op: 'list', token: toks[0] }).login, true);
  toks.slice(1).forEach(t => ok(w.post({ type: 'board', op: 'list', token: t }).ok));
  eq(JSON.parse(w.propStore.BOARD_TOKENS).length, 5);
});
test('"board logout" logs out every tablet and kills an open code', () => {
  const w = makeWorld(dir);
  const a = pair(w), b = pair(w);
  const c = getCode(w);
  const reply = w.lineText('U_owner', 'board logout');
  ok(/Logged out 2/.test(reply[0].body.messages[0].text), reply[0].body.messages[0].text);
  [a, b].forEach(t => eq(w.post({ type: 'board', op: 'list', token: t }).login, true));
  eq(w.post({ type: 'board', op: 'pair', code: c }).ok, false);
});
test('"Board  Logout" with caps and double space also works; strangers cannot', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.lineText('U_stranger', 'board logout');
  ok(w.post({ type: 'board', op: 'list', token: t }).ok, 'stranger logged us out');
  w.lineText('U_owner', 'Board  Logout');
  eq(w.post({ type: 'board', op: 'list', token: t }).login, true);
});
test('token expires after 30 days unused', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.advance(30 * 1440 + 1);
  eq(w.post({ type: 'board', op: 'list', token: t }).login, true);
});
test('polls write nothing for a day, then renew once a day', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  const writes = w.stats.propWrites;
  for (let i = 0; i < 100; i++) { w.advance(10); w.post({ type: 'board', op: 'list', token: t }); }   // ~17 h
  eq(w.stats.propWrites, writes, 'no write within the first day');
  w.advance(8 * 60);
  ok(w.post({ type: 'board', op: 'list', token: t }).ok);
  eq(w.stats.propWrites, writes + 1, 'one renew write');
  ok(w.post({ type: 'board', op: 'list', token: t }).ok);
  eq(w.stats.propWrites, writes + 1, 'no second write');
  w.advance(29.5 * 1440);                                 // would be dead without the renew
  ok(w.post({ type: 'board', op: 'list', token: t }).ok, 'renewed token died');
});
test('BOARD_ON=false refuses everything and "board" falls through to help', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b-'));
  fs.writeFileSync(tmp + '/Code.gs', fs.readFileSync(dir + '/Code.gs'));
  fs.writeFileSync(tmp + '/Board.gs', fs.readFileSync(dir + '/Board.gs', 'utf8').replace('const BOARD_ON = true;', 'const BOARD_ON = false;'));
  const w = makeWorld(tmp);
  eq(getCode(w), null);
  eq(w.post({ type: 'board', op: 'pair', code: 'AAAAAAAA' }).ok, false);
});

console.log('List and cache');
test('poll takes no lock and, when cached, reads the sheet zero times', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  w.post({ type: 'board', op: 'list', token: t });       // fills the cache
  const locks = w.stats.lockCalls, reads = w.stats.sheetReads;
  for (let i = 0; i < 10; i++) eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 1);
  eq(w.stats.lockCalls, locks, 'locks');
  eq(w.stats.sheetReads, reads, 'sheet reads');
});
test('new order shows on the next poll (version bump), lastId goes up', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 1);
  w.order({ phone: '0899999999' });
  const r = w.post({ type: 'board', op: 'list', token: t });
  eq(r.orders.length, 2); eq(r.lastId, 2);
});
test('a LINE tap changes the board at once', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  w.post({ type: 'board', op: 'list', token: t });
  w.lineText('U_owner', 'accept 1');
  eq(w.post({ type: 'board', op: 'list', token: t }).orders[0].status, w.g('STATUS').accepted);
});
test('cache expires after 60 s even with no bump (sheet edited by hand)', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  w.post({ type: 'board', op: 'list', token: t });
  w.rows[1][8] = w.g('STATUS').cancelled;                 // owner edits the sheet directly
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 1, 'still cached');
  w.advance(1.1);
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 0);
});
test('stale list saved after a bump is never served (version race)', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  const ver = w.cache.get('board-ver') || (w.post({ type: 'board', op: 'list', token: t }), w.cache.get('board-ver'));
  w.lineText('U_owner', 'accept 1');                      // bump
  w.cache.put('board-list-' + ver, JSON.stringify({ orders: [], more: 0 }), 60);   // a slow poll saves its old list late
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 1);
});
test('waiting flag flips at the start time without any bump', () => {
  const w = makeWorld(dir);                               // 10:00 Bangkok
  const t = pair(w);
  w.order({ pickup: { type: 'later', date: '2026-12-04', time: '11:00' } });
  let o = w.post({ type: 'board', op: 'list', token: t }).orders[0];
  eq([o.waiting, o.step, o.start], [true, 'accept', '2026-12-04 10:45']);
  w.advance(44);
  eq(w.post({ type: 'board', op: 'list', token: t }).orders[0].waiting, true, '10:44');
  w.advance(1);
  o = w.post({ type: 'board', op: 'list', token: t }).orders[0];
  eq([o.waiting, o.step], [false, 'accept'], '10:45');
});
test('list has no internal fields; customer text comes back as typed', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order({ name: '<img src=x onerror=alert(1)>', note: '=HYPERLINK("x")' });
  const o = w.post({ type: 'board', op: 'list', token: t }).orders[0];
  eq(Object.keys(o).sort(), ['alert', 'at', 'id', 'items', 'name', 'note', 'payment', 'phone', 'pickup', 'start', 'status', 'step', 'time', 'total', 'waiting'].sort());
  eq(o.name, '<img src=x onerror=alert(1)>');             // the page must use textContent (step 2)
  eq(o.note, '=HYPERLINK("x")');
});

console.log('Actions');
test('accept → ready → picked from the board, list comes back each time', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order();
  ['accept', 'ready', 'picked'].forEach(a => {
    const r = w.post({ type: 'board', op: 'action', token: t, action: a, id: 1 });
    ok(r.ok, a + ' ' + JSON.stringify(r));
  });
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 0);
  eq(w.rows[1][9], w.g('PAY').paid);
});
test('action with bad token changes nothing', () => {
  const w = makeWorld(dir);
  pair(w); w.order();
  eq(w.post({ type: 'board', op: 'action', token: 'f'.repeat(64), action: 'cancel', id: 1 }).login, true);
  eq(w.rows[1][8], w.g('STATUS').new);
});
test('bad action names and ids are refused before touching the sheet', () => {
  const w = makeWorld(dir);
  const t = pair(w); w.order();
  const locks = w.stats.lockCalls;
  [['view', 1], ['__proto__', 1], ['constructor', 1], ['accept', 0], ['accept', -1], ['accept', 1.5], ['accept', 'abc'], ['accept', null]]
    .forEach(([a, id]) => eq(w.post({ type: 'board', op: 'action', token: t, action: a, id }).ok, false, a + ' ' + id));
  eq(w.stats.lockCalls, locks);
  eq(w.rows[1][8], w.g('STATUS').new);
});
test('backwards and too-early taps are refused with a reason, list still returned', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order({ pickup: { type: 'later', date: '2026-12-04', time: '12:00' } });
  const r = w.post({ type: 'board', op: 'action', token: t, action: 'ready', id: 1 });
  eq(r.ok, false); ok(/Too early/.test(r.error)); eq(r.orders.length, 1);
  w.post({ type: 'board', op: 'action', token: t, action: 'accept', id: 1 });
  const r2 = w.post({ type: 'board', op: 'action', token: t, action: 'accept', id: 1 });
  eq(r2.ok, false); ok(/Can't do that/.test(r2.error));
});
test('busy lock on a tap → Busy, nothing changed', () => {
  const w = makeWorld(dir);
  const t = pair(w); w.order();
  w.lock.busy = true;
  const r = w.post({ type: 'board', op: 'action', token: t, action: 'accept', id: 1 });
  w.lock.busy = false;
  eq(r.ok, false); ok(/Busy/.test(r.error));
  eq(w.rows[1][8], w.g('STATUS').new);
});
test('unknown op with a good token → error, no crash', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  eq(w.post({ type: 'board', op: 'delete', token: t }).ok, false);
});

console.log('LINE side unchanged');
test('"ออเดอร์" / "orders" still show the LINE board; help lists board', () => {
  const w = makeWorld(dir);
  w.order();
  ok(w.lineText('U_owner', 'ออเดอร์')[0].body.messages[0].type === 'flex');
  ok(w.lineText('U_owner', 'Orders')[0].body.messages[0].type === 'flex');
  ok(/board logout/.test(w.lineText('U_owner', 'help')[0].body.messages[0].text));
});
test('order page still works; start alert bumps the board', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.order({ pickup: { type: 'later', date: '2026-12-04', time: '11:00' } });
  w.post({ type: 'board', op: 'list', token: t });
  const ver = w.cache.get('board-ver');
  w.advance(45);
  w.g('sendStartAlerts')();
  ok(w.cache.get('board-ver') !== ver, 'no bump');
  eq(w.rows[1][11], 'sent');
});

console.log('PR #1 regressions (old sim.js was lost, these re-check the main fixes)');
test('busy order → Busy answer, the retry right after is not blocked', () => {
  const w = makeWorld(dir);
  w.lock.busy = true;
  const r = w.order();
  eq(r.ok, false); ok(/Busy/.test(r.error));
  w.lock.busy = false;
  eq(w.order().ok, true);
});
test('formula-looking name is stored as text', () => {
  const w = makeWorld(dir);
  w.order({ name: '=1+1' });
  eq(w.rows[1][2], '=1+1');                                // the fake sheet strips the leading ', like Sheets
});
test('LINE down after saving → customer still sees "received"', () => {
  const w = makeWorld(dir);
  w.lineFail.on = true;
  eq(w.order().ok, true);
});
test('start alert with LINE down puts the row back to "later"', () => {
  const w = makeWorld(dir);
  w.order({ pickup: { type: 'later', date: '2026-12-04', time: '11:00' } });
  w.advance(45); w.lineFail.on = true;
  w.g('sendStartAlerts')();
  eq(w.rows[1][11], 'later');
});
test('order 7 days ahead, 250 rows back, still found; board cap reports the rest', () => {
  const w = makeWorld(dir);
  w.order({ pickup: { type: 'later', date: '2026-12-11', time: '10:00' } });   // 7 days ahead
  for (let i = 0; i < 250; i++) { w.advance(0.6); w.order({ phone: '08' + String(10000000 + i) }); }
  ok(w.g('activeOrders')().some(o => o.id === 1), 'order #1 missing from activeOrders');
  const r = w.post({ type: 'board', op: 'list', token: pair(w) });
  eq([r.orders.length, r.more], [100, 151], 'board cap reports the rest');
});

console.log('Review fixes');
test('#1 board cache fails after the save: order still "received", LINE alert still sent', () => {
  const w = makeWorld(dir);
  pair(w);
  w.cacheFail.on = true; w.cacheFail.keys = /^board-/;
  const before = w.line.length;
  const r = w.order();
  eq(r.ok, true, JSON.stringify(r));
  ok(w.line.length > before, 'no LINE alert');
});
test('#1 cache down: LINE "accept 1" still replies and still changes the order', () => {
  const w = makeWorld(dir);
  w.order();
  w.cacheFail.on = true;
  const calls = w.lineText('U_owner', 'accept 1');
  eq(calls.length, 1);
  eq(w.rows[1][8], w.g('STATUS').accepted);
});
test('#1 cache down: start alert still sent and marked', () => {
  const w = makeWorld(dir);
  w.order({ pickup: { type: 'later', date: '2026-12-04', time: '11:00' } });
  w.advance(45); w.cacheFail.on = true;
  const before = w.line.length;
  w.g('sendStartAlerts')();
  ok(w.line.length > before, 'no start alert'); eq(w.rows[1][11], 'sent');
});
test('#1 cache down: tablet poll and tap still answer', () => {
  const w = makeWorld(dir);
  const t = pair(w); w.order();
  w.cacheFail.on = true;
  eq(w.post({ type: 'board', op: 'list', token: t }).orders.length, 1);
  ok(w.post({ type: 'board', op: 'action', token: t, action: 'accept', id: 1 }).ok);
});
test('#1 shop WITHOUT Board.gs: orders, help, taps, alerts, "board" all work', () => {
  const w = makeWorld(dir, { noBoard: true });
  eq(w.order().ok, true);
  ok(!/board logout/.test(w.lineText('U_owner', 'help')[0].body.messages[0].text));
  w.lineText('U_owner', 'accept 1');
  eq(w.rows[1][8], w.g('STATUS').accepted);
  eq(w.lineText('U_owner', 'board')[0].body.messages[0].type, 'flex', '"board" should show the LINE board');
  eq(w.post({ type: 'board', op: 'list', token: 'x' }).error, 'off');
  w.order({ phone: '0899999999', pickup: { type: 'later', date: '2026-12-04', time: '11:00' } });
  w.advance(45); w.g('sendStartAlerts')();
  eq(w.rows[2][11], 'sent');
});
test('#2 a cached poll reads Script properties 0 times', () => {
  const w = makeWorld(dir);
  const t = pair(w); w.order();
  w.post({ type: 'board', op: 'list', token: t });
  w.post({ type: 'board', op: 'list', token: t });
  const reads = w.stats.propReads;
  for (let i = 0; i < 20; i++) w.post({ type: 'board', op: 'list', token: t });
  eq(w.stats.propReads - reads, 0);
});
test('#2 a full day of polling (1 tablet, 15 s): property reads stay small', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  const reads = w.stats.propReads;
  for (let i = 0; i < 5760; i++) { w.clock.now += 15000; w.post({ type: 'board', op: 'list', token: t }); }
  const used = w.stats.propReads - reads;
  ok(used < 2500, 'reads ' + used);                       // was ~14,400 before the fix
});
test('#2 five tablets all day: still far under the 50,000 a day quota', () => {
  const w = makeWorld(dir);
  const toks = []; for (let i = 0; i < 5; i++) toks.push(pair(w));
  const reads = w.stats.propReads;
  for (let i = 0; i < 5760; i++) { w.clock.now += 15000; toks.forEach(t => w.post({ type: 'board', op: 'list', token: t })); }
  const used = w.stats.propReads - reads;
  ok(used < 3000, 'reads ' + used);
});
test('#2 logout still works at once with the login cache', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  w.post({ type: 'board', op: 'list', token: t });        // token list now cached
  w.lineText('U_owner', 'board logout');
  eq(w.post({ type: 'board', op: 'list', token: t }).login, true);
});
test('#3 every locked change is flushed before the lock is let go', () => {
  const w = makeWorld(dir);
  const f = w.stats.flushes;
  w.order();
  eq(w.stats.flushes, f + 2);                             // once right after the row (before the order key is remembered), once by the lock
});
test('#5 a fake order with 1,080 item lines becomes one line', () => {
  const w = makeWorld(dir);
  const id = Object.keys(w.g('MENU'))[0];
  const r = w.order({ items: Array(1080).fill({ id, qty: 1 }) });
  eq(r.ok, true);
  eq(w.rows[1][4].split('\n').length, 1);
  ok(/x20$/.test(w.rows[1][4]), w.rows[1][4]);
});
test('#5 a list too big for the cache (Thai) still answers, just uncached', () => {
  const w = makeWorld(dir);
  const t = pair(w);
  const th = 'ก'.repeat(50), note = 'ข'.repeat(120);
  for (let i = 0; i < 100; i++) { w.advance(0.6); w.order({ name: th, note, phone: '08' + String(10000000 + i) }); }
  const r = w.post({ type: 'board', op: 'list', token: t });
  eq([r.ok, r.orders.length], [true, 100]);
});
test('#6 "__proto__" / "constructor" as a menu id is not a drink', () => {
  const w = makeWorld(dir);
  const r = w.order({ items: [{ id: '__proto__', qty: 20 }, { id: 'constructor', qty: 20 }] });
  eq(r.ok, false);
  eq(w.rows.length, 0);
});
test('nit: a renewed tablet is not the one pushed out by a 6th', () => {
  const w = makeWorld(dir);
  const main = pair(w);                                   // the counter tablet, paired first
  const others = []; for (let i = 0; i < 4; i++) others.push(pair(w));
  w.advance(1.5 * 1440);
  ok(w.post({ type: 'board', op: 'list', token: main }).ok);   // only the counter tablet is used, so it renews
  pair(w);                                                // a 6th tablet
  ok(w.post({ type: 'board', op: 'list', token: main }).ok, 'main tablet was dropped');
  eq(others.filter(t => w.post({ type: 'board', op: 'list', token: t }).login).length, 1, 'one unused tablet dropped');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
