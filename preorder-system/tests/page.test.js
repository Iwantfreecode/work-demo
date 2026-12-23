// The page in a real browser, against the real script code (with stand-ins for Google and LINE).
// Run: node preorder-system/tests/page.test.js [folder for pictures]     Needs Playwright.  BROWSER=webkit = Safari's engine, ONLY="some words|others" = just those tests
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
let playwright; try { playwright = require('playwright'); } catch (e) { console.log('Playwright is not installed, page tests skipped'); process.exit(0); }
const { makeWorld } = require('./sim');
const { build } = require('../build');
const shots = process.argv[2], root = path.join(__dirname, '..');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (process.env.ONLY && !process.env.ONLY.split('|').some(w => name.includes(w))) return;
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e && e.stack || e).slice(0, 900)); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

const serve = dir => new Promise(done => {
  const s = http.createServer((q, r) => {
    let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); r.end(d); });
  }).listen(0, () => done({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }));
});

(async () => {
  const engine = process.env.BROWSER || 'chromium', chrome = '/usr/bin/google-chrome';
  const browser = await playwright[engine].launch(engine === 'chromium' && fs.existsSync(chrome) ? { executablePath: chrome } : {});
  const NOW = Date.UTC(2026, 11, 14, 2, 0);                                  // Monday 14 Dec 2026, 09:00 in Bangkok
  const phone = async (opts = {}) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, opts));
    ctx.setDefaultTimeout(8000); const page = await ctx.newPage(); page.problems = [];
    page.on('pageerror', e => page.problems.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.problems.push(m.text()); });
    await page.clock.setFixedTime(NOW);
    return page;
  };
  const snap = async (page, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); } };
  const fits = async page => eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'wider than the screen');
  const plus = async (page, id, n = 1) => { for (let i = 0; i < n; i++) await page.click(`#item-${id} [data-by="1"]`); };
  const day = (page, d) => page.click(`.day[data-date="${d}"]`);
  const time = (page, t) => page.click(`#times .chip:text-is("${t}")`);
  const fill = async (page, name = 'คุณแอน') => { await page.fill('#name', name); await page.fill('#phone', '081-234-5678'); };
  // Shop's page with one item, a day, a time and a name: ready to send
  const ready = async (page, url, item = 'tart', d = '2026-12-23', t = '10:00') => { await page.goto(url); await plus(page, item); await day(page, d); await time(page, t); await fill(page); };

  console.log('Demo page');
  const demo = await serve(root);
  await test('bakery: a custom cake, the shop confirms, the customer sees it, the cook list has the cake text', async () => {
    const page = await phone(); await page.goto(`${demo.url}?shop=bakery`); await page.waitForSelector('.day'); eq(await page.isDisabled('#send'), true); await snap(page, 'bakery-0-start');
    await plus(page, 'custom1'); eq(await page.isDisabled('.day[data-date="2026-12-18"]'), true, '5 days ahead'); await page.locator('.day:enabled').nth(3).click(); await page.locator('#times .chip').nth(2).click(); await fill(page);
    await page.click('#send'); ok(/เลือกรส/.test(await page.textContent('#error'))); eq(await page.evaluate(() => document.activeElement.id), 'flavour-custom1-0');
    await page.selectOption('#flavour-custom1-0', 'choc'); await page.fill('#text-custom1-0', 'Happy 5th Birthday Mint'); await page.fill('#design-custom1-0', 'หมีสีชมพู เทียนเลข 5'); await fits(page); await snap(page, 'bakery-1-form');
    await page.click('#send'); await page.waitForSelector('.flex-card'); await fits(page); await page.click('.ticket .main'); await snap(page, 'bakery-2-sent'); await page.click('.flex-card >> text=/^ยืนยันออเดอร์/'); await page.waitForSelector('.state.ok');
    await page.click('#cook'); ok(/Happy 5th Birthday Mint/.test(await page.locator('.chat .msg').last().textContent()) || /Happy 5th Birthday Mint/.test(await page.textContent('.chat'))); await fits(page); await snap(page, 'bakery-3-confirmed'); eq(await page.locator('.chat').count(), 2); eq(page.problems, []); await page.context().close();
  });
  await test('lunch: delivery needs a place, transfer or cash, the cook list counts the boxes', async () => {
    const page = await phone(); await page.goto(`${demo.url}?shop=lunch`); await plus(page, 'chicken', 3); await plus(page, 'egg', 2); await plus(page, 'water', 5); await page.locator('.day:enabled').nth(2).click(); await time(page, '11:30'); await page.click('#way >> text=ส่งที่ออฟฟิศ'); await fill(page, 'คุณบี');
    await page.click('#send'); ok(/จุดส่ง/.test(await page.textContent('#error'))); await page.fill('#place', 'ตึก A ชั้น 12'); await fits(page); await snap(page, 'lunch-1-form'); ok(/340/.test(await page.textContent('#sum')), await page.textContent('#sum')); await page.click('#send'); await page.waitForSelector('.flex-card'); await snap(page, 'lunch-2-sent');
    await page.click('.flex-card >> text=/^ยืนยันออเดอร์/'); await page.click('#cook'); ok(/× ข้าวมันไก่/.test(await page.textContent('.chat'))); await fits(page); await snap(page, 'lunch-3-confirmed'); eq(page.problems, []); await page.context().close();
  });
  await test('steppers stop at the most per order; extras alone don\'t open the calendar; removing brings it back', async () => {
    const page = await phone(); await page.goto(`${demo.url}?shop=bakery`); await plus(page, 'tart', 3); await page.click('#item-tart [data-by="1"]', { force: true }); eq(await page.textContent('#item-tart output'), '3'); ok(/ไม่เกิน 3/.test(await page.textContent('#max-cake'))); await page.click('#item-tart [data-by="-1"]'); eq([await page.textContent('#item-tart output'), await page.textContent('#max-cake')], ['2', '']);
    await page.goto(`${demo.url}?shop=lunch`); await page.waitForSelector('.day'); await plus(page, 'water'); eq([await page.locator('.day:enabled').count(), await page.isDisabled('#send')], [0, true]); ok(/เมนูหลัก/.test(await page.textContent('#day-hint'))); await page.context().close();
  });
  await test('lunch on a Friday: the page says until when Monday can be ordered, before and after the cut-off', async () => {
    for (const hour of [9, 17]) {
      const page = await phone(); await page.clock.setFixedTime(Date.UTC(2026, 11, 18, hour - 7)); await page.goto(`${demo.url}?shop=lunch`); await page.click('[data-lang=en]'); await plus(page, 'chicken');
      ok(/earliest is Mon 21 Dec if you order before 15:00 on Sun 20 Dec/.test(await page.textContent('#day-hint')), await page.textContent('#day-hint')); eq(await page.isDisabled('.day[data-date="2026-12-21"]'), false); await fits(page); await page.context().close();
    }
  });
  await test('the demo never calls the internet for an order; English works', async () => {
    const page = await phone(), out = []; page.on('request', r => { if (!r.url().startsWith(demo.url) && !/fonts\.g/.test(r.url())) out.push(r.url()); });
    await page.goto(`${demo.url}?shop=lunch`); await page.click('[data-lang=en]'); await plus(page, 'three', 10); ok(/need 2 days/.test(await page.textContent('#day-hint'))); await page.locator('.day:enabled').nth(4).click(); await page.locator('#times .chip').first().click(); await fill(page, 'Emma'); await snap(page, 'lunch-en'); await page.click('#send'); await page.waitForSelector('.ticket');
    ok(!/[ก-๙]/.test((await page.textContent('.ticket')).replace('TH', '')), await page.textContent('.ticket')); eq(out, []); await page.context().close();
  });

  console.log('Real page with the real script');
  const outs = {}, URL_ = 'https://script.google.com/macros/s/TEST/exec';
  for (const shop of ['bakery', 'lunch']) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'order-page-')); build(path.join(root, `shops/${shop}.js`), dir, { url: URL_ }); outs[shop] = Object.assign(await serve(dir + '/site/order'), { dir }); }
  const site = outs.bakery, office = outs.lunch;
  let w, down, slow;
  const real = async opts => {
    const page = await phone(opts);
    await page.route(URL_, async r => {
      const before = down; if (before === 'before') return r.abort();
      const answer = w.post(JSON.parse(r.request().postData()));
      if (slow) await new Promise(d => setTimeout(d, slow));
      if (before === 'after' && JSON.parse(r.request().postData()).type === 'order') { down = ''; return r.abort(); }      // saved, but the answer never arrives
      return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(answer) });
    });
    return page;
  };
  const fresh = (shop, now = NOW) => { w = makeWorld({ now, shop }); down = ''; slow = 0; };
  const errorShown = p => p.waitForFunction(() => document.getElementById('error').textContent);

  await test('two phones, the last cake of the day: one gets it, the other keeps the form and picks another day', async () => {
    fresh(); w.order({ items: [{ id: 'tart', qty: 3 }] }); const a = await real(), b = await real(); for (const p of [a, b]) await ready(p, site.url); await b.fill('#phone', '0822222222');
    await Promise.all([a.click('#send'), b.click('#send')]); await Promise.race([a.waitForSelector('.ticket'), b.waitForSelector('.ticket')]); await a.waitForTimeout(500); eq([await a.locator('.ticket').count(), await b.locator('.ticket').count()].sort(), [0, 1]); eq(w.orders().length, 2);
    const loser = (await a.locator('.ticket').count()) ? b : a; ok(/เต็มแล้ว/.test(await loser.textContent('#error'))); ok(/เต็ม/.test(await loser.textContent('.day[data-date="2026-12-23"]'))); eq([await loser.inputValue('#name'), await loser.textContent('#item-tart output')], ['คุณแอน', '1']); await snap(loser, 'real-full');
    await day(loser, '2026-12-24'); await time(loser, '10:00'); await loser.click('#send'); await loser.waitForSelector('.ticket'); eq(w.orders().length, 3); await a.context().close(); await b.context().close();
  });
  await test('signal lost after saving: Send again shows the same order', async () => {
    fresh(); const p = await real(); await ready(p, site.url); down = 'after'; await p.click('#send'); await p.waitForFunction(() => /จะไม่สั่งซ้ำ/.test(document.getElementById('error').textContent)); await p.click('#send'); await p.waitForSelector('.ticket'); eq(w.orders().length, 1); eq(await p.locator('.ticket .note').count(), 0); await p.context().close();
  });
  await test('signal lost after saving, then the customer adds a cake: the page says which order was saved', async () => {
    fresh(); const p = await real(); await ready(p, site.url); down = 'after'; await p.click('#send'); await errorShown(p); await plus(p, 'tart'); await p.click('#send'); await p.waitForSelector('.ticket'); ok(/นี่คือออเดอร์ที่บันทึกไว้/.test(await p.textContent('.ticket')) && /590/.test(await p.textContent('.ticket'))); eq(w.orders().length, 1); await p.context().close();
  });
  await test('double tap on Send orders once', async () => { fresh(); slow = 300; const p = await real(); await ready(p, site.url); await p.dblclick('#send'); await p.waitForSelector('.ticket'); eq(w.orders().length, 1); await p.context().close(); });
  await test('no signal at the start: no made-up free days, and a button to try again', async () => {
    fresh(); down = 'before'; const p = await real(); await p.goto(site.url); await p.click('button:text("ลองอีกครั้ง")', { trial: true }); eq([await p.locator('.day').count(), await p.isDisabled('#send')], [0, true]); down = ''; await p.click('button:text("ลองอีกครั้ง")'); await p.waitForSelector('.day'); await p.context().close();
  });
  await test('come back later: confirmed by the shop, money received, then cancel', async () => {
    fresh(); const p = await real(); await ready(p, site.url); await p.click('#send'); await p.waitForSelector('.ticket'); w.press('confirm:1'); await p.reload(); await p.waitForSelector('.state.ok'); ok(/รอโอน 300/.test(await p.textContent('.ticket')) && /พร้อมเพย์/.test(await p.textContent('.ticket'))); w.press('deposit:1'); await p.reload(); await p.waitForSelector('.state.ok'); ok(/ได้รับแล้ว 300/.test(await p.textContent('.ticket')));
    await p.click('text=ยกเลิกออเดอร์'); await p.waitForTimeout(800); await p.click('text=กดอีกครั้งเพื่อยกเลิก'); await p.waitForSelector('.state.off'); eq(w.statuses(), ['cancelled']); eq(p.problems, []); await p.context().close();
  });
  for (const width of [320, 390, 430, 820]) await test(`a double tap on "Cancel order" does not cancel (${width} px)`, async () => {
    fresh(); const p = await real({ viewport: { width, height: 844 } }); await ready(p, site.url); await p.click('#send'); await p.waitForSelector('.ticket'); await p.locator('button:text("ยกเลิกออเดอร์")').dblclick(); await p.waitForTimeout(900); eq(w.statuses(), ['new']); await p.click('text=กดอีกครั้งเพื่อยกเลิก'); await p.waitForSelector('.state.off'); eq(w.statuses(), ['cancelled']); await p.context().close();
  });
  await test('signal lost after saving, page closed: the next visit finds the order by itself', async () => {
    fresh(); const p = await real(); await ready(p, site.url); down = 'after'; await p.click('#send'); await errorShown(p); await p.reload(); await p.waitForSelector('.ticket'); ok(/#1/.test(await p.textContent('.ticket'))); eq([w.orders().length, await p.evaluate(() => Object.keys(localStorage).filter(k => /sending/.test(k)).length)], [1, 0]); eq(p.problems, []); await p.context().close();
  });
  await test('signal lost before saving, page closed: menu, cake text, place and day come back, and Send orders once', async () => {
    fresh(); let p = await real(); await p.goto(site.url); await plus(p, 'custom2'); await p.selectOption('#flavour-custom2-0', 'pandan'); await p.fill('#text-custom2-0', 'Mint'); await day(p, '2026-12-23'); await time(p, '10:30'); await fill(p); down = 'before'; await p.click('#send'); await errorShown(p); down = ''; await p.reload(); await p.waitForFunction(() => /ไปไม่ถึงร้าน/.test(document.getElementById('mine').textContent)); await p.waitForSelector('#times [aria-pressed=true]'); await snap(p, 'real-back');
    eq([await p.inputValue('#name'), await p.inputValue('#text-custom2-0'), await p.inputValue('#flavour-custom2-0'), await p.locator('#times [aria-pressed=true]').textContent(), w.orders().length], ['คุณแอน', 'Mint', 'pandan', '10:30', 0]); await p.click('#send'); await p.waitForSelector('.ticket'); eq(w.orders().length, 1); ok(/Mint/.test(w.orders()[0][6])); await p.context().close();
    fresh('lunch'); p = await real(); await p.goto(office.url); await plus(p, 'chicken'); await day(p, '2026-12-15'); await time(p, '11:00'); await p.click('#way >> text=ส่งที่ออฟฟิศ'); await p.fill('#place', 'Tower A'); await p.click('#pay >> text=เงินสด'); await fill(p); down = 'before'; await p.click('#send'); await errorShown(p); down = ''; await p.reload(); await p.waitForSelector('#times [aria-pressed=true]'); eq(await p.inputValue('#place'), 'Tower A'); await p.click('#send'); await p.waitForSelector('.ticket'); eq([w.orders()[0][8], w.orders()[0][9]], ['Tower A', 60]); await p.context().close();
  });
  await test('the page was open over the cut-off: the shop says no, tomorrow is gone from the calendar', async () => {
    fresh('lunch', Date.UTC(2026, 11, 14, 7, 58)); const p = await real(); await p.clock.setFixedTime(w.clock.now); await ready(p, office.url, 'chicken', '2026-12-15', '11:00'); ok(/ก่อน 15:00/.test(await p.textContent('#day-hint'))); w.advance(5); await p.click('#send'); await errorShown(p); ok(/ไม่ทัน/.test(await p.textContent('#error'))); eq([await p.isDisabled('.day[data-date="2026-12-15"]'), await p.isDisabled('.day[data-date="2026-12-16"]')], [true, false]); ok(/ก่อน 15:00 อ. 15 ธ.ค./.test(await p.textContent('#day-hint'))); await snap(p, 'real-cutoff'); await p.context().close();
  });
  await test('a bigger order that no longer fits the chosen day says so, and Send waits for a new day', async () => {
    fresh(); const p = await real(); await ready(p, site.url, 'tart', '2026-12-17'); eq(await p.isDisabled('#send'), false); await plus(p, 'custom1'); ok(/17 ธ.ค. ทำออเดอร์นี้ไม่ได้/.test(await p.textContent('#day-hint'))); eq(await p.isDisabled('#send'), true); await p.context().close();
  });
  await test('the shop closes a day or changes a price while the page is open: the customer is told', async () => {
    fresh(); const p = await real(); await ready(p, site.url); w.say('ปิด 23/12'); await p.click('#send'); await errorShown(p); ok(/ร้านปิด/.test(await p.textContent('#error'))); ok(/ปิด/.test(await p.textContent('.day[data-date="2026-12-23"]'))); w.g('SHOP').menu[0].price = 650; await day(p, '2026-12-24'); await time(p, '10:00'); await p.click('#send'); await p.waitForSelector('.ticket'); ok(/เปลี่ยนราคา/.test(await p.textContent('.ticket')) && /650/.test(await p.textContent('.ticket'))); await p.context().close();
  });
  await test('nobody answered and the day has come: the page says to contact the shop, not "waiting"', async () => {
    fresh(); const p = await real(); await ready(p, site.url, 'cookie', '2026-12-16'); await p.click('#send'); await p.waitForSelector('.ticket'); w.clock.now = NOW + 50 * 3600000; await p.clock.setFixedTime(w.clock.now); await p.reload(); await p.waitForSelector('.ticket'); ok(/ไม่ได้ตอบ/.test(await p.textContent('.state')), await p.textContent('.state')); w.sheets.Orders.rows[1][12] = 'โทรแล้ว'; await p.reload(); await p.waitForSelector('.ticket'); ok(/ติดต่อร้าน/.test(await p.textContent('.state'))); await p.context().close();
  });
  await test('a phone with a wrong clock still sees the shop\'s days', async () => { fresh('lunch'); w.clock.now = NOW + 7 * 3600000; const p = await real(); await p.goto(office.url); await plus(p, 'egg'); await p.waitForFunction(() => /ก่อน 15:00 อ. 15 ธ.ค./.test(document.getElementById('day-hint').textContent)); eq(await p.isDisabled('.day[data-date="2026-12-15"]'), true); await p.context().close(); });
  await test('what a customer types can\'t run as code', async () => {
    fresh(); const p = await real(); await ready(p, site.url, 'butter'); await p.fill('#name', '<img src=x onerror=alert(1)>'); await p.fill('#text-butter-0', '<img src=x>'); await p.click('#send'); await p.waitForSelector('.ticket'); eq(await p.locator('img').count(), 0); await p.context().close();
    const d = await phone(); await d.goto(demo.url); await plus(d, 'butter'); await d.fill('#text-butter-0', '<img src=x>'); await d.locator('.day:enabled').first().click(); await d.locator('#times .chip').first().click(); await fill(d); await d.click('#send'); await d.click('.flex-card >> text=/^ยืนยันออเดอร์/'); await d.click('#cook'); eq(await d.locator('img').count(), 0); await d.context().close();
  });
  await test('a keyboard user can order, and stays where they were after "+"', async () => {
    fresh(); const p = await real(); await p.goto(site.url); await p.focus('#item-tart [data-by="1"]'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); eq(await p.textContent('#item-tart output'), '2'); await p.focus('.day[data-date="2026-12-23"]'); await p.keyboard.press('Enter'); eq(await p.evaluate(() => document.activeElement.dataset.date), '2026-12-23'); await p.context().close();
  });
  for (const [name, viewport] of [['small phone', { width: 320, height: 640 }], ['iPad', { width: 820, height: 1180 }], ['computer', { width: 1280, height: 800 }]]) for (const shop of ['bakery', 'lunch']) await test(`${shop} fits a ${name}`, async () => {
    const p = await phone({ viewport, isMobile: false }); await p.goto(`${demo.url}?shop=${shop}`); await plus(p, shop === 'bakery' ? 'custom1' : 'chicken', 2); await fits(p); if (shop === 'bakery') for (const i of [0, 1]) await p.selectOption(`#flavour-custom1-${i}`, 'choc'); await p.locator('.day:enabled').nth(4).click(); await p.locator('#times .chip').first().click(); await fits(p); await snap(p, `size-${shop}-${viewport.width}`); await fill(p); await p.click('#send'); await p.waitForSelector('.flex-card'); await fits(p); await p.context().close();
  });

  await browser.close(); demo.close(); for (const o of Object.values(outs)) { o.close(); fs.rmSync(o.dir, { recursive: true }); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
