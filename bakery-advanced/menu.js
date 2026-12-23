/* Nuan Bakes, Advanced: the menu by occasion from the Custom page. TH/EN comes from lang.js; the pre-order itself is order.js. */
(() => {
    /* ---------- the menu, by occasion. Edit here (a real job reads it from a Google Sheet) ---------- */
    const MENU = {
      birthday: [
        { th: "เค้กวันเกิดตามแบบ 1 ปอนด์", en: "Custom birthday cake, 1 lb", price: 790, lead: 5 },
        { th: "เค้กวันเกิดตามแบบ 2 ปอนด์", en: "Custom birthday cake, 2 lb", price: 1290, lead: 5 },
        { th: "เค้กเลเยอร์สีรุ้ง 2 ปอนด์", en: "Rainbow layer cake, 2 lb", price: 890, lead: 3, tag: ["ใหม่", "New"] },
      ],
      gifts: [
        { th: "บราวนี่หน้านิ่ม กล่อง 9 ชิ้น", en: "Fudgy brownies, box of 9", price: 320, lead: 3 },
        { th: "คุกกี้ช็อกชิป กล่อง 12 ชิ้น", en: "Choc-chip cookies, box of 12", price: 280, lead: 3 },
        { th: "คัพเค้กช็อกโกแลต กล่อง 6 ชิ้น", en: "Chocolate cupcakes, box of 6", price: 360, lead: 3 },
      ],
      everyday: [
        { th: "ทาร์ตผลไม้รวม 6 นิ้ว", en: "Mixed fruit tart, 6 in", price: 590, lead: 3, tag: ["ขายดี", "Best seller"] },
        { th: "เค้กเนยสด 1 ปอนด์", en: "Butter cake, 1 lb", price: 390, lead: 3 },
        { th: "เค้กมะพร้าวอ่อน 1 ปอนด์", en: "Young coconut cake, 1 lb", price: 420, lead: 3, out: true },
      ],
    };

    const T = (th, en) => I18N.t(th, en);

    function renderMenu() {
      Object.entries(MENU).forEach(([key, list]) => {
        document.getElementById("rows-" + key).replaceChildren(...list.map((m) => {
          const row = document.createElement("div"); row.className = "row" + (m.out ? " out" : "");
          const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = T(m.th, m.en);
          const tag = m.out ? [T("หมด", "Sold out")] : m.tag ? [T(m.tag[0], m.tag[1])] : null;
          if (tag) { const t = document.createElement("span"); t.className = "tagx"; t.textContent = tag[0]; nm.append(t); }
          const ld = document.createElement("span"); ld.className = "lead-days"; ld.textContent = T(`สั่งล่วงหน้า ${m.lead} วัน`, `${m.lead} days ahead`);
          const pr = document.createElement("span"); pr.className = "pr"; pr.textContent = m.price.toLocaleString("en-US");
          row.append(nm, ld, pr); return row;
        }));
      });
    }

    /* ---------- chips follow the chapter in view ---------- */
    const chips = [...document.querySelectorAll(".chips a")];
    const targets = chips.map((a) => document.querySelector(a.getAttribute("href")));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) chips.forEach((a, i) => a.setAttribute("aria-current", String(targets[i] === e.target)));
      }), { rootMargin: "-35% 0px -55% 0px" });
      targets.forEach((t) => t && io.observe(t));
    }

    I18N.onChange(renderMenu);
    renderMenu();
})();
