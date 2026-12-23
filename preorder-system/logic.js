/**
 * Pre-order rules and the LINE card. Pure functions: no Google, no LINE, no page.
 * The SAME file runs in two places, so they can't disagree:
 *   - in the script (server.gs), which decides
 *   - in the order page, which uses it to show free days and to run the demo
 * The time, text and card helpers are the same as in booking-system/logic.js. Fix something there? Look here too.
 *
 * Words used here:
 *   date   '2026-12-25'            time   minutes since midnight (600 = 10:00)
 *   now    { date, min }           always Bangkok time
 *   cart   what the customer wants, checked by readCart()
 *   taken  { used: { '2026-12-25': { cake: 3, '#tart': 1 } }, closed: ['2026-12-31'] }
 *          used = pieces ordered per day, by group and (with #) by item. closed = days the owner closed in LINE
 */

// ---------- Time ----------
const TH_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function hhmm(min) {
  return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
}

// '13:00', '9:30' or '13.00' → minutes. null if it isn't a time. '24:00' is allowed (closing at midnight).
function toMin(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const min = +m[1] * 60 + +m[2];
  return +m[2] < 60 && min <= 1440 ? min : null;
}

// '10:00-20:00' → [600, 1200]. null for an empty value.
function toSpan(text) {
  const [a, b] = String(text || '').split('-').map(toMin);
  return a !== null && b !== null && a !== undefined && b !== undefined && a < b ? [a, b] : null;
}

// '2026-12-25' → a Date at midnight UTC, or null if there is no such day. UTC only counts days here,
// so the time zone of the phone or the server can't move it.
// Only text is a date. A list like ['2026-12-25'] looks the same once it is turned into text, but never equals a day in the list,
// so a crafted request could skip every limit.
function toDay(date) {
  const m = typeof date === 'string' && date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

function addDays(date, n) {
  return new Date(toDay(date).getTime() + n * 86400000).toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  return Math.round((toDay(to) - toDay(from)) / 86400000);
}

function weekday(date) {
  return toDay(date).getUTCDay();
}

// lang 'th' → 'ศ. 25 ธ.ค.', 'en' → 'Fri 25 Dec'
function dayText(date, lang) {
  const d = toDay(date), w = d.getUTCDay(), m = d.getUTCMonth();
  return lang === 'en' ? `${EN_DAYS[w]} ${d.getUTCDate()} ${EN_MONTHS[m]}` : `${TH_DAYS[w]} ${d.getUTCDate()} ${TH_MONTHS[m]}`;
}

function baht(n) {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
}

function own(obj, key) {
  return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);
}

// "+66 81..." typed text → one clean line. Drops line breaks (a name could fake a line in the LINE message) and the invisible
// characters that make text run backwards. Only text counts: a list or an object becomes ''.
function oneLine(text, max) {
  return (typeof text === 'string' ? text.slice(0, 1000) : '').replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\s]+/g, ' ').trim().slice(0, max || 200);
}


// ---------- What the customer wants ----------
const ASKS = ['flavour', 'text', 'design'];
const TEXT_MAX = 40, DESIGN_MAX = 120, PLACE_MAX = 120, NOTE_MAX = 200;

function groupOf(shop, item) {
  return shop.groups.find(g => g.id === item.group);
}

// Checks what the page sent and works out the price and the days of notice from the shop's own list.
// Anything the browser says about prices or limits is ignored. null = not a real order.
function readCart(shop, raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || !raw.items.length || raw.items.length > shop.menu.length) return null;
  const items = [], details = [], counts = {}, on = [];
  let sum = 0, days = 1;
  for (const x of raw.items) {
    const m = x && typeof x === 'object' && shop.menu.find(i => i.id === x.id);
    if (!m || items.some(i => i.id === m.id) || !Number.isInteger(x.qty) || x.qty < 1) return null;
    if (m.perDay && x.qty > m.perDay) return null;
    counts[m.group] = (counts[m.group] || 0) + x.qty;
    if (counts[m.group] > groupOf(shop, m).perOrder) return null;
    const mine = readDetails(shop, m, x);
    if (!mine) return null;
    mine.forEach((d, i) => details.push(Object.assign({ id: m.id, n: i + 1 }, d)));
    items.push({ id: m.id, th: m.th, en: m.en, price: m.price, qty: x.qty, group: m.group });
    sum += m.price * x.qty;
    days = Math.max(days, m.days);
    if (m.on) on.push(m.on);
  }
  // Extras (water, fruit) only together with something else
  if (Object.keys(counts).every(id => shop.groups.find(g => g.id === id).extra)) return null;
  if (shop.big && (counts[shop.big.group] || 0) >= shop.big.from) days = Math.max(days, shop.big.days);

  const way = raw.way === undefined ? 'pickup' : raw.way;
  if (way !== 'pickup' && !(way === 'deliver' && shop.deliver)) return null;
  const place = way === 'deliver' ? oneLine(raw.place, PLACE_MAX) : '';
  if (way === 'deliver' && (place.length < 3 || mainCount(shop, counts) < shop.deliver.from)) return null;

  const pay = shop.pay.find(p => p.id === raw.pay);
  if (!pay) return null;
  const fee = way === 'deliver' ? shop.deliver.fee : 0, total = sum + fee;
  return { items: items, details: details, counts: counts, on: on, days: days, way: way, place: place, pay: pay.id, fee: fee, total: total,
           before: beforeOf(pay, total) };
}

// Baht to transfer before the day, rounded up to a full 10 baht, but never more than the total.
function beforeOf(pay, total) {
  return Math.min(total, Math.ceil(total * pay.before / 1000) * 10);
}

// Pieces that are not extras
function mainCount(shop, counts) {
  return shop.groups.filter(g => !g.extra).reduce((n, g) => n + (counts[g.id] || 0), 0);
}

// One set of answers per piece: two birthday cakes can have two different names on them. null = an answer is missing.
function readDetails(shop, item, x) {
  const ask = item.ask || [];
  if (!ask.length) return [];
  if (!Array.isArray(x.details) || x.details.length !== x.qty) return null;
  const out = [];
  for (const d of x.details) {
    if (!d || typeof d !== 'object') return null;
    const one = {};
    if (ask.includes('flavour')) {
      if (!shop.flavours.some(f => f.id === d.flavour)) return null;
      one.flavour = d.flavour;
    }
    if (ask.includes('text')) one.text = oneLine(d.text, TEXT_MAX);
    if (ask.includes('design')) one.design = oneLine(d.design, DESIGN_MAX);
    out.push(one);
  }
  return out;
}


// ---------- Which day ----------

// Why the shop is closed that day ({ th, en }), or null when it is open.
function whyClosed(shop, closed, date) {
  if (own(shop.closed, date)) return shop.closed[date];
  return closed.includes(date) || !toSpan(shop.hours[weekday(date)]) ? { th: 'ปิด', en: 'Closed' } : null;
}

// The first day this order can be ready. After the cut-off time an order counts as sent the next day (also when the shop is closed
// then: Friday evening counts as Saturday, so Monday is still possible).
function firstDay(shop, cart, now, closed) {
  let need = cart.days, date = shop.cutoff && now.min >= toMin(shop.cutoff) ? addDays(now.date, 1) : now.date;
  if (shop.count !== 'open') return addDays(date, need);
  for (let i = 0; need > 0 && i < 400; i++) {
    date = addDays(date, 1);
    if (!whyClosed(shop, closed, date)) need--;
  }
  return date;
}

// The last day (until the cut-off) on which this order can still be sent for `date`. null = that moment has passed.
function lastOrderDay(shop, cart, date, now, closed) {
  if (firstDay(shop, cart, now, closed) > date) return null;
  let d = now.date;
  while (addDays(d, 1) < date && firstDay(shop, cart, { date: addDays(d, 1), min: 0 }, closed) <= date) d = addDays(d, 1);
  return d;
}

// Two orders of 9 boxes from one person are 18 boxes for the kitchen: a big order needs its extra notice, also in parts.
// others = the orders the same phone number already has for that day.
function withOthers(shop, cart, others) {
  if (!shop.big || !cart.counts[shop.big.group]) return cart;
  const n = others.reduce((sum, o) => sum + o.items.filter(i => i.group === shop.big.group).reduce((k, i) => k + i.qty, 0), cart.counts[shop.big.group]);
  return n >= shop.big.from ? Object.assign({}, cart, { days: Math.max(cart.days, shop.big.days) }) : cart;
}

// THE decision: can this order be made for this day? '' = yes, otherwise the reason:
// closed, soon (too little notice), far, menu (an item isn't made on that weekday), full.
// byShop = the shop itself decides (confirm, move): only closed days and the daily limits count.
function dayProblem(shop, cart, date, now, taken, byShop) {
  if (!toDay(date) || date < now.date) return 'soon';
  if (whyClosed(shop, taken.closed, date)) return 'closed';
  if (!byShop) {
    if (date < firstDay(shop, cart, now, taken.closed)) return 'soon';
    if (daysBetween(now.date, date) > shop.daysAhead) return 'far';
    if (cart.on.some(days => !days.includes(weekday(date)))) return 'menu';
  }
  const used = own(taken.used, date) ? taken.used[date] : {};
  if (shop.groups.some(g => g.perDay && cart.counts[g.id] && (used[g.id] || 0) + cart.counts[g.id] > g.perDay)) return 'full';
  if (cart.items.some(i => {
    const m = shop.menu.find(x => x.id === i.id);
    return m && m.perDay && (used['#' + i.id] || 0) + i.qty > m.perDay;
  })) return 'full';
  return '';
}

// How many more of one group fit on a day. null = no limit.
function leftOn(shop, taken, date, groupId) {
  const g = shop.groups.find(x => x.id === groupId);
  return g.perDay ? Math.max(0, g.perDay - ((own(taken.used, date) ? taken.used[date][g.id] : 0) || 0)) : null;
}

// Pickup or delivery times on an open day, in minutes.
function timesOn(shop, date) {
  const hours = toSpan(shop.hours[weekday(date)]), out = [];
  if (!hours) return out;
  if (shop.rounds.length) return shop.rounds.map(toMin).filter(t => t >= hours[0] && t <= hours[1]);
  for (let t = hours[0]; t <= hours[1] - shop.lastPickup; t += shop.step) out.push(t);
  return out;
}

// Pieces per day from the orders that keep their place. blocks = places the owner took by hand, for phone orders: { date: { cake: 2 } }
function usageOf(shop, orders, nowMs, blocks) {
  const used = {}, add = (date, key, n) => { const day = used[date] || (used[date] = {}); day[key] = (day[key] || 0) + n; };
  orders.filter(o => holdsPlace(shop, o, nowMs)).forEach(o => o.items.forEach(i => { add(o.date, i.group, i.qty); add(o.date, '#' + i.id, i.qty); }));
  Object.keys(blocks || {}).forEach(date => Object.keys(blocks[date]).forEach(g => add(date, g, blocks[date][g])));
  return used;
}


// ---------- An order's life ----------
// new → ok → ready → done, or it ends as declined / cancelled / noshow. It never goes backwards,
// so an old button in the chat can't undo anything.
const STATUS = {
  new:       'ใหม่ รอยืนยัน / New',
  ok:        'ยืนยันแล้ว / Confirmed',
  ready:     'พร้อมแล้ว / Ready',
  done:      'ส่งมอบแล้ว / Handed over',
  declined:  'ปฏิเสธ / Declined',
  cancelled: 'ยกเลิก / Cancelled',
  noshow:    'ไม่มารับ / Not collected',
  unclear:   'อ่านสถานะไม่ได้ / Unclear',      // someone typed a word we don't know in the sheet. Never written by the script
};
const COMING = ['new', 'ok', 'ready', 'unclear'];        // still to be handed over

// What people type in the Status column instead of picking from the list
const STATUS_WORDS = {
  new: ['รอ', 'รอยืนยัน', 'waiting', 'pending'],
  ok: ['ok', 'confirm', 'accepted', 'ยืนยัน', 'คอนเฟิร์ม', 'รับแล้ว'],
  ready: ['เสร็จ', 'เสร็จแล้ว', 'พร้อม', 'พร้อมรับ', 'พร้อมส่ง'],
  done: ['picked up', 'delivered', 'ส่งแล้ว', 'ลูกค้ารับแล้ว', 'มารับแล้ว'],
  declined: ['decline', 'reject', 'rejected', 'ปฏิเสธแล้ว', 'ไม่รับ'],
  cancelled: ['cancel', 'canceled', 'ยกเลิกแล้ว', 'ยกเลิกออเดอร์', 'ลูกค้ายกเลิก', 'ร้านยกเลิก', 'customer cancelled', 'customer canceled'],
  noshow: ['no show', 'noshow', 'no-show', 'ไม่มา', 'ลูกค้าไม่มา'],
};

// A cell of the Status column → status. A word we don't know keeps the place (better than baking too much),
// but it is never shown to the customer as confirmed.
function readStatus(cell) {
  const t = String(cell).trim().toLowerCase().replace(/\s+/g, ' ');
  return Object.keys(STATUS).find(k => STATUS[k].toLowerCase() === t || STATUS[k].toLowerCase().split(' / ').includes(t) ||
    (STATUS_WORDS[k] || []).includes(t)) || 'unclear';
}

// What the shop can do. from = the statuses it works from, day = only from the day itself on
const ACTIONS = {
  confirm: { th: 'ยืนยันออเดอร์', en: 'Confirm',     from: ['new', 'unclear'], to: 'ok' },
  decline: { th: 'ปฏิเสธ',       en: 'Decline',     from: ['new'],         to: 'declined' },
  deposit: { th: 'ได้รับเงินโอน', en: 'Money received', from: ['ok', 'ready'] },
  ready:   { th: 'พร้อมแล้ว',    en: 'Ready',       from: ['ok'],          to: 'ready', day: true },
  done:    { th: 'ส่งมอบแล้ว',   en: 'Handed over', from: ['ok', 'ready'], to: 'done', day: true },
  settle:  { th: 'ได้รับเงินครบ', en: 'Paid in full', from: ['done'] },
  noshow:  { th: 'ไม่มารับ',      en: 'Not collected', from: ['ok', 'ready'], to: 'noshow', day: true },
  cancel:  { th: 'ยกเลิก',       en: 'Cancel',      from: ['ok', 'ready', 'unclear'], to: 'cancelled' },
};

// Can this action be done now? Money only while some of it is still owed.
function canAct(o, action, now) {
  if (!own(ACTIONS, action)) return false;
  const a = ACTIONS[action];
  if (!a.from.includes(o.status) || (a.day && o.date > now.date)) return false;
  return action === 'deposit' ? owedBefore(o) > 0 : action === 'settle' ? o.total > o.paid : true;
}

function actionsFor(o, now) {
  return Object.keys(ACTIONS).filter(a => canAct(o, a, now));
}

// The big button: what the shop does next with this order.
function nextAction(o, now) {
  return ['confirm', 'ready', 'done', 'settle'].find(a => canAct(o, a, now));
}

// Does this order still keep its place in the day? A new one nobody answered lets go after holdHours, so a forgotten or fake
// order can't fill a day for long. What was handed over or not collected was still made, so it counts.
function holdsPlace(shop, o, nowMs) {
  if (o.status === 'new') return nowMs - o.orderedAt < shop.holdHours * 3600000;
  return !['declined', 'cancelled'].includes(o.status);
}

// Can the customer still cancel online? Never after the cut-off of the day before: by then the food is being bought.
function canCancel(shop, o, now) {
  if (shop.cutoff && (daysBetween(now.date, o.date) - 1) * 1440 + toMin(shop.cutoff) <= now.min) return false;
  return (o.status === 'new' || o.status === 'ok') && daysBetween(now.date, o.date) * 1440 + o.start - now.min >= shop.cancelBefore;
}


// ---------- Text ----------
function itemText(i, lang) {
  return `${i[lang]} × ${i.qty}`;
}

function itemsText(o, lang) {
  return o.items.map(i => itemText(i, lang)).join('\n');
}

// "Custom birthday cake 1: Chocolate · “Happy birthday” · pink, one candle"
function detailText(shop, o, d, lang) {
  const i = o.items.find(x => x.id === d.id), f = shop.flavours.find(x => x.id === d.flavour);
  const said = [d.flavour ? (f ? f[lang] : d.flavour) : '', d.text ? `“${d.text}”` : '', d.design || ''].filter(Boolean);
  return said.length ? `${i ? i[lang] : d.id}${i && i.qty > 1 ? ' ' + d.n : ''}: ${said.join(' · ')}` : '';
}

function detailsText(shop, o, lang) {
  return o.details.map(d => detailText(shop, o, d, lang)).filter(Boolean);
}

function whenText(o, lang) {
  return `${dayText(o.date, lang)} ${hhmm(o.start)}`;
}

function wayText(o, lang) {
  return o.way === 'deliver' ? (lang === 'en' ? 'Delivery' : 'ให้ส่ง') : (lang === 'en' ? 'Pickup' : 'มารับเอง');
}

// "2 เค้กและทาร์ต, 1 กล่องขนม" → short: '2 ก้อน · 1 กล่อง'
function countText(shop, o, lang) {
  return shop.groups.map(g => [g, o.items.filter(i => i.group === g.id).reduce((n, i) => n + i.qty, 0)]).filter(x => x[1])
    .map(([g, n]) => `${n} ${g.unit[lang]}`).join(' · ');
}

// o.paid = the baht the shop really got so far.
function owedBefore(o) {
  return Math.max(0, o.before - o.paid);
}

function moneyText(o, lang) {
  const t = (th, en) => (lang === 'en' ? en : th), thb = t('บาท', 'THB'), rest = o.total - o.paid;
  if (!rest) return t('ได้รับเงินครบแล้ว', 'paid in full');
  if (owedBefore(o) && o.status !== 'done') return `${t('รอโอน', 'transfer')} ${baht(owedBefore(o))} ${thb}` + (rest > owedBefore(o) ? ` · ${t('วันรับ', 'on the day')} ${baht(rest - owedBefore(o))}` : '');
  return `${o.paid ? `${t('ได้รับแล้ว', 'received')} ${baht(o.paid)} · ` : ''}${o.status === 'done' ? t('ยังค้าง', 'still owed') : t('จ่ายวันรับ', 'on the day')} ${baht(rest)} ${thb}`;
}

function phoneText(p) {
  return /^0\d{9}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p;
}

// The order as plain text: the lock-screen preview, and what the shop gets if LINE refuses the card.
function orderText(shop, o) {
  return `🧾 ออเดอร์ / Order #${o.id} · ${STATUS[o.status]}\n${o.name} ${phoneText(o.phone)}\n` +
    `${wayText(o, 'th')} ${whenText(o, 'th')} / ${whenText(o, 'en')}\n` +
    o.items.map(i => '• ' + itemText(i, 'th')).join('\n') +
    detailsText(shop, o, 'th').map(d => '\n  ' + d).join('') +
    (o.place ? `\nจุดส่ง / Deliver to: ${o.place}` : '') +
    (o.note ? `\nหมายเหตุ / Note: ${o.note}` : '') +
    `\nรวม / Total: ${baht(o.total)} บาท\n${moneyText(o, 'th')} / ${moneyText(o, 'en')}`;
}

// What a customer who connected their LINE gets, in the language they ordered in.
function customerText(shop, o, what) {
  const en = o.lang === 'en', t = (x, y) => (en ? y : x), lang = en ? 'en' : 'th';
  const head = {
    link: o.status === 'unclear' ? t('กรุณาถามร้านเรื่องออเดอร์นี้ในแชทนี้', 'Please ask the shop about this order in this chat') : o.status === 'new' ? t('ได้รับออเดอร์แล้ว ร้านจะยืนยันในแชทนี้', 'We have your order. The shop will confirm in this chat') : t(STATUS[o.status].split(' / ')[0], STATUS[o.status].split(' / ')[1]),
    confirm: t('✓ ร้านยืนยันออเดอร์แล้ว', '✓ Your order is confirmed'),
    decline: t('ขออภัย ร้านรับออเดอร์นี้ไม่ได้ ทักถามได้ในแชทนี้', 'Sorry, the shop can\'t take this order. Ask us here if you have questions'),
    cancel: t('ร้านยกเลิกออเดอร์นี้ ทักถามได้ในแชทนี้', 'The shop cancelled this order. Ask us here if you have questions'),
    move: t('ร้านเปลี่ยนวันเวลาของออเดอร์นี้ ถ้าไม่สะดวกทักบอกได้เลย', 'The shop changed the day or time of this order. Tell us here if it doesn\'t suit you'),
    remind: t('พรุ่งนี้ออเดอร์ของคุณพร้อม', 'Your order is for tomorrow'),
  }[what];
  return `${head}\n${shop.name[lang]} #${o.id}\n${itemsText(o, lang)}\n${wayText(o, lang)} ${whenText(o, lang)}\n${t('รวม', 'Total')} ${baht(o.total)} ${t('บาท', 'THB')}` +
    (owedBefore(o) && ['confirm', 'remind', 'move'].includes(what) ? `\n${t('โอนก่อนวันรับ', 'To transfer before the day')} ${baht(owedBefore(o))} ${t('บาท', 'THB')}: ${shop.payHow[lang]}` : '');
}


// ---------- What to make ----------
// One day's work in one message: how many of each, the cake details, then who gets what and when.
// Only confirmed orders count. Unanswered ones are named, so nobody forgets them. LINE allows 5,000 letters.
// The customers' notes come first: an allergy must never be cut off by the length limit. Notes that don't fit are named by number.
// now, closed = to say when orders for this day can still come in. Without them that line is left out.
const COOK_MAX = 4000;      // leaves room for the evening summary around it
const NOTES_MAX = 2200;     // of those, for the notes
function cookText(shop, orders, date, blocks, now, closed) {
  const day = orders.filter(o => o.date === date), sure = day.filter(o => ['ok', 'ready', 'done', 'unclear'].includes(o.status)).sort((a, b) => a.start - b.start);
  const waiting = day.filter(o => o.status === 'new'), hand = (blocks || {})[date] || {};
  const lines = [`👩‍🍳 ${dayText(date, 'th')} / ${dayText(date, 'en')}`];
  const until = now ? openUntil(shop, date, now, closed || []) : null;
  if (until) lines.push(`⏳ ยังไม่ใช่ยอดสุดท้าย สั่งเพิ่มได้ถึง ${dayText(until, 'th')} ${shop.cutoff || '24:00'} / Not final, orders can come in until ${dayText(until, 'en')} ${shop.cutoff || '24:00'}`);
  const noted = sure.filter(o => o.note);
  if (noted.length) {
    let room = NOTES_MAX;
    const fits = o => { room -= o.note.length + 12; return room >= 0; }, more = [];
    lines.push('\n⚠️ หมายเหตุจากลูกค้า / Notes, such as allergies');
    noted.forEach(o => (fits(o) ? lines.push(`#${o.id} ${o.note}`) : more.push('#' + o.id)));
    if (more.length) lines.push(`มีหมายเหตุอีก พิมพ์ "ออเดอร์ ${more[0].slice(1)}" เพื่ออ่าน / More notes, open these orders: ${more.slice(0, 100).join(' ')}${more.length > 100 ? ' +' + (more.length - 100) : ''}`);
  }
  if (!sure.length) lines.push('ยังไม่มีออเดอร์ที่ยืนยัน / No confirmed orders yet');
  shop.groups.forEach(g => {
    const made = {}, by = Number(hand[g.id]) || 0;
    sure.forEach(o => o.items.filter(i => i.group === g.id).forEach(i => { (made[i.id] = made[i.id] || { i: i, n: 0 }).n += i.qty; }));
    const list = Object.keys(made).map(k => made[k]), sum = list.reduce((n, x) => n + x.n, 0);
    if (!sum && !by) return;
    lines.push(`\n${g.th} / ${g.en}: ${sum}${by ? ` + ${by} (กันไว้ / phone orders)` : ''}${g.perDay ? ` จาก / of ${g.perDay}` : ''}`);
    list.sort((a, b) => b.n - a.n).forEach(x => lines.push(`${x.n} × ${x.i.th}`));
  });
  const special = [];
  sure.forEach(o => detailsText(shop, o, 'th').forEach(d => special.push(`#${o.id} ${d}`)));
  if (special.length) lines.push('\nรายละเอียด / Details', ...special);
  if (sure.length) lines.push('\nรับ-ส่ง / Handing over', ...sure.map(o => lineOf(shop, o)));
  if (waiting.length) lines.push(`\n⚠️ ยังไม่ได้ยืนยัน ไม่ได้นับ / Not confirmed, not counted: ${waiting.slice(0, 20).map(o => '#' + o.id).join(' ')}`);
  let text = '', n = 0;
  while (n < lines.length && text.length + lines[n].length < COOK_MAX) text += (n ? '\n' : '') + lines[n++];
  return text + (n < lines.length ? `\n+${lines.length - n} (ดูต่อในชีต / see the Sheet)` : '');
}

// The last day on which someone can still order something for this day, or null when its list is final.
function openUntil(shop, date, now, closed) {
  if (date <= now.date || whyClosed(shop, closed, date)) return null;
  const days = shop.menu.filter(m => !groupOf(shop, m).extra && (!m.on || m.on.includes(weekday(date)))).map(m => m.days);
  return days.length ? lastOrderDay(shop, { days: Math.min(...days) }, date, now, closed) : null;
}

const NOTE_MARK = '⚠️ หมายเหตุ';       // in every list, so nobody makes the order without reading it
function lineOf(shop, o) {
  return `${hhmm(o.start)} #${o.id} ${o.name || '-'}${o.note ? ' · ' + NOTE_MARK : ''} · ${countText(shop, o, 'th')}${o.way === 'deliver' ? ` · ส่ง ${o.place || '-'}` : ''}${owedBefore(o) && o.status !== 'done' ? ' · รอโอน' : ''}`;
}


// ---------- The LINE card ----------
// The demo page draws this same card, so buyers see what the shop really gets.
function flexText(t, extra) {
  return Object.assign({ type: 'text', text: String(t), wrap: true, size: 'md', color: '#222222' }, extra);
}

// One tappable box, 48px tall. LINE sends `data` to the script; displayText shows in the chat at once.
function flexButton(shop, label, action, primary) {
  const box = { type: 'box', layout: 'vertical', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px',
    action: action, contents: [flexText(label, { weight: primary ? 'bold' : 'regular', color: primary ? '#FFFFFF' : '#555555', wrap: false })] };
  if (primary) box.backgroundColor = shop.theme.ink;
  else { box.borderWidth = '1px'; box.borderColor = '#D0D0D0'; }
  return box;
}

// ✓ at the start = "this is the echo of a tap". The script ignores such messages.
// list = the list and page it was tapped in ('2026-12-25.1', 'waiting.2' or 'owed.1'), so the script can answer with that list again.
function tap(action, o, list) {
  const a = ACTIONS[action];
  return { type: 'postback', label: a.en, data: `${action}:${o.id}${list ? ':' + list : ''}`, displayText: `✓ ${a.th} #${o.id}` };
}

function orderCard(shop, o, now) {
  const caption = t => flexText(t, { size: 'sm', color: '#707070' });
  const field = (label, value) => ({ type: 'box', layout: 'vertical', spacing: '4px', contents: [caption(label)].concat(value.map(v => flexText(v, { weight: 'bold' }))) });
  const sides = (label, value, extra) => ({ type: 'box', layout: 'horizontal', contents: [flexText(label, { flex: 1 }), flexText(value, Object.assign({ weight: 'bold', align: 'end', flex: 0, wrap: false }, extra))] });

  const body = [
    { type: 'box', layout: 'vertical', spacing: '4px', contents: [
      flexText(o.name || '-', { weight: 'bold', size: 'lg' }),
      o.phone ? flexText('📞 ' + phoneText(o.phone), { color: '#1A5FB4', action: { type: 'uri', label: 'โทร / Call', uri: 'tel:' + o.phone } }) : caption('-') ] },
    field(o.way === 'deliver' ? 'ส่งวันที่ / Deliver on' : 'มารับวันที่ / Pickup on', [whenText(o, 'th'), whenText(o, 'en')]),
  ];
  if (o.way === 'deliver') body.push(field('จุดส่ง / Deliver to', [o.place || '-']));
  body.push({ type: 'box', layout: 'vertical', spacing: '8px', contents: [caption('รายการ / Items')].concat(o.items.map(i =>
    ({ type: 'box', layout: 'horizontal', spacing: '8px', contents: [flexText(i.qty + ' ×', { weight: 'bold', flex: 0, wrap: false }), flexText(`${i.th} / ${i.en}`, { flex: 1 })] }))) });
  const special = detailsText(shop, o, 'th');
  if (special.length) body.push(field('รายละเอียด / Details', special));
  if (o.note) body.push(field('หมายเหตุ / Note', [o.note]));
  body.push({ type: 'separator' });
  if (o.fee) body.push(sides('ค่าส่ง / Delivery', `${baht(o.fee)} บาท`));
  body.push(sides('รวม / Total', `${baht(o.total)} บาท`));
  body.push(flexText(moneyText(o, 'th'), { weight: 'bold', align: 'end', color: o.total === o.paid ? '#1E7B3A' : owedBefore(o) || o.status === 'done' ? '#B3261E' : '#555555' }));

  // First the next step (big), then the money, then the quiet ones side by side
  const can = actionsFor(o, now), main = nextAction(o, now), buttons = [];
  if (main) buttons.push(flexButton(shop, `${ACTIONS[main].th}${main === 'settle' ? ' ' + baht(o.total - o.paid) : ''} / ${ACTIONS[main].en}`, tap(main, o), true));
  if (can.includes('deposit')) buttons.push(flexButton(shop, `${ACTIONS.deposit.th} ${baht(owedBefore(o))} / Money received`, tap('deposit', o), !main));
  const quiet = ['decline', 'done', 'noshow', 'cancel'].filter(a => a !== main && can.includes(a));
  if (quiet.length === 1) buttons.push(flexButton(shop, `${ACTIONS[quiet[0]].th} / ${ACTIONS[quiet[0]].en}`, tap(quiet[0], o), false));
  if (quiet.length > 1) buttons.push({ type: 'box', layout: 'horizontal', spacing: '8px', contents: quiet.map(a => flexButton(shop, ACTIONS[a].th, tap(a, o), false)) });

  const bubble = { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: shop.theme.ink, paddingAll: '16px', spacing: '4px', contents: [
      flexText(`ออเดอร์ #${o.id} / Order #${o.id}`, { size: 'lg', weight: 'bold', color: '#FFFFFF' }), flexText(STATUS[o.status], { size: 'sm', color: '#E4E0DA' })] },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body } };
  if (buttons.length) bubble.footer = { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '8px', contents: buttons };
  return { type: 'flex', altText: orderText(shop, o).slice(0, 400), contents: bubble };
}

// Orders in one list, earliest first, with one button each for the next step. list = a date, 'waiting' or 'owed'.
// LINE limits a card's size, so a long list has pages and a "next" button.
const LIST_MAX = 12;
function listPage(orders, page) {
  const pages = Math.max(1, Math.ceil(orders.length / LIST_MAX)), at = Math.min(Math.max(1, page || 1), pages);
  return { page: at, pages: pages, rows: orders.slice((at - 1) * LIST_MAX, at * LIST_MAX) };
}

function listCard(shop, title, orders, now, list, page) {
  const part = listPage(orders, page);
  const row = o => {
    const next = nextAction(o, now), far = list.length === 10 ? '' : dayText(o.date, 'th') + ' ';
    const left = { type: 'box', layout: 'vertical', flex: 1, spacing: '4px', justifyContent: 'center',
      action: { type: 'postback', label: 'ดู / View', data: `view:${o.id}`, displayText: `✓ ดู #${o.id}` }, contents: [
        flexText(`${far}${hhmm(o.start)}  ${o.name || '-'}`, { weight: 'bold', wrap: false }),
        flexText(`#${o.id} ${o.note ? NOTE_MARK + ' · ' : ''}${countText(shop, o, 'th')} · ${wayText(o, 'th')}${owedBefore(o) && o.status !== 'done' ? ' · รอโอน ' + baht(owedBefore(o)) : ''}`, { size: 'sm', color: '#707070', wrap: false }) ] };
    const right = next
      ? { type: 'box', layout: 'vertical', width: '96px', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px', backgroundColor: shop.theme.ink,
          action: tap(next, o, list + '.' + part.page), contents: [
            flexText({ confirm: 'ยืนยัน', ready: 'พร้อม', done: 'ส่งมอบ', settle: 'รับเงินครบ' }[next], { weight: 'bold', color: '#FFFFFF', align: 'center', wrap: false }),
            flexText(ACTIONS[next].en, { size: 'xs', color: '#E4E0DA', align: 'center', wrap: false }) ] }
      : flexText(o.status === 'done' ? '✓ ส่งมอบแล้ว' : '✓ ยืนยันแล้ว', { size: 'sm', color: '#1E7B3A', flex: 0, wrap: false });
    return { type: 'box', layout: 'horizontal', spacing: '12px', alignItems: 'center', contents: [left, right] };
  };
  const body = [];
  part.rows.forEach((o, i) => {
    if (i) body.push({ type: 'separator' });
    body.push(row(o));
  });
  if (!body.length) body.push(flexText('ไม่มีออเดอร์ / No orders ✓', { weight: 'bold' }));
  if (part.pages > 1) {
    const next = part.page < part.pages ? part.page + 1 : 1;
    body.push(flexButton(shop, next > 1 ? `ดูต่อ หน้า ${next}/${part.pages} / More` : 'กลับหน้าแรก / First page',
      { type: 'postback', label: 'ดูต่อ / More', data: `list:${list}.${next}`, displayText: `✓ ${title} (${next}/${part.pages})` }, false));
  }
  return { type: 'flex', altText: `📋 ${title}: ${orders.length}`, contents: { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: shop.theme.ink, paddingAll: '16px', spacing: '4px', contents: [
      flexText(title, { size: 'lg', weight: 'bold', color: '#FFFFFF' }),
      flexText(`${orders.length} ออเดอร์${part.pages > 1 ? ` · หน้า ${part.page}/${part.pages}` : ''} · อัปเดต ${hhmm(now.min)} / ${orders.length} orders`, { size: 'sm', color: '#E4E0DA' }) ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body } } };
}


// ---------- Checks shared by the page and the script ----------

// '+66 81 234 5678' (phone autofill) and Thai digits both become 0812345678. '' = not a phone number.
function readPhone(shop, text) {
  const t = String(text || '').replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0E50)).trim();
  const digits = t.replace(/\D/g, '');
  const thai = digits.replace(/^(?:00)?660?(?=\d{8,9}$)/, '0');
  if (/^0([689]\d{8}|[2-7]\d{7})$/.test(thai)) return thai;
  // Another country: a + or 00 in front, then the country code
  const abroad = digits.replace(/^00/, '');
  return shop.foreignPhones && /^(\+|00)/.test(t) && !/^66/.test(abroad) && /^[1-9]\d{7,14}$/.test(abroad) ? '+' + abroad : '';
}

// A short fingerprint of the settings. The page and the script each work it out; if they differ, one of them is old.
function settingsMark(shop) {
  let h = 5381;
  for (const c of JSON.stringify(shop)) h = (h * 33 + c.codePointAt(0)) % 2147483647;
  return h.toString(36);
}

// Settings mistakes that would quietly lose orders. Used by build.js and the tests. Returns a list of problems.
function checkShop(shop) {
  const bad = [], num = v => typeof v === 'number' && isFinite(v), whole = v => Number.isInteger(v) && v >= 0;
  const ids = (list, what) => list.forEach((x, i) => {
    if (!/^[a-z][a-z0-9]*$/.test(x.id)) bad.push(`${what}: "${x.id}" must be small letters and digits`);
    if (list.findIndex(y => y.id === x.id) !== i) bad.push(`${what}: "${x.id}" is there twice`);
    if (!x.th || !x.en) bad.push(`${what} ${x.id}: needs th and en`);
  });
  ids(shop.groups, 'group'); ids(shop.menu, 'menu'); ids(shop.flavours, 'flavour'); ids(shop.pay, 'pay');
  if (!shop.menu.length) bad.push('menu is empty');
  if (!shop.pay.length) bad.push('pay is empty');
  if (shop.hours.length !== 7) bad.push('hours needs 7 entries, Sunday first');
  shop.hours.forEach((h, i) => { if (h !== null && !toSpan(h)) bad.push(`hours ${EN_DAYS[i]}: "${h}" is not like 10:00-18:00`); });
  Object.keys(shop.closed).forEach(d => { if (!toDay(d)) bad.push(`closed: "${d}" is not a date`); });
  if (!shop.rounds.length && !(shop.step >= 5 && shop.step <= 240)) bad.push('step must be 5 to 240 minutes');
  shop.rounds.forEach(r => { if (!/^\d{2}:\d{2}$/.test(r) || toMin(r) === null) bad.push(`rounds: "${r}" is not like 11:30`); });
  if (!['days', 'open'].includes(shop.count)) bad.push("count must be 'days' or 'open'");
  if (shop.cutoff && !/^\d{2}:\d{2}$/.test(shop.cutoff)) bad.push(`cutoff: "${shop.cutoff}" is not like 15:00`);
  if (!(whole(shop.daysAhead) && shop.daysAhead >= 1 && shop.daysAhead <= 90)) bad.push('daysAhead must be 1 to 90');
  if (!(shop.holdHours >= 1)) bad.push('holdHours must be 1 or more');
  if (!whole(shop.cancelBefore) || !whole(shop.lastPickup) || !whole(shop.keepDays)) bad.push('cancelBefore, lastPickup and keepDays must be 0 or more');
  // A missing limit would quietly switch that protection off
  ['alerts10min', 'alertsDay', 'orders10min', 'ordersDay', 'openPerPhone', 'waiting'].forEach(k => {
    if (!((shop.limits || {})[k] > 0)) bad.push(`limits: ${k} is missing, see shops/bakery.js`);
  });
  shop.groups.forEach(g => {
    if (!g.unit || !g.unit.th || !g.unit.en) bad.push(`group ${g.id}: needs unit with th and en`);
    if (!whole(g.perDay)) bad.push(`group ${g.id}: perDay must be a number, 0 = no limit`);
    if (!(whole(g.perOrder) && g.perOrder >= 1)) bad.push(`group ${g.id}: perOrder must be 1 or more`);
    if (g.perDay && g.perOrder > g.perDay) bad.push(`group ${g.id}: perOrder is more than perDay`);
  });
  if (shop.groups.every(g => g.extra)) bad.push('groups: every group is an extra, so nothing can be ordered');
  if (shop.big && (!shop.groups.some(g => g.id === shop.big.group) || !(shop.big.from >= 1) || !(shop.big.days >= 1))) bad.push('big needs a group, from and days');
  if (shop.deliver && (!shop.deliver.th || !shop.deliver.en || !whole(shop.deliver.fee) || !(shop.deliver.from >= 1))) bad.push('deliver needs th, en, fee and from');
  shop.pay.forEach(p => { if (!num(p.before) || p.before < 0 || p.before > 100) bad.push(`pay ${p.id}: before is a percent, 0 to 100`); });
  if (shop.pay.some(p => p.before) && !(shop.payHow.th && shop.payHow.en)) bad.push('payHow is empty, but some orders are paid by transfer');
  if (!whole(shop.summaryHour) || shop.summaryHour > 23) bad.push('summaryHour must be an hour, 0 to 23');
  // Google runs the evening message in the hour after summaryHour. Before the cut-off, more orders could still come in after it
  if (shop.cutoff && shop.summaryHour * 60 < toMin(shop.cutoff)) bad.push(`summaryHour must not be before the cut-off (${shop.cutoff}): the cook list would not be final`);
  const open = [0, 1, 2, 3, 4, 5, 6].filter(d => toSpan(shop.hours[d]));
  if (!open.length) bad.push('hours: closed every day');
  const span = d => toSpan(shop.hours[d]);
  (shop.rounds || []).forEach(r => { if (!open.some(d => toMin(r) >= span(d)[0] && toMin(r) <= span(d)[1])) bad.push(`rounds: ${r} never fits the opening hours`); });
  open.forEach(d => { if (!timesOn(shop, '2030-01-0' + (d + 6 > 9 ? d - 1 : d + 6)).length) bad.push(`${EN_DAYS[d]}: open, but no pickup time fits`); });
  shop.menu.forEach(m => {
    if (!shop.groups.some(g => g.id === m.group)) bad.push(`menu ${m.id}: no group "${m.group}"`);
    if (!whole(m.price) || !m.price) bad.push(`menu ${m.id}: needs a whole price`);
    if (!whole(m.days) || m.days < 1) bad.push(`menu ${m.id}: days must be 1 or more. Same-day orders are what order-system/ is for`);
    if (m.days > shop.daysAhead) bad.push(`menu ${m.id}: needs ${m.days} days, but customers can only order ${shop.daysAhead} days ahead`);
    (m.ask || []).forEach(a => { if (!ASKS.includes(a)) bad.push(`menu ${m.id}: ask "${a}" is not one of ${ASKS.join(', ')}`); });
    if ((m.ask || []).includes('flavour') && !shop.flavours.length) bad.push(`menu ${m.id}: asks for a flavour, but flavours is empty`);
    if (m.on && !(Array.isArray(m.on) && m.on.some(d => open.includes(d)))) bad.push(`menu ${m.id}: on has no day when the shop is open`);
  });
  return bad;
}
