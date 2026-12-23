// Customer chatbot (Bot.gs). Run from anywhere: node order-system/tests/bot.test.js   (Node 18+, nothing to install)
const { makeWorld } = require('./sim');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

const C = 'U_customer';
const event = (w, ev) => { const before = w.line.length; w.post({ events: [Object.assign({ replyToken: 'r', source: { userId: C } }, ev)] }, { key: 'k' }); return w.line.slice(before); };
const tap = (w, id, who = C) => event(w, { type: 'postback', source: { userId: who }, postback: { data: 'bot:' + id } });
const say = (w, text, who = C) => w.lineText(who, text);
const replies = calls => calls.filter(c => c.url.endsWith('/message/reply'));
const pushes = calls => calls.filter(c => c.url.endsWith('/message/push'));
const msgs = calls => replies(calls).flatMap(c => c.body.messages);
const firstText = calls => { const m = msgs(calls)[0]; return m && (m.text || m.altText) || ''; };
const flexOf = calls => msgs(calls).find(m => m.type === 'flex');
// Monday 10:00 Bangkok = 03:00 UTC on 7 Dec 2026
const MON_10 = Date.UTC(2026, 11, 7, 3, 0);

console.log('Auto-replies');
test('"เมนู" → swipeable menu cards: one per drink + 1 info card, photos on https', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const f = flexOf(say(w, 'เมนู'));
  ok(f, 'no flex card');
  eq(f.contents.type, 'carousel');
  eq(f.contents.contents.length, Object.keys(w.g('MENU')).length + 1);
  ok(f.contents.contents.length <= 12, 'LINE allows 12 bubbles max');
  ok(JSON.stringify(f).includes('฿45'), 'oliang price missing');
});
test('English question → English hours card that says open now', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const f = flexOf(say(w, 'What time do you open?'));
  ok(f && /Open now · closes 16:00/.test(JSON.stringify(f)), JSON.stringify(f && f.altText));
});
test('Thai question with no space ("เปิดกี่โมงคะ") → Thai hours card', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/เปิดอยู่ · ปิด 16:00/.test(JSON.stringify(flexOf(say(w, 'ร้านเปิดกี่โมงคะ')))));
});
test('text answers: parking, wifi, delivery, oat milk, payment', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/ที่จอดรถ/.test(firstText(say(w, 'มีที่จอดรถไหม'))), 'parking');
  ok(/Wi-Fi/.test(firstText(say(w, 'is there wifi'))), 'wifi');
  ok(/LINE MAN/.test(firstText(say(w, 'ส่งไหมคะ'))), 'delivery');
  ok(/นมโอ๊ต/.test(firstText(say(w, 'เปลี่ยนนมโอ๊ตได้ไหม'))), 'oat');
  ok(/PromptPay/.test(firstText(say(w, 'can I pay by card?'))), 'pay');
});
test('English keys match whole words only ("this" is not "hi", "card" is not "car")', () => {
  const w = makeWorld(dir, { now: MON_10 });
  eq((w.g('botMatch')('this') || {}).id === 'hello', false);
  eq(w.g('botMatch')('card please').id, 'pay');
});
test('unknown text → polite fallback with buttons, including Talk to staff', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const m = msgs(say(w, 'ฝนตกไหม'))[0];
  ok(/ยังไม่เข้าใจ/.test(m.text));
  ok(m.quickReply.items.some(i => i.action.data === 'bot:staff'));
  ok(m.quickReply.items.every(i => [...i.action.label].length <= 20), 'quick reply label over 20 characters');
});
test('Sunday: closed, opens tomorrow 07:00. Saturday 15:00: closed, opens Monday', () => {
  const w = makeWorld(dir);
  eq(w.g('botOpenNow')('th', Date.UTC(2026, 11, 6, 3, 0)).text, 'ปิดอยู่ · เปิดพรุ่งนี้ 07:00');
  eq(w.g('botOpenNow')('en', Date.UTC(2026, 11, 12, 8, 0)).text, 'Closed · opens Mon 07:00');
  eq(w.g('botOpenNow')('en', Date.UTC(2026, 11, 7, 23, 30)).text, 'Closed · opens today 07:00');   // Tue 06:30
});
test('hours table groups days: จ.–ศ. 07:00–16:00, ส. 08:00–14:00, อา. ปิด', () => {
  const w = makeWorld(dir);
  eq(w.g('botHoursLines')('th'), [['จ.–ศ.', '07:00–16:00'], ['ส.', '08:00–14:00'], ['อา.', 'ปิด']]);
});

test('buyer test, 23 Dec: questions that had no answer', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const id = q => (w.g('botMatch')(q) || {}).id;
  const want = {
    hours: ['ร้านอยู่ที่ไหน', 'อยู่แถวไหนคะ', 'ร้านเปิดกี่โมง', 'where are you?'],
    pay: ['รับบัตรไหม', 'รับบัตรเครดิตไหม', 'do you take visa', 'ส่งสลิปที่ไหน'],
    delivery: ['ส่งแถวไหนบ้าง', 'ค่าส่งเท่าไหร่', 'มีค่าส่งมั้ย', 'how much is delivery'],
    food: ['มีขนมไหม', 'มีเค้กไหม', 'do you have cake?'],
    promo: ['มีบัตรสะสมแต้มไหม', 'loyalty card'],
    myorder: ['ออเดอร์อยู่ไหน', 'ลาเต้เย็น 2 แก้วได้หรือยัง'],
    menu: ['ลาเต้เย็นกี่บาท'],
  };
  Object.keys(want).forEach(k => want[k].forEach(q => eq(id(q), k, q)));
  ok(/ไม่รับบัตร/.test(firstText(say(w, 'รับบัตรไหม'))), 'card question needs a clear no');
  ok(/ค่าส่ง/.test(firstText(say(w, 'ค่าส่งเท่าไหร่'))));
});
test('ordering in the chat → price of that drink + the order card', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const m = msgs(say(w, 'เอาลาเต้เย็น 2 แก้ว'));
  ok(/ลาเต้เย็น แก้วละ 65 บาท/.test(m[0].text), m[0].text);
  eq(m[1].type, 'flex');
  ok(JSON.stringify(m[1]).includes(w.g('BOT').orderUrl));
  ok(/Iced latte ฿65/.test(firstText(say(w, '2 iced lattes please'))));
  eq(w.rows.length, 0, 'the bot must not create an order');
});
test('what is and is not an order', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const wants = q => w.g('botWants')(q);
  eq(wants('ขอโอเลี้ยง ๑ ชาไทย ๒'), ['oliang', 'thaitea']);
  eq(wants('I want an Americano, less sweet'), ['americano']);
  ['ลาเต้เย็นกี่บาท', 'ยกเลิกลาเต้เย็น 2 แก้ว', 'ลาเต้เย็น 2 แก้วได้หรือยัง', 'ลาเต้เย็นหวานไหม', 'เอา 2 แก้ว', 'เอาโอเลี้ยง 30 แก้ว', 'how much is 1 iced latte', '0812345678']
    .forEach(q => eq(wants(q), [], q));
});
test('an emoji keeps the language of the chat', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/ขอโทษค่ะ/.test(firstText(say(w, '👍'))), 'new chat: Thai');
  say(w, 'เมนู');
  ok(/ขอโทษค่ะ/.test(firstText(say(w, '❤️🙂'))), 'Thai chat');
  say(w, 'menu please');
  ok(/Sorry/.test(firstText(say(w, '👍'))), 'English chat');
});

console.log('Rich menu and buttons');
test('every Rich menu button gives an answer', () => {
  const w = makeWorld(dir, { now: MON_10 });
  w.g('CUSTOMER_MENU').forEach(b => {
    const calls = tap(w, b.id, 'U_tap_' + b.id);
    ok(replies(calls).length === 1, b.id + ' gave no reply');
  });
});
test('customer tapping an owner button ("accept:1") still does nothing', () => {
  const w = makeWorld(dir, { now: MON_10 });
  w.order();
  const before = w.rows[1][8];
  eq(event(w, { type: 'postback', postback: { data: 'accept:1' } }).length, 0);
  eq(w.rows[1][8], before);
});
test('"English" switches the language; later Rich menu taps answer in English', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/Hi! This is/.test(firstText(say(w, 'English'))));
  ok(/Open now/.test(JSON.stringify(flexOf(tap(w, 'hours')))));
  ok(/เปิดอยู่/.test(JSON.stringify(flexOf(say(w, 'เปิดกี่โมง')))), 'typing Thai switches back');
});
test('new friend gets a welcome; an owner re-adding the shop gets nothing', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/ยินดีต้อนรับ/.test(firstText(event(w, { type: 'follow' }))));
  eq(event(w, { type: 'follow', source: { userId: 'U_owner' } }).length, 0);
});
test('owners keep the order tools: unknown owner text → owner help, not the bot', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const t = firstText(say(w, 'เมนู', 'U_owner'));
  ok(!/ยินดีต้อนรับ|ยังไม่เข้าใจ/.test(t) && t.length > 0, t);
});

test('owner "ทดสอบบอท" → acts as a customer (gets customer menu); "จบทดสอบ" → owner tools again', () => {
  const w = makeWorld(dir, { now: MON_10, props: { CUSTOMER_MENU_ID: 'rmC', RICH_MENU_ID: 'rmO' } });
  const start = say(w, 'ทดสอบบอท', 'U_owner');
  ok(start.some(c => c.url.endsWith('/user/U_owner/richmenu/rmC')), 'customer menu not linked');
  ok(/โหมดทดสอบ/.test(firstText(start)));
  ok(flexOf(say(w, 'เมนู', 'U_owner')), 'bot did not answer the owner in test mode');
  const end = say(w, 'จบทดสอบ', 'U_owner');
  ok(end.some(c => c.url.endsWith('/user/U_owner/richmenu/rmO')), 'owner menu not linked back');
  ok(!flexOf(say(w, 'เมนู', 'U_owner')), 'still in test mode');
  ok(!/โหมดทดสอบ/.test(firstText(say(w, 'ทดสอบบอท', 'U_stranger'))), 'customers can start test mode');
});
test('owner test mode ends by itself after 30 minutes', () => {
  const w = makeWorld(dir, { now: MON_10 });
  say(w, 'test bot', 'U_owner');
  w.advance(31);
  ok(!flexOf(say(w, 'เมนู', 'U_owner')));
});

console.log('My order (phone lookup)');
test('typing the phone (any format) shows the order status; name is masked, phone not shown', () => {
  const w = makeWorld(dir, { now: MON_10 });
  w.order({ name: 'Ann Smith', phone: '0812345678' });
  ['๐๘๑๒๓๔๕๖๗๘', '๐๘๑-๒๓๔-๕๖๗๘', '+66 (0) 81 234 5678'].forEach((q, i) => ok(/#1/.test(firstText(say(w, q, 'U_p' + i))), q));
  const f = flexOf(say(w, '081-234-5678'));
  ok(f, 'no card');
  const s = JSON.stringify(f);
  ok(s.includes('#1') && s.includes('ร้านได้รับแล้ว'), s.slice(0, 200));
  ok(s.includes('A•••') && !s.includes('Ann Smith') && !s.includes('0812345678'), 'leaks name or phone');
});
test('status follows the owner: accepted → กำลังทำ, ready → พร้อมรับแล้ว', () => {
  const w = makeWorld(dir, { now: MON_10 });
  w.order();
  say(w, 'รับ 1', 'U_owner');
  ok(JSON.stringify(flexOf(say(w, '0812345678'))).includes('กำลังทำ'));
  say(w, 'เสร็จ 1', 'U_owner');
  ok(JSON.stringify(flexOf(say(w, '+66 81 234 5678', 'U_c2'))).includes('พร้อมรับแล้ว'));
});
test('unknown phone → not found; 6th lookup in 10 minutes is refused', () => {
  const w = makeWorld(dir, { now: MON_10 });
  ok(/ไม่พบออเดอร์/.test(firstText(say(w, '0899999999'))));
  for (let i = 0; i < 4; i++) say(w, '0899999999');
  ok(/ลองหลายครั้ง/.test(firstText(say(w, '0899999999'))), 'no limit');
  w.advance(11);
  ok(/ไม่พบออเดอร์/.test(firstText(say(w, '0899999999'))), 'limit did not reset');
});

console.log('Talk to staff');
test('staff: owner gets one push, bot goes quiet, "บอท" brings it back', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const first = tap(w, 'staff');
  eq(pushes(first).length, 1, 'owner pushes');
  ok(/แจ้งพนักงานแล้ว/.test(firstText(first)));
  eq(say(w, 'เมนู').length, 0, 'bot answered during staff time');
  eq(tap(w, 'hours').length, 0, 'bot answered a tap during staff time');
  ok(/บอทกลับมาแล้ว/.test(firstText(say(w, 'บอท'))));
  ok(flexOf(say(w, 'เมนู')), 'bot did not come back');
});
test('staff time ends by itself after 60 minutes', () => {
  const w = makeWorld(dir, { now: MON_10 });
  tap(w, 'staff');
  w.advance(61);
  ok(flexOf(say(w, 'เมนู')));
});
test('when closed, staff message says when the shop opens', () => {
  const w = makeWorld(dir, { now: Date.UTC(2026, 11, 6, 3, 0) });   // Sunday
  ok(/ร้านปิด.*พรุ่งนี้ 07:00/.test(firstText(say(w, 'ขอคุยกับพนักงาน'))));
});

test('"talk to staff" and "bot" in a loop: one alert per customer', () => {
  const w = makeWorld(dir, { now: MON_10 });
  let n = 0;
  for (let i = 0; i < 150; i++) { n += pushes(say(w, 'คุยกับพนักงาน')).length; say(w, 'บอท'); }
  eq(n, 1);
});
test('many LINE accounts: 20 staff alerts a day, the last one says so, customers get an honest answer', () => {
  const w = makeWorld(dir, { now: MON_10 });
  const sent = [];
  let last;
  for (let i = 0; i < 60; i++) { last = say(w, 'คุยกับพนักงาน', 'U_m' + i); sent.push(...pushes(last)); }
  eq(sent.length, 20);
  ok(/No more of these alerts today/.test(sent[19].body.messages[0].text));
  ok(!/แจ้งพนักงานแล้ว/.test(firstText(last)), 'says the staff was told, but it was not');
  w.order();
  ok(w.line.some(c => c.url.endsWith('/push') && c.body.messages[0].type === 'flex'), 'order alerts must not be used up');
});

console.log('LINE limits and safety');
test('every card: altText ≤ 400, https links, button labels ≤ 40, valid JSON size', () => {
  const w = makeWorld(dir, { now: MON_10 });
  w.order();
  ['menu', 'hours', 'order', 'promo'].forEach(id => tap(w, id, 'U_l_' + id));
  say(w, '0812345678');
  ['th', 'en'].forEach(l => { w.g('botSetLang')('U_en', l); ['menu', 'hours', 'promo'].forEach(id => tap(w, id, 'U_en')); });
  msgs(w.line).filter(m => m.type === 'flex').forEach(m => {
    ok(m.altText.length <= 400, 'altText');
    const s = JSON.stringify(m);
    ok(Buffer.byteLength(s) < 30000, 'flex too big');
    (s.match(/"(uri|url)":"[^"]*"/g) || []).forEach(u => ok(/"https:\/\//.test(u.split(':').slice(1).join(':')), u));
    (s.match(/"label":"[^"]*"/g) || []).forEach(l => ok([...JSON.parse('{' + l + '}').label].length <= 40, l));
  });
});
test('a refused card is resent as plain text', () => {
  const w = makeWorld(dir, { now: MON_10 });
  let n = 0;
  const realFetch = w.g('UrlFetchApp').fetch;
  w.g('UrlFetchApp').fetch = (url, o) => { n++; const r = realFetch(url, o); return n === 1 ? { getResponseCode: () => 400, getContentText: () => '{}' } : r; };
  const calls = say(w, 'เมนู');
  eq(calls.length, 2);
  eq(calls[1].body.messages[0].type, 'text');
});
test('CHATBOT = false → customers are ignored, as before', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-'));
  ['Code.gs', 'Board.gs'].forEach(f => fs.copyFileSync(path.join(dir, f), path.join(tmp, f)));
  fs.writeFileSync(path.join(tmp, 'Bot.gs'), fs.readFileSync(path.join(dir, 'Bot.gs'), 'utf8').replace('const CHATBOT = true;', 'const CHATBOT = false;'));
  const w = makeWorld(tmp, { now: MON_10 });
  eq(say(w, 'เมนู').length, 0);
  eq(tap(w, 'menu').length, 0);
});
test('setupCustomerMenu: 6 areas cover 2500x1686, all postbacks, set as default', () => {
  const w = makeWorld(dir);
  w.g('UrlFetchApp').fetch = (url, o) => {
    w.line.push({ url, body: o && o.payload && !o.contentType.startsWith('image') ? JSON.parse(o.payload) : null });
    const text = url.endsWith('/richmenu/list') ? '{"richmenus":[]}' : url.endsWith('/richmenu') ? '{"richMenuId":"rm1"}' : '{}';
    return { getResponseCode: () => 200, getContentText: () => text, getBlob: () => ({ getBytes: () => [1] }) };
  };
  w.g('setupCustomerMenu')();
  const made = w.line.find(c => c.url.endsWith('/richmenu') && c.body);
  eq(made.body.areas.length, 6);
  eq(made.body.areas.reduce((a, b) => a + b.bounds.width * b.bounds.height, 0), 2500 * 1686);
  ok(made.body.areas.every(a => a.action.type === 'postback' && [...a.action.label].length <= 20));
  ok(w.line.some(c => c.url.endsWith('/user/all/richmenu/rm1')), 'not set as default');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
