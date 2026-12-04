/* TH / EN switch. Thai is the default; ?lang=en opens English. Nothing is stored in the browser.
   Static text: every Thai text node is looked up in EN below (exact match, spaces collapsed).
   Longer paragraphs carry their English in a data-en-html attribute. Parts built by script (order.js,
   hours.js) call t(th, en) and re-draw when the language changes. */
(() => {
  const EN = {
    'ตัวอย่างแพ็กเกจ Advanced ฿5,900 · ลองสั่งจริงในหน้านี้ (โหมดตัวอย่าง ไม่ได้ส่งไปร้านจริง)': 'Advanced package demo ฿5,900 · try the pre-order on this page (demo mode, nothing is sent to a real shop)',
    'ดูว่าได้อะไรบ้าง': "See what's included", 'เมนู': 'Menu', 'ฝั่งร้าน': 'Shop side', 'ที่ตั้ง เวลาเปิด': 'Find us · hours',
    'สั่งล่วงหน้า': 'Pre-order', 'โอเลี้ยงถุงผ้า กาแฟสด ตั้งแต่ ๒๕๕๗': 'Cloth-filter oliang and fresh coffee since 2014',
    'เวลาเปิดและแผนที่': 'Hours and map', 'สั่งล่วงหน้า รับที่ร้าน': 'Order ahead, pick up in store', 'ไม่ต้องต่อคิว จ่ายตอนรับ': 'No queue, pay at pickup',
    'เมนูประจำร้าน': 'Our menu', 'แก้ว 16 ออนซ์ หวานน้อยบอกได้': '16 oz cups. Ask for less sweet any time.', 'ขายดี': 'Best seller',
    'โอเลี้ยง': 'Oliang', 'กาแฟเย็นแก้วโหล': 'Iced coffee in a jar', 'ชาไทย': 'Thai tea', 'ชามะนาว': 'Lemon tea', 'อเมริกาโน่': 'Americano',
    'ลาเต้ร้อน': 'Hot latte', 'ลาเต้เย็น': 'Iced latte', 'โกโก้เย็น': 'Iced cocoa',
    'เลือกแก้ว เลือกเวลา กดส่ง ร้านได้ออเดอร์ใน LINE ทันที ลองกดดูได้เลย ไม่ได้ส่งไปร้านจริง': 'Pick your cups, pick a time, tap send. The shop gets the order in LINE instantly. Try it: nothing goes to a real shop.',
    'แบบง่าย': 'Simple', 'รับเลยอย่างเดียว ร้านกด 2 ขั้น': 'ASAP only, shop taps 2 steps', 'แบบเต็ม': 'Full', 'สั่งล่วงหน้าได้ ร้านกด 3 ขั้น': 'Order for later too, shop taps 3 steps',
    'เลือกเมนู': 'Choose drinks', 'เวลารับ': 'Pickup', 'รับเลย': 'Now', 'วันที่': 'Date', 'เวลา': 'Time', 'ชื่อ': 'Name', 'เบอร์โทร': 'Phone',
    'หมายเหตุ (ถ้ามี)': 'Note (optional)', 'ส่งออเดอร์': 'Send order',
    'ฝั่งร้าน: ออเดอร์มาเป็นการ์ดใน LINE': 'Shop side: orders arrive as cards in LINE',
    'ลูกค้ากดส่ง ร้านได้การ์ดใน LINE ทันที มีชื่อ เบอร์ เมนู ยอด และเวลารับ': 'The customer taps send and the shop gets a card in LINE at once: name, phone, drinks, total and pickup time.',
    'ร้านกดปุ่มบนการ์ด ไม่ต้องพิมพ์ แล้วสถานะอัปเดตให้เอง': 'The shop taps a button on the card. No typing, and the status updates itself.',
    'ออเดอร์ล่วงหน้า: การ์ดแรกมาทันที ร้านปฏิเสธได้ล่วงหน้า การ์ดที่สองมาก่อนเวลารับ 15 นาที พร้อมปุ่ม "พร้อมรับ"': 'Orders for later: the first card comes at once so the shop can say no ahead of time. A second card comes 15 minutes before pickup with the "Ready" button.',
    'ทุกออเดอร์ลง Google Sheets และมีสรุปยอดรายวันส่งใน LINE': 'Every order is saved in Google Sheets, and a daily summary is sent in LINE.',
    'ลองสั่งด้านบน แล้วกดปุ่มในจอโทรศัพท์นี้ดู นี่คือการ์ดหน้าตาเดียวกับระบบจริง': 'Place an order above, then tap the buttons on this phone. The card looks the same as the real system.',
    'ร้านเลือกได้ว่าจะใช้ขั้น "ยืนยัน" หรือข้าม (แบบง่าย)': 'The shop can use the "Accept" step or skip it (Simple).',
    'ภาพจริงจาก LINE (บัญชีทดสอบ): รายการออเดอร์ที่ค้างและคำสั่งของร้าน': "A real screenshot from LINE (test account): the active order list and the shop's commands",
    'กาแฟเหมือนเดิม · LINE ของร้าน': "Kafae Muean Doem · the shop's LINE",
    'ออเดอร์ตรงเข้าร้าน ไม่โดนหัก GP': 'Orders go straight to the shop. No GP cut.',
    'ลูกค้าสั่งผ่านเว็บของร้านเอง ไม่ผ่านแอปส่งอาหาร ร้านจึงไม่เสียค่าคอมมิชชันต่อออเดอร์ ตัวอย่างคำนวณ (ตัวเลขสมมติ):': "Customers order on the shop's own site, not through a delivery app, so there is no commission per order. Example (made-up numbers):",
    'ออเดอร์ 100 แก้ว × 55 ฿': '100 cups × ฿55', '5,500 ฿': '฿5,500', 'แอปส่งอาหาร หักสมมติ 30%': 'Delivery app, assumed 30% cut', '−1,650 ฿': '−฿1,650',
    'สั่งผ่านเว็บร้านเอง': "Ordered on the shop's own site", 'อัตรา GP ของแต่ละแอปต่างกัน ให้ร้านใส่ตัวเลขของตัวเอง': "Each app's GP rate is different. The shop uses its own number.",
    'ไม่มีค่ารายเดือนกับเรา เว็บเป็นของร้าน ข้อควรรู้:': 'No monthly fee from us, and the site belongs to the shop. Good to know:',
    '• ข้อความ LINE แจ้งเตือนนับในโควตาฟรีของ LINE OA ของร้าน (ร้านเล็กพอใช้ ดูตัวเลขจริงใน LINE OA Manager)': "• LINE alert messages count against the shop's free LINE OA quota (enough for a small shop; check the real number in LINE OA Manager).",
    '• ชำระเงินตอนรับที่ร้าน PromptPay QR เป็นส่วนเสริม': '• Pay at pickup. PromptPay QR is an add-on.',
    'เริ่มจากรถเข็นหน้าซอย': 'It started with a cart at the end of the soi', 'มาที่ร้าน': 'Visit us', 'ทางออก 1': 'Exit 1',
    'สั่งและติดต่อ': 'Order and contact', 'แอดไลน์ ถามร้าน': 'Add us on LINE', 'สั่ง LINE MAN': 'Order on LINE MAN', 'สั่ง Grab': 'Order on Grab',
    'เปิดใน Google Maps': 'Open in Google Maps', 'เวลาเปิด': 'Opening hours', 'จันทร์–ศุกร์': 'Mon–Fri', 'เสาร์': 'Sat', 'อาทิตย์': 'Sun', 'ปิด': 'Closed',
    'แพ็กเกจ Advanced': 'Advanced package', 'ทุกอย่างของแพ็กเกจ Custom บวกระบบสั่งล่วงหน้าผ่าน LINE': 'Everything in Custom, plus pre-orders through LINE.',
    'ได้อะไรบ้าง': "What's included", 'เว็บดีไซน์เฉพาะร้าน ภาษาไทย/อังกฤษ มือถือใช้ดี': 'A site designed for the shop, Thai and English, good on phones',
    'หน้าสั่งล่วงหน้า รับเลยหรือเลือกวันเวลา': 'Pre-order page: now, or pick a day and time', 'การ์ดออเดอร์ใน LINE มีปุ่มรับ / พร้อมรับ': 'Order cards in LINE with Accept / Ready buttons',
    'รายการออเดอร์ใน LINE และสรุปยอดรายวัน': 'Order list in LINE and a daily summary', 'บันทึกออเดอร์ลง Google Sheets': 'Orders saved to Google Sheets', 'โดเมนปีแรกรวมแล้ว': 'First-year domain included',
    'ร้านส่งให้': 'The shop sends us', 'ชื่อร้าน เมนู ราคา เวลาเปิด ที่อยู่': 'Shop name, menu, prices, hours, address', 'รูปร้านและเครื่องดื่ม': 'Photos of the shop and drinks',
    'LINE OA ของร้าน (ช่วยตั้งค่าได้ เสนอราคาแยก)': "The shop's LINE OA (we can help set it up, quoted separately)",
    'ระยะเวลาส่งงานแจ้งในใบเสนอราคาตามขอบเขต แก้ได้ไม่จำกัดภายในขอบเขตงาน 30 วัน เว็บและระบบเป็นของร้าน ไม่มีค่ารายเดือน': 'Delivery time is stated in the quote, based on scope. Unlimited revisions within the brief for 30 days. The site and system belong to the shop. No monthly fee.',
    'เหมือนเดิม ซอยเกษมสันต์ 2 ปทุมวัน กรุงเทพฯ': 'Muean Doem, Soi Kasemsan 2, Pathum Wan, Bangkok',
    'เว็บตัวอย่าง ร้าน ชื่อ และเรื่องราวแต่งขึ้น การสั่งในหน้านี้เป็นโหมดตัวอย่าง ไม่ส่งข้อมูลไปที่ไหน รูปจาก Wikimedia Commons ปรับสีแล้ว โดย Shixart1985 (CC BY 2.0), Kim Sanso (CC0), T.Tseng (CC BY 2.0), Chainwit. (CC BY-SA 4.0), Vyacheslav Argenberg (CC BY 4.0)':
      'Demo site. The shop, name and story are made up. Ordering on this page is a demo and sends no data anywhere. Photos from Wikimedia Commons, colour-adjusted, by Shixart1985 (CC BY 2.0), Kim Sanso (CC0), T.Tseng (CC BY 2.0), Chainwit. (CC BY-SA 4.0), Vyacheslav Argenberg (CC BY 4.0)',
    'แผนที่': 'Map',
  };
  const ATTR = {
    'ส่วนของหน้า': 'Page sections', 'หน้าเคาน์เตอร์ร้าน กำลังชงกาแฟ': 'The shop counter, coffee being made', 'โอเลี้ยง': 'Oliang',
    'กาแฟเย็นแก้วโหล': 'Iced coffee in a jar', 'ลาเต้เย็น': 'Iced latte', 'ลาเต้ร้อน': 'Hot latte', 'เลือกแบบที่ร้านใช้': 'Choose the version the shop uses',
    'เวลารับ': 'Pickup', 'เช่น หวานน้อย': 'e.g. less sweet', 'จำลอง LINE ของร้าน': "Simulated LINE chat of the shop",
    'ภาพจริงจาก LINE ของร้านทดสอบ: รายการออเดอร์ที่ค้างพร้อมปุ่มรับแล้ว และรายการคำสั่ง': 'Real LINE screenshot from the test shop: the active order list with Picked up buttons, and the command list',
    'กดผงกาแฟลงด้ามชง': 'Tamping coffee into the portafilter', 'แผนที่ร้านกาแฟเหมือนเดิม': 'Map of the café', 'ปุ่มลัด': 'Quick buttons',
  };
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const orig = new WeakMap(), origAttr = new WeakMap(), origHtml = new WeakMap();
  const listeners = [];
  let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "th";

  const t = (th, en) => (lang === "en" ? en : th);
  function apply() {
    document.documentElement.lang = lang;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode()); ) {
      const p = n.parentElement;
      if (!p || p.closest("script,style,[data-dyn],[data-en-html]")) continue;
      if (!orig.has(n)) { if (!/[฀-๿]/.test(n.nodeValue)) continue; orig.set(n, n.nodeValue); }
      const th = orig.get(n), key = norm(th);
      const en = p.dataset.en || EN[key];
      const lead = th.match(/^\s*/)[0], trail = th.match(/\s*$/)[0];
      n.nodeValue = lang === "en" && en ? lead + en + trail : th;
    }
    document.querySelectorAll("[data-en-html]").forEach((el) => {
      if (!origHtml.has(el)) origHtml.set(el, el.innerHTML);
      el.innerHTML = lang === "en" ? el.dataset.enHtml : origHtml.get(el);
    });
    document.querySelectorAll("[alt],[aria-label],[title],[placeholder]").forEach((el) => {
      ["alt", "aria-label", "title", "placeholder"].forEach((a) => {
        if (!el.hasAttribute(a)) return;
        const o = origAttr.get(el) || {}; if (!(a in o)) { o[a] = el.getAttribute(a); origAttr.set(el, o); }
        el.setAttribute(a, lang === "en" && ATTR[o[a]] ? ATTR[o[a]] : o[a]);
      });
    });
    document.querySelectorAll("[data-lang-btn]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.langBtn === lang)));
    listeners.forEach((f) => f(lang));
  }
  function setLang(l) { lang = l; apply(); }
  window.I18N = { t, setLang, get lang() { return lang; }, onChange: (f) => listeners.push(f), apply };
  document.querySelectorAll("[data-lang-btn]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.langBtn)));
})();
