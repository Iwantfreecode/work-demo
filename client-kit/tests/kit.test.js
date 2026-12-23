/* node tests/kit.test.js   Fills every Starter and Brand demo with a made-up shop, builds it, and checks the check itself. */
const fs = require("fs"), path = require("path"), assert = require("assert");
const sharp = require("sharp"), B = require("../build.js"), { check, live } = require("../check.js"), { serve } = require("../look.js"), R = require("../read.js");
let n = 0; const ok = (name, v, info) => { assert.ok(v, name + (info ? ": " + JSON.stringify(info).slice(0, 700) : "")); n++; };
const FULL = ["cafe-starter", "bakery-starter", "lunch-starter", "salon-starter", "massage-starter", "nails-starter", "cafe-brand", "bakery-brand", "lunch-brand",
  "rivercafe-starter", "tours-starter", "salon-brand", "massage-brand", "nails-brand", "rivercafe-brand", "tours-brand"];
const { shop } = require("./shop.js");

(async () => {
  for (const demo of FULL) {
    const s = await shop(demo), r = await B.build(s.dir);
    ok(`${demo} builds`, !r.todo.length, r.todo);
    const form = s.c.code || s.c.booking || s.c.tours;                              // order forms: their sentences were kept on purpose above
    const k = check(s.dir), stop = k.stop;
    if (form) ok(`${demo} form rules are pointed out`, k.ask.some((x) => /^(rule from|booking form rules|tour ")/.test(x)), k); ok(`${demo} is clean`, !stop.length, stop);
    const h = s.html();
    ok(`${demo} has no demo parts`, !/demo-strip|class="package|credit|<!--|line-demo|github\.io/.test(h), h.match(/demo-strip|class="package|credit|<!--|line-demo|github\.io/));
    ok(`${demo} opens the client's LINE`, h.includes("https://line.me/R/ti/p/%40zedshop"));
    ok(`${demo} shows 1,250`, />1,250( ?)</.test(h));
    const hours = fs.readFileSync(path.join(s.dir, "site", "hours.js"), "utf8");
    ok(`${demo} hours`, hours.includes("const HOURS = [[9.25,18],[8.5,17.5],[8.5,17.5],null,[8.5,17.5],[8.5,17.5],[9.25,18]];"));
    ok(`${demo} 9:15 is written 09:15`, new Function(hours.match(/^const pad.*$/m)[0] + "return pad(9.25)")() === "09:15");
  }

  // every demo gives a worksheet, and an empty worksheet is never built
  for (const d of fs.readdirSync(R.REPO).filter((d) => /-(starter|brand|custom|advanced)$/.test(d))) ok(`${d} worksheet`, B.worksheet(d).texts.length > 10);
  { const s = await shop("cafe-brand"); fs.writeFileSync(path.join(s.dir, "client.json"), JSON.stringify(B.worksheet("cafe-brand"))); const r = await B.build(s.dir); ok("empty worksheet is refused", r.todo.length > 40 && !fs.existsSync(path.join(s.dir, "site")), r.todo.length); }

  // wrong answers are refused
  const wrong = [["price", (c) => c.menu[0].price = "45/55", /one whole number/], ["hours", (c) => c.hours.mon = "17:00-01:00", /midnight/], ["split hours", (c) => c.hours.mon = "11:00-14:00, 17:00-22:00", /midday/], ["line", (c) => c.line = "zedshop", /line:/],
    ["github", (c) => c.url = "https://x.github.io/", /Cloudflare/], ["map link", (c) => c.map = "https://maps.app.goo.gl/x", /map:/], ["photo", (c) => c.photos["hero.jpg"].use = "-", /big top photo/], ["photo outside the folder", (c) => c.photos["hero.jpg"].use = "../client.json", /not in photos/], ["grab", (c) => c.grab = "https://evil.com/grab.com", /grab/]];
  for (const [name, change, re] of wrong) { const s = await shop("cafe-brand"); change(s.c); s.save(); const r = await B.build(s.dir); ok(`refuses ${name}`, r.todo.some((t) => re.test(t)), r.todo); }

  // each kind of leftover is caught in a finished site
  const s = await shop("cafe-brand"); await B.build(s.dir);
  const clean = Object.fromEntries(B.listFiles(path.join(s.dir, "site")).map((f) => [f, fs.readFileSync(path.join(s.dir, "site", f))]));
  const plant = [["demo sentence", "<p>คั่วเองทุกสัปดาห์ ชงสดทุกแก้ว</p>", /demo text/], ["English only in data-en", '<p data-en="It started with a small roaster">สวัสดี</p>', /demo text/], ["name inside a new sentence", "<p>แวะมาที่ซอยอารีย์กันนะ</p>", /demo name/], ["sample link", '<a href="../line-demo/">x</a>', /sample LINE/],
    ["test LINE", '<a href="https://line.me/R/ti/p/%40318qcicc">x</a>', /test LINE/], ["map point", "<i>13.7797,100.5446</i>", /map point/], ["dead link", '<a href="#nowhere">ไปเลย</a>', /goes nowhere/], ["missing file", '<img src="img/none.jpg" alt="">', /file not found/], ["sample label", "<p>รีวิวตัวอย่าง</p>", /sample/], ["demo colour", '<b style="color:#24305E">ก</b>', /demo colour/]];
  for (const [name, bit, re] of plant) { s.edit("index.html", (h) => h.replace("</main>", bit + "</main>")); const k = check(s.dir); ok(`catches ${name}`, k.stop.some((x) => re.test(x)), k); fs.writeFileSync(path.join(s.dir, "site", "index.html"), clean["index.html"]); }
  fs.copyFileSync(path.join(R.REPO, "cafe-brand/img/latte.jpg"), path.join(s.dir, "site/img/photo-1.jpg")); ok("catches a demo photo under a new name", check(s.dir).stop.some((x) => /demo's photo/.test(x)));
  fs.writeFileSync(path.join(s.dir, "site/img/photo-1.jpg"), clean["img/photo-1.jpg"]);
  s.edit("index.html", (h) => h.replace("</main>", "<p>เดินแค่ 7 นาที</p></main>")); ok("asks about a number the client never gave", check(s.dir).ask.some((x) => /^"7"/.test(x)));
  { const r = await B.build(s.dir); ok("does not overwrite hand edits", /edited by hand/.test(r.todo[0])); ok("--force does", !(await B.build(s.dir, { force: true })).todo.length); }
  ok("back to clean", !check(s.dir).stop.length, check(s.dir).stop);
  ok("GPS is gone from photos", !(await sharp(path.join(s.dir, "site/img/hero.jpg")).metadata()).exif);
  ok("client text cannot add code", !(await (async () => { const x = await shop("cafe-starter"); x.c.texts.find((t) => t.th !== "=").th = '<script>alert(1)</script><img src=x onerror=1>'; x.save(); await B.build(x.dir); return x.html(); })()).includes("<script>alert"));

  // taking the order form out leaves a page whose script still runs
  { const x = await shop("bakery-brand"); x.c.remove = ["#order"]; x.save(); const r = await B.build(x.dir); ok("order form can be removed", !r.todo.length, r.todo); ok("its script goes too", !/buildMessage|f-date/.test(x.html())); }
  { const x = await shop("lunch-brand"); x.c.line = "https://lin.ee/abc"; x.save(); ok("form needs a LINE OA id", (await B.build(x.dir)).todo.some((t) => /message form/.test(t))); }

  for (const d of ["bakery-brand", "lunch-brand"]) { const x = await shop(d); await B.build(x.dir); ok(`${d} form follows the shop's closed days`, /!HOURS\[d\.getUTCDay\(\)\]/.test(x.html()) && !/เสาร์–อาทิตย์ร้านปิด/.test(x.html())); }

  // the other language first
  for (const [d, l] of [["massage-starter", "th"], ["massage-brand", "th"], ["tours-brand", "th"], ["salon-starter", "en"], ["nails-brand", "en"]]) {
    const x = await shop(d, l), r = await B.build(x.dir); ok(`${d} in ${l} builds`, !r.todo.length, r.todo); const h = x.html(), k = check(x.dir);
    ok(`${d} in ${l} is clean`, !k.stop.length, k.stop); ok(`${d} opens in ${l}`, h.includes(`<html lang="${l}"`) && h.includes(l === "th" ? 'content="th_TH"' : 'content="en_GB"'));
    if (/brand/.test(d)) ok(`${d} remembers which is first`, fs.readFileSync(path.join(x.dir, "site/brand.js"), "utf8").includes(`"first": "${l}"`) && !h.includes(`data-${l}=`));
  }
  assert.throws(() => B.worksheet("cafe-brand", "en"), /can only be changed for/); n++;

  // wrong answers on the service pages
  const svc = [["salon-brand", "a missing last start", (c) => c.booking.lastStart = "", /lastStart/], ["salon-brand", "a service without minutes", (c) => c.menu[0].minutes = "", /minutes is empty/], ["salon-brand", "a service longer than the day", (c) => c.menu[0].minutes = 900, /longer than/], ["nails-brand", "a design without a price", (c) => c.designs[1].price = "", /designs/],
    ["tours-brand", "a tour without a time", (c) => c.tours[0].time = "", /tours 1 time/], ["tours-brand", "wrong weekdays", (c) => c.tours[1].runs = ["Saturday"], /runs is a list/], ["rivercafe-brand", "no WhatsApp answer", (c) => c.whatsapp = "", /whatsapp/], ["rivercafe-brand", "sunset without a place", (c) => c.map = "ร้านทดสอบ ริมน้ำ", /sunset/], ["massage-brand", "an unknown tag", (c) => c.menu[0].tag = "hot", /tag "hot"/], ["tours-starter", "no pickup times", (c) => c.pickup = [], /pickup/], ["salon-brand", "a lin.ee link for the form", (c) => c.line = "https://lin.ee/abc", /message form/]];
  for (const [d, name, change, re] of svc) { const x = await shop(d); change(x.c); x.save(); const r = await B.build(x.dir); ok(`${d} refuses ${name}`, r.todo.some((t) => re.test(t)), r.todo); }
  { const x = await shop("salon-brand"); await B.build(x.dir); x.edit("brand.js", (t) => t + '\nconst extra = "ร้านบ้านกรรไกร";'); ok("a demo name added to the script is caught", check(x.dir).stop.some((t) => /demo name/.test(t))); }
  { const x = await shop("tours-brand"); x.c.texts.forEach((t) => { if (/^(What if it rains|The captain decides)/.test(t.demo)) t.en = "-"; }); x.save(); await B.build(x.dir); ok("a question taken out leaves no empty row", x.html().match(/<details/g).length === 5, x.html().match(/<details/g).length); ok("icons stay when the shop has no logo", x.html().includes('id="i-sun"') && !x.html().includes('id="mark"')); }

  // the online check
  const srv = await serve(path.join(s.dir, "site")), url = `http://127.0.0.1:${srv.address().port}/`;
  let l = await live(s.dir, url); ok("live check: same files, only the address differs", l.stop.length === 1 && /client\.json says/.test(l.stop[0]), l.stop);
  s.c.url = url; s.save(); s.edit("menu.csv", (t) => t.replace("45", "40")); fs.rmSync(path.join(s.dir, "site/404.html"));
  const online = path.join(s.dir, "online"); fs.renameSync(path.join(s.dir, "site"), online); fs.mkdirSync(path.join(s.dir, "site/img"), { recursive: true });
  for (const [f, body] of Object.entries(clean)) fs.writeFileSync(path.join(s.dir, "site", f), body);
  srv.close(); const old = await serve(online, 0); l = await live(s.dir, `http://127.0.0.1:${old.address().port}/`); old.close();
  ok("live check: finds an old file", l.stop.some((x) => /menu\.csv is not the version/.test(x)), l.stop);
  console.log(`${n} passed`);
})().catch((e) => { console.error("FAILED " + e.message); process.exit(1); });
