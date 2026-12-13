/* Krua Mali, Advanced: the weekday menu tabs and "every day" list from the Custom page.
   TH/EN comes from lang.js; the pre-order itself is order.js. */
(() => {
    /* ---------- the weekday menu. Edit here (a real job reads it from a Google Sheet) ---------- */
    const WEEK = [
      { d: 1, th: "ข้าวมันไก่", en: "Chicken rice (khao man gai)", price: 60, img: "khaomangai.jpg",
        dth: "ไก่ลวกนุ่ม ข้าวหุงน้ำซุป น้ำจิ้มสูตรของร้าน และแตงกวา", den: "Soft poached chicken, rice cooked in the broth, our dipping sauce and cucumber.",
        ath: "ข้าวมันไก่ เนื้อไก่ลวกหั่นบนข้าว มีน้ำจิ้มและแตงกวา", aen: "Chicken rice: sliced poached chicken on rice with dipping sauce and cucumber" },
      { d: 2, th: "ไก่ผัดผักราดข้าว", en: "Stir-fried chicken and vegetables on rice", price: 65, img: "stirfry.jpg",
        dth: "ไก่ผัดซอสกับผักสด ราดบนข้าวสวยร้อน มีแตงกวาเคียง", den: "Chicken stir-fried in sauce with fresh vegetables, on hot rice, with cucumber.",
        ath: "ไก่ผัดผักราดข้าว มีแตงกวาข้างจาน", aen: "Stir-fried chicken and vegetables on rice with cucumber" },
      { d: 3, th: "ข้าวผัดกุ้ง", en: "Prawn fried rice", price: 75, img: "friedrice.jpg",
        dth: "ข้าวผัดไฟแรง กุ้งตัวโต ไข่ และผัก มีมะนาวและพริกน้ำปลา", den: "Wok-fried rice with prawns, egg and vegetables, with lime and chilli fish sauce.",
        ath: "ข้าวผัดกุ้งบนจานขาว", aen: "Prawn fried rice on a white plate" },
      { d: 4, th: "ข้าวไข่ดาว กับข้าวประจำวัน", en: "Fried egg rice with today's side", price: 55, img: "eggrice.jpg",
        dth: "ไข่ดาวสุกกำลังดี กับข้าวห่อใบตองประจำวัน (ถามในแชทว่าวันนี้คืออะไร)", den: "A fried egg on rice with the day's wrapped side dish (ask in the chat what it is today).",
        ath: "ข้าวไข่ดาวในกล่องพลาสติกใส มีกับข้าวห่อใส่ข้างกัน", aen: "Fried egg on rice in a clear plastic box, with a wrapped side dish" },
      { d: 5, th: "ชุดกับข้าว 3 อย่าง แบ่งช่อง", en: "Three-dish box", price: 85, img: "bkk.jpg",
        dth: "ข้าวสวย กับข้าวสามอย่างที่เปลี่ยนทุกวันศุกร์ แบ่งช่องไม่ให้ซอสปนกัน", den: "Rice and three side dishes that change every Friday, in compartments so the sauces do not mix.",
        ath: "ข้าวกล่องแบ่งช่อง มีข้าว เต้าหู้ ปลาย่าง และกับข้าว", aen: "A compartment lunch box with rice, tofu, grilled fish and side dishes" },
    ];
    const ALWAYS = [
      { th: "ชุดซุป ข้าว ผักลวก", en: "Soup, rice and blanched vegetables", price: 70, tag: ["ใหม่", "New"] },
      { th: "ชุดผลไม้ตามฤดู ถ้วยเล็ก", en: "Seasonal fruit cup", price: 30 },
      { th: "น้ำดื่ม", en: "Drinking water", price: 10 },
      { th: "ชุดแกงเขียวหวานไก่", en: "Green curry chicken set", price: 80, out: true },
    ];
    const WD_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"], WD_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const WS_TH = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], WS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    let day = null;
    const T = (th, en) => I18N.t(th, en);
    const $ = (id) => document.getElementById(id);
    function bangkokToday() {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
      return Date.UTC(+p.year, +p.month - 1, +p.day);
    }
    // First open tab: today if it is a weekday, otherwise Monday
    const todayDow = new Date(bangkokToday()).getUTCDay();
    day = todayDow >= 1 && todayDow <= 5 ? todayDow : 1;

    function renderTabs() {
      const tabs = $("tabs");
      tabs.replaceChildren(...WEEK.map((w) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "tab"; b.role = "tab"; b.id = "tab-" + w.d; b.dataset.d = w.d;
        b.setAttribute("aria-selected", String(w.d === day)); b.setAttribute("aria-controls", "panel"); b.tabIndex = w.d === day ? 0 : -1;
        b.textContent = T(WS_TH[w.d], WS_EN[w.d]);
        const s = document.createElement("small"); s.textContent = w.price + " ฿"; b.append(s);
        return b;
      }));
    }
    function renderPanel() {
      const w = WEEK.find((x) => x.d === day);
      $("panel").setAttribute("aria-labelledby", "tab-" + day);
      const img = $("p-img"); img.src = "img/" + w.img; img.alt = T(w.ath, w.aen);
      $("p-when").textContent = T("วัน" + WD_TH[day], WD_EN[day]);
      $("p-name").textContent = T(w.th, w.en);
      $("p-desc").textContent = T(w.dth, w.den);
      $("p-price").textContent = w.price; $("p-unit").textContent = T("บาทต่อกล่อง", "baht a box");
      $("p-cut").textContent = T(`สั่งก่อน 15:00 ของวัน${WD_TH[day === 1 ? 0 : day - 1] === "อาทิตย์" ? "ศุกร์" : WD_TH[day - 1]}ก่อนหน้า (10 กล่องขึ้นไปสั่งก่อน 2 วัน)`,
        `Order by 15:00 the working day before (10 boxes or more: 2 days ahead)`);
      $("p-line").href = "#order";
    }
    function selectDay(d, focus) {
      day = d; renderTabs(); renderPanel();
      if (focus) $("tab-" + d).focus();
    }
    $("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) selectDay(+b.dataset.d, false); });
    $("tabs").addEventListener("keydown", (e) => {
      const i = WEEK.findIndex((w) => w.d === day);
      const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? WEEK.length - 1 : null;
      if (n === null) return;
      e.preventDefault(); selectDay(WEEK[(n + WEEK.length) % WEEK.length].d, true);
    });

    function renderAlways() {
      $("rows-always").replaceChildren(...ALWAYS.map((m) => {
        const row = document.createElement("div"); row.className = "row" + (m.out ? " out" : "");
        const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = T(m.th, m.en);
        const tag = m.out ? T("หมด", "Sold out") : m.tag ? T(m.tag[0], m.tag[1]) : null;
        if (tag) { const t = document.createElement("span"); t.className = "tagx"; t.textContent = tag; nm.append(t); }
        const ld = document.createElement("span"); ld.className = "lead-days"; ld.textContent = T("มีทุกวันทำการ", "Every working day");
        const pr = document.createElement("span"); pr.className = "pr"; pr.textContent = m.price;
        row.append(nm, ld, pr); return row;
      }));
    }

    /* ---------- chips follow the section in view ---------- */
    const chips = [...document.querySelectorAll(".chips a")];
    const targets = chips.map((a) => document.querySelector(a.getAttribute("href")));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) chips.forEach((a, i) => a.setAttribute("aria-current", String(targets[i] === e.target)));
      }), { rootMargin: "-35% 0px -55% 0px" });
      targets.forEach((t) => t && io.observe(t));
    }

    I18N.onChange(() => { renderTabs(); renderPanel(); renderAlways(); });
    renderTabs(); renderPanel(); renderAlways();
})();
