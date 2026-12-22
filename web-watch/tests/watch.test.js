// Runs Watch.gs with pretend Google services. node web-watch/tests/watch.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..');
const { makeServices } = require('../sim.js');

const files = { 'shop-beans.html': null, 'shop-supply.html': null };
for (const f in files) files[f] = fs.readFileSync(path.join(dir, f), 'utf8');

function start() {
  const env = makeServices();
  env.pages = { ...files };
  const code = fs.readFileSync(path.join(dir, 'Watch.gs'), 'utf8');
  const api = new Function(...Object.keys(env.services), code + '\nreturn { checkSites, weeklySummary, setup, safeCell_ };')(...Object.values(env.services));
  return { env, api, rows: () => env.tabs['ราคา'].slice(1), row: code => env.tabs['ราคา'].find(r => r[0] === code) };
}
let n = 0;
const test = (name, fn) => { fn(); n++; };
const edit = (env, f, from, to) => { assert(env.pages[f].includes(from), from); env.pages[f] = env.pages[f].replace(from, to); };

test('first run fills the sheet and sends one start message', () => {
  const t = start(); t.api.checkSites();
  assert.strictEqual(t.rows().length, 8);
  assert.strictEqual(t.env.sent.length, 1);
  assert(t.env.sent[0].includes('8 รายการ'));
  assert.strictEqual(t.row('BM-03')[3], 420);
  assert.strictEqual(t.row('SC-11')[5], 'หมด');
});
test('no change means no message', () => {
  const t = start(); t.api.checkSites(); t.api.checkSites();
  assert.strictEqual(t.env.sent.length, 1);
  assert.strictEqual(t.rows().length, 8);
});
test('price drop and restock are reported and kept in the sheet', () => {
  const t = start(); t.api.checkSites();
  edit(t.env, 'shop-beans.html', '฿420', '฿375');
  edit(t.env, 'shop-supply.html', '<span class="stock out">หมด</span>', '<span class="stock">มีสินค้า</span>');
  const r = t.api.checkSites();
  assert.deepStrictEqual(r.changes.map(c => c.type), ['down', 'back']);
  assert.strictEqual(t.row('BM-03')[4], 420);
  assert(t.env.sent[1].includes('฿420 → ฿375'));
  t.api.checkSites();
  assert.strictEqual(t.row('BM-03')[4], 420, 'previous price stays after a quiet day');
  assert(t.row('BM-03')[6].includes('ราคาลด'));
});
test('new, price up, sold out and removed', () => {
  const t = start(); t.api.checkSites();
  edit(t.env, 'shop-beans.html', '<ul>', '<ul>\n<li class="item" data-sku="BM-05"><h3>ดริปแบค 10 ซอง</h3><span class="price">฿1,150</span><span class="stock">มีสินค้า</span></li>');
  edit(t.env, 'shop-supply.html', '฿180</span><span class="stock">มีสินค้า', '฿195</span><span class="stock out">หมด');
  t.env.pages['shop-supply.html'] = t.env.pages['shop-supply.html'].replace(/<li class="item" data-sku="SC-14">.*<\/li>/, '');
  const r = t.api.checkSites();
  assert.deepStrictEqual(r.changes.map(c => c.type), ['new', 'up', 'out', 'gone']);
  assert.strictEqual(t.row('BM-05')[3], 1150);
  assert.strictEqual(t.row('SC-14')[5], 'ไม่พบบนเว็บ');
  assert.strictEqual(t.api.checkSites().changes.length, 0, 'removed product is reported once');
});
test('a broken or redesigned site keeps old rows and warns', () => {
  const t = start(); t.api.checkSites();
  t.env.pages['shop-supply.html'] = '<html>new design</html>';
  delete t.env.pages['shop-beans.html'];
  const r = t.api.checkSites();
  assert.deepStrictEqual(r.problems, ['บ้านเมล็ด', 'ส่งของคาเฟ่']);
  assert.strictEqual(t.rows().length, 8);
  assert(t.env.sent[1].includes('อ่านเว็บไม่ได้'));
});
test('repeated codes are read once', () => {
  const t = start();
  const li = t.env.pages['shop-beans.html'].match(/<li class="item".*<\/li>/)[0];
  edit(t.env, 'shop-beans.html', li, li + li);
  t.api.checkSites();
  assert.strictEqual(t.rows().length, 8);
});
test('website text cannot become a formula', () => {
  const t = start();
  edit(t.env, 'shop-beans.html', 'ผงมัทฉะ เกรดชงนม 100 ก.', '=HYPERLINK("http://x")');
  t.api.checkSites();
  assert(t.env.raw.some(v => v === '\'=HYPERLINK("http://x")'));
  assert.strictEqual(t.api.safeCell_(-5), -5);
});
test('weekly summary counts the changes', () => {
  const t = start(); t.api.checkSites();
  edit(t.env, 'shop-beans.html', '฿420', '฿375');
  t.api.checkSites();
  const m = t.api.weeklySummary();
  assert(m.includes('เปลี่ยนแปลง 1 ครั้ง') && m.includes('ราคาลด 1'));
});
test('setup sets two timers', () => {
  const t = start(); t.api.setup(); t.api.setup();
  assert.deepStrictEqual(t.env.triggers, ['checkSites', 'weeklySummary']);
});
console.log(n + ' passed');
