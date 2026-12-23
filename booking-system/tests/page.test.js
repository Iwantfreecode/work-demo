// The page in a real browser, against the real script code (with stand-ins for Google and LINE).
// Run: node booking-system/tests/page.test.js [folder for pictures]     Needs Playwright.  BROWSER=webkit = Safari's engine
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
let playwright; try { playwright = require('playwright'); } catch (e) { console.log('Playwright is not installed, page tests skipped'); process.exit(0); }
const { makeWorld } = require('./sim');
const { build } = require('../build');
const shots = process.argv[2], root = path.join(__dirname, '..');

let pass = 0, fail = 0;
async function test(name, fn) {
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
  const time = (page, t) => page.locator('#times .chip', { hasText: t });
  const fill = async (page, name = 'คุณแอน') => { await page.fill('#name', name); await page.fill('#phone', '081-234-5678'); };

  console.log('Demo page');
  const demo = await serve(root);
  for (const shop of ['salon', 'massage', 'nails']) await test(`${shop}: book, the shop confirms, the customer sees it`, async () => {
    const page = await phone(); await page.goto(`${demo.url}?shop=${shop}`);
    if (shop === 'nails') { await page.click('text=ลายกลาง'); await page.click('text=เจลเก่า'); }
    if (shop === 'massage') { await page.click('text=Oil massage'); await page.click('text=2, at the same time'); }
    if (shop === 'salon') await page.click('text=ทำสีทั้งหัว');
    await page.locator('.day:enabled').nth(2).click(); await page.locator('#times .chip').first().click();
    await fits(page); await snap(page, `${shop}-1-form`);
    await fill(page, shop === 'massage' ? 'Emma' : 'คุณแอน'); await page.click('#send');
    await page.waitForSelector('.flex-card'); await fits(page);
    await page.click('.ticket .main');                                       // "Tell me on LINE"
    await snap(page, `${shop}-2-sent`);
    await page.click('.flex-card >> text=/^ยืนยันคิว/');
    await page.waitForSelector('.state.ok'); await fits(page); await snap(page, `${shop}-3-confirmed`);
    eq(await page.locator('.chat').count(), 2); eq(page.problems, []);
    await page.context().close();
  });
  await test('a time that was just booked is gone from the list', async () => {
    const page = await phone(); await page.goto(demo.url); await page.click('#who >> text=พี่ต้น'); await page.locator('.day:enabled').nth(3).click();
    const first = page.locator('#times .chip').first(), t = await first.textContent(); await first.click(); await fill(page); await page.click('#send');
    await page.click('text=จองคิวใหม่'); await page.waitForSelector('.day'); await page.locator('.day:enabled').nth(3).click();
    await page.waitForTimeout(300); eq(await time(page, t).count(), 0); await page.context().close();
  });
  await test('the demo never calls the internet for a booking', async () => {
    const page = await phone(), out = []; page.on('request', r => { if (!r.url().startsWith(demo.url) && !/fonts\.g/.test(r.url())) out.push(r.url()); });
    await page.goto(demo.url); await page.locator('#times .chip').first().click(); await fill(page); await page.click('#send'); await page.waitForSelector('.ticket'); eq(out, []); await page.context().close();
  });

  console.log('Real page with the real script');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-page-')), URL_ = 'https://script.google.com/macros/s/TEST/exec';
  build(path.join(root, 'shops/salon.js'), out, { url: URL_ });
  const site = await serve(out + '/site/booking');
  let w, down, slow;
  const real = async opts => {
    const page = await phone(opts);
    await page.route(URL_, async r => {
      const before = down; if (before === 'before') return r.abort();
      const answer = w.post(JSON.parse(r.request().postData()));
      if (slow) await new Promise(d => setTimeout(d, slow));
      if (before === 'after') { down = ''; return r.abort(); }                // saved, but the answer never arrives
      return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(answer) });
    });
    return page;
  };
  const fresh = () => { w = makeWorld({ now: NOW }); down = ''; slow = 0; };
  const tue = page => page.click('.day[aria-label="อ. 15 ธ.ค."]');

  await test('two phones, same person, same time: one gets it, the other keeps the form and picks again', async () => {
    fresh(); const a = await real(), b = await real();
    for (const p of [a, b]) { await p.goto(site.url); await p.click('#who >> text=พี่ต้น'); await tue(p); await time(p, '10:00').click(); await fill(p); }
    await b.fill('#phone', '0822222222');
    await Promise.all([a.click('#send'), b.click('#send')]);
    await Promise.race([a.waitForSelector('.ticket'), b.waitForSelector('.ticket')]); await a.waitForTimeout(500);
    const got = [await a.locator('.ticket').count(), await b.locator('.ticket').count()]; eq(got.sort(), [0, 1]); eq(w.bookings().length, 1);
    const loser = (await a.locator('.ticket').count()) ? b : a;
    ok(/ไม่ว่างแล้ว/.test(await loser.textContent('#error'))); eq(await time(loser, '10:00').count(), 0); eq(await loser.inputValue('#name'), 'คุณแอน');
    await snap(loser, 'real-taken');
    await time(loser, '11:00').click(); await loser.click('#send'); await loser.waitForSelector('.ticket'); eq(w.bookings().length, 2);
    await a.context().close(); await b.context().close();
  });
  await test('signal lost after saving: Send again shows the same booking', async () => {
    fresh(); const p = await real(); await p.goto(site.url); await tue(p); await time(p, '10:00').click(); await fill(p); down = 'after'; await p.click('#send');
    await p.waitForFunction(() => /จะไม่จองซ้ำ/.test(document.getElementById('error').textContent)); await p.click('#send'); await p.waitForSelector('.ticket'); eq(w.bookings().length, 1); await p.context().close();
  });
  await test('double tap on Send books once', async () => {
    fresh(); slow = 300; const p = await real(); await p.goto(site.url); await tue(p); await time(p, '10:00').click(); await fill(p); await p.dblclick('#send'); await p.waitForSelector('.ticket'); eq(w.bookings().length, 1); await p.context().close();
  });
  await test('no signal at the start: no made-up free times, and a button to try again', async () => {
    fresh(); down = 'before'; const p = await real(); await p.goto(site.url); await p.click('button:text("ลองอีกครั้ง")', { trial: true }); eq(await p.locator('#times .chip').count(), 0); eq(await p.isDisabled('#send'), true);
    down = ''; await p.click('button:text("ลองอีกครั้ง")'); await p.waitForSelector('#times .chip'); await p.context().close();
  });
  await test('come back later: confirmed by the shop, change the time, then cancel', async () => {
    fresh(); const p = await real(); await p.goto(site.url); await p.click('#who >> text=พี่ต้น'); await tue(p); await time(p, '10:00').click(); await fill(p); await p.click('#send'); await p.waitForSelector('.ticket');
    w.press('confirm:1'); await p.reload(); await p.waitForSelector('.state.ok');
    await p.click('text=เปลี่ยนเวลา'); await p.waitForSelector('#times .chip'); await p.click('#who >> text=พี่ต้น'); await tue(p);
    eq(await time(p, '10:00').count(), 1, 'own old time is free for them'); await time(p, '10:30').click(); await fill(p); await p.click('#send'); await p.waitForSelector('.ticket');
    eq(w.statuses(), ['moved', 'new']); await p.click('text=ยกเลิกคิว'); await p.click('text=กดอีกครั้งเพื่อยกเลิก'); await p.waitForSelector('.state.off'); eq(w.statuses(), ['moved', 'cancelled']); eq(p.problems, []); await p.context().close();
  });
  await test('a phone with a wrong clock still sees the shop\'s time', async () => {
    fresh(); w.clock.now = NOW + 5 * 3600000; const p = await real(); await p.goto(site.url); await p.waitForSelector('#times .chip'); eq(await p.locator('#times .chip').first().textContent(), '15:00'); await p.context().close();
  });
  await test('what a customer types can\'t run as code', async () => {
    fresh(); const p = await real(); await p.goto(site.url); await tue(p); await p.locator('#times .chip').first().click(); await p.fill('#name', '<img src=x onerror=alert(1)>'); await p.fill('#phone', '0812345678'); await p.click('#send'); await p.waitForSelector('.ticket'); eq(await p.locator('img').count(), 0); await p.context().close();
  });
  for (const [name, viewport] of [['small phone', { width: 320, height: 640 }], ['iPad', { width: 820, height: 1180 }], ['computer', { width: 1280, height: 800 }]]) await test(`fits a ${name}`, async () => {
    fresh(); const p = await phone({ viewport, isMobile: false }); await p.goto(demo.url + '?shop=nails'); await p.waitForSelector('#times .chip'); await fits(p); await p.locator('#times .chip').first().click(); await snap(p, 'size-' + viewport.width);
    await fill(p); await p.click('#send'); await p.waitForSelector('.flex-card'); await fits(p); await p.context().close();
  });

  await browser.close(); demo.close(); site.close(); fs.rmSync(out, { recursive: true });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
