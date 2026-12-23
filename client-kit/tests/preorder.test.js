/* node tests/preorder.test.js   Advanced for a bakery and a lunch box shop: an order from the client's page, through the shop's own
   script (with stand-ins for Google and LINE), to the LINE card, the cook list and back. Uses preorder-system/, or KIT_PREORDER=<its folder>. */
const fs = require("fs"), path = require("path"), assert = require("assert"), { execSync } = require("child_process");
const R = require("../read.js"), B = require("../build.js"), PO = require("../preorder.js"), { check } = require("../check.js"), { serve } = require("../look.js"), { shop } = require("./shop.js");
let n = 0; const ok = (name, v, info) => { assert.ok(v, name + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 700) : "")); n++; };
const SRC = path.resolve(process.env.KIT_PREORDER || path.join(R.REPO, "preorder-system")), SCRIPT = "https://script.google.com/macros/s/AKfyc_test_test_test_test/exec";
const make = async (demo, change = () => {}) => { const s = await shop(demo, undefined, false, true); Object.values(s.c.colours).forEach((v) => { v.use = "="; }); s.c.preorder.script = SCRIPT; s.c.preorder.turnstile = "0x4AAAAAAAtestkey"; change(s.c); s.save(); return s; };

async function wholeOrder(demo, browser, makeWorld) {
  const s = await make(demo), r = await B.build(s.dir); ok(`${demo} builds with an order page`, !r.todo.length, r.todo);
  const k = check(s.dir), site = path.join(s.dir, "site"), cake = R.type(demo) === "bakery"; ok(`${demo} is clean`, !k.stop.length, k.stop);
  ok(`${demo} asks about first days, limits, money and the real test`, [/^first day for .*Order Mon 14:30 → Tue; Mon 16:30 → Thu.*Fri 16:30 → Sun.*Sun 16:30 → Tue/, /^how much in one day.*ของทดสอบ: 30 a day/, /^money.*"มัดจำทดสอบ": 90% before/, /real Google and LINE/].every((re) => k.ask.some((a) => re.test(a))), k.ask);
  const h = s.html(); ok(`${demo} links to the order page, and the LINE form is gone`, (h.match(/href="order\/"/g) || []).length === 3 && !/id="compose"|id="f-|\$\("compose"\)/.test(h), h.match(/href="order\/"/g));
  ok(`${demo} keeps the script out of the site`, !fs.existsSync(path.join(site, "Code.gs")) && fs.existsSync(path.join(s.dir, "system", "Code.gs")));

  const source = fs.readFileSync(path.join(site, "order", "shop.js"), "utf8"), S = new Function(`${source}\nreturn SHOP;`)();
  ok(`${demo} settings: hours`, JSON.stringify(S.hours) === '["09:15-18:00","08:30-17:30","08:30-17:30",null,"08:30-17:30","08:30-17:30","09:15-18:00"]', S.hours);
  ok(`${demo} settings: no demo shop in them`, S.name.th === "ร้านทดสอบ" && S.lineId === "@zedshop" && !/เนยหอม|ครัวใบตอง|\+66 2/.test(source));

  // Thursday 24 December 2026, 10:00 in Bangkok. Closed on Wednesdays and on the 26th.
  const now = Date.UTC(2026, 11, 24, 3, 0), w = makeWorld({ now, shop: R.type(demo), change: () => source }), server = await serve(site);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), errors = []; ctx.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.setFixedTime(now); await page.route(/fonts\.g|maps\.google/, (x) => x.abort());
  await page.route(SCRIPT, (x) => x.fulfill({ json: w.post(JSON.parse(x.request().postData())), headers: { "access-control-allow-origin": "*" } }));
  await page.route(/challenges\.cloudflare\.com/, (x) => x.fulfill({ contentType: "text/javascript", body: "window.turnstile = { render: () => 1, getResponse: () => 'test', reset() {} };" }));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.locator(".pre-go").click(); await page.waitForSelector(".day");
  const it = (text) => page.locator('[id^="item-"]', { hasText: text });
  await it("ขนมปังกระเทียม").locator('[data-by="1"]').click(); await it("น้ำส้มคั้น").locator('[data-by="1"]').click();
  const free = await page.$$eval(".day:enabled", (d) => d.map((x) => x.dataset.date)); ok(`${demo} tomorrow is free, today and closed days are not`, free[0] === "2026-12-25" && free[1] === "2026-12-27" && !free.includes("2026-12-30"), free);
  await page.locator('.day[data-date="2026-12-27"]').click(); const times = await page.$$eval("#times .chip", (x) => x.map((e) => e.textContent.trim()));
  ok(`${demo} pickup times`, cake ? times[0] === "09:15" && times.at(-1) === "17:45" : times.join() === "18:00", times);
  await page.locator("#times .chip").last().click(); await page.fill("#name", "คุณเอ"); await page.fill("#phone", "081 234 5678");
  if (cake) { await page.locator('[id^="flavour-"]').selectOption({ label: "รสสอง" }); await page.locator('[id^="text-"]').fill("สุขสันต์วันเกิด"); }
  await page.click("#send"); await page.waitForSelector(".ticket").catch(async () => ok(`${demo} order is sent`, false, await page.textContent("#error")));
  const row = w.orders()[0].join("|"); ok(`${demo} the order is in the sheet`, ["คุณเอ", "ขนมปังกระเทียม", "1280", ...(cake ? ["สุขสันต์วันเกิด", "รสสอง"] : [])].every((x) => row.includes(x)), row);
  const card = w.said(w.pushes()); ok(`${demo} the shop's LINE gets a card`, /คุณเอ/.test(card) && /1,280/.test(card), card);
  w.press(JSON.stringify(w.pushes()[0].body).match(/"data":"(\w+:1)"/)[1]); await page.reload(); await page.waitForSelector(".state.ok"); ok(`${demo} the shop confirms and the customer sees it`, true);
  const before = w.line.length; w.say("ทำ 27/12"); ok(`${demo} the cook list has the order`, /ขนมปังกระเทียม/.test(w.said(w.line.slice(before))), w.said(w.line.slice(before)));
  const again = w.order({ items: [{ id: S.menu[1].id, qty: 1, ...(cake ? { details: [{ flavour: S.flavours[0].id, text: "", design: "" }] } : {}) }], date: "2026-12-27", start: cake ? 615 : 1080, phone: "0899999999", pay: S.pay[0].id });
  ok(cake ? `${demo} the one special cake of that day is gone` : `${demo} there is room for a second order`, cake ? !again.ok && again.code === "day" : again.ok, again);
  ok(`${demo} no script errors`, !errors.length, errors); await ctx.close(); server.close();
  return s;
}

(async () => {
  const refuse = async (name, demo, change, re) => { const s = await make(demo, change), r = await B.build(s.dir); ok(`${name} refused`, r.todo.some((t) => re.test(t)), r.todo); };
  const { makeWorld } = require(path.join(SRC, "tests", "sim.js"));
  let chromium; try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"))); }
  const browser = await chromium.launch(), made = [];
  for (const demo of ["bakery-brand", "lunch-brand"]) made.push(await wholeOrder(demo, browser, makeWorld));
  await browser.close();

  // what a hand edit or a half set-up leaves behind
  const { dir } = made[1];
  for (const [name, f, from, to, re] of [["another price", "system/Code.gs", '"price": 1250', '"price": 1150', /different settings/], ["another rule", "site/order/logic.js", "function firstDay", "function  firstDay", /different rules/], ["no script", "site/order/index.html", SCRIPT, "", /demo mode/], ["no person check", "site/order/index.html", "0x4AAAAAAAtestkey", "", /are you a person/]]) {
    const p = path.join(dir, f), was = fs.readFileSync(p, "utf8"); ok(`${name} is planted`, was.includes(from)); fs.writeFileSync(p, was.replace(from, to));
    ok(`${name} is caught`, check(dir).stop.some((x) => re.test(x)), check(dir).stop); fs.writeFileSync(p, was);
  }
  { const s = await make("bakery-brand", (c) => { c.preorder.script = ""; }); await B.build(s.dir); const p = fs.readFileSync(path.join(s.dir, "site", "order", "index.html"), "utf8"); ok("the preview stays on the client's own site", !/-advanced\/`/.test(p) && /id="demo-shops" hidden/.test(p) && check(s.dir).stop.some((x) => /demo mode/.test(x))); }
  { const s = await make("bakery-brand", (c) => { c.menu[0].order = "no"; }); await B.build(s.dir); ok("an item can stay off the order page", !fs.readFileSync(path.join(s.dir, "site", "order", "shop.js"), "utf8").includes("ซุปเห็ด") && s.html().includes("ซุปเห็ด")); }
  { const s = await make("lunch-brand", (c) => { c.preorder.days = 23; }); await B.build(s.dir); ok("a rule the client never wrote is asked about", check(s.dir).ask.some((a) => /23/.test(a) && /preorder days/.test(a)), check(s.dir).ask); }

  await refuse("an empty worksheet is", "bakery-brand", (c) => { c.preorder = PO.empty("bakery-brand"); }, /preorder\.limits/);
  await refuse("an unknown limit is", "bakery-brand", (c) => { c.menu[0].limit = "ไม่มี"; }, /limit must be one of/);
  await refuse("a cut-off that is not a time is", "lunch-brand", (c) => { c.preorder.cutoff = "บ่ายสาม"; }, /cutoff/);
  await refuse("a round after closing is", "lunch-brand", (c) => { c.preorder.times = ["10:00", "20:00"]; }, /20:00 never fits/);
  await refuse("a cook list before the cut-off is", "lunch-brand", (c) => { c.preorder.summaryHour = 12; }, /summaryHour/);
  await refuse("asking for a flavour with no flavours is", "bakery-brand", (c) => { c.preorder.flavours = []; }, /flavour/);
  await refuse("a café is", "cafe-brand", (c) => { c.preorder = PO.empty("bakery-brand"); }, /for bakery-brand/).catch((e) => { if (!/order form/.test(e.message)) throw e; });
  await refuse("the café's order page is", "bakery-brand", (c) => { delete c.preorder; c.order = { script: "" }; }, /uses preorder/);
  console.log(`${n} passed`);
})().catch((e) => { console.error("FAILED: " + e.message + "\n" + e.stack.split("\n").slice(1, 5).join("\n")); process.exit(1); });
