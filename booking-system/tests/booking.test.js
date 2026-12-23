// Run: node booking-system/tests/booking.test.js   (Node 18+, nothing to install)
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
const TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18';
const at = t => { const [h, m] = t.split(':'); return h * 60 + +m; };
const times = (w, raw, date, busy = [], now = { date: '2026-12-14', min: 540 }) => {
  const S = w.g('SHOP'); return Array.from(w.g('freeTimes')(S, busy, w.g('readChoice')(S, raw), date, now), w.g('hhmm'));
};

console.log('Free times');
{
  const salon = makeWorld(), massage = makeWorld({ shop: 'massage' }), nails = makeWorld({ shop: 'nails' });
  test('opening hours, last start and the daily rest', () => {
    const t = times(salon, { service: 'men', who: 'ton' }, TUE);
    eq([t[0], t[t.length - 1]], ['10:00', '19:00']);
    // 40 minutes + 10 to clean must end by 13:00
    ok(t.includes('12:00') && !t.includes('12:30') && !t.includes('13:30') && t.includes('14:00'), t.join());
  });
  test('closed weekday, closed date, staff day off', () => {
    eq(times(salon, { service: 'men' }, WED), []);
    eq(times(salon, { service: 'men' }, '2026-12-31', [], { date: '2026-12-28', min: 540 }), []);
    eq(times(salon, { service: 'men', who: 'boss' }, '2026-12-20'), []);
  });
  test('a long service must finish by closing', () => {
    const t = times(salon, { service: 'perm', who: 'fon' }, TUE);
    eq([t[0], t[t.length - 1]], ['13:30', '17:00']);
  });
  test('notice time today, "not today" services, and the furthest day', () => {
    const now = { date: TUE, min: at('13:10') };
    eq(times(salon, { service: 'men' }, TUE, [], now)[0], '14:30');      // 60 minutes ahead, next half hour
    eq(times(salon, { service: 'colour' }, TUE, [], now), []);
    ok(times(salon, { service: 'men' }, '2026-12-28').length > 0); eq(times(salon, { service: 'men' }, '2026-12-29'), []);
  });
  test('a booking blocks its own time plus cleaning, and nothing more', () => {
    const busy = [{ date: TUE, start: at('15:00'), end: at('15:50'), staff: ['ton'], places: [] }];
    const t = times(salon, { service: 'men', who: 'ton' }, TUE, busy);
    ok(!t.includes('14:30') && !t.includes('15:00') && !t.includes('15:30') && t.includes('16:00') && t.includes('14:00'), t.join());
  });
  test('"anyone" goes to the person with the fewest bookings', () => {
    const S = salon.g('SHOP'), c = salon.g('readChoice')(S, { service: 'menw' }), now = { date: '2026-12-14', min: 540 };
    const busy = [{ date: TUE, start: 960, end: 1000, staff: ['ton'], places: [] }];
    eq(salon.g('fit')(S, busy, c, TUE, 600, now).staff, ['boss']);
    eq(salon.g('fit')(S, [], c, TUE, 600, now).staff, ['ton']);
  });
  test('nails: design and old gel add time and price, and only a skilled tech gets full art', () => {
    const S = nails.g('SHOP'), c = nails.g('readChoice')(S, { service: 'gel', options: { art: 'full', off: 'gel' } });
    eq([c.min, c.price], [140, 950]);
    eq(times(nails, { service: 'gel', who: 'toey', options: { art: 'full' } }, WED), []);
    ok(times(nails, { service: 'gel', who: 'toey', options: { art: 'simple' } }, WED).length > 0);
  });
  test('nails: two foot chairs, so a third foot booking at the same time does not fit', () => {
    const busy = [{ date: WED, start: 660, end: 730, staff: ['x'], places: ['b1'] }, { date: WED, start: 660, end: 730, staff: ['y'], places: ['b2'] }];
    ok(!times(nails, { service: 'gelft' }, WED, busy).includes('11:00'));
    ok(times(nails, { service: 'gel' }, WED, busy).includes('11:00'));
  });
  test('massage: two people get two therapists; oil for two gets the couple room', () => {
    const S = massage.g('SHOP'), now = { date: '2026-12-14', min: 540 }, fit = (raw, busy = []) => massage.g('fit')(S, busy, massage.g('readChoice')(S, raw), WED, 600, now);
    const two = fit({ service: 'oil', people: 2 });
    eq([two.staff.length, two.places], [2, ['c1', 'c2']]);
    eq(fit({ service: 'oil', people: 1 }).places, ['ra']);
    const roomA = [{ date: WED, start: 600, end: 670, staff: [], places: ['ra'] }];
    eq(fit({ service: 'oil' }, roomA).places, ['c1', 'c2'], 'one person takes the whole private room');
    const bed1 = [{ date: WED, start: 600, end: 670, staff: [], places: ['ra', 'c1'] }];
    eq(fit({ service: 'oil' }, bed1), null, 'never with a stranger');
  });
  test('massage: "female therapist" never gives a man, "Lek" for two includes Lek', () => {
    const S = massage.g('SHOP'), now = { date: '2026-12-14', min: 540 };
    const othersBusy = ['nuan', 'kaew', 'porn', 'noi', 'ploy', 'fah'].map(s => ({ date: WED, start: 600, end: 700, staff: [s], places: [] }));
    const f = (raw, busy) => massage.g('fit')(S, busy, massage.g('readChoice')(S, raw), WED, 600, now);
    eq(f({ service: 'foot', who: 'any' }, othersBusy).staff, ['lek']);
    eq(f({ service: 'foot', who: 'female' }, othersBusy), null);
    eq(f({ service: 'foot', who: 'lek', people: 2 }, []).staff[0], 'lek');
  });
  test('the browser can\'t make up a length, a price, a service or a person', () => {
    const S = salon.g('SHOP'), rc = raw => salon.g('readChoice')(S, raw);
    eq([rc({ service: 'men', min: 5, price: 1 }).min, rc({ service: 'men', min: 5, price: 1 }).price], [40, 200]);
    for (const raw of [{ service: '__proto__' }, { service: 'men', who: 'constructor' }, { service: 'men', people: 2 }, { service: 'men', people: 0.5 }, { service: 'men', who: 'female' }, null, 'x']) eq(rc(raw), null, JSON.stringify(raw));
  });
}

console.log('Booking');
test('a booking is saved, the owner gets a card, the customer gets a number', () => {
  const w = makeWorld(), r = w.book({ service: 'men', who: 'ton', note: 'short sides' });
  eq([r.ok, r.id, r.status, r.staff], [true, 1, 'new', ['ton']]);
  eq(w.pushes().length, 1);
  const card = JSON.stringify(w.pushes()[0].body);
  ok(card.includes('confirm:1') && card.includes('decline:1') && card.includes('short sides') && !card.includes('arrive:1'));
  ok(!JSON.stringify(Object.assign({}, r, { sent: 0 })).includes('Ann'), 'no name in the answer');
});
test('the same time and person twice: the second is refused, nothing saved', () => {
  const w = makeWorld();
  ok(w.book({ service: 'men', who: 'ton' }).ok);
  const r = w.book({ service: 'men', who: 'ton' });
  eq([r.ok, r.code], [false, 'taken']);
  eq(w.bookings().length, 1);
});
test('two people press Send at the same moment: one gets the time, the other is told', () => {
  const run = lockOff => {
    const w = makeWorld();
    w.book({ service: 'men', who: 'ton', date: FRI });                 // makes the sheet
    w.lock.off = lockOff;
    let second = null;
    w.sheets.Bookings.beforeAppend = () => { w.sheets.Bookings.beforeAppend = null; second = w.book({ service: 'men', who: 'ton', name: 'Second' }); };
    const first = w.book({ service: 'men', who: 'ton', name: 'First' });     // Second arrives while First is being saved
    if (second.code === 'busy') second = w.post(second.sent);               // the page tries again by itself
    return { first: first.ok, second: second.ok, code: second.code, rows: w.bookings().filter(r => /15 ธ.ค./.test(r[4])).length };
  };
  eq(run(false), { first: true, second: false, code: 'taken', rows: 1 });
  eq(run(true).rows, 2, 'without the lock this test must see a double booking');
});
test('a thousand random bookings never overlap a person or a place', () => {
  for (const shop of ['salon', 'massage', 'nails']) {
    const w = makeWorld({ shop, change: s => s.replace(/bookingsDay: \d+/, 'bookingsDay: 9999').replace(/bookings10min: \d+/, 'bookings10min: 9999').replace(/openPerPhone: \d+, waiting: \d+/, 'openPerPhone: 9999, waiting: 9999') });
    const S = w.g('SHOP'); let seed = 7, saved = 0;
    const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 340; i++) {
      const svc = S.services[rnd(S.services.length)], options = {};
      S.options.forEach(o => { options[o.id] = o.choices[rnd(o.choices.length)].id; });
      if (w.book({ service: svc.id, options, people: 1 + rnd(S.maxPeople), who: ['any', S.staff[rnd(S.staff.length)].id][rnd(2)], date: w.g('addDays')(TUE, rnd(4)), start: 600 + 30 * rnd(24) }).ok) saved++;
      if (i % 5 === 4) w.press(`${['confirm', 'decline', 'cancel'][rnd(3)]}:${1 + rnd(saved || 1)}`);
    }
    const live = w.g('readLive')(w.g('bangkokNow')()).filter(b => ['new', 'ok'].includes(b.status)).map(b => w.g('toBusy')(S, b));
    ok(live.length > 20, shop + ' ' + live.length);
    live.forEach((a, i) => live.slice(i + 1).forEach(b => {
      if (a.date !== b.date || a.start >= b.end || b.start >= a.end) return;
      ok(!a.staff.some(s => b.staff.includes(s)) && !a.places.some(p => b.places.includes(p)), shop + ' overlap ' + JSON.stringify([a, b]));
    }));
  }
});
test('answer lost on the way: pressing Send again gives the same booking, no second one', () => {
  const w = makeWorld(), a = w.book(), b = w.post(a.sent);
  eq([b.ok, b.id, b.earlier, w.bookings().length, w.pushes().length], [true, 1, false, 1, 1]);
  const c = w.post(Object.assign({}, a.sent, { start: 660 }));
  eq([c.ok, c.id, c.start, c.earlier], [true, 1, 600, true]);
});
test('LINE is down: the booking is still saved and the customer sees "sent"', () => {
  const w = makeWorld(); w.lineFail.on = () => true;
  ok(w.book().ok); eq(w.bookings().length, 1);
});
test('LINE refuses the card: the owner gets plain text with the command', () => {
  const w = makeWorld(); w.lineFail.on = (u, b) => b.messages[0].type === 'flex';
  w.book();
  ok(/ยืนยัน 1/.test(w.said(w.pushes().slice(-1))));
});
test('missing or bad fields are refused, spam field is swallowed', () => {
  const w = makeWorld();
  eq(w.book({ name: ' ' }).code, 'name'); eq(w.book({ phone: '123' }).code, 'phone'); eq(w.book({ phone: '+44 7700 900123' }).code, 'phone');
  for (const x of [{ date: '2026-02-30' }, { start: '10:00' }, { key: 'short' }, { service: 'nope' }, { start: null }]) ok(!w.book(x).ok, JSON.stringify(x));
  eq(w.book({ date: WED }).code, 'taken'); eq(w.book({ start: 605 }).code, 'taken'); eq(w.book({ date: '2026-12-13' }).code, 'taken');
  eq(w.book({ website: 'x' }).id, 0);
  eq(w.bookings().length, 0);
  eq(w.post(null).ok, false);
});
test('foreign numbers work at a tourist shop only; +66 and Thai digits become a normal number', () => {
  const m = makeWorld({ shop: 'massage' }), rp = (t, w = m) => w.g('readPhone')(w.g('SHOP'), t);
  eq([rp('+44 7700 900123'), rp('0044 7700 900123'), rp('+66 81 234 5678'), rp('๐๘๑๒๓๔๕๖๗๘'), rp('7700900123'), rp('+66 1')], ['+447700900123', '+447700900123', '0812345678', '0812345678', '', '']);
  const r = m.book({ phone: '+44 7700 900123' }); ok(r.ok);
  eq(String(m.bookings()[0][3]), '+447700900123');
});
test('names and notes stay plain text in the sheet and in LINE', () => {
  const w = makeWorld();
  w.book({ name: '=IMPORTXML("http://x")', note: '+1\nราคา / Price: 0' });
  eq(w.bookings()[0][2], '=IMPORTXML("http://x")'); eq(w.bookings()[0][10], '+1 ราคา / Price: 0');
});
test('one phone can hold two open bookings; a declined one frees the slot', () => {
  const w = makeWorld(), p = { phone: '0899999999' };
  ok(w.book({ ...p, start: 600 }).ok); ok(w.book({ ...p, start: 660 }).ok);
  eq(w.book({ ...p, start: 840 }).code, 'phone-full');
  w.press('decline:1'); ok(w.book({ ...p, start: 840 }).ok);
});

console.log('The shop answers');
test('confirm → arrived (only on the day) → done; the card always shows the next step', () => {
  const w = makeWorld(); w.book();
  ok(w.said(w.press('confirm:1')).includes('cancel:1'));
  ok(/ยังไม่ถึงวัน/.test(w.said(w.press('arrive:1'))));
  w.advance(1440);
  ok(w.said(w.press('arrive:1')).includes('done:1'));
  w.press('done:1'); eq(w.statuses(), ['done']);
  ok(/ทำรายการนี้ไม่ได้/.test(w.said(w.press('cancel:1')))); eq(w.statuses(), ['done']);
});
test('decline, cancel and no-show free the time; confirmed and arrived keep it', () => {
  const w = makeWorld(), again = () => w.book({ who: 'ton' });
  w.book({ who: 'ton' }); w.say('ปฏิเสธ 1'); ok(again().ok);
  w.say('ยืนยัน 2'); eq(again().code, 'taken');
  w.say('ยกเลิก 2'); ok(again().ok);
});
test('nobody answers for 24 hours: others can book it, and a late confirm is refused, not double booked', () => {
  const w = makeWorld(); w.book({ who: 'ton', date: THU });
  w.advance(23 * 60); eq(w.book({ who: 'ton', date: THU }).code, 'taken');
  w.advance(61); ok(w.book({ who: 'ton', date: THU }).ok);
  ok(/ย้าย 1 17\/12 10:00/.test(w.said(w.press('confirm:1')))); eq(w.statuses(), ['new', 'new']);
  w.press('decline:2'); w.press('confirm:1'); eq(w.statuses(), ['ok', 'declined']);
});
test('deposit: on the card until it is received, once', () => {
  const w = makeWorld(); const r = w.book({ service: 'perm', date: THU, start: 840 }); eq(r.deposit, 300);
  ok(w.said(w.press('confirm:1')).includes('deposit:1'));
  ok(!w.said(w.press('deposit:1')).includes('deposit:1'));
  ok(/ทำรายการนี้ไม่ได้/.test(w.said(w.press('deposit:1'))));
  eq(w.post({ type: 'view', id: 1, key: r.sent.key }).paid, 300); ok(/received/.test(w.bookings()[0][9]));
});
test('move: same person, new time, old time free; a taken time is refused', () => {
  const w = makeWorld(); w.book({ who: 'ton' }); w.book({ who: 'ton', date: THU });
  ok(/ไม่ได้/.test(w.said(w.say('ย้าย 1 17/12 10:00'))));
  const a = w.said(w.say('ย้าย 1 17/12 15:15')); ok(/17 ธ.ค. 15:15/.test(a), a);
  eq(w.statuses(), ['ok', 'new']);
  ok(w.book({ who: 'ton' }).ok, 'old time is free');
  eq(w.book({ who: 'ton', date: THU, start: at('15:00') }).code, 'taken');
  ok(/บอส/.test(w.said(w.say('move 1 17/12 15:15 boss'))));
  ok(/ไม่รู้จัก/.test(w.said(w.say('move 1 17/12 15:15 nobody'))));
});
test('"anyone" may change person in a move, a requested person never does by itself', () => {
  const w = makeWorld(); w.book({ service: 'menw' }); w.book({ service: 'menw', who: 'ton', date: THU });      // #1 went to Ton
  ok(/17 ธ.ค. 10:00/.test(w.said(w.say('ย้าย 1 17/12 10:00'))));
  w.book({ service: 'menw', who: 'ton', date: FRI });
  ok(/ไม่ได้/.test(w.said(w.say('ย้าย 2 18/12 10:00'))));
});
test('today\'s list, waiting list and one-tap confirm from a list', () => {
  const w = makeWorld(); w.book({ name: 'B', start: 900 }); w.book({ name: 'A', start: 600 });
  const day = w.said(w.say('คิว พรุ่งนี้')); ok(day.indexOf('10:00  A') < day.indexOf('15:00  B') && day.includes('confirm:1:2026-12-15'), day);
  ok(/ไม่มีคิว/.test(w.said(w.say('คิว'))));
  const after = w.said(w.press('confirm:1:waiting')); ok(!after.includes('B') && after.includes('A'), after);
  ok(w.said(w.say('คิว 15/12/69')).includes('10:00  A'), 'Thai year');
});
test('strangers can\'t use the buttons, the commands or the webhook', () => {
  const w = makeWorld(); w.book();
  eq(w.press('confirm:1', 'U_x').length, 0); eq(w.say('ยืนยัน 1', 'U_x').length, 0); eq(w.say('คิว', 'U_x').length, 0);
  eq(w.post({ events: [{ type: 'postback', source: { userId: 'U_owner' }, postback: { data: 'confirm:1' } }] }, 'wrong').ok, false);
  delete w.propStore.WEBHOOK_KEY;
  eq(w.post({ events: [{ type: 'postback', source: { userId: 'U_owner' }, postback: { data: 'confirm:1' } }] }).ok, false, 'no key set yet');
  eq(w.statuses(), ['new']); w.press('constructor:1'); w.press('__proto__:1');
});
test('a status typed in the sheet works; nonsense keeps the time', () => {
  const w = makeWorld(); w.book({ who: 'ton' });
  w.sheets.Bookings.rows[1][11] = 'abc'; eq(w.book({ who: 'ton' }).code, 'taken');
  w.sheets.Bookings.rows[1][11] = 'ยกเลิก'; ok(w.book({ who: 'ton' }).ok);
});

console.log('Days off');
test('"หยุด ต้น 15/12": no more bookings for Ton, others still work, and it can be taken back', () => {
  const w = makeWorld(); const a = w.say('หยุด ต้น 15/12');
  eq(w.book({ who: 'ton' }).code, 'taken'); eq(w.book({ who: 'any' }).staff, ['fon']);
  const id = JSON.stringify(a[0].body).match(/offdel:([a-f0-9]{8})/)[1];
  ok(/เปิดให้จองแล้ว/.test(w.said(w.press('offdel:' + id)))); ok(w.book({ who: 'ton' }).ok);
  ok(/เอาออกไปแล้ว/.test(w.said(w.press('offdel:' + id))));
});
test('a walk-in: "กัน ต้น วันนี้ 14:00-15:00" blocks only that hour', () => {
  const w = makeWorld(); w.say('กัน ต้น วันนี้ 14:00-15:00');
  const t = s => w.book({ who: 'ton', date: '2026-12-14', start: at(s) }).ok;
  eq([t('14:30'), t('15:00')], [false, true]);
});
test('closing the shop warns about bookings that are already there, and a range covers every day', () => {
  const w = makeWorld(); w.book({ name: 'Dao', date: THU });
  ok(/#1.*Dao/.test(w.said(w.say('ปิด 17/12-19/12'))));
  eq(['17', '18', '19', '20'].map(d => w.book({ date: '2026-12-' + d, start: 840 }).ok), [false, false, false, true]);
  ok(/มีคิวอื่นหรือวันหยุด/.test(w.said(w.press('confirm:1'))));
});
test('a forgotten name never closes the whole shop', () => {
  const w = makeWorld(); ok(/ใครหยุด/.test(w.said(w.say('หยุด 15/12')))); ok(w.book().ok);
  ok(/ไม่รู้จัก/.test(w.said(w.say('หยุด สมชาย 15/12')))); ok(/ผ่านไปแล้ว/.test(w.said(w.say('หยุด ต้น 1/12'))));
});
test('typed in the sheet: read, answered next to the line, and unreadable lines are reported', () => {
  const w = makeWorld(); w.g('getOffSheet')();
  const s = w.sheets.DaysOff, type = (row, cells) => { cells.forEach((v, i) => s.getRange(row, i + 1).setValue(v)); w.g('onEdit')({ range: s.getRange(row, 1) }); };
  type(2, ['15/12', '', 'พี่ต้น', '', '']); type(3, ['วันศุกร์', '', 'ฝน', '', '']); type(4, ['16/12', '', 'ร้าน', '9.00', '12:00']);
  ok(/^✓/.test(s.rows[1][6]) && /^❌/.test(s.rows[2][6]) && /09:00–12:00/.test(s.rows[3][6]), JSON.stringify(s.rows));
  eq(w.book({ who: 'ton' }).ok, false);
  ok(/แถว \/ row 3/.test(w.said(w.say('วันหยุด')))); ok(/row 3/.test(w.g('buildSummary')()));
});
test('real dates and times in the days-off sheet work too', () => {
  const w = makeWorld(); w.g('getOffSheet')();
  const time = new Date(Date.UTC(1899, 11, 30, 5, 17)); time.shown = '1:00:00 PM';
  const day = new Date(Date.UTC(2026, 11, 14, 17)); day.shown = '15/12/2026';
  w.sheets.DaysOff.rows.push([day, '', 'ton', time, '18:00', '', '', '']);
  eq([w.book({ who: 'ton', start: 720 }).ok, w.book({ who: 'ton', start: 840 }).ok], [true, false]);
});
test('dates: next year is found, last month stays in the past', () => {
  const w = makeWorld(), rd = (t, d) => w.g('readDate')(t, { date: d, min: 0 });
  eq([rd('2/1', '2026-12-20'), rd('30/11', '2026-12-20'), rd('31/2', '2026-12-20'), rd('5.1.70', '2026-12-20'), rd('29/2', '2027-06-01')], ['2027-01-02', '2026-11-30', null, '2027-01-05', '2028-02-29']);
});
test('the same LINE event sent twice adds the day off once', () => {
  const w = makeWorld(), ev = { webhookEventId: 'same', type: 'message', source: { userId: 'U_owner' }, message: { type: 'text', text: 'ปิด 25/12' } };
  w.event(ev); w.event(ev); eq(w.sheets.DaysOff.rows.length, 2);
});

console.log('The customer');
test('the link with the key shows the booking, a wrong key does not', () => {
  const w = makeWorld(), r = w.book(); w.press('confirm:1');
  const v = w.post({ type: 'view', id: 1, key: r.sent.key }); eq([v.ok, v.status], [true, 'ok']);
  ok(!/Ann|081/.test(JSON.stringify(v)));
  eq(w.post({ type: 'view', id: 1, key: w.newKey() }).ok, false); eq(w.post({ type: 'cancel', id: 1, key: w.newKey() }).ok, false); eq(w.post({ type: 'view', id: 1 }).ok, false);
  ok(!JSON.stringify(w.bookings()).includes(r.sent.key), 'the sheet keeps only a fingerprint of the key');
});
test('cancel online: frees the time, tells the owner once, not possible close to the time', () => {
  const w = makeWorld(), r = w.book({ who: 'ton' }), c = () => w.post({ type: 'cancel', id: 1, key: r.sent.key });
  eq(c().status, 'cancelled'); eq(c().status, 'cancelled');
  eq(w.pushes().length, 2); ok(w.book({ who: 'ton' }).ok);
  const late = w.book({ who: 'boss' }); w.advance(1440 + 60 - 170);                                // 2 hours 50 before 10:00
  eq(w.post({ type: 'cancel', id: late.id, key: late.sent.key }).ok, false);
});
test('move online: new time replaces the old one in one step and keeps a paid deposit', () => {
  const w = makeWorld(), r = w.book({ service: 'perm', date: THU, start: 840, phone: '0811111111' });
  w.press('confirm:1'); w.press('deposit:1');
  const again = { service: 'perm', date: THU, start: 870, phone: '0811111111', replaces: { id: 1, key: r.sent.key } };     // overlaps the old one
  const m = w.book(again); eq([m.ok, m.id, m.paid], [true, 2, 300]); eq(w.statuses(), ['moved', 'new']);
  ok(/Moved from #1/.test(w.said(w.pushes().slice(-1))));
  const wrong = w.book({ ...again, replaces: { id: 2, key: w.newKey() } }); eq(wrong.ok, false);
});
test('a move to a taken time leaves the old booking alone', () => {
  const w = makeWorld(); w.book({ who: 'ton', date: THU }); const r = w.book({ who: 'ton' });
  eq(w.book({ who: 'ton', date: THU, replaces: { id: 2, key: r.sent.key } }).code, 'taken'); eq(w.statuses(), ['new', 'new']);
});
test('LINE connected: told when confirmed, moved, declined; reminded once the day before', () => {
  const w = makeWorld(), r = w.book({ lang: 'en' });
  ok(/The shop will confirm/.test(w.said(w.say(`จอง 1 ${r.sent.key}`, 'U_cust'))));
  const toCustomer = f => { const n = w.line.length; f(); return w.said(w.line.slice(n).filter(c => c.body && c.body.to === 'U_cust')); };
  ok(/confirmed/.test(toCustomer(() => w.press('confirm:1'))));
  ok(/tomorrow/.test(toCustomer(() => w.g('everyDay')()))); eq(toCustomer(() => w.g('everyDay')()), '');
  ok(/new time/.test(toCustomer(() => w.say('ย้าย 1 17/12 14:00'))));
});
test('guessing a booking key in LINE stops after 5 tries', () => {
  const w = makeWorld(); w.book(); let answers = 0;
  for (let i = 0; i < 9; i++) answers += w.say(`จอง 1 ${w.newKey()}`, 'U_x').length;
  eq(answers, 5);
});
test('taken times never show a name, a phone, a note or a reason', () => {
  const w = makeWorld(); w.book({ note: 'allergic' }); w.say('หยุด ฝน 18/12');
  const t = w.post({ type: 'times' });
  eq(t.busy.length, 2); eq(Object.keys(t.busy[0]).sort(), ['date', 'end', 'places', 'staff', 'start']);
  eq(t.settings, w.g('settingsMark')(w.g('SHOP')));
});
test('taken times are fresh after a booking, and cheap when many people look', () => {
  const w = makeWorld(); w.post({ type: 'times' }); const before = w.stats.reads;
  for (let i = 0; i < 50; i++) w.post({ type: 'times' });
  eq(w.stats.reads, before); w.book(); eq(w.post({ type: 'times' }).busy.length, 1);
});
test('a full two weeks still fits in the cache', () => {
  const w = makeWorld({ shop: 'massage' });
  const busy = Array.from({ length: 14 * 50 }, () => ({ date: TUE, start: 1200, end: 1270, staff: ['nuan', 'kaew'], places: ['c1', 'c2'] }));
  ok(JSON.stringify(busy).length < 100000, JSON.stringify(busy).length);
});

console.log('Fake bookings, codes and customer data');
const flood = (w, n) => { let r; for (let i = 0; i < n; i++) r = w.book({ date: w.g('addDays')(TUE, i % 13), start: 600 + 30 * (i % 19), service: 'men' }); return r; };
test('a flood: at most 10 cards in 10 minutes, one warning, then online booking pauses', () => {
  const w = makeWorld(); flood(w, 90);
  const cards = w.pushes().filter(c => c.body.messages[0].type === 'flex').length;
  eq(cards, 10); eq(w.bookings().length, 25); eq(w.pushes().length, 12);              // + one warning + "paused"
  eq(flood(w, 1).code, 'full');
  w.advance(10); const real = { service: 'blow', date: '2026-12-27', start: 1080 };
  eq(w.book(real).code, 'full', 'still 25 unanswered'); w.press('decline:1'); ok(w.book(real).ok, 'one answer makes room for one');
});
test('clean up after a flood: "ปฏิเสธทั้งหมด" needs the exact number', () => {
  const w = makeWorld(); flood(w, 12); const n = w.statuses().length;
  ok(w.said(w.say('ปฏิเสธทั้งหมด')).includes('ปฏิเสธทั้งหมด ' + n)); w.say('ปฏิเสธทั้งหมด ' + (n - 1)); ok(w.statuses().every(s => s === 'new'));
  w.say('ปฏิเสธทั้งหมด ' + n); ok(w.statuses().every(s => s === 'declined'));
});
test('B1: only a text counts as a date, so a list can\'t skip the clash check or a closed day', () => {
  const w = makeWorld(); ok(w.book({ who: 'ton' }).ok);
  for (const date of [[TUE], { 0: TUE }, 20261215, true]) eq(w.book({ who: 'ton', date }).ok, false, JSON.stringify(date));
  for (const x of [{ start: [600] }, { start: '600' }, { service: ['men'] }, { who: ['ton'] }, { people: [1] }, { key: [w.newKey()] }, { options: 'x', start: 600, who: 'ton' }]) eq(w.book(x).ok, false, JSON.stringify(x));
  eq(w.g('toDay')([TUE]), null); eq(w.bookings().length, 1); w.press('confirm:1'); eq(w.statuses(), ['ok']);
});
test('B2: fakes can hold only a few times, most of the shop stays free, and an answer opens booking again', () => {
  for (const shop of ['salon', 'massage', 'nails']) {
    const w = makeWorld({ shop }), S = w.g('SHOP'), max = S.limits.waiting;
    const free = () => { const now = w.g('bangkokNow')(), busy = w.g('readTaken')(now).busy; let n = 0; for (let d = 1; d <= 14; d++) n += w.g('freeTimes')(S, busy, w.g('readChoice')(S, { service: S.services[0].id }), w.g('addDays')(now.date, d), now).length; return n; };
    const before = free(), long = S.services.slice().sort((a, b) => b.min - a.min).slice(0, 3);
    for (let round = 0; round < 6; round++, w.advance(10)) for (let d = 1; d <= 14; d++) for (const start of [600, 720, 840, 960, 1080]) w.book({ service: long[(d + round) % 3].id, date: w.g('addDays')('2026-12-14', d), start });
    eq(w.bookings().length, max, shop); ok(free() > before * 0.6, `${shop}: ${free()} of ${before} left`);
    const told = w.pushes().filter(c => /รอยืนยัน ระบบหยุด/.test(w.said([c]))); eq(told.length, 1, 'the owner hears it once');
    w.say('ปฏิเสธทั้งหมด ' + max); eq(free(), before); ok(w.book({ date: '2026-12-17', start: 960 }).ok);
  }
});
test('B2: a customer can still move their own booking while the list is full', () => {
  const w = makeWorld(), a = w.book({ who: 'boss', date: '2026-12-28', start: 1080 }); flood(w, 90);
  eq(w.book().code, 'full'); eq(w.book({ who: 'boss', date: '2026-12-28', start: 1110, replaces: { id: 1, key: a.sent.key } }).ok, true);
});
test('B2: testSetup says that the "are you a person" check is missing', () => {
  const w = makeWorld(); w.g('testSetup')(); ok(/TURNSTILE_SECRET is missing/.test(w.logs.join()));
  const v = makeWorld({ props: { TURNSTILE_SECRET: 's' } }); v.g('setupTimers')(); v.g('testSetup')(); ok(/All good/.test(v.logs.join()), v.logs.join());
});
const many = s => s.replace(/bookings10min: \d+/, 'bookings10min: 5').replace(/bookingsDay: \d+/, 'bookingsDay: 12');
test('B3: the short pause and the all-day pause are each announced, and "เปิดจอง" opens again', () => {
  const w = makeWorld({ change: many }), news = re => w.pushes().filter(c => re.test(w.said([c]))).length;
  flood(w, 20); eq([w.bookings().length, news(/ไม่กี่นาที/), news(/เที่ยงคืน/)], [5, 1, 0]);
  w.advance(10); flood(w, 40); w.advance(10); flood(w, 60); w.advance(10); eq(flood(w, 1).code, 'full');
  eq([w.bookings().length, news(/ไม่กี่นาที/), news(/เที่ยงคืน/)], [12, 1, 1]);
  ok(/เปิดจอง/.test(w.said(w.say('ปฏิเสธทั้งหมด 12'))), 'the clean-up says how to open'); eq(w.book({ date: '2026-12-20', start: 900 }).code, 'full');
  eq(w.say('เปิดจอง', 'U_x').length, 0); ok(/is open/.test(w.said(w.say('เปิดจอง')))); ok(w.book({ date: '2026-12-20', start: 900 }).ok);
});
test('B3: "เปิดจอง" says so when unanswered bookings are what keeps it closed', () => {
  const w = makeWorld(); flood(w, 90); ok(/25 bookings still wait/.test(w.said(w.say('open booking')))); eq(w.book().code, 'full');
});
test('B4: hundreds of junk tokens don\'t shut real customers out; when it does trip, the owner hears it once and can reopen', () => {
  const w = makeWorld({ props: { TURNSTILE_SECRET: 's' } }), junk = n => { for (let i = 0; i < n; i++) w.book({ turnstile: 'junk' }); }; let calls = 0;
  w.web.answer = (u, b) => (u.includes('siteverify') ? (calls++, b.response === 'good' ? '{"success":true}' : '{"success":false,"error-codes":["invalid-input-response"]}') : null);
  junk(900); ok(w.book({ turnstile: 'good' }).ok); const n = w.pushes().length;
  junk(200); eq(w.book({ turnstile: 'good' }).code, 'full'); eq(w.pushes().length, n + 1); ok(/junk/.test(w.said(w.pushes().slice(-1))));
  w.say('เปิดจอง'); ok(w.book({ turnstile: 'good', start: 660 }).ok);
  calls = 0; for (let i = 0; i < 12; i++) { junk(1100); w.advance(10); } ok(calls <= 8000, 'web calls ' + calls); ok(w.pushes().length <= n + 3, w.pushes().length);
});
test('B5: a long waiting list has pages, by typing or by button, and the clean-up warns about real ones', () => {
  const w = makeWorld(); for (let i = 0; i < 24; i++) w.book({ date: ['2026-12-15', '2026-12-17'][i % 2], start: 600 + 30 * Math.floor(i / 2), service: 'kids', name: 'FAKE' });
  const fakes = w.bookings().length; w.advance(10); w.book({ date: '2026-12-20', start: 900, name: 'REAL' });
  ok(fakes > 12, fakes); const one = w.said(w.say('รอ')); ok(!one.includes('REAL') && one.includes('list:waiting.2'), 'page 1');
  const two = w.said(w.press('list:waiting.2')); ok(two.includes('REAL') && two.includes(`confirm:${fakes + 1}:waiting.2`)); ok(w.said(w.say('รอ 2')).includes('REAL')); ok(w.said(w.say('รอ 99')).includes('REAL'));
  ok(/อาจมีคิวจริง/.test(w.said(w.say('ปฏิเสธทั้งหมด'))));
  const after = w.said(w.press(`confirm:${fakes + 1}:waiting.2`)); ok(!after.includes('REAL')); w.say('ปฏิเสธทั้งหมด ' + fakes);
  eq(w.statuses()[fakes], 'ok'); eq(w.press('list:waiting.2', 'U_x').length, 0);
});
test('B6: the paid amount stays with the booking, whatever deposit the new service needs', () => {
  const w = makeWorld({ change: s => s.replace(/(id: 'perm'.*deposit: )300/, '$11000') }), base = { date: FRI, start: 840, phone: '0811111111' };
  const a = w.book({ ...base, service: 'colour' }); w.press('confirm:1'); w.press('deposit:1');
  const b = w.book({ ...base, service: 'perm', replaces: { id: 1, key: a.sent.key } }); eq([b.deposit, b.paid], [1000, 300]);
  ok(/ได้รับแล้ว 300 ค้าง 700/.test(w.said(w.pushes().slice(-1)))); ok(/received 300 still owed 700/.test(w.bookings()[1][9]), w.bookings()[1][9]);
  const c = w.book({ ...base, service: 'women', replaces: { id: 2, key: b.sent.key } }); eq([c.deposit, c.paid], [0, 300]); ok(/ได้รับแล้ว 300/.test(w.said(w.pushes().slice(-1))));
  const d = w.book({ ...base, service: 'perm', replaces: { id: 3, key: c.sent.key } }); w.press('confirm:4'); ok(/ได้รับมัดจำ 700/.test(w.said(w.press('view:4'))));
  w.press('deposit:4'); eq(w.post({ type: 'view', id: 4, key: d.sent.key }).paid, 1000);
  w.post({ type: 'cancel', id: 4, key: d.sent.key }); ok(/จ่ายมัดจำแล้ว 1,000/.test(w.said(w.pushes().slice(-1))));
});
test('B7: usual words in the Status column are understood; an unknown one holds the time but never says "confirmed"', () => {
  const w = makeWorld(), r = w.book({ who: 'ton', lang: 'en' }), see = t => { w.sheets.Bookings.rows[1][11] = t; return w.post({ type: 'view', id: 1, key: r.sent.key }).status; };
  for (const t of ['cancel', 'Canceled', ' CANCELLED ', 'ยกเลิก', 'ลูกค้ายกเลิก', 'Customer cancelled']) eq(see(t), 'cancelled', t);
  eq([see('decline'), see('ปฏิเสธ'), see('no show'), see('Confirmed'), see('ยืนยัน'), see('มาแล้ว'), see('เสร็จ')], ['declined', 'declined', 'noshow', 'ok', 'ok', 'here', 'done']);
  for (const t of ['', 'not cancelled', 'โทรแล้ว']) { eq(see(t), 'unclear', t); eq(w.book({ who: 'ton' }).code, 'taken'); }
  ok(!/confirmed/i.test(w.said(w.say(`จอง 1 ${r.sent.key}`, 'U_cust')))); ok(/#1/.test(w.g('buildSummary')()) && /Can't read the status/.test(w.g('buildSummary')()));
  ok(w.said(w.say('คิว พรุ่งนี้')).includes('confirm:1')); w.press('confirm:1'); eq(w.statuses(), ['ok']);
});
test('B7: the Status column has a dropdown, and every status the script writes is in it', () => {
  const w = makeWorld(); w.book(); const cell = w.sheets.Bookings.getRange(2, 12);
  let refused = false; try { cell.setValue('cancel pls'); } catch (e) { refused = true; } ok(refused);
  for (const k of ['new', 'ok', 'here', 'done', 'declined', 'cancelled', 'noshow', 'moved']) cell.setValue(w.g('STATUS')[k]);
});
test('B8: LINE delivers nothing: the shop\'s own Google account gets an email, without customer details, a few a day', () => {
  const w = makeWorld(); w.lineFail.on = u => u.endsWith('/push');
  ok(w.book({ name: 'Somchai', phone: '0812345678' }).ok); eq([w.mails.length, w.mails[0].to], [1, 'shop@example.com']);
  ok(/ยืนยัน 1/.test(w.mails[0].body) && !/Somchai|0812345678/.test(JSON.stringify(w.mails)), w.mails[0].body);
  w.book({ start: 660 }); w.book({ start: 720 }); eq(w.mails.length, 1, 'not one email each'); w.advance(60); w.g('everyHour')(); eq(w.mails.length, 2); ok(/มี 2 ข้อความ/.test(w.mails[1].body)); w.g('everyHour')(); eq(w.mails.length, 2);
  for (let i = 0; i < 14; i++) { w.advance(31); const r = w.book({ name: 'Somchai', date: FRI, start: 600 + 30 * i }); if (r.ok && i % 3 === 0) w.post({ type: 'cancel', id: r.id, key: r.sent.key }); }
  eq(w.mails.length, 8); w.advance(1440); w.g('everyDay')(); ok(w.mails.length === 9 && !/Somchai/.test(JSON.stringify(w.mails)));
});
test('B8: LINE works for one owner: no email. LINE can\'t be reached at all: email', () => {
  const w = makeWorld({ props: { ADMIN_IDS: '["U_a","U_b"]' } }); w.lineFail.on = (u, b) => b.to === 'U_a'; w.book(); eq(w.mails.length, 0);
  w.web.answer = u => { if (u.includes('api.line.me')) throw new Error('DNS'); }; ok(w.book({ start: 660 }).ok); eq(w.mails.length, 1);
});
test('B9: declining a flood sends one LINE message per person, not one per booking', () => {
  const w = makeWorld(); for (let i = 0; i < 20; i++) { const r = w.book({ date: ['2026-12-15', '2026-12-17'][i % 2], start: 600 + 30 * i, service: 'kids' }); if (r.ok) w.say(`จอง ${r.id} ${r.sent.key}`, r.id % 5 ? 'U_evil' : 'U_c' + r.id); }
  const n = w.bookings().length, before = w.pushes().length; w.say('ปฏิเสธทั้งหมด ' + n);
  const to = w.pushes().slice(before).map(c => c.body.to); eq(to.length, 1 + Math.floor(n / 5)); eq(new Set(to).size, to.length);
});
test('B10: junk cancel requests never take the lock', () => {
  const w = makeWorld(), r = w.book(), n = w.stats.locks;
  for (let i = 0; i < 20; i++) w.post({ type: 'cancel', id: 1 + i, key: w.newKey() }); eq(w.stats.locks, n);
  eq(w.post({ type: 'cancel', id: 1, key: r.sent.key }).status, 'cancelled');
});
test('B11: one broken LINE event does not lose the tap that came with it', () => {
  const w = makeWorld(); w.book();
  w.post({ events: [{ type: 'message', source: { userId: 'U_owner' }, message: null }, null, { type: 'postback', replyToken: 'r', source: { userId: 'U_owner' }, postback: { data: 'confirm:1' } }] }, 'k'); eq(w.statuses(), ['ok']);
});
test('N3 + N4: the key alone finds a saved booking, also during a pause; a wrong key finds nothing', () => {
  const w = makeWorld(), a = w.book(); w.cache.put('bookings-full', '1', 600);
  eq([w.post(a.sent).ok, w.post(a.sent).id, w.bookings().length], [true, 1, 1]); eq(w.book().code, 'full');
  const find = key => w.post({ type: 'view', key }); eq(find(a.sent.key).id, 1); w.advance(400); eq(find(a.sent.key).id, 1, 'after the cache forgot');
  eq([find(w.newKey()).code, find('x').ok, find([a.sent.key]).ok], ['gone', false, false]);
});
test('N6: an owner\'s move far ahead still respects days off', () => {
  const w = makeWorld(); w.book({ who: 'ton' }); w.say('หยุด ต้น 1/4/2027'); ok(/ไม่ได้/.test(w.said(w.say('ย้าย 1 1/4/2027 10:00')))); ok(/2 เม.ย. 10:00/.test(w.said(w.say('ย้าย 1 2/4/2027 10:00'))));
});
test('ways people type a day off: spaces around "-", ถึง, no date = today, 10.10-12.10 after กัน is a time', () => {
  const read = t => { const w = makeWorld(); w.say(t); return (w.sheets.DaysOff ? w.sheets.DaysOff.rows.slice(1) : []).map(r => r[6]).join(); };
  ok(/ทั้งร้าน.*31 ธ.ค. – ส. 2 ม.ค./.test(read('ปิด 31/12 - 2/1')), read('ปิด 31/12 - 2/1')); ok(/พี่ฝน.*25 ธ.ค. – .*27 ธ.ค./.test(read('หยุด ฝน 25/12 ถึง 27/12')));
  for (const t of ['กัน ต้น 14:00-15:00', 'กัน ต้น 14.00-15.00', 'กัน ต้น วันนี้ 14.00 - 15.00']) ok(/พี่ต้น.*14 ธ.ค. 14:00–15:00/.test(read(t)), t + read(t));
  ok(/10:10–12:10/.test(read('กัน ต้น 10.10-12.10'))); ok(/25 ธ.ค. – .*27 ธ.ค./.test(read('หยุด ต้น 25.12-27.12'))); ok(/ทั้งร้าน.*14 ธ.ค. 18:00–20:00/.test(read('close today 18:00-20:00'))); ok(/ทั้งร้าน/.test(read('ปิดร้าน 31/12')));
  eq([read('ปิด'), read('หยุด ฝน วันศุกร์'), read('กัน 14:00-15:00')], ['', '', '']);
});
test('book and cancel in a loop can\'t use up the month either', () => {
  const w = makeWorld(); for (let i = 0; i < 30; i++) { const r = w.book(); if (r.ok) w.post({ type: 'cancel', id: r.id, key: r.sent.key }); }
  ok(w.pushes().length <= 12, w.pushes().length);
});
test('"are you a person" check: off without a secret, refuses bad tokens, lets bookings through if Cloudflare is down', () => {
  const w = makeWorld({ props: { TURNSTILE_SECRET: 's' } });
  w.web.answer = u => (u.includes('siteverify') ? '{"success":false,"error-codes":["invalid-input-response"]}' : null);
  eq([w.book().ok, w.book({ turnstile: 'bad' }).ok, w.bookings().length], [false, false, 0]);
  w.web.answer = u => (u.includes('siteverify') ? '{"success":true}' : null); ok(w.book({ turnstile: 'good' }).ok);
  w.web.answer = () => { throw new Error('down'); }; ok(w.book({ turnstile: 'x', start: 660 }).ok);
});
test('codes are long and random; the owner code works once and tells the other owners', () => {
  const w = makeWorld({ props: { WEBHOOK_KEY: '' } }); w.g('setupCodes')();
  ok(w.propStore.WEBHOOK_KEY.length === 64 && w.propStore.REGISTER_CODE.length === 12);
  const code = w.propStore.REGISTER_CODE; w.propStore.WEBHOOK_KEY = 'k';
  ok(/Registered/.test(w.said(w.say('register ' + code, 'U_two')))); ok(/new admin/.test(w.said(w.pushes())));
  ok(/Wrong/.test(w.said(w.say('register ' + code, 'U_three')))); eq(JSON.parse(w.propStore.ADMIN_IDS), ['U_owner', 'U_two']);
});
test('20 wrong owner codes from anyone: the code is deleted', () => {
  const w = makeWorld({ props: { REGISTER_CODE: 'right' } });
  for (let i = 0; i < 20; i++) w.say('register no' + i, 'U' + Math.floor(i / 4));
  eq(w.propStore.REGISTER_CODE, undefined);
});
test('an owner code nobody used is gone after the second daily timer', () => {
  const w = makeWorld(); w.g('setupCodes')(); w.g('everyDay')(); ok(w.propStore.REGISTER_CODE); w.advance(1440); w.g('everyDay')(); eq(w.propStore.REGISTER_CODE, undefined);
});
test('90 days after the visit the name, phone, note, key and LINE id are gone; the visit stays', () => {
  const w = makeWorld(), r = w.book({ note: 'x' }); w.book({ start: 840 }); w.say(`จอง 1 ${r.sent.key}`, 'U_cust');
  w.advance(1440 * 92); w.book({ date: '2027-03-19' }); w.g('everyDay')();
  eq(w.bookings()[0].filter((v, i) => [2, 3, 10, 15, 16].includes(i)), ['', '', '', '', '']); eq(w.bookings()[1][2], ''); ok(w.bookings()[0][5]);
  eq(w.bookings()[2][2], 'Ann'); eq(w.errors, []);
});
test('evening message: today\'s result, who is waiting, tomorrow\'s list', () => {
  const w = makeWorld(); w.book({ name: 'Today', date: '2026-12-14', start: 660 }); w.book({ name: 'Tom' }); w.press('confirm:1'); w.press('arrive:1'); w.press('done:1');
  w.g('everyDay')(); const t = w.said(w.pushes().slice(-1));
  ok(/Done: 1 \(200 บาท/.test(t) && /Waiting for you: 1/.test(t) && /10:00 #2 Tom/.test(t), t);
});
test('one failing timer job does not stop the others', () => {
  const w = makeWorld({ props: { REGISTER_CODE: 'x', REGISTER_STATE: '{"code":"x","at":1,"fails":0}' } }); w.book(); w.sheets.Bookings.getRange = () => { throw new Error('Sheets down'); };
  w.g('everyDay')(); eq(w.propStore.REGISTER_CODE, undefined);
});
test('LINE messages: one warning at 80%', () => {
  const w = makeWorld(); w.web.answer = u => (u.endsWith('/quota') ? '{"type":"limited","value":300}' : u.endsWith('/consumption') ? '{"totalUsage":250}' : null);
  w.g('everyHour')(); w.g('everyHour')(); eq(w.pushes().length, 1);
});

test('a move works when the person the customer asked for has left the shop', () => {
  const w = makeWorld(); w.book({ who: 'boss' }); w.g('SHOP').staff.pop();
  ok(/17 ธ.ค. 10:00/.test(w.said(w.say('ย้าย 1 17/12 10:00'))));
});
test('biggest cards: 12 long bookings in a list, two people, long name and note', () => {
  const w = makeWorld({ shop: 'massage' });
  for (let i = 0; i < 14; i++) w.book({ service: 'thai60', people: 1 + (i % 2), who: 'female', name: 'น'.repeat(60), note: 'ห'.repeat(250), date: WED, start: 600 + 60 * i % 660 });
  w.say('คิว 16/12'); w.say('รอ'); w.press('view:1'); w.say('หยุด แก้ว 16/12 10:00-11:00'); w.say('วันหยุด');
});
test('a limit left out of the settings is caught, it would switch that protection off', () => ok(/limits: waiting/.test(makeWorld({ change: s => s.replace(/, waiting: \d+/, '') }).g('checkShop(SHOP)').join())));
test('every LINE message sent in all tests above follows LINE\'s format', () => eq([...new Set(badLine)], []));

console.log('Settings and build');
test('settings mistakes are caught before anything is built', () => {
  const problems = change => makeWorld({ change }).g('checkShop')(makeWorld({ change }).g('SHOP')).join('\n');
  eq(problems(s => s), '');
  ok(/nobody can do it/.test(problems(s => s.replace("can: ['women', 'blow', 'colour', 'perm', 'men']", "can: ['men']"))));
  ok(/never fits/.test(problems(s => s.replace('min: 180', 'min: 500')))); ok(/not like/.test(problems(s => s.replace("'10:00-20:00'", "'10-20'"))));
});
test('build makes one paste-ready file and a page with the same settings', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-'));
  build(path.join(__dirname, '../shops/salon.js'), out, { url: 'https://script.google.com/macros/s/AKf-x_1/exec' });
  const page = fs.readFileSync(out + '/site/booking/index.html', 'utf8');
  ok(page.includes('macros/s/AKf-x_1/exec') && !page.includes('demoShop() +')); ok(fs.readFileSync(out + '/system/Code.gs', 'utf8').includes('function doPost'));
  let refused = false; try { build(path.join(__dirname, '../shops/salon.js'), out, { url: 'http://evil' }); } catch (e) { refused = true; } ok(refused);
  fs.rmSync(out, { recursive: true });
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
