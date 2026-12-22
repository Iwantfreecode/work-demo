/* Pretend Google services, so Watch.gs can run in the demo page and in the tests. */
(function (root) {
  function makeServices() {
    const env = { tabs: {}, sent: [], raw: [], triggers: [], pages: {} };
    const stored = v => { env.raw.push(v); return typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v; };
    const sheet = rows => ({
      appendRow: a => rows.push(a.map(stored)),
      getLastRow: () => rows.length,
      setFrozenRows() {},
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
        setValues: v => v.forEach((line, i) => { rows[r - 1 + i] = line.map(stored); }),
      }),
    });
    const props = { LINE_TOKEN: 'demo', LINE_TO: 'demo' };
    const trigger = fn => { const b = new Proxy({}, { get: (_, k) => (k === 'create' ? () => env.triggers.push(fn) : () => b) }); return b; };
    env.services = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ({
        getSheetByName: n => (env.tabs[n] ? sheet(env.tabs[n]) : null),
        insertSheet: n => sheet(env.tabs[n] = []),
      }) },
      UrlFetchApp: { fetch: (url, o) => {
        if (url.includes('api.line.me')) { env.sent.push(JSON.parse(o.payload).messages[0].text); return { getResponseCode: () => 200, getContentText: () => '{}' }; }
        const html = env.pages[url.split('/').pop()];
        return { getResponseCode: () => (html === undefined ? 404 : 200), getContentText: () => html || '' };
      } },
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null }) },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      Utilities: { formatDate: d => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
        return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
      } },
      ScriptApp: { WeekDay: { MONDAY: 1 }, getProjectTriggers: () => env.triggers.slice(), deleteTrigger: () => env.triggers.shift(), newTrigger: trigger },
      console: { warn() {} },
    };
    return env;
  }
  if (typeof module !== 'undefined') module.exports = { makeServices };
  else root.makeServices = makeServices;
})(this);
