// Fake Google Apps Script, LINE and Cloudflare, enough to run the built Code.gs in Node.
// The sheet copies the habits of real Sheets that can break an order system: text that looks like a date turns into
// a Date, "=..." turns into a formula, and a leading ' is hidden.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const { codeFor } = require('../build');

// What LINE would refuse. Names and limits from github.com/line/line-openapi (messaging-api.yml, read 23 Dec 2026).
// The label limit is LINE's strictest one (20), so it holds everywhere.
const badLine = [];
const KEYS = {
  text: 'type text flex size align color weight wrap action', separator: 'type',
  box: 'type layout flex contents spacing backgroundColor borderColor borderWidth cornerRadius width height paddingAll action justifyContent alignItems',
};
function checkMessage(m) {
  const bad = why => badLine.push(why);
  const part = x => {
    if (!KEYS[x.type]) return bad('part type ' + x.type);
    Object.keys(x).forEach(k => { if (!KEYS[x.type].split(' ').includes(k)) bad(`${x.type} has "${k}"`); if (x[k] === undefined) bad(`${x.type}.${k} undefined`); });
    if (x.type === 'text' && !x.text) bad('empty text');
    if (x.color && !/^#[0-9A-F]{6}$/i.test(x.color)) bad('colour ' + x.color);
    if (x.action) {
      const a = x.action;
      if (!a.label || a.label.length > 20) bad('label ' + a.label);
      if (a.type === 'postback' ? !a.data || a.data.length > 300 || a.displayText.length > 300 : a.type !== 'uri' || !/^tel:\+?\d+$/.test(a.uri)) bad('action ' + JSON.stringify(a));
    }
    (x.contents || []).forEach(part);
  };
  if (m.type === 'text') { if (!m.text || m.text.length > 5000) bad('text length'); return; }
  if (!m.altText || m.altText.length > 400) bad('altText');
  Object.keys(m.contents).filter(k => k !== 'type').forEach(k => part(m.contents[k]));
  if (Buffer.byteLength(JSON.stringify(m.contents)) > 30000) bad('card over 30 KB');
}

const pad = n => String(n).padStart(2, '0');

function makeSheet(name, stats) {
  const rows = [], text = [];                         // text[col] = true: the column is formatted as plain text
  const store = (v, c) => {
    if (typeof v !== 'string') return v;
    if (text[c]) return v;
    if (v.startsWith("'")) return v.slice(1);
    if (/^[=+]/.test(v)) return { formula: v };
    const d = v.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/);
    if (d) return new Date(Date.UTC(+d[1], d[2] - 1, +d[3], +(d[4] || 0) - 7, +(d[5] || 0)));
    if (/^\d+$/.test(v)) return Number(v);
    return v;
  };
  let rule = null;                                    // the dropdown on one column: { col, from, list }
  const cell = (r, c) => (rows[r - 1] && rows[r - 1][c - 1] !== undefined ? rows[r - 1][c - 1] : '');
  const put = (r, c, v) => {
    // Real Sheets throws when a script writes something the dropdown doesn't allow
    if (rule && c === rule.col && r >= rule.from && v !== '' && !rule.list.includes(v)) throw new Error('The data you entered violates the data validation rules: ' + v);
    while (rows.length < r) rows.push([]); rows[r - 1][c - 1] = store(v, c);
  };
  const sheet = {
    rows,
    getName: () => name,
    getLastRow: () => { let n = rows.length; while (n && !rows[n - 1].some(v => v !== '' && v !== undefined)) n--; return n; },
    getMaxRows: () => 1000,
    appendRow: a => { sheet.beforeAppend && sheet.beforeAppend(); const r = sheet.getLastRow() + 1; a.forEach((v, i) => put(r, i + 1, v)); return sheet; },
    deleteRow: r => { rows.splice(r - 1, 1); },
    setFrozenRows: () => {},
    getRange: (r, c, nr = 1, nc = 1) => {
      if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('The number of rows in the range must be at least 1.');
      const map = f => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => f(cell(r + i, c + j))));
      const range = {
        getSheet: () => sheet, getRow: () => r, getColumn: () => c, getNumRows: () => nr,
        getValues: () => { stats.reads++; return map(v => v); },
        getDisplayValues: () => map(v => (v instanceof Date ? v.shown || v.toISOString() : String(v))),
        getValue: () => cell(r, c),
        setValue: v => { put(r, c, v); return range; },
        setValues: a => {
          if (a.length !== nr || a.some(x => x.length !== nc)) throw new Error('The number of columns in the data does not match the range');
          a.forEach((x, i) => x.forEach((v, j) => put(r + i, c + j, v))); return range;
        },
        clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (rows[r - 1 + i]) rows[r - 1 + i][c - 1 + j] = ''; return range; },
        setNumberFormat: f => { for (let j = 0; j < nc; j++) text[c + j] = f === '@'; return range; },
        setDataValidation: list => { rule = { col: c, from: r, list }; return range; },
        setFontWeight: () => range, setBackground: () => range,
      };
      return range;
    },
  };
  return sheet;
}

// opts: shop = 'bakery' | 'lunch', change = function that edits the source text, now, props
function makeWorld(opts = {}) {
  const clock = { now: opts.now || Date.UTC(2026, 11, 14, 2, 0) };     // Monday 14 Dec 2026, 09:00 in Bangkok
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
    static [Symbol.hasInstance](x) { return Object.prototype.toString.call(x) === '[object Date]'; }
  }
  const stats = { reads: 0, flushes: 0, locks: 0 };
  const propStore = Object.assign({ WEBHOOK_KEY: 'k', LINE_TOKEN: 't', ADMIN_IDS: JSON.stringify(['U_owner']) }, opts.props);
  const cacheStore = {};
  const cache = {
    get: k => (cacheStore[k] && cacheStore[k].exp > clock.now ? cacheStore[k].v : null),
    put: (k, v, sec) => { if (Buffer.byteLength(String(v)) > 102400) throw new Error('Argument too large'); cacheStore[k] = { v: String(v), exp: clock.now + (sec || 600) * 1000 }; },
    remove: k => { delete cacheStore[k]; },
  };
  const lock = { held: false, off: false };
  const sheets = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = makeSheet(n, stats)),
    getSpreadsheetTimeZone: () => 'Asia/Bangkok',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/TEST',
  };
  const line = [], lineFail = { on: null }, web = { answer: null };
  const triggers = [], mails = [];
  const dropdown = () => { let list = null; const b = { requireValueInList: l => { list = Array.from(l); return b; }, setAllowInvalid: () => b, setHelpText: () => b, build: () => list }; return b; };
  const ctx = {
    Date: FakeDate,
    console: { log: (...a) => logs.push(a.join(' ')), warn() {}, error: (...a) => { errors.push(a.map(x => (x && x.stack) || x).join(' ')); if (opts.verbose) console.error(...a); } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in propStore ? propStore[k] : null), setProperty: (k, v) => { propStore[k] = String(v); }, deleteProperty: k => { delete propStore[k]; } }) },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => ({
      tryLock: () => { stats.locks++; if (lock.off) return true; if (lock.held) return false; lock.held = true; return true; },
      releaseLock: () => { lock.held = false; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => { stats.flushes++; if (world.failFlush) throw new Error('Service Spreadsheets failed while accessing document'); }, newDataValidation: dropdown },
    MailApp: { sendEmail: (to, subject, body) => { mails.push({ to, subject, body, at: clock.now }); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'shop@example.com' }) },
    UrlFetchApp: { fetch: (url, o) => {
      const body = o.payload ? JSON.parse(o.payload) : null, special = web.answer && web.answer(url, body);
      if (special) return { getResponseCode: () => 200, getContentText: () => special };
      if (body && body.messages) { if (body.messages.length > 5) badLine.push('more than 5 messages'); body.messages.forEach(checkMessage); }
      const refused = Boolean(lineFail.on && lineFail.on(url, body));
      line.push({ url, body, refused });
      return { getResponseCode: () => (refused ? 400 : 200), getContentText: () => '{}' };
    } },
    Utilities: {
      formatDate: (d, tz, pat) => {
        const t = new Date(d.getTime() + 7 * 3600000);
        return pat.replace('yyyy', t.getUTCFullYear()).replace('MM', pad(t.getUTCMonth() + 1)).replace('dd', pad(t.getUTCDate())).replace('HH', pad(t.getUTCHours())).replace('mm', pad(t.getUTCMinutes()));
      },
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (alg, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()).map(b => (b > 127 ? b - 256 : b)),   // signed bytes, like Google
    },
    ContentService: { createTextOutput: t => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    ScriptApp: { getProjectTriggers: () => triggers, deleteTrigger() {}, newTrigger: f => { const t = { getHandlerFunction: () => f }; const chain = () => t; ['timeBased', 'atHour', 'everyDays', 'inTimezone', 'everyHours'].forEach(n => { t[n] = chain; }); t.create = () => triggers.push(t); return t; } },
  };
  const logs = [], errors = [], world = {};          // world.failFlush = true: Google fails at the end of saving
  vm.createContext(ctx);
  let source = fs.readFileSync(path.join(__dirname, '../shops', (opts.shop || 'bakery') + '.js'), 'utf8');
  if (opts.change) source = opts.change(source);
  vm.runInContext(codeFor(source) + '\n;this.__get = n => eval(n);', ctx, { filename: 'Code.gs' });
  const g = ctx.__get;

  const post = (body, key) => JSON.parse(g('doPost')({ postData: { contents: JSON.stringify(body) }, parameter: { key } }).text);
  let events = 0;
  const event = ev => { const before = line.length; post({ events: [Object.assign({ webhookEventId: 'e' + ++events, replyToken: 'r' }, ev)] }, 'k'); return line.slice(before); };
  const say = (text, userId = 'U_owner') => event({ type: 'message', source: { userId }, message: { type: 'text', text } });
  const press = (data, userId = 'U_owner') => event({ type: 'postback', source: { userId }, postback: { data } });
  let people = 0;
  const newKey = () => crypto.randomBytes(16).toString('hex');
  // An order for 1 piece of the first menu item, a week ahead
  const order = (extra = {}) => {
    const shop = g('SHOP'), date = extra.date || '2026-12-23';
    const body = Object.assign({ type: 'order', name: 'Ann', phone: '08' + String(10000000 + people++), items: [{ id: shop.menu[0].id, qty: 1 }], way: 'pickup',
      pay: shop.pay[0].id, date, start: g('toDay')(date) ? g('timesOn')(shop, date)[0] || 660 : 660, key: newKey() }, extra);
    return Object.assign(post(body), { sent: body });
  };
  const orders = () => (sheets.Orders ? sheets.Orders.rows.slice(1) : []);
  const statuses = () => orders().map(r => g('readStatus')(r[12]));
  const said = calls => calls.map(c => c.body.messages.map(m => m.text || JSON.stringify(m)).join('\n')).join('\n');
  return Object.assign(world, { clock, propStore, cacheStore, cache, lock, sheets, line, lineFail, web, mails, stats, logs, errors, g, post, event, say, press, order, newKey, orders, statuses, said,
           pushes: () => line.filter(c => c.url.endsWith('/push')), advance: min => { clock.now += min * 60000; } });
}

module.exports = { makeWorld, badLine };
