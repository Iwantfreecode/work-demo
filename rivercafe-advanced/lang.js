/* EN / TH switch. English is the default (most guests are tourists).
   Any element with data-th="..." has English in the HTML and Thai in data-th.
   Same idea for data-th-alt (image text), data-th-label (screen-reader labels) and data-th-ph (placeholders).
   Parts drawn by script (custom.js, hours.js) call I18N.t(en, th) and re-draw through I18N.onChange.
   The choice is remembered in the browser. */
window.I18N = (() => {
  const TITLE = { en: document.title, th: "ขวัญน้ำ คาเฟ่ริมน้ำ | จองโต๊ะริมน้ำดูพระอาทิตย์ตก" };
  const subs = [];
  let lang = "en";
  const swap = (sel, key, get, set) => document.querySelectorAll(sel).forEach((el) => {
    const enKey = "en" + key, thKey = "th" + key;
    if (!(enKey in el.dataset)) el.dataset[enKey] = get(el);            // remember the English once
    set(el, lang === "th" ? el.dataset[thKey] : el.dataset[enKey]);
  });
  const api = {
    get lang() { return lang; },
    t: (en, th) => (lang === "th" ? th : en),
    onChange: (fn) => subs.push(fn),
    set(next) {
      lang = next === "th" ? "th" : "en";
      document.documentElement.lang = lang;
      document.querySelectorAll("[data-th]").forEach((el) => {
        if (!("en" in el.dataset)) el.dataset.en = el.innerHTML;
        el.innerHTML = lang === "th" ? el.dataset.th : el.dataset.en;
      });
      swap("[data-th-alt]", "Alt", (el) => el.alt, (el, v) => { el.alt = v; });
      swap("[data-th-label]", "Label", (el) => el.getAttribute("aria-label"), (el, v) => el.setAttribute("aria-label", v));
      swap("[data-th-ph]", "Ph", (el) => el.placeholder, (el, v) => { el.placeholder = v; });
      document.title = TITLE[lang];
      document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
      if (typeof renderHours === "function") renderHours(lang);
      subs.forEach((fn) => fn());
      try { localStorage.setItem("rivercafe-lang", lang); } catch (e) {}
    },
  };
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => api.set(b.dataset.lang)));
  return api;
})();
