/* Opens the built site in a real browser on a phone, a small phone and a computer, uses it, and saves pictures. */
const fs = require("fs"), path = require("path"), http = require("http"), { execSync } = require("child_process");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".csv": "text/csv; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png" };

/* A small server that answers like Cloudflare Pages does for these files */
function serve(dir, port = 0) {
  const s = http.createServer((q, a) => {
    const p = decodeURIComponent(q.url.split("?")[0]), f = path.join(dir, p.endsWith("/") ? p + "index.html" : p);
    const ok = f.startsWith(path.resolve(dir)) && fs.existsSync(f) && fs.statSync(f).isFile() && !f.endsWith("_headers");
    const send = ok ? f : path.join(dir, "404.html");
    a.writeHead(ok ? 200 : 404, { "content-type": TYPES[path.extname(send)] || "application/octet-stream" });
    a.end(fs.existsSync(send) ? fs.readFileSync(send) : "");
  });
  return new Promise((r) => s.listen(port, "127.0.0.1", () => r(s)));
}

/* Runs in the page: texts whose colour is too close to what is behind them. Text over photos is skipped: look at the picture. */
function contrast() {
  const rgba = (s) => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const lum = (c) => c.slice(0, 3).map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const mix = (t, b) => { const a = t[3] / 255; return t.slice(0, 3).map((v, i) => v * a + b[i] * (1 - a)); };
  const bad = new Map(), behind = [...document.querySelectorAll(".hero-photo")].map((p) => p.getBoundingClientRect());
  const onPhoto = (e) => { const b = e.getBoundingClientRect(); return !e.closest(".bar") && behind.some((p) => b.top < p.bottom && b.bottom > p.top && b.left < p.right && b.right > p.left); };
  for (const e of document.querySelectorAll("body *")) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.getClientRects().length || /SCRIPT|STYLE|OPTION/.test(e.tagName) || e.closest(':disabled, [aria-disabled="true"], .item.out, .tour.out') || onPhoto(e)) continue;
    const st = getComputedStyle(e); let bg = null, op = 1;
    for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); op *= +s.opacity; if (!bg && s.backgroundImage !== "none") { bg = "skip"; break; } const b = rgba(s.backgroundColor); if (!bg && b[3] > 250) bg = b; }
    if (bg === "skip") continue; bg = bg || [255, 255, 255, 255];
    const t = rgba(st.color); t[3] *= op; const a = lum(mix(t, bg)), b = lum(bg), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const big = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.6 && +st.fontWeight >= 700);
    if (r < (big ? 3 : 4.5)) bad.set(e.className || e.tagName, `${r.toFixed(1)}:1 "${e.textContent.trim().slice(0, 40)}"`);
  }
  return [...bad.values()];
}

/* The order page of an Advanced café. In demo mode it also places an order; with the shop's script set it never sends one. */
async function orderPage(page, base, name, shot, stop) {
  await page.goto(`${base}order/`, { waitUntil: "load" }); await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (wide > 1) stop.push(`${name}: the order page runs off the side of the screen (${wide}px)`);
  (await page.evaluate(contrast)).forEach((t) => stop.push(`order page, hard to read, ${t}`));
  await page.locator('[data-step="1"]').first().click(); await page.locator('[data-step="1"]').last().click();
  await page.fill("#name", "คุณเอ"); await page.fill("#phone", "+66 81 234 5678");
  if (await page.isDisabled("#send")) stop.push(`${name}: the order page's Send button stays off`);
  await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${shot}.jpg`, quality: 82, type: "jpeg" });
  if (await page.evaluate(() => SCRIPT_URL !== "")) return;
  await page.click("#send"); await page.waitForTimeout(200);
  if (!await page.isVisible("#done")) stop.push(`${name}: the order page does not finish an order: ${await page.textContent("#error")}`);
  await page.screenshot({ path: `${shot}-sent.jpg`, quality: 82, type: "jpeg" });
}

/* The booking page of an Advanced salon, massage shop or nail studio. In demo mode it also sends a booking; with the shop's script set it never does. */
async function bookingPage(page, base, name, shot, stop) {
  await page.goto(`${base}booking/`, { waitUntil: "load" }); await page.waitForSelector(".svc"); await page.waitForTimeout(500);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (await wide() > 1) stop.push(`${name}: the booking page runs off the side of the screen`);
  (await page.evaluate(contrast)).forEach((t) => stop.push(`booking page, hard to read, ${t}`));
  await page.addStyleTag({ content: ".bar{position:static!important} body{padding-bottom:0!important}" });
  await page.screenshot({ path: `${shot}.jpg`, quality: 82, type: "jpeg", fullPage: true });
  if (await page.evaluate(() => SCRIPT_URL !== "")) return;
  if (!await page.locator("#times .chip").count()) return stop.push(`${name}: the booking page shows no free time`);
  await page.locator("#times .chip").first().click(); await page.fill("#name", "คุณเอ"); await page.fill("#phone", "081 234 5678"); await page.click("#send");
  await page.waitForSelector(".ticket", { timeout: 5000 }).catch(async () => stop.push(`${name}: the booking page does not finish a booking: ${await page.textContent("#error")}`));
  if (await wide() > 1) stop.push(`${name}: the page after booking runs off the side of the screen`);
  await page.screenshot({ path: `${shot}-sent.jpg`, quality: 82, type: "jpeg", fullPage: true });
}

/* The order page of an Advanced bakery or lunch box shop. In demo mode it also sends an order; with the shop's script set it never does. */
async function preorderPage(page, base, name, shot, stop) {
  await page.goto(`${base}order/`, { waitUntil: "load" }); await page.waitForSelector('[data-by="1"]'); await page.waitForTimeout(500);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const fit = async (what) => { if (await wide() > 1) stop.push(`${name}: ${what} runs off the side of the screen`); };
  const plain = () => page.addStyleTag({ content: ".bar{position:static!important} body{padding-bottom:0!important}" });
  const main = await page.evaluate(() => SHOP.menu.find((m) => !SHOP.groups.find((g) => g.id === m.group).extra).id);
  await page.click(`#item-${main} [data-by="1"]`); await fit("the order page"); (await page.evaluate(contrast)).forEach((t) => stop.push(`order page, hard to read, ${t}`));
  await plain(); await page.screenshot({ path: `${shot}.jpg`, quality: 82, type: "jpeg", fullPage: true });
  if (await page.evaluate(() => SCRIPT_URL !== "")) return;
  if (!await page.locator(".day:enabled").count()) return stop.push(`${name}: the order page has no free day`);
  await page.locator(".day:enabled").first().click(); if (await page.locator("#times .chip").count()) await page.locator("#times .chip").first().click();
  for (const s of await page.$$('[id^="flavour-"]')) await s.selectOption({ index: 1 });
  await page.fill("#name", "คุณเอ"); await page.fill("#phone", "081 234 5678"); await page.click("#send");
  await page.waitForSelector(".ticket", { timeout: 5000 }).catch(async () => stop.push(`${name}: the order page does not finish an order: ${await page.textContent("#error")}`));
  await fit("the page after ordering"); await page.screenshot({ path: `${shot}-sent.jpg`, quality: 82, type: "jpeg", fullPage: true });
}

async function look(clientDir) {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"))); }
  const site = path.resolve(clientDir, "site"), shots = path.join(clientDir, "screens"), stop = [], ask = [];
  fs.rmSync(shots, { recursive: true, force: true }); fs.mkdirSync(shots, { recursive: true });
  const c = JSON.parse(fs.readFileSync(path.join(clientDir, "client.json"), "utf8"));
  const server = await serve(site), base = `http://127.0.0.1:${server.address().port}/`;
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  try {
    for (const [name, width, height] of [["phone", 390, 844], ["small-phone", 360, 640], ["computer", 1280, 800]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: name === "computer" ? 1 : 2, locale: "th-TH", ignoreHTTPSErrors: !!proxy });
      const page = await ctx.newPage(), failed = [];
      page.on("pageerror", (e) => stop.push(`${name}: script error: ${e.message.split("\n")[0]}`));
      page.on("requestfailed", (r) => failed.push(r.url())); page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
      await page.goto(base, { waitUntil: "load" }); await page.waitForTimeout(800);
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
      await page.waitForTimeout(400);
      const langs = await page.$$eval(".lang button", (b) => b.map((x) => x.dataset.lang));
      for (const l of langs.length ? langs : [""]) {
        const tag = l ? `${name}-${l}` : name;
        if (l) { await page.click(`.lang button[data-lang="${l}"]`); await page.waitForTimeout(250); }
        const r = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cut: [...document.querySelectorAll("h1,h2,h3,p,a,span,button,figcaption")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 3),
          pics: [...document.images].filter((i) => !i.naturalWidth && i.getClientRects().length).map((i) => i.getAttribute("src")),
          small: [...document.querySelectorAll("a.btn, .dock a, button")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height < 40; }).map((e) => e.textContent.trim()),
          items: [...document.querySelectorAll(".board-grid .item")].map((e) => [e.querySelector(".name").textContent.trim(), [...e.querySelector(".price").childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").replace(/\D/g, "")]),
          thai: [...document.querySelectorAll("body *")].filter((e) => e.getClientRects().length && !/SCRIPT|STYLE/.test(e.tagName) && !e.closest('[lang="th"]:not(html), .lang, #f-pre') && [...e.childNodes].some((n) => n.nodeType === 3 && /[\u0E01-\u0E2E]/.test(n.data))).map((e) => e.textContent.trim().slice(0, 40)),
          now: [...document.querySelectorAll("[data-now]")].map((e) => e.textContent),
        }));
        if (r.over > 1 || r.cut.length) stop.push(`${tag}: runs off the side of the screen: ${r.cut.join(" / ") || r.over + "px"}`);
        r.pics.forEach((p) => stop.push(`${tag}: picture does not load: ${p}`));
        if (r.small.length) ask.push(`${tag}: small buttons: ${r.small.join(", ")}`);
        r.thai = r.thai.filter((t) => t !== c.shop);
        if (l === "en" && r.thai.length) ask.push(`${tag}: still Thai in English mode: ${r.thai.slice(0, 6).join(" / ")}`);
        if ((c.menu || []).length && r.items.length && !c.menuSheet) {
          if (r.items.length !== c.menu.length) stop.push(`${tag}: ${c.menu.length} menu rows in client.json, ${r.items.length} on the page`);
          else c.menu.forEach((m, i) => { if (r.items[i][1] !== String(m.price)) stop.push(`${tag}: price of ${m.th || m.en} shows ${r.items[i][1]}, should be ${m.price}`); });
        }
        if (r.now.some((t) => !t.trim())) stop.push(`${tag}: the open / closed line is empty`);
        (await page.evaluate(contrast)).forEach((t) => stop.push(`hard to read, ${t}`));
        await page.screenshot({ path: path.join(shots, `${tag}-top.jpg`), quality: 82, type: "jpeg" });
        await page.addStyleTag({ content: ".dock,.bar{position:static!important} body{padding-bottom:0!important}" }).then(async (s) => {
          await page.screenshot({ path: path.join(shots, `${tag}-full.jpg`), quality: 78, type: "jpeg", fullPage: true }); await s.evaluate((n) => n.remove());
        });
      }
      for (const form of await page.$$("#f-send, #f-line, #f-wa")) {
        const href = await form.getAttribute("href"), m = href.match(/^https:\/\/(?:line\.me\/R\/oaMessage\/%40[^/]+\/\?|wa\.me\/\d+\?text=)(.+)/);
        if (!m) stop.push(`${name}: the message button does not open the shop's LINE or WhatsApp with the text`);
        else if (name === "phone") fs.writeFileSync(path.join(shots, "line-message.txt"), decodeURIComponent(m[1]) + "\n");
      }
      if (fs.existsSync(path.join(site, "order", "index.html"))) await (c.preorder ? preorderPage : orderPage)(page, base, name, path.join(shots, `order-${name}`), stop);
      if (fs.existsSync(path.join(site, "booking", "index.html"))) await bookingPage(page, base, name, path.join(shots, `booking-${name}`), stop);
      const own = failed.filter((u) => u.includes("127.0.0.1")); own.forEach((u) => stop.push(`${name}: does not load: ${u.replace(base, "")}`));
      failed.filter((u) => !u.includes("127.0.0.1")).forEach((u) => ask.push(`does not load from here: ${u.slice(0, 90)}`));
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  return { stop: [...new Set(stop)], ask: [...new Set(ask)], shots };
}
module.exports = { look, serve };
