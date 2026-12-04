// ========== Web order board (paid add-on) ==========
// A tablet at the counter shows the active orders and lets the shop tap Accept / Ready / Picked up / Cancel.
// The page (board.html) POSTs {type:'board', op:..., ...} to the same web app URL as the order page.
//
// How a tablet logs in (no PIN, see web-board-plan.md):
//   1. The owner types "board" (or "บอร์ด") to the LINE OA → gets a code like "K7QM-3XRP", valid 10 minutes, one use.
//   2. The tablet types the code → gets a long random token, saved on the tablet.
//   3. Every request after that sends the token.
//   "board logout" in LINE logs out every tablet at once.
//
// Why no PIN: the script URL is public. Anyone could guess a 4-6 digit PIN, or send wrong PINs on purpose
// to lock the shop out. A code that only a registered owner can make, and that dies after 10 minutes, avoids both.

const BOARD_ON = true;              // false = the add-on is off: every board request is refused, "board" in LINE does nothing
const PAIR_MIN = 10;                // a pairing code lives 10 minutes
const MAX_DEVICES = 5;              // tablets logged in at once; a 6th pushes out the oldest
const TOKEN_DAYS = 30;              // a tablet unused for 30 days is logged out
const RENEW_DAYS = 29;              // a tablet in use gets 30 fresh days once a day (one small write per tablet per day).
                                    // So "expires last" = "used most recently", and a 6th tablet pushes out the least-used one.
const BOARD_LIST_MAX = 100;         // most orders sent to the tablet in one poll
const BOARD_CACHE_SEC = 60;         // how long one read of the sheet is reused by polls
const LOGIN_CACHE_SEC = 300;        // how long the token list is reused before Script properties are read again
const CACHE_MAX_BYTES = 95000;      // CacheService holds at most 100 KB per key (bytes: a Thai letter is 3 bytes)

const PAIR_WORDS = ['board', 'บอร์ด'];
const LOGOUT_WORDS = ['board logout', 'บอร์ด ออก'];

// 32 letters and digits that can't be mixed up when read off a phone: no O/0, no I/1.
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 8;

const LOGIN_TEXT = 'ต้องเข้าสู่ระบบใหม่ / Please log in again';


// ---------- Requests from the tablet ----------
// Called by doPost for {type:'board'}. Always returns a plain object (doPost turns it into JSON).
// ok:false + login:true tells the page to show the code screen.
function handleBoard(body) {
  if (!BOARD_ON) return { ok: false, error: 'off' };

  if (body.op === 'pair') return redeemPairCode(body.code);

  // Everything else needs a valid token
  const device = checkToken(body.token);
  if (!device) return { ok: false, login: true, error: LOGIN_TEXT };

  if (body.op === 'list') return boardList();

  if (body.op === 'action') {
    const id = Number(body.id);
    if (!isAction(body.action) || !Number.isInteger(id) || id < 1) return { ok: false, error: 'bad request' };
    const result = applyAction(body.action, id);
    const answer = boardList();                     // send the fresh list back, so the tablet doesn't wait 15 s
    if (!result.order) { answer.ok = false; answer.error = result.text; }
    return answer;
  }

  return { ok: false, error: 'unknown request' };
}


// ---------- Pairing code (made from LINE) ----------
// Owner typed "board". Makes a new code (the old one stops working) and answers in the chat.
// A reply is free: it doesn't use the LINE monthly message quota.
function replyPairCode(replyToken) {
  const code = randomCode();
  const pair = { hash: sha256(code), exp: Date.now() + PAIR_MIN * 60000 };
  const saved = withLock(() => {
    props.setProperty('BOARD_PAIR', JSON.stringify(pair));
    loginCache('board-pair', pair);
    return true;
  });
  if (!saved) return reply(replyToken, BUSY_TEXT);

  const shown = code.slice(0, 4) + '-' + code.slice(4);
  reply(replyToken,
    `รหัสเข้าบอร์ด / Board code: ${shown}\n` +
    `ใช้ได้ ${PAIR_MIN} นาที ครั้งเดียว / Valid ${PAIR_MIN} minutes, one use\n` +
    `อย่าส่งต่อให้ใคร / Don't share it\n` +
    `ออกจากทุกเครื่อง: พิมพ์ "board logout" / Log out every tablet: type "board logout"`);
}

// Owner typed "board logout": every tablet is logged out, and any open code dies too.
function replyBoardLogout(replyToken) {
  const count = withLock(() => {
    const n = readTokens(true).length;
    props.deleteProperty('BOARD_TOKENS');
    props.deleteProperty('BOARD_PAIR');
    loginCache('board-tokens', []);
    loginCache('board-pair', null);
    return n;
  });
  if (count === null) return reply(replyToken, BUSY_TEXT);
  reply(replyToken, `ออกจากระบบแล้ว ${count} เครื่อง / Logged out ${count} tablet(s) ✓`);
}

// The tablet sends the code. Wrong guesses are checked WITHOUT the lock and usually without reading
// Script properties (the cache answers), so someone spamming wrong codes can't slow down real orders.
// Only a matching code takes the lock.
// There is no "too many wrong tries" rule on purpose: 1 code in 10^12 can't be guessed in 10 minutes,
// and such a rule would let a stranger kill the owner's code over and over.
function redeemPairCode(input) {
  const code = String(input || '').toUpperCase().replace(/[\s-]/g, '');
  const wrong = { ok: false, error: 'รหัสไม่ถูกต้องหรือหมดอายุ / Wrong or expired code' };
  if (code.length !== CODE_LEN) return wrong;

  const hash = sha256(code);
  const saved = readPair();
  if (!saved || saved.hash !== hash || saved.exp < Date.now()) return wrong;

  // Matching code: check it again under the lock, so two tablets typing it at the same moment can't both get in.
  const token = randomToken();
  const result = withLock(() => {
    const again = readPair(true);                         // the real value, not the cache
    if (!again || again.hash !== hash || again.exp < Date.now()) return 'used';
    props.deleteProperty('BOARD_PAIR');                   // one use: gone now
    loginCache('board-pair', null);

    const now = Date.now();
    const tokens = readTokens(true).filter(t => t.exp > now);   // drop expired ones while we're here
    // made = when it was paired (only for reading in Script properties; nothing in the code uses it)
    tokens.push({ hash: sha256(token), made: now, exp: now + TOKEN_DAYS * 86400000 });
    // Keep the 5 that expire last. A tablet in daily use keeps getting renewed, so it is never the one dropped.
    tokens.sort((a, b) => a.exp - b.exp);
    saveTokens(tokens.slice(-MAX_DEVICES));
    return 'ok';
  });
  if (result === null) return { ok: false, error: BUSY_TEXT };   // the code is still good: try again
  if (result === 'used') return wrong;
  return { ok: true, token: token };
}

// ---------- Tokens ----------
// Returns the saved device entry for a good token, or null. No lock and no write on a normal poll.
// Once a day per tablet it takes the lock to push the expiry 30 days out again.
function checkToken(token) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) return null;
  const hash = sha256(token);
  const now = Date.now();
  const device = readTokens().find(t => t.hash === hash);
  if (!device || device.exp <= now) return null;

  if (device.exp - now < RENEW_DAYS * 86400000) {
    withLock(() => {                                      // busy? fine, the next poll renews it
      const tokens = readTokens(true);
      const mine = tokens.find(t => t.hash === hash);
      if (!mine) return;                                  // logged out in the meantime
      mine.exp = now + TOKEN_DAYS * 86400000;
      saveTokens(tokens);
    });
  }
  return device;
}

// Only hashes are saved, never the tokens or codes themselves. Someone who can read the Script properties
// still can't copy a tablet's login from there.
//
// Why a cache in front: Google allows 50,000 Script property reads a day on a free account. One tablet polling
// every 15 s all day is ~5,800 polls; reading properties on each would let 3-4 tablets left on overnight use up
// the quota, and then EVERYTHING stops (orders too). So polls read the cache; properties only on a miss.
// Every write goes to both. fresh = true skips the cache (used under the lock, where the real value matters).
function readTokens(fresh) {
  return readLogin('BOARD_TOKENS', 'board-tokens', fresh) || [];
}

function readPair(fresh) {
  return readLogin('BOARD_PAIR', 'board-pair', fresh);
}

function saveTokens(tokens) {
  props.setProperty('BOARD_TOKENS', JSON.stringify(tokens));
  loginCache('board-tokens', tokens);
}

function readLogin(propName, cacheKey, fresh) {
  const cache = CacheService.getScriptCache();
  if (!fresh) {
    const hit = cache.get(cacheKey);
    if (hit) {
      try { return JSON.parse(hit).v; } catch (err) { /* broken cache entry: read the property */ }
    }
  }
  let value = null;
  try { value = JSON.parse(props.getProperty(propName) || 'null'); } catch (err) { value = null; }
  loginCache(cacheKey, value);
  return value;
}

// Wrapped as {v: ...} so "nothing saved" (null) is cached too: a stranger spamming codes when no code
// is open costs no property read either.
// If the cache write fails, the old cache entry is removed, so a logout can never be undone by a stale cache.
function loginCache(cacheKey, value) {
  const cache = CacheService.getScriptCache();
  try {
    cache.put(cacheKey, JSON.stringify({ v: value }), LOGIN_CACHE_SEC);
  } catch (err) {
    try { cache.remove(cacheKey); } catch (err2) { console.error('Board login cache stuck', err2); }
  }
}


// ---------- The list ----------
// A poll every 15 s must be cheap. The sheet is read at most once per BOARD_CACHE_SEC, or right after
// something changed (an order, a tap, a start alert bumps the version). No lock: reading never needs one.
//
// Why a version number and not just "delete the cache": a poll that started reading the sheet BEFORE a tap
// could save its old list AFTER the tap deleted the cache. With a version, that old list is saved under the
// old version, which nobody asks for any more.
function boardList() {
  const cache = CacheService.getScriptCache();
  let version = cache.get('board-ver');
  let madeVersion = false;
  if (!version) {
    version = Utilities.getUuid();
    cache.put('board-ver', version, 21600);
    madeVersion = true;
  }

  let data = null;
  const hit = cache.get('board-list-' + version);
  if (hit) {
    try { data = JSON.parse(hit); } catch (err) { data = null; }
  }
  if (!data) {
    const all = activeOrders();
    const orders = all.slice(0, BOARD_LIST_MAX).map(boardOrder);
    // lastId rides along in the cache, so a poll doesn't read Script properties for it.
    // more = how many didn't fit: the page says "+N more" instead of hiding them silently.
    data = { orders: orders, more: all.length - orders.length, lastId: Number(props.getProperty('LAST_ID') || 0) };
    // Not cached when this poll just made the version: an order arriving at the same moment could have
    // bumped it, and this list might be from before that order.
    if (!madeVersion) cacheList(cache, 'board-list-' + version, JSON.stringify(data));
  }

  // "Waiting" and the next button depend on the clock, so they are worked out fresh on every poll, not cached.
  const now = bangkokNow();
  const list = data.orders.map(o => {
    const step = stepFor(o, now.key);
    return Object.assign({}, o, {
      waiting: isWaiting(o, now.key),
      start: startKey(o),
      step: step ? step.action : null,
    });
  });
  return { ok: true, now: now.key, acceptStep: USE_ACCEPT_STEP, lastId: data.lastId, orders: list, more: data.more };
}

// Saving the list is only a speed-up: if it is too big or the cache fails, the poll still answers (just slower).
// The size check counts bytes, not letters: Thai text is 3 bytes a letter, and the cache limit is in bytes.
function cacheList(cache, key, text) {
  try {
    if (Utilities.newBlob(text).getBytes().length <= CACHE_MAX_BYTES) cache.put(key, text, BOARD_CACHE_SEC);
  } catch (err) {
    console.error('Board list not cached', err);
  }
}

// Only what the tablet needs. (time is a Date in the sheet: send it as text.)
function boardOrder(o) {
  return { id: o.id, time: cellText(o.time), name: o.name, phone: o.phone, items: o.items, total: o.total,
           pickup: o.pickup, note: o.note, status: o.status, payment: o.payment, at: o.at, alert: o.alert };
}

// Call after anything that changes orders. Polls then read the sheet once and cache the new list.
function boardChanged() {
  CacheService.getScriptCache().put('board-ver', Utilities.getUuid(), 21600);
}


// ---------- Random codes and hashes ----------
// Utilities.getUuid is made from a secure random source. Hashing it gives 32 random bytes to pick letters from.
// 256 / 32 = 8 exactly, so taking each byte "mod 32" keeps every letter equally likely.
function randomCode() {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  let code = '';
  for (let i = 0; i < CODE_LEN; i++) code += CODE_ABC[bytes[i] & 31];
  return code;
}

// Two UUIDs = 244 random bits, more than enough that nobody can guess a token.
function randomToken() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function sha256(text) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}
