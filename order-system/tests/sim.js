// Fake Google Apps Script services, enough to run Code.gs + Board.gs in Node.
// Loads the .gs files into one shared scope in the same order Apps Script does (Code.gs, then Board.gs).
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

function makeWorld(dir, opts = {}) {
  const clock = { now: opts.now || Date.UTC(2026, 11, 4, 3, 0) };   // 10:00 Bangkok

  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
  }

  // Script properties
  const propStore = Object.assign({ WEBHOOK_KEY: 'k', LINE_TOKEN: 't', ADMIN_IDS: JSON.stringify(['U_owner']) }, opts.props || {});
  const stats = { propWrites: 0, propReads: 0, lockCalls: 0, sheetReads: 0, flushes: 0 };
  const props = {
    getProperty: k => { stats.propReads++; return k in propStore ? propStore[k] : null; },
    setProperty: (k, v) => { stats.propWrites++; propStore[k] = String(v); },
    deleteProperty: k => { stats.propWrites++; delete propStore[k]; },
  };

  // Cache with TTL on the fake clock
  const cacheStore = {};
  const cacheFail = { on: false, keys: null };   // keys: a RegExp = only those keys fail
  const cache = {
    get: k => { const e = cacheStore[k]; if (!e || e.exp <= clock.now) return null; return e.v; },
    put: (k, v, sec) => {
      if (cacheFail.on && (!cacheFail.keys || cacheFail.keys.test(k))) throw new Error('cache down');
      if (Buffer.byteLength(String(v), 'utf8') > 100 * 1024) throw new Error('Argument too large');   // real limit is in bytes
      cacheStore[k] = { v: String(v), exp: clock.now + (sec || 600) * 1000 };
    },
    remove: k => { delete cacheStore[k]; },
  };

  // Lock: held flag; tryLock fails if someone "else" holds it (test sets lock.busy)
  const lock = { busy: false, held: false };
  const scriptLock = {
    tryLock: () => { stats.lockCalls++; if (lock.busy || lock.held) return false; lock.held = true; return true; },
    releaseLock: () => { lock.held = false; },
  };

  // Sheet: rows[0] = header. Strings with a leading ' are stored without it (like Sheets).
  const rows = [];
  const store = v => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => { stats.sheetReads++; const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(rows[r - 1 + i] && rows[r - 1 + i][c - 1 + j] !== undefined ? rows[r - 1 + i][c - 1 + j] : ''); out.push(row); } return out; },
    getValue: () => (rows[r - 1] && rows[r - 1][c - 1] !== undefined ? rows[r - 1][c - 1] : ''),
    setValue: v => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) rows[r - 1 + i][c - 1 + j] = store(v); return range(r, c, nr, nc); },
    setFontWeight: () => range(r, c, nr, nc),
    clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) rows[r - 1 + i][c - 1 + j] = ''; return range(r, c, nr, nc); },
  });
  const sheet = {
    appendRow: a => rows.push(a.map(store)),
    getLastRow: () => rows.length,
    getMaxColumns: () => 12,
    insertColumnsAfter: () => {},
    setFrozenRows: () => {},
    getRange: range,
    getDataRange: () => range(1, 1, rows.length, 12),
  };
  let sheetMade = false;
  const ss = { getSheetByName: () => (sheetMade ? sheet : null), insertSheet: () => { sheetMade = true; return sheet; } };

  // LINE calls are recorded
  const line = [];
  const lineFail = { on: false };
  const sheetFail = { on: false };   // on: the next save fails and the row just added is lost
  const mail = { sent: [], fail: false };
  const web = { answer: null, calls: [] };   // answer(url, body) → text, or null for the normal LINE answer; may throw
  const UrlFetchApp = { fetch: (url, o) => {
    const special = web.answer && web.answer(url, o.payload ? JSON.parse(o.payload) : null);
    if (special) { web.calls.push(url); return { getResponseCode: () => 200, getContentText: () => special }; }
    line.push({ url, body: o.payload ? JSON.parse(o.payload) : null }); return { getResponseCode: () => (lineFail.on ? 500 : 200), getContentText: () => '{}' }; } };

  // Utilities: formatDate only needs Bangkok (+7, no DST)
  const pad = n => String(n).padStart(2, '0');
  const Utilities = {
    formatDate: (d, tz, pat) => {
      const t = new RealDate(d.getTime() + 7 * 3600000);
      return pat.replace('yyyy', t.getUTCFullYear()).replace('MM', pad(t.getUTCMonth() + 1)).replace('dd', pad(t.getUTCDate()))
                .replace('HH', pad(t.getUTCHours())).replace('mm', pad(t.getUTCMinutes()));
    },
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(String(text), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    newBlob: t => ({ getBytes: () => Array.from(Buffer.from(String(t), 'utf8')) }),
    base64Encode: bytes => Buffer.from(bytes.map(b => b & 255)).toString('base64'),
  };

  const ctx = {
    Date: FakeDate, JSON, Math, Number, String, Object, Array, Boolean, Error, RegExp, parseInt, isNaN,
    console: { log() {}, warn() {}, error: (...a) => { if (opts.verbose) console.error(...a); } },
    PropertiesService: { getScriptProperties: () => props },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => scriptLock },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => { stats.flushes++; if (sheetFail.on) { rows.pop(); throw new Error('sheet not saved'); } } },
    UrlFetchApp, Utilities,
    ContentService: { createTextOutput: t => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    ScriptApp: {},
    MailApp: { sendEmail: m => { if (mail.fail) throw new Error('no permission'); mail.sent.push(m); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'shop@example.com' }) },
  };
  vm.createContext(ctx);
  const src = (opts.noBoard ? ['Code.gs'] : ['Code.gs', 'Board.gs'].concat(opts.noBot || !fs.existsSync(dir + '/Bot.gs') ? [] : ['Bot.gs'])).map(f => fs.readFileSync(dir + '/' + f, 'utf8')).join('\n');
  // expose top-level functions/consts to the test via a getter object
  vm.runInContext(src + '\n;this.__get = n => eval(n);', ctx, { filename: 'apps-script.js' });
  const g = ctx.__get;

  const post = (body, param = {}) => JSON.parse(g('doPost')({ postData: { contents: JSON.stringify(body) }, parameter: param }).text);
  const lineText = (userId, text) => { const before = line.length; post({ events: [{ type: 'message', replyToken: 'r', source: { userId }, message: { type: 'text', text } }] }, { key: 'k' }); return line.slice(before); };
  const order = (extra = {}) => post(Object.assign({ type: 'order', name: 'Ann', phone: '0812345678', items: [{ id: Object.keys(g('MENU'))[0], qty: 1 }], pickup: { type: 'asap' } }, extra));

  return { clock, propStore, cache, cacheStore, cacheFail, lock, rows, line, lineFail, sheetFail, web, mail, stats, g, post, lineText, order,
           advance: min => { clock.now += min * 60000; } };
}

module.exports = { makeWorld };
