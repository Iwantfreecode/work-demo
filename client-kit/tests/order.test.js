/* node tests/order.test.js   The order page and order script of an Advanced café: a real order from the page, through the
   shop's own Code.gs (with stand-ins for Google and LINE), to the LINE card. Needs order-system/ from PR 52, or KIT_ORDER=<its folder>. */
const fs = require("fs"), path = require("path"), assert = require("assert"), { execSync } = require("child_process");
const R = require("../read.js"), B = require("../build.js"), O = require("../order.js"), { check } = require("../check.js"), { serve } = require("../look.js"), { shop } = require("./shop.js");
let n = 0; const ok = (name, v, info) => { assert.ok(v, name + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 500) : "")); n++; };
const SRC = process.env.KIT_ORDER || path.join(R.REPO, "order-system"), SCRIPT = "https://script.google.com/macros/s/AKfyc_test_test_test_test/exec";
const order = (o) => ({ ...O.empty(), script: SCRIPT, prep: 20, slot: 30, days: 6, lastPickup: 45, busyDay: 12, keepDays: 60, ...o });

async function wholeOrder(demo, browser, makeWorld) {
  const s = await shop(demo); Object.values(s.c.colours || {}).forEach((v) => { v.use = "="; }); s.c.order = order(); s.save();
  const r = await B.build(s.dir); ok(`${demo} builds with an order page`, !r.todo.length, r.todo);
  const k = check(s.dir); ok(`${demo} is clean`, !k.stop.length, k.stop);
  ok(`${demo} asks about the pickup rules`, k.ask.some((a) => /order page rules: ready in 20 min/.test(a)));
  ok(`${demo} links to the order page`, (s.html().match(/href="order\/"/g) || []).length === 2);
  ok(`${demo} keeps the script out of the site`, !fs.existsSync(path.join(s.dir, "site", "Code.gs")) && fs.existsSync(path.join(s.dir, "system", "Code.gs")));
  const both = ["site/order/index.html", "system/Code.gs"].map((f) => fs.readFileSync(path.join(s.dir, f), "utf8"));
  ok(`${demo} has no demo shop in it`, both.every((t) => !/เหมือนเดิม|Muean|oliang|โอเลี้ยง|github\.io|#24392D/i.test(t)));

  // Thursday 24 December 2026, 10:00 in Bangkok. This shop is closed on Wednesdays.
  const now = Date.UTC(2026, 11, 24, 3, 0), w = makeWorld(path.join(s.dir, "system"), { now }), server = await serve(path.join(s.dir, "site"));
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.clock.setFixedTime(now); await page.route(/fonts\.g|maps\.google/, (x) => x.abort());
  await page.route(SCRIPT, (x) => x.fulfill({ json: w.post(JSON.parse(x.request().postData())), headers: { "access-control-allow-origin": "*" } }));
  await page.goto(`http://127.0.0.1:${server.address().port}/order/`);
  ok(`${demo} order page: sold-out items are not there`, (await page.$$(".item")).length === 2);
  for (const id of ["mushroomsoup", "garlicbread", "garlicbread"]) await page.click(`[data-id="${id}"][data-step="1"]`);

  // every day and time the page offers must be accepted by the script
  await page.click("#mode-later"); const days = await page.$$eval("#pdate option", (o) => o.map((x) => x.value));
  ok(`${demo} no closed day is offered`, days.length === 6 && !days.includes("2026-12-30"), days);
  for (const d of days) {
    await page.selectOption("#pdate", d); const t = await page.$$eval("#ptime option", (o) => o.map((x) => x.textContent));
    const no = t.filter((x) => !w.g("resolvePickup")({ type: "later", date: d, time: x }, "2026-12-24", 600).ok), weekend = /-(26|27)$/.test(d);
    ok(`${demo} ${d}: the script takes every time on the page`, t.length && !no.length, no);
    ok(`${demo} ${d}: first and last pickup`, t[0] === (d === "2026-12-24" ? "10:30" : weekend ? "09:30" : "08:30") && t[t.length - 1] === (weekend ? "17:00" : "16:30"), t);
  }
  await page.selectOption("#pdate", "2026-12-26"); await page.selectOption("#ptime", "11:30");
  await page.fill("#name", "คุณเอ"); await page.fill("#phone", "+66 81 234 5678"); await page.click("#send"); await page.waitForSelector("#done.show");
  const done = await page.textContent("#done");
  ok(`${demo} the customer sees the number and the total`, /#1[\s\S]*2545/.test(done), done);
  ok(`${demo} the order is in the sheet`, w.rows[1][2] === "คุณเอ" && w.rows[1][5] === 2545 && /ซุปเห็ด .*x1\nขนมปังกระเทียม .*x2/.test(w.rows[1][4]), w.rows[1]);
  const card = JSON.stringify(w.line.filter((l) => /message\/push/.test(l.url)).map((l) => l.body));
  ok(`${demo} the shop's LINE gets it`, /คุณเอ/.test(card) && /2,?545/.test(card) && /ขนมปังกระเทียม/.test(card), card);
  const cheap = w.post({ type: "order", name: "x", phone: "0899999999", items: [{ id: "garlicbread", qty: 1, price: 1 }], pickup: { type: "asap" } });
  ok(`${demo} a price changed in the browser is ignored`, cheap.total === 1250, cheap);
  await page.close(); server.close();
  return s;
}

/* The check finds what a hand edit or a half set-up leaves behind */
function planted(s) {
  const plant = [["another price", "system/Code.gs", "price: 1250", "price: 1150", /different menus or prices/], ["other hours", "system/Code.gs", "[8.5,16.75]", "[8.5,20]", /disagree about SHOP_HOURS/],
    ["no script", "site/order/index.html", SCRIPT, "", /demo mode/], ["another privacy promise", "system/Code.gs", "KEEP_DAYS = 60", "KEEP_DAYS = 365", /promises another number/]];
  for (const [name, f, from, to, re] of plant) {
    const p = path.join(s.dir, f), was = fs.readFileSync(p, "utf8"); ok(`${name} is planted`, was.includes(from));
    fs.writeFileSync(p, was.replace(from, to)); const { stop } = check(s.dir);
    ok(`${name} is caught`, stop.some((x) => re.test(x)), stop); fs.writeFileSync(p, was);
  }
}

(async () => {
  const refuse = async (name, demo, o, re) => { const s = await shop(demo); s.c.order = order(o); s.save(); const r = await B.build(s.dir); ok(`${name} refused`, r.todo.some((t) => re.test(t)), r.todo); };
  if (!/const SHOP_HOURS = /.test(fs.readFileSync(path.join(SRC, "Code.gs"), "utf8"))) {
    await refuse("an old order-system is", "cafe-brand", {}, /Merge PR 52/);
    return console.log(`${n} passed. The rest was SKIPPED: order-system/ here is from before PR 52`);
  }
  const { makeWorld } = require(path.resolve(SRC, "tests", "sim.js"));
  let chromium; try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"))); }
  const browser = await chromium.launch();
  for (const demo of ["cafe-brand", "cafe-starter", "rivercafe-brand"]) { const s = await wholeOrder(demo, browser, makeWorld); if (demo === "cafe-brand") planted(s); }
  await browser.close();
  await refuse("empty rules are", "cafe-brand", { prep: "" }, /order\.prep/);
  await refuse("an odd slot is", "cafe-brand", { slot: 25 }, /order\.slot/);
  await refuse("a wrong script address is", "cafe-brand", { script: "https://docs.google.com/x" }, /order\.script/);
  await refuse("bookings are", "nails-brand", {}, /does not exist yet/);
  const s = await shop("nails-advanced"); await B.build(s.dir);
  ok("an Advanced demo's own form never passes", check(s.dir).stop.some((t) => /sends nothing/.test(t)));
  console.log(`${n} passed`);
})().catch((e) => { console.error("FAILED: " + e.message + "\n" + e.stack.split("\n").slice(1, 4).join("\n")); process.exit(1); });
