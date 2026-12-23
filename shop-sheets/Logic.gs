// Shop rules shared by the spreadsheet script (Code.gs), the web demo (index.html) and the tests.
// Plain JavaScript only: no Google services in this file.
var Shop = (function () {
  var SELL = 'ขาย', RECEIVE = 'รับเข้า', ADJUST = 'ปรับยอด';
  var EXPENSE = 'รายจ่าย', INCOME = 'รายรับ';

  // How a row changes the stock count.
  function delta(m) {
    var q = Number(m.qty) || 0;
    if (m.type === SELL) return -q;
    if (m.type === RECEIVE || m.type === ADJUST) return q;
    return 0;
  }

  function stock(products, moves) {
    var s = {};
    products.forEach(function (p) { s[p.code] = Number(p.opening) || 0; });
    moves.forEach(function (m) { if (m.code in s) s[m.code] += delta(m); });
    return s;
  }

  function status(qty, min) {
    if (qty < 0) return 'ติดลบ';
    if (qty === 0) return 'หมด';
    return qty <= min ? 'ใกล้หมด' : 'พอ';
  }

  // Suggested order: fill back up to twice the minimum.
  function lowItems(products, moves) {
    var s = stock(products, moves);
    return products.filter(function (p) { return s[p.code] <= p.min; }).map(function (p) {
      return { code: p.code, name: p.name, unit: p.unit, qty: s[p.code], min: p.min,
        order: Math.max(p.min * 2 - s[p.code], 0), status: status(s[p.code], p.min) };
    });
  }

  // prefix is 'YYYY-MM' for a month or 'YYYY-MM-DD' for one day.
  function summary(products, moves, money, prefix) {
    var r = { sales: 0, cogs: 0, purchases: 0, expenses: 0, income: 0, bills: 0, daily: {}, top: [], byCategory: {} };
    var names = {}, sold = {};
    products.forEach(function (p) { names[p.code] = p.name; });
    moves.forEach(function (m) {
      if (String(m.date).indexOf(prefix) !== 0) return;
      var amount = (Number(m.qty) || 0) * (Number(m.price) || 0);
      if (m.type === SELL) {
        r.sales += amount;
        r.cogs += (Number(m.qty) || 0) * (Number(m.cost) || 0);
        r.daily[m.date] = (r.daily[m.date] || 0) + amount;
        var t = sold[m.code] || (sold[m.code] = { code: m.code, name: names[m.code] || m.code, qty: 0, amount: 0 });
        t.qty += Number(m.qty) || 0;
        t.amount += amount;
      } else if (m.type === RECEIVE) {
        r.purchases += amount;
      }
    });
    money.forEach(function (x) {
      if (String(x.date).indexOf(prefix) !== 0) return;
      var a = Number(x.amount) || 0;
      if (x.type === EXPENSE) { r.expenses += a; r.byCategory[x.cat] = (r.byCategory[x.cat] || 0) + a; }
      else if (x.type === INCOME) r.income += a;
    });
    r.profit = r.sales - r.cogs + r.income - r.expenses;
    r.cashIn = r.sales + r.income;
    r.cashOut = r.purchases + r.expenses;
    r.top = Object.keys(sold).map(function (k) { return sold[k]; })
      .sort(function (a, b) { return b.amount - a.amount; });
    return r;
  }

  function num(n) {
    var s = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s;
  }
  function baht(n) { return (n < 0 ? '-฿' : '฿') + num(Math.abs(n)); }

  function itemLine(i) {
    var left = i.qty <= 0 ? (i.qty < 0 ? 'ยอดติดลบ ' + i.qty : 'หมดแล้ว') : 'เหลือ ' + i.qty + ' ' + i.unit;
    return '• ' + i.name + ' ' + left + (i.order ? ' (ควรสั่ง ' + i.order + ')' : '');
  }

  function alertText(items, shopName) {
    return '⚠️ ของใกล้หมด · ' + shopName + '\n' + items.map(itemLine).join('\n');
  }

  function dailyText(products, moves, money, date, shopName) {
    var d = summary(products, moves, money, date);
    var low = lowItems(products, moves);
    var lines = ['📋 สรุปวันนี้ · ' + shopName,
      'ยอดขาย ' + baht(d.sales),
      'กำไรจากการขาย ' + baht(d.sales - d.cogs)];
    if (d.expenses) lines.push('รายจ่ายวันนี้ ' + baht(d.expenses));
    if (low.length) { lines.push('', 'ต้องสั่งเพิ่ม ' + low.length + ' รายการ'); low.forEach(function (i) { lines.push(itemLine(i)); }); }
    else lines.push('', 'สต๊อกพอทุกรายการ ✅');
    return lines.join('\n');
  }

  // Alert once per item when it gets low, and once more when it runs out.
  // Returns the items to send now and the keys to remember.
  function newAlerts(low, remembered) {
    var keys = [], fresh = [];
    low.forEach(function (i) {
      var key = i.code + (i.qty <= 0 ? ':out' : '');
      keys.push(key);
      var known = remembered.indexOf(key) >= 0 || (i.qty > 0 && remembered.indexOf(i.code + ':out') >= 0);
      if (!known) fresh.push(i);
    });
    return { items: fresh, keys: keys };
  }

  // ---- Fictional sample data (pet shop "อุ้งเท้า") ----
  var SHOP_NAME = 'อุ้งเท้า เพ็ทช็อป';
  // code, name, category, unit, cost, price, minimum, stock left at the end of the sample, sales weight
  var CATALOG = [
    ['P01', 'อาหารแมวเม็ด 1.2 กก.', 'อาหาร', 'ถุง', 145, 195, 6, 14, 5],
    ['P02', 'อาหารเปียกทูน่า 70 ก.', 'อาหาร', 'ซอง', 11, 18, 40, 96, 10],
    ['P03', 'ทรายแมวเต้าหู้ 6 ลิตร', 'ของใช้', 'ถุง', 95, 149, 8, 9, 7],
    ['P04', 'ขนมแมวเลีย (แพ็ก 4)', 'ขนม', 'แพ็ก', 28, 45, 15, 31, 8],
    ['P05', 'อาหารสุนัขเม็ด 3 กก.', 'อาหาร', 'ถุง', 320, 420, 4, 3, 2],
    ['P06', 'สันในไก่อบแห้ง', 'ขนม', 'ซอง', 42, 69, 10, 22, 5],
    ['P07', 'แชมพูสุนัข 500 มล.', 'ของใช้', 'ขวด', 85, 139, 4, 7, 2],
    ['P08', 'ปลอกคอกระดิ่ง', 'อุปกรณ์', 'ชิ้น', 22, 49, 10, 18, 3],
    ['P09', 'ไม้ตกแมวขนนก', 'ของเล่น', 'ชิ้น', 25, 59, 6, 0, 3],
    ['P10', 'แผ่นรองซับ 50 แผ่น', 'ของใช้', 'ห่อ', 135, 199, 5, 12, 3],
    ['P11', 'กรรไกรตัดเล็บ', 'อุปกรณ์', 'ชิ้น', 38, 89, 3, 6, 1],
    ['P12', 'นมแพะ 400 มล.', 'อาหาร', 'ขวด', 48, 75, 8, 17, 4]
  ];
  var MONTHLY = [
    [1, 'ค่าเช่า', 'ค่าเช่าหน้าร้าน', 4500],
    [3, 'ถุงและบรรจุ', 'ถุงกระดาษ', 320],
    [5, 'น้ำและไฟ', 'ค่าไฟเดือนก่อน', 870],
    [6, 'น้ำและไฟ', 'ค่าน้ำ', 145],
    [7, 'ค่าแรง', 'น้องพาร์ตไทม์', 1200],
    [10, 'ค่าส่ง', 'ส่งของให้ลูกค้า', 260],
    [14, 'ค่าแรง', 'น้องพาร์ตไทม์', 1200],
    [18, 'โฆษณา', 'บูสต์โพสต์', 300],
    [21, 'ค่าแรง', 'น้องพาร์ตไทม์', 1200]
  ];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Same input date gives the same data: every day of that month up to that date.
  function sample(today) {
    var seed = 20261223;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    var month = today.slice(0, 8), days = Number(today.slice(8, 10));
    var products = CATALOG.map(function (c) {
      return { code: c[0], name: c[1], cat: c[2], unit: c[3], cost: c[4], price: c[5], min: c[6], opening: 0 };
    });
    var total = CATALOG.reduce(function (a, c) { return a + c[8]; }, 0);
    var moves = [], money = [];
    function pick() {
      var r = rand() * total;
      for (var i = 0; i < CATALOG.length; i++) { r -= CATALOG[i][8]; if (r <= 0) return products[i]; }
      return products[0];
    }
    for (var d = 1; d <= days; d++) {
      var date = month + pad(d);
      if (d === 9 || d === 17) {
        ['P01', 'P02', 'P03', 'P04'].forEach(function (code) {
          var p = products.filter(function (x) { return x.code === code; })[0];
          moves.push({ date: date, type: RECEIVE, code: code, qty: code === 'P02' ? 96 : 12, price: p.cost, cost: p.cost });
        });
      }
      var bills = 11 + Math.floor(rand() * 7);
      for (var b = 0; b < bills; b++) {
        var p = pick();
        var qty = p.code === 'P02' ? 2 + Math.floor(rand() * 7) : (rand() < 0.2 ? 2 : 1);
        moves.push({ date: date, type: SELL, code: p.code, qty: qty, price: p.price, cost: p.cost });
      }
    }
    MONTHLY.forEach(function (e) {
      if (e[0] <= days) money.push({ date: month + pad(e[0]), type: EXPENSE, cat: e[1], note: e[2], amount: e[3] });
    });
    // Choose opening stock so the sample ends on the levels above and never goes negative.
    products.forEach(function (p, i) {
      var running = 0, lowest = 0;
      moves.forEach(function (m) { if (m.code === p.code) { running += delta(m); if (running < lowest) lowest = running; } });
      var opening = CATALOG[i][7] - running;
      if (opening + lowest < 0) {
        var extra = -(opening + lowest);
        opening += extra;
        // Count the surplus as a stock-take correction on the last day.
        moves.push({ date: today, type: ADJUST, code: p.code, qty: -extra, price: 0, cost: p.cost });
      }
      p.opening = opening;
    });
    return { shop: SHOP_NAME, products: products, moves: moves, money: money };
  }

  return { SELL: SELL, RECEIVE: RECEIVE, ADJUST: ADJUST, EXPENSE: EXPENSE, INCOME: INCOME, SHOP_NAME: SHOP_NAME,
    delta: delta, stock: stock, status: status, lowItems: lowItems, summary: summary, num: num, baht: baht,
    alertText: alertText, dailyText: dailyText, newAlerts: newAlerts, sample: sample };
})();
