/**
 * Booking rules and the LINE card. Pure functions: no Google, no LINE, no page.
 * The SAME file runs in two places, so they can't disagree:
 *   - in the script (Server.gs), which decides
 *   - in the booking page, which uses it to show free times and to run the demo
 *
 * Words used here:
 *   date   '2026-12-25'            time   minutes since midnight (600 = 10:00)
 *   now    { date, min }           always Bangkok time
 *   busy   [{ date, start, end, staff: ['ton'], places: ['m1'] }]   staff ['*'] = the whole shop
 *   choice what the customer wants, checked by readChoice()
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
// Only text is a date. A list like ['2026-12-25'] looks the same once it is turned into text, but never equals a booked day,
// so a crafted request could skip every clash check.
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

function lengthText(min, lang) {
  const h = Math.floor(min / 60), m = min % 60;
  return [h ? `${h} ${lang === 'en' ? 'hr' : 'ชม.'}` : '', m ? `${m} ${lang === 'en' ? 'min' : 'นาที'}` : ''].filter(Boolean).join(' ');
}

function baht(n) {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
}

function own(obj, key) {
  return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);
}


// ---------- What the customer wants ----------

// The extra choices that go with one service.
function optionsFor(shop, svc) {
  return shop.options.filter(o => o.for.includes(svc.id));
}

// Checks what the page sent and works out length, price and deposit from the shop's own list.
// Anything the browser says about minutes or prices is ignored. null = not a real choice.
function readChoice(shop, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const svc = shop.services.find(s => s.id === raw.service);
  if (!svc) return null;
  const people = raw.people === undefined ? 1 : raw.people;
  if (!Number.isInteger(people) || people < 1 || people > shop.maxPeople) return null;

  const options = {}, level = {};
  let min = svc.min, price = svc.price;
  for (const group of optionsFor(shop, svc)) {
    const id = own(raw.options, group.id) ? raw.options[group.id] : group.choices[0].id;
    const pick = group.choices.find(c => c.id === id);
    if (!pick) return null;
    options[group.id] = pick.id;
    if (pick.level) level[group.id] = pick.level;
    min += pick.min;
    price += pick.price;
  }

  const who = raw.who === undefined ? 'any' : raw.who;
  if (who !== 'any' && !(who === 'female' && shop.askFemale) && !shop.staff.some(s => s.id === who)) return null;
  return { service: svc.id, options: options, level: level, people: people, who: who, min: min,
           price: price * people, from: Boolean(svc.from), deposit: (svc.deposit || 0) * people };
}

// Can this person do it (service and design level)?
function canDo(staff, choice) {
  return staff.can.includes(choice.service) &&
    Object.keys(choice.level).every(k => ((staff.level || {})[k] || 0) >= choice.level[k]);
}


// ---------- Free times ----------

// [opens, closes] on a day, or null when the shop is closed.
function shopHours(shop, date) {
  return own(shop.closed, date) ? null : toSpan(shop.hours[weekday(date)]);
}

function isWorking(shop, staff, date) {
  return Boolean(shopHours(shop, date)) && !staff.off.includes(weekday(date));
}

function overlaps(x, start, end) {
  return x.start < end && start < x.end;
}

// Which places a booking would use: [] when the service needs none, null when nothing is free.
function pickPlaces(shop, choice, taken) {
  const type = shop.services.find(s => s.id === choice.service).place;
  if (!type) return [];
  const all = shop.places.filter(p => p.type === type);
  const free = all.filter(p => !taken.includes(p.id));
  const pairs = [...new Set(all.filter(p => p.pair).map(p => p.pair))]
    .map(name => all.filter(p => p.pair === name))
    .filter(beds => beds.every(b => free.includes(b)));       // a private room is free only when every bed in it is
  const singles = free.filter(p => !p.pair);
  const ids = list => list.map(p => p.id);

  if (choice.people > 1 && all.some(p => p.pair)) return pairs.length && pairs[0].length >= choice.people ? ids(pairs[0]) : null;
  if (singles.length >= choice.people) return ids(singles.slice(0, choice.people));
  return choice.people === 1 && pairs.length ? ids(pairs[0]) : null;
}

// THE decision: can this choice start at this time? Returns { staff: [ids], places: [ids] } or null.
// byShop = the shop itself is moving a booking: it may ignore the notice time and the start-time grid,
// but never opening hours or somebody else's booking.
function fit(shop, busy, choice, date, start, now, byShop) {
  const hours = toDay(date) && shopHours(shop, date);
  if (!hours || !Number.isInteger(start)) return null;
  const [open, close] = hours;
  if (start < open || start + choice.min > close || start > close - (shop.lastStart || 0)) return null;

  const ahead = daysBetween(now.date, date);
  if (ahead < 0 || (ahead === 0 && start < now.min)) return null;
  if (!byShop) {
    if ((start - open) % shop.step !== 0 || ahead > shop.daysAhead) return null;
    if (ahead * 1440 + start < now.min + shop.lead) return null;
    if (ahead === 0 && shop.services.find(s => s.id === choice.service).tomorrow) return null;
  }

  const end = start + choice.min + shop.clean;
  const today = busy.filter(x => x.date === date);
  const clash = today.filter(x => overlaps(x, start, end));
  if (clash.some(x => x.staff.includes('*'))) return null;
  const takenStaff = [].concat(...clash.map(x => x.staff)), takenPlaces = [].concat(...clash.map(x => x.places));

  const free = shop.staff.filter(s => {
    if (!canDo(s, choice) || !isWorking(shop, s, date) || takenStaff.includes(s.id)) return false;
    if (choice.who === 'female' && !s.female) return false;
    const rest = toSpan(s.rest), shift = toSpan(s.hours);
    if (rest && overlaps({ start: rest[0], end: rest[1] }, start, end)) return false;
    return !shift || (start >= shift[0] && start + choice.min <= shift[1]);
  });

  // "Anyone": the person with the fewest bookings that day goes first
  const load = s => today.filter(x => x.staff.includes(s.id)).length;
  free.sort((a, b) => load(a) - load(b));
  const wanted = shop.staff.some(s => s.id === choice.who);
  if (wanted) {
    if (!free.some(s => s.id === choice.who)) return null;
    free.sort((a, b) => (b.id === choice.who) - (a.id === choice.who));
  }
  if (free.length < choice.people) return null;

  const places = pickPlaces(shop, choice, takenPlaces);
  return places && { staff: free.slice(0, choice.people).map(s => s.id), places: places };
}

// Every start time that works on one day, in minutes.
function freeTimes(shop, busy, choice, date, now) {
  const hours = shopHours(shop, date), out = [];
  if (!hours) return out;
  for (let t = hours[0]; t < hours[1]; t += shop.step) if (fit(shop, busy, choice, date, t, now)) out.push(t);
  return out;
}


// ---------- A booking's life ----------
// new → ok → here → done, or it ends as declined / cancelled / noshow / moved. It never goes backwards,
// so an old button in the chat can't undo anything.
const STATUS = {
  new:       'ใหม่ รอยืนยัน / New',
  ok:        'ยืนยันแล้ว / Confirmed',
  here:      'ลูกค้ามาแล้ว / Arrived',
  done:      'เสร็จแล้ว / Done',
  declined:  'ปฏิเสธ / Declined',
  cancelled: 'ยกเลิก / Cancelled',
  noshow:    'ไม่มา / No-show',
  moved:     'ย้ายแล้ว / Moved',
  unclear:   'อ่านสถานะไม่ได้ / Unclear',      // someone typed a word we don't know in the sheet. Never written by the script
};
const COMING = ['new', 'ok', 'unclear'];        // the visit is still ahead
const OPEN_STATUS = COMING.concat('here');

// What people type in the Status column instead of picking from the list
const STATUS_WORDS = {
  new: ['รอ', 'รอยืนยัน', 'waiting', 'pending'],
  ok: ['ok', 'confirm', 'ยืนยัน', 'คอนเฟิร์ม'],
  here: ['arrive', 'here', 'มาแล้ว', 'มาถึงแล้ว'],
  done: ['finished', 'complete', 'completed', 'เสร็จ'],
  declined: ['decline', 'reject', 'rejected', 'ปฏิเสธแล้ว', 'ไม่รับ'],
  cancelled: ['cancel', 'canceled', 'ยกเลิกแล้ว', 'ยกเลิกคิว', 'ลูกค้ายกเลิก', 'ร้านยกเลิก', 'customer cancelled', 'customer canceled'],
  noshow: ['no show', 'noshow', 'ลูกค้าไม่มา'],
  moved: ['ย้าย', 'move'],
};

// A cell of the Status column → status. A word we don't know keeps the time (better than booking it twice),
// but it is never shown to the customer as confirmed.
function readStatus(cell) {
  const t = String(cell).trim().toLowerCase().replace(/\s+/g, ' ');
  return Object.keys(STATUS).find(k => STATUS[k].toLowerCase() === t || STATUS[k].toLowerCase().split(' / ').includes(t) ||
    (STATUS_WORDS[k] || []).includes(t)) || 'unclear';
}

// What the shop can do. from = the statuses it works from, day = only from the day of the visit
const ACTIONS = {
  confirm: { th: 'ยืนยันคิว',      en: 'Confirm',     from: ['new', 'unclear'], to: 'ok' },
  decline: { th: 'ปฏิเสธ คืนเวลา', en: 'Decline',     from: ['new'],        to: 'declined' },
  deposit: { th: 'ได้รับมัดจำ',     en: 'Deposit received', from: ['ok', 'here'] },
  arrive:  { th: 'ลูกค้ามาแล้ว',    en: 'Arrived',     from: ['ok'],         to: 'here', day: true },
  noshow:  { th: 'ไม่มา',          en: 'No-show',     from: ['ok'],         to: 'noshow', day: true },
  done:    { th: 'เสร็จแล้ว',       en: 'Done',        from: ['here'],       to: 'done' },
  cancel:  { th: 'ยกเลิก',         en: 'Cancel',      from: ['ok', 'here', 'unclear'], to: 'cancelled' },
};

// Can this action be done now? A deposit only while some of it is still owed.
function canAct(b, action, now) {
  if (!own(ACTIONS, action)) return false;
  const a = ACTIONS[action];
  if (!a.from.includes(b.status) || (a.day && b.date > now.date)) return false;
  return action !== 'deposit' || owed(b) > 0;
}

function actionsFor(b, now) {
  return Object.keys(ACTIONS).filter(a => canAct(b, a, now));
}

// Does this booking still keep its time? A new one nobody answered lets go after holdHours,
// so a forgotten or fake booking can't block the shop for days.
function holdsTime(shop, b, nowMs) {
  if (b.status === 'new') return nowMs - b.bookedAt < shop.holdHours * 3600000;
  return OPEN_STATUS.includes(b.status);
}

function toBusy(shop, b) {
  return { date: b.date, start: b.start, end: b.start + b.min + shop.clean, staff: b.staff, places: b.places };
}

// Can the customer still cancel or move it online?
function canChange(shop, b, now) {
  return (b.status === 'new' || b.status === 'ok') && daysBetween(now.date, b.date) * 1440 + b.start - now.min >= shop.changeBefore;
}


// ---------- Text ----------
function nameOf(list, id, lang) {
  const x = list.find(i => i.id === id);
  return x ? x[lang] : id;                                    // someone who left the shop: show the id, never crash
}

function serviceText(shop, b, lang) {
  const svc = shop.services.find(s => s.id === b.service);
  if (!svc) return b.service;
  const extra = optionsFor(shop, svc).map(g => {
    const pick = g.choices.find(c => c.id === (b.options || {})[g.id]);
    return pick && pick !== g.choices[0] ? pick[lang] : '';
  }).filter(Boolean);
  return [svc[lang]].concat(extra).join(' + ') + (b.people > 1 ? ` × ${b.people}` : '');
}

function staffText(shop, b, lang) {
  return b.staff.map(id => nameOf(shop.staff, id, lang)).join(lang === 'en' ? ' and ' : ' กับ ');
}

function placeText(shop, b, lang) {
  return b.places.map(id => nameOf(shop.places, id, lang)).join(', ');
}

function whenText(b, lang) {
  return `${dayText(b.date, lang)} ${hhmm(b.start)}–${hhmm(b.start + b.min)}`;
}

function priceText(b, lang) {
  return lang === 'en' ? `${b.from ? 'from ' : ''}${baht(b.price)} THB` : `${b.from ? 'เริ่ม ' : ''}${baht(b.price)} บาท`;
}

// b.paid = the baht the shop really got. It stays with the booking when the customer changes to a service with another deposit.
function owed(b) {
  return Math.max(0, (b.deposit || 0) - (b.paid || 0));
}

function depositText(b, lang) {
  const t = (th, en) => (lang === 'en' ? en : th), left = owed(b);
  if (!b.paid) return b.deposit ? `${baht(b.deposit)} ${t('ยังไม่ได้รับ', 'not yet')}` : '';
  return `${t('ได้รับแล้ว', 'received')} ${baht(b.paid)}` + (left ? ` ${t('ค้าง', 'still owed')} ${baht(left)}` : '');
}

function phoneText(p) {
  return /^0\d{9}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p;
}

// The booking as plain text: the lock-screen preview, and what the shop gets if LINE refuses the card.
function bookingText(shop, b) {
  return `📅 คิว / Booking #${b.id} · ${STATUS[b.status]}\n` +
    (b.movedFrom ? `ย้ายจากคิว / Moved from #${b.movedFrom}\n` : '') +
    `${b.name} ${phoneText(b.phone)}\n${serviceText(shop, b, 'th')}\n${whenText(b, 'th')} / ${dayText(b.date, 'en')}\n` +
    `${shop.staffWord.th} / ${shop.staffWord.en}: ${staffText(shop, b, 'th')}` +
    (b.places.length ? `\nที่ / Place: ${placeText(shop, b, 'th')}` : '') +
    `\nราคา / Price: ${priceText(b, 'th')}` +
    (b.deposit || b.paid ? `\nมัดจำ / Deposit: ${depositText(b, 'th')} / ${depositText(b, 'en')}` : '') +
    (b.note ? `\nหมายเหตุ / Note: ${b.note}` : '');
}

// What a customer who connected their LINE gets, in the language they booked in.
function customerText(shop, b, what) {
  const th = b.lang !== 'en', t = (x, y) => (th ? x : y), lang = b.lang === 'en' ? 'en' : 'th';
  const head = {
    link: b.status === 'unclear' ? t('กรุณาถามร้านเรื่องคิวนี้ในแชทนี้', 'Please ask the shop about this booking in this chat') : b.status === 'new' ? t('ได้รับคำขอจองแล้ว ร้านจะยืนยันในแชทนี้', 'We have your request. The shop will confirm in this chat') : t(STATUS[b.status].split(' / ')[0], STATUS[b.status].split(' / ')[1]),
    confirm: t('✓ ร้านยืนยันคิวแล้ว', '✓ Your booking is confirmed'),
    decline: t('ขออภัย ร้านรับคิวนี้ไม่ได้ เลือกเวลาอื่นได้เลย', 'Sorry, the shop can\'t take this booking. Please pick another time'),
    cancel: t('ร้านยกเลิกคิวนี้ ทักถามได้ในแชทนี้', 'The shop cancelled this booking. Ask us here if you have questions'),
    move: t('ร้านย้ายคิวของคุณเป็นเวลาใหม่ ถ้าไม่สะดวกทักบอกได้เลย', 'The shop moved your booking to a new time. Tell us here if it doesn\'t suit you'),
    remind: t('พรุ่งนี้คุณมีนัด', 'You have a booking tomorrow'),
  }[what];
  return `${head}\n${shop.name[lang]} #${b.id}\n${serviceText(shop, b, lang)}\n${whenText(b, lang)}\n${shop.staffWord[lang]}: ${staffText(shop, b, lang)}` +
    (owed(b) && ['confirm', 'remind'].includes(what) ? `\n${t('มัดจำ', 'Deposit')} ${baht(owed(b))} ${t('บาท', 'THB')}: ${shop.depositHow[lang]}` : '');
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
// list = the list and page it was tapped in ('2026-12-25.1' or 'waiting.2'), so the script can answer with that list again.
function tap(action, b, list) {
  const a = ACTIONS[action];
  return { type: 'postback', label: a.en, data: `${action}:${b.id}${list ? ':' + list : ''}`, displayText: `✓ ${a.th} #${b.id}` };
}

function bookingCard(shop, b, now) {
  const caption = t => flexText(t, { size: 'sm', color: '#707070' });
  const field = (label, value) => ({ type: 'box', layout: 'vertical', spacing: '4px', contents: [caption(label)].concat(value.map(v => flexText(v, { weight: 'bold' }))) });

  const body = [
    { type: 'box', layout: 'vertical', spacing: '4px', contents: [
      flexText(b.name || '-', { weight: 'bold', size: 'lg' }),
      b.phone ? flexText('📞 ' + phoneText(b.phone), { color: '#1A5FB4', action: { type: 'uri', label: 'โทร / Call', uri: 'tel:' + b.phone } }) : caption('-') ] },
    field('วันเวลา / When', [whenText(b, 'th'), dayText(b.date, 'en')]),
    field('บริการ / Service', [serviceText(shop, b, 'th')].concat(serviceText(shop, b, 'en'))),
    field(`${shop.staffWord.th} / ${shop.staffWord.en}`, [staffText(shop, b, 'th') + (b.who === 'any' ? '' : b.who === 'female' ? ' (ขอผู้หญิง / asked for female)' : ' (ลูกค้าเลือก / requested)')]),
  ];
  if (b.places.length) body.push(field('ที่ / Place', [placeText(shop, b, 'th')]));
  if (b.note) body.push(field('หมายเหตุ / Note', [b.note]));
  body.push({ type: 'separator' });
  body.push({ type: 'box', layout: 'horizontal', contents: [flexText('ราคา / Price', { flex: 1 }), flexText(priceText(b, 'th'), { weight: 'bold', align: 'end', flex: 0, wrap: false })] });
  if (b.deposit || b.paid) {
    body.push({ type: 'box', layout: 'horizontal', contents: [flexText('มัดจำ / Deposit', { flex: 1 }),
      flexText(depositText(b, 'th'), { weight: 'bold', align: 'end', flex: 0, wrap: false, color: owed(b) ? '#B3261E' : '#1E7B3A' })] });
  }

  // First the next step (big), then the deposit, then the two quiet ones side by side
  const can = actionsFor(b, now), buttons = [];
  const main = ['confirm', 'arrive', 'done'].find(a => can.includes(a));
  if (main) buttons.push(flexButton(shop, `${ACTIONS[main].th} / ${ACTIONS[main].en}`, tap(main, b), true));
  if (can.includes('deposit')) buttons.push(flexButton(shop, `${ACTIONS.deposit.th} ${baht(owed(b))} / Deposit received`, tap('deposit', b), !main));
  const quiet = ['decline', 'noshow', 'cancel'].filter(a => can.includes(a));
  if (quiet.length === 1) buttons.push(flexButton(shop, `${ACTIONS[quiet[0]].th} / ${ACTIONS[quiet[0]].en}`, tap(quiet[0], b), false));
  if (quiet.length > 1) buttons.push({ type: 'box', layout: 'horizontal', spacing: '8px', contents: quiet.map(a => flexButton(shop, ACTIONS[a].th, tap(a, b), false)) });

  const head = [flexText(`คิว #${b.id} / Booking #${b.id}`, { size: 'lg', weight: 'bold', color: '#FFFFFF' }), flexText(STATUS[b.status], { size: 'sm', color: '#E4E0DA' })];
  if (b.movedFrom) head.push(flexText(`ย้ายจากคิว #${b.movedFrom} / Moved from #${b.movedFrom}`, { size: 'sm', weight: 'bold', color: '#FFFFFF' }));
  const bubble = { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: shop.theme.ink, paddingAll: '16px', spacing: '4px', contents: head },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '12px', contents: body } };
  if (buttons.length) bubble.footer = { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: '8px', contents: buttons };
  return { type: 'flex', altText: bookingText(shop, b).slice(0, 400), contents: bubble };
}

// Bookings in one list, earliest first, with one button each for the next step. list = a date or 'waiting'.
// LINE limits a card's size, so a long list has pages and a "next" button.
const LIST_MAX = 12;
function listPage(bookings, page) {
  const pages = Math.max(1, Math.ceil(bookings.length / LIST_MAX)), at = Math.min(Math.max(1, page || 1), pages);
  return { page: at, pages: pages, rows: bookings.slice((at - 1) * LIST_MAX, at * LIST_MAX) };
}

function listCard(shop, title, bookings, now, list, page) {
  const part = listPage(bookings, page);
  const row = b => {
    const can = actionsFor(b, now), next = ['confirm', 'arrive', 'done'].find(a => can.includes(a));
    const left = { type: 'box', layout: 'vertical', flex: 1, spacing: '4px', justifyContent: 'center',
      action: { type: 'postback', label: 'ดู / View', data: `view:${b.id}`, displayText: `✓ ดู #${b.id}` }, contents: [
        flexText(`${list === 'waiting' ? dayText(b.date, 'th') + ' ' : ''}${hhmm(b.start)}  ${b.name || '-'}`, { weight: 'bold', wrap: false }),
        flexText(`#${b.id} ${staffText(shop, b, 'th')} · ${serviceText(shop, b, 'th')}`, { size: 'sm', color: '#707070', wrap: false }) ] };
    const right = next
      ? { type: 'box', layout: 'vertical', width: '96px', height: '48px', justifyContent: 'center', alignItems: 'center', cornerRadius: '8px', backgroundColor: shop.theme.ink,
          action: tap(next, b, list + '.' + part.page), contents: [
            flexText({ confirm: 'ยืนยัน', arrive: 'มาแล้ว', done: 'เสร็จ' }[next], { weight: 'bold', color: '#FFFFFF', align: 'center', wrap: false }),
            flexText(ACTIONS[next].en, { size: 'xs', color: '#E4E0DA', align: 'center', wrap: false }) ] }
      : flexText('✓ ยืนยันแล้ว', { size: 'sm', color: '#1E7B3A', flex: 0, wrap: false });
    return { type: 'box', layout: 'horizontal', spacing: '12px', alignItems: 'center', contents: [left, right] };
  };
  const body = [];
  part.rows.forEach((b, i) => {
    if (i) body.push({ type: 'separator' });
    body.push(row(b));
  });
  if (!body.length) body.push(flexText('ไม่มีคิว / No bookings ✓', { weight: 'bold' }));
  if (part.pages > 1) {
    const next = part.page < part.pages ? part.page + 1 : 1;
    body.push(flexButton(shop, next > 1 ? `ดูต่อ หน้า ${next}/${part.pages} / More` : 'กลับหน้าแรก / First page',
      { type: 'postback', label: 'ดูต่อ / More', data: `list:${list}.${next}`, displayText: `✓ ${title} (${next}/${part.pages})` }, false));
  }
  return { type: 'flex', altText: `📋 ${title}: ${bookings.length}`, contents: { type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: shop.theme.ink, paddingAll: '16px', spacing: '4px', contents: [
      flexText(title, { size: 'lg', weight: 'bold', color: '#FFFFFF' }),
      flexText(`${bookings.length} คิว${part.pages > 1 ? ` · หน้า ${part.page}/${part.pages}` : ''} · อัปเดต ${hhmm(now.min)} / ${bookings.length} bookings`, { size: 'sm', color: '#E4E0DA' }) ] },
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

// Settings mistakes that would quietly lose bookings. Used by build.js and the tests. Returns a list of problems.
function checkShop(shop) {
  const bad = [];
  const ids = (list, what) => list.forEach((x, i) => {
    if (!/^[a-z][a-z0-9]*$/.test(x.id)) bad.push(`${what}: "${x.id}" must be small letters and digits`);
    if (list.findIndex(y => y.id === x.id) !== i) bad.push(`${what}: "${x.id}" is there twice`);
    if (!x.th || !x.en) bad.push(`${what} ${x.id}: needs th and en`);
  });
  ids(shop.services, 'service'); ids(shop.staff, 'staff'); ids(shop.places, 'place'); ids(shop.options, 'option');
  if (shop.hours.length !== 7) bad.push('hours needs 7 entries, Sunday first');
  shop.hours.forEach((h, i) => { if (h !== null && !toSpan(h)) bad.push(`hours ${EN_DAYS[i]}: "${h}" is not like 10:00-20:00`); });
  Object.keys(shop.closed).forEach(d => { if (!toDay(d)) bad.push(`closed: "${d}" is not a date`); });
  // A missing limit would quietly switch that protection off
  ['alerts10min', 'alertsDay', 'bookings10min', 'bookingsDay', 'openPerPhone', 'waiting'].forEach(k => {
    if (!((shop.limits || {})[k] > 0)) bad.push(`limits: ${k} is missing, see shops/salon.js`);
  });
  if (!(shop.step >= 5 && shop.step <= 240)) bad.push('step must be 5 to 240 minutes');
  shop.staff.forEach(s => {
    if (['any', 'female'].includes(s.id)) bad.push(`staff: the id "${s.id}" is reserved`);
    s.can.forEach(c => { if (!shop.services.some(x => x.id === c)) bad.push(`staff ${s.id}: no service "${c}"`); });
    if (s.rest && !toSpan(s.rest)) bad.push(`staff ${s.id}: rest "${s.rest}"`);
    if (s.hours && !toSpan(s.hours)) bad.push(`staff ${s.id}: hours "${s.hours}"`);
  });
  shop.options.forEach(o => o.for.forEach(id => { if (!shop.services.some(s => s.id === id)) bad.push(`option ${o.id}: no service "${id}"`); }));
  shop.services.forEach(s => {
    if (!(s.min > 0) || !(s.price >= 0)) bad.push(`service ${s.id}: needs min and price`);
    if (!shop.staff.some(x => x.can.includes(s.id))) bad.push(`service ${s.id}: nobody can do it`);
    if (s.place && !shop.places.some(p => p.type === s.place)) bad.push(`service ${s.id}: no place of type "${s.place}"`);
    if (s.deposit && !shop.depositHow.th) bad.push(`service ${s.id} has a deposit, but depositHow is empty`);
    // Could it be booked on a completely empty week?
    const day = '2030-01-0', empty = Object.assign({}, shop, { closed: {}, daysAhead: 14 }), c = readChoice(shop, { service: s.id });
    if (c && ![1, 2, 3, 4, 5, 6, 7].some(n => freeTimes(empty, [], c, day + n, { date: '2029-12-31', min: 0 }).length)) {
      bad.push(`service ${s.id}: never fits, even in an empty week (length, rest, opening hours?)`);
    }
  });
  return bad;
}
