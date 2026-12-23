/* node tests/book.test.js   Advanced for a salon, massage shop and nail studio: a booking from the client's page, through the shop's own
   script (with stand-ins for Google and LINE), to the LINE card and back. Needs booking-system/ from PR 56, or KIT_BOOKING=<its folder>. */
const fs = require("fs"), path = require("path"), assert = require("assert"), { execSync } = require("child_process");
const R = require("../read.js"), B = require("../build.js"), BK = require("../book.js"), { check } = require("../check.js"), { serve } = require("../look.js"), { shop } = require("./shop.js");
let n = 0; const ok = (name, v, info) => { assert.ok(v, name + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 600) : "")); n++; };
const SRC = path.resolve(process.env.KIT_BOOKING || path.join(R.REPO, "booking-system")), SCRIPT = "https://script.google.com/macros/s/AKfyc_test_test_test_test/exec";
const make = async (demo, change = () => {}) => { const s = await shop(demo, undefined, true); Object.values(s.c.colours).forEach((v) => { v.use = "="; }); s.c.system.script = SCRIPT; s.c.system.turnstile = "0x4AAAAAAAtestkey"; change(s.c); s.save(); return s; };

async function wholeBooking(demo, browser, makeWorld) {
  const s = await make(demo), r = await B.build(s.dir); ok(`${demo} builds with a booking page`, !r.todo.length, r.todo);
  const k = check(s.dir), site = path.join(s.dir, "site"), t = R.type(demo); ok(`${demo} is clean`, !k.stop.length, k.stop);
  ok(`${demo} asks about rules, staff and the real test`, [/^booking rules/, /^staff ช่างสอง.*off thu/, /real Google and LINE/].every((re) => k.ask.some((a) => re.test(a))), k.ask);
  const h = s.html(); ok(`${demo} links to the booking page, and the LINE form is gone`, (h.match(/href="booking\/"/g) || []).length === 3 && !/id="compose"|id="f-/.test(h));
  ok(`${demo} keeps the script out of the site`, !fs.existsSync(path.join(site, "Code.gs")) && fs.existsSync(path.join(s.dir, "system", "Code.gs")));

  const source = fs.readFileSync(path.join(site, "booking", "shop.js"), "utf8"), S = new Function(`${source}\nreturn SHOP;`)();
  ok(`${demo} settings: hours`, JSON.stringify(S.hours) === '["09:15-18:00","08:30-17:30","08:30-17:30",null,"08:30-17:30","08:30-17:30","09:15-18:00"]', S.hours);
  ok(`${demo} settings: sold-out services cannot be booked`, S.services.length === 2 && S.services[1].price === 1250 && S.services[1].deposit === 90 && S.services[1].tomorrow, S.services);
  ok(`${demo} settings: staff`, S.staff[0].can.length === 2 && S.staff[1].off[0] === 4 && !S.staff[1].rest && S.staff[1].hours === "10:00-16:00", S.staff);
  ok(`${demo} settings: no demo shop in them`, S.name.th === "ร้านทดสอบ" && S.lineId === "@zedshop" && !/บ้านกรรไกร|เรือนสบาย|ปลายนิ้ว/.test(source));

  // Thursday 24 December 2026, 10:00 in Bangkok. Closed on Wednesdays and on the 26th; Zed Two is off on Thursdays.
  const now = Date.UTC(2026, 11, 24, 3, 0), w = makeWorld({ now, shop: t, change: () => source }), server = await serve(site);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), errors = []; ctx.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.setFixedTime(now); await page.route(/fonts\.g|maps\.google/, (x) => x.abort());
  await page.route(SCRIPT, (x) => x.fulfill({ json: w.post(JSON.parse(x.request().postData())), headers: { "access-control-allow-origin": "*" } }));
  await page.route(/challenges\.cloudflare\.com/, (x) => x.fulfill({ contentType: "text/javascript", body: "window.turnstile = { render: () => 1, getResponse: () => 'test', reset() {} };" }));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.locator(".book-go").click(); await page.waitForSelector("#times .chip");
  if (S.lang !== "th") await page.click('[data-lang="th"]');
  const times = () => page.$$eval("#times .chip", (x) => x.map((e) => e.textContent.trim().slice(0, 5)));
  const today = await times(); ok(`${demo} today: 90 minutes from now, and not in the break`, today[0] === "11:30" && !today.includes("12:00") && !today.includes("13:00") && today.includes("13:30"), today);
  const days = await page.$$eval(".day", (d) => d.map((x) => !x.disabled)); ok(`${demo} closed days cannot be picked`, days[0] && days[1] && !days[2] && days[3] && !days[6], days);

  await page.locator(".svc", { hasText: "ขนมปังกระเทียม" }).click(); if (t === "nails") await page.locator(".chip", { hasText: "ลายสอง" }).click();
  await page.locator(".day").nth(1).click(); const t0 = await times(); await page.locator("#times .chip").first().click();
  await page.fill("#name", "คุณเอ"); await page.fill("#phone", "081 234 5678"); await page.click("#send"); await page.waitForSelector(".ticket");
  const row = w.bookings()[0]; ok(`${demo} the booking is in the sheet`, row && row.join("|").includes("คุณเอ") && row.join("|").includes("ขนมปังกระเทียม"), row);
  const card = w.said(w.pushes()); ok(`${demo} the shop's LINE gets a card`, /คุณเอ/.test(card) && (t === "nails" ? /1,400/ : /1,250/).test(card), card);
  w.press(JSON.stringify(w.pushes()[0].body).match(/"data":"(\w+:1)"/)[1]);
  await page.reload(); await page.waitForSelector(".state.ok"); ok(`${demo} the shop confirms and the customer sees it`, true);
  const again = w.book({ service: S.services[1].id, date: "2026-12-25", start: +t0[0].slice(0, 2) * 60 + +t0[0].slice(3), who: S.staff[0].id, phone: "0899999999" });
  if (row.join("|").includes("ช่างหนึ่ง")) ok(`${demo} the same person cannot be booked twice`, !again.ok, again);
  ok(`${demo} no script errors`, !errors.length, errors); await ctx.close(); server.close();
  return s;
}

(async () => {
  const refuse = async (name, demo, change, re) => { const s = await make(demo, change), r = await B.build(s.dir); ok(`${name} refused`, r.todo.some((t) => re.test(t)), r.todo); };
  if (!fs.existsSync(path.join(SRC, "build.js"))) {
    await refuse("a repo without the booking system is", "salon-brand", undefined, /Merge PR 56/);
    return console.log(`${n} passed. The rest was SKIPPED: booking-system/ is not here yet (PR 56)`);
  }
  const { makeWorld } = require(path.join(SRC, "tests", "sim.js"));
  let chromium; try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"))); }
  const browser = await chromium.launch(), made = [];
  for (const demo of ["salon-brand", "massage-brand", "nails-brand"]) made.push(await wholeBooking(demo, browser, makeWorld));
  await browser.close();

  // what a hand edit or a half set-up leaves behind
  const { dir } = made[2];
  for (const [name, f, from, to, re] of [["another price", "system/Code.gs", '"price": 1250', '"price": 1150', /different settings/], ["no script", "site/booking/index.html", SCRIPT, "", /demo mode/], ["no person check", "site/booking/index.html", "0x4AAAAAAAtestkey", "", /are you a person/]]) {
    const p = path.join(dir, f), was = fs.readFileSync(p, "utf8"); ok(`${name} is planted`, was.includes(from)); fs.writeFileSync(p, was.replace(from, to));
    ok(`${name} is caught`, check(dir).stop.some((x) => re.test(x)), check(dir).stop); fs.writeFileSync(p, was);
  }
  { const s = await make("nails-brand", (c) => { c.system.designs[1].level = 5; }); await B.build(s.dir); ok("a design nobody can do is asked about", check(s.dir).ask.some((a) => /can never be booked.*ลายสอง/.test(a)), check(s.dir).ask); }
  { const s = await make("salon-brand", (c) => { c.system.script = ""; }); await B.build(s.dir); const p = fs.readFileSync(path.join(s.dir, "site", "booking", "index.html"), "utf8"); ok("the preview stays on the client's own site", !/-advanced\/`/.test(p) && check(s.dir).stop.some((x) => /demo mode/.test(x))); }

  await refuse("an empty worksheet is", "salon-brand", (c) => { c.system = BK.empty("salon-brand"); }, /system\.staff/);
  await refuse("an unknown service is", "salon-brand", (c) => { c.system.staff[1].can = ["ไม่มีในเมนู"]; }, /is not on the menu/);
  await refuse("a service nobody does is", "salon-brand", (c) => { c.system.staff = [c.system.staff[1]]; c.system.staff[0].can = ["ซุปเห็ด"]; }, /nobody can do it/);
  await refuse("a missing room type is", "massage-brand", (c) => { c.system.places = []; }, /no place of type/);
  await refuse("a first design that costs money is", "nails-brand", (c) => { c.system.designs[0].price = 50; }, /without choosing/);
  await refuse("tables are", "rivercafe-brand", (c) => { c.system = BK.empty("salon-brand"); }, /for salon-brand/).catch((e) => { if (!/booking form/.test(e.message)) throw e; });
  console.log(`${n} passed`);
})().catch((e) => { console.error("FAILED: " + e.message + "\n" + e.stack.split("\n").slice(1, 5).join("\n")); process.exit(1); });
