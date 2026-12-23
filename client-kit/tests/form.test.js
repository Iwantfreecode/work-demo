/* node tests/form.test.js   Uses the booking forms of the service pages in a real browser, at set times of the week. */
const path = require("path"), fs = require("fs"), assert = require("assert"), { execSync } = require("child_process");
const { shop } = require("./shop.js"), B = require("../build.js"), { serve } = require("../look.js");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
let n = 0; const ok = (name, v, info) => { assert.ok(v, name + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 500) : "")); n++; };

(async () => {
  const browser = await chromium.launch();
  /* The made-up shop: Mon Tue Thu Fri 08:30-17:30, Wed closed, Sat Sun 09:15-18:00. at: Thai time. */
  const open = async (demo, at, { change = () => {}, sheet, edit } = {}) => {
    const s = await shop(demo); change(s.c); s.save();
    const r = await B.build(s.dir); assert.ok(!r.todo.length, `${demo}: ${r.todo}`);
    if (edit) edit(path.join(s.dir, "site"));
    const srv = await serve(path.join(s.dir, "site")), ctx = await browser.newContext({ timezoneId: "Europe/London" }), page = await ctx.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (q) => sheet && /spreadsheets/.test(q.request().url()) ? sheet(q) : q.abort());
    await page.clock.setFixedTime(new Date(at + "+07:00"));
    await page.goto(`http://127.0.0.1:${srv.address().port}/`); await page.waitForTimeout(250);
    const get = () => page.evaluate(() => { const v = (id) => document.getElementById(id), a = v("f-send") || v("f-line"); return { date: v("f-date").value, times: v("f-time") ? [...v("f-time").options].map((o) => o.value) : [], hint: (v("f-date-hint") || {}).textContent, text: v("f-pre").textContent, off: a.getAttribute("aria-disabled"), href: decodeURIComponent(a.href), total: ((v("f-total") || v("f-est") || {}).textContent) }; });
    return { page, get, errors, close: async () => { ok(`${demo} no script errors`, !errors.length, errors); await ctx.close(); srv.close(); } };
  };
  const day = async (f, v) => { await f.page.fill("#f-date", v); return f.get(); };
  const jobs = {
    async salon() {
      let f = await open("salon-brand", "2026-12-22T09:10"), r = await f.get();                                   // Tuesday morning
      ok("today, an hour from now", r.date === "2026-12-22" && r.times[0] === "10:30", r); ok("must finish by closing", r.times.at(-1) === "17:00", r);
      ok("LINE button carries the text", r.href.startsWith("https://line.me/R/oaMessage/@zedshop/?ขอจองคิว") && r.off === "false", r.href);
      r = await day(f, "2026-12-23"); ok("closed Wednesday is refused", r.off === "true" && /ร้านปิด/.test(r.hint), r);
      r = await day(f, "2026-12-26"); ok("Saturday follows its own hours", r.times[0] === "09:15" && r.times.at(-1) === "17:15", r);
      await f.page.selectOption("#f-item", { index: 1 }); r = await f.get(); ok("90 minutes ends earlier", r.times.at(-1) === "16:15", r);
      ok("a stopped service cannot be picked", (await f.page.$$("#f-item option")).length === 2);
      await f.page.click('.lang button[data-lang="en"]'); r = await f.get(); ok("English visitor sends both languages", /Garlic bread/.test(r.text) && /ขนมปังกระเทียม/.test(r.text), r.text);
      await f.page.fill("#f-name", "Ann <b>&"); r = await f.get(); ok("name is plain text", r.text.includes("Ann <b>&"), r.text); await f.close();
      f = await open("salon-brand", "2026-12-22T09:10"); await f.page.selectOption("#f-item", { index: 1 }); r = await f.get(); ok("long service: a day ahead, and Wednesday is closed", r.date === "2026-12-24", r); await f.close();
      f = await open("salon-brand", "2026-12-22T17:00"); r = await f.get(); ok("too late today, closed tomorrow", r.date === "2026-12-24", r); await f.close();
      f = await open("salon-brand", "2026-12-22T23:30"); r = await f.get(); ok("late evening in Thailand, other day in London", r.date === "2026-12-24", r); await f.close();
      f = await open("salon-brand", "2026-12-22T09:10", { change: (c) => { c.line = "-"; c.whatsapp = "081 234 5678"; } }); r = await f.get(); ok("WhatsApp instead of LINE", r.href.startsWith("https://wa.me/66812345678?text=ขอจองคิว"), r.href);
      ok("and the words follow", !/ไลน์|LINE/.test(await f.page.evaluate(() => document.querySelector("#compose").innerText)), await f.page.evaluate(() => document.querySelector("#compose").innerText)); await f.close();
      f = await open("salon-brand", "2026-12-22T09:10", { change: (c) => { c.remove = ["#book"]; } }); ok("page without the form still lists prices", (await f.page.$$(".item")).length === 3); await f.close();
    },
    async sheets() {
      const sheet = "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz/edit", change = (c) => { c.menuSheet = sheet; }, names = (f) => f.page.$$eval(".item", (l) => l.map((e) => e.innerText.replace(/\s+/g, " ")));
      const good = 'name_th,name_en,minutes,price,from,tag,available\n"A&B <i>",Cut & <b>wash,45,"฿1,300",yes,new,yes\nสระ,Wash,30,200,,,no\n';
      let f = await open("salon-brand", "2026-12-22T09:10", { change, sheet: (q) => q.fulfill({ body: good, headers: { "access-control-allow-origin": "*" } }) }), l = await names(f);
      ok("prices come from the sheet", l.length === 2 && /1,300/.test(l[0]) && l[0].includes("A&B <i>"), l);
      await f.page.click('.lang button[data-lang="en"]'); l = await names(f); ok("sheet words are never code", l[0].includes("Cut & <b>wash"), l); await f.close();
      for (const [name, answer] of [["Google is down", (q) => q.abort()], ["Google answers with a login page", (q) => q.fulfill({ body: "<html>sign in</html>", headers: { "access-control-allow-origin": "*" } })]]) { f = await open("salon-brand", "2026-12-22T09:10", { change, sheet: answer }); l = await names(f); ok(name + ": the site's own list", l.length === 3 && /45/.test(l[0]), l); await f.close(); }
      f = await open("massage-brand", "2026-12-22T09:10"); const before = await f.page.$eval("#menu-grid", (e) => e.innerHTML); await f.close();
      f = await open("massage-brand", "2026-12-22T09:10", { edit: (d) => fs.unlinkSync(path.join(d, "services.csv")) }); ok("list in the page = list from the file", before === await f.page.$eval("#menu-grid", (e) => e.innerHTML)); await f.close();
    },
    async nailsAndMassage() {
      let f = await open("nails-brand", "2026-12-22T09:10"), r = await f.get(); await f.page.selectOption("#f-art", { index: 1 }); await f.page.selectOption("#f-off", { index: 1 }); r = await f.get();
      ok("design and removal add price and time", /345/.test(r.total) && /1 ชม\. 30 นาที/.test(r.hint) && r.date === "2026-12-22" && r.times.at(-1) === "16:00", r); ok("both are in the message", /ลายสอง/.test(r.text) && /ของเก่าหนึ่ง/.test(r.text), r.text); await f.close();
      f = await open("massage-brand", "2026-12-22T09:10"); await f.page.selectOption("#f-people", "3"); await f.page.selectOption("#f-who", { index: 2 }); r = await f.get(); ok("price times people", /135 THB for 3 people/.test(r.total), r); ok("therapist in both languages", /Zed Two \/ ช่างสอง/.test(r.text), r.text); await f.close();
    },
    async riverAndTours() {
      let f = await open("rivercafe-brand", "2026-12-22T09:10"), r = await f.get(); ok("last table an hour before closing", r.times.at(-1) === "16:30", r); ok("seat is in the message", /Zed inside/.test(r.text), r.text);
      ok("sunset at the shop's place", /1[78]:\d\d/.test(await f.page.textContent("#sunset-line"))); await f.close();
      f = await open("tours-brand", "2026-12-22T17:00"); r = await f.get(); ok("asked before 18:00: tomorrow", r.date === "2026-12-23" && r.off === "false", r); ok("adults", /2,500/.test(r.total), r);
      await f.page.selectOption("#f-kids", "1"); await f.page.selectOption("#f-area", { index: 1 }); r = await f.get(); ok("kids and pickup extra", r.total === "3,650", r); ok("pickup time", /07:30/.test(await f.page.textContent("#f-pickup")));
      await f.page.check('input[name=boat][value=private]'); r = await f.get(); ok("whole boat", r.total === "4,950", r);
      await f.page.selectOption("#f-adults", "8"); r = await f.get(); ok("more than the boat holds: no price", r.total === "–" && /More than 8/.test(r.text), r);
      await f.page.click('[data-tour="t2"]'); r = await f.get(); ok("weekend tour: next Saturday, no private boat", r.date === "2026-12-26" && await f.page.isDisabled('input[value=private]'), r);
      r = await day(f, "2026-12-28"); ok("Monday is refused", r.off === "true", r); await f.close();
      f = await open("tours-brand", "2026-12-22T18:30"); r = await f.get(); ok("asked after 18:00: the day after", r.date === "2026-12-24", r); await f.close();
      f = await open("tours-brand", "2026-12-22T17:00", { edit: (d) => { const p = path.join(d, "tours.csv"); fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace("1250,700", "1400,800").replace("New,yes", "New,no")); } }); r = await f.get(); ok("full tour cannot be asked for", r.off === "true" && /1,400/.test(await f.page.textContent("#t-t1")) && /Full/.test(await f.page.textContent("#t-t1")), r); await f.close();
    },
  };
  const only = process.argv[2];
  await Promise.all(Object.entries(jobs).filter(([k]) => !only || k === only).map(([, j]) => j()));
  await browser.close(); console.log(`${n} passed`);
})().catch((e) => { console.error("FAILED " + e.message); process.exit(1); });
