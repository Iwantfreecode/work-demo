/* TH / EN switch. Thai is the default. Any element with data-en="..." has Thai in the HTML and English in data-en.
   Same idea for data-en-alt (image text), data-en-label (screen-reader labels) and data-en-ph (placeholders).
   Parts drawn by script (order.js, hours.js) call I18N.t(th, en) and re-draw through I18N.onChange.
   The choice is remembered in the browser. */
window.I18N = (() => {
  const TITLE = { th: document.title, en: "Nuan Bakes | Order cakes online, pick your day, Nonthaburi" };
  const subs = [];
  let lang = "th";
  const api = {
    get lang() { return lang; },
    t: (th, en) => (lang === "en" ? en : th),
    onChange: (fn) => subs.push(fn),
    set(next) {
      lang = next === "en" ? "en" : "th";
      document.documentElement.lang = lang;
      document.querySelectorAll("[data-en]").forEach((el) => {
        if (!("th" in el.dataset)) el.dataset.th = el.innerHTML;          // remember the Thai once
        el.innerHTML = lang === "en" ? el.dataset.en : el.dataset.th;
      });
      document.querySelectorAll("[data-en-alt]").forEach((el) => {
        if (!("thAlt" in el.dataset)) el.dataset.thAlt = el.alt;
        el.alt = lang === "en" ? el.dataset.enAlt : el.dataset.thAlt;
      });
      document.querySelectorAll("[data-en-label]").forEach((el) => {
        if (!("thLabel" in el.dataset)) el.dataset.thLabel = el.getAttribute("aria-label");
        el.setAttribute("aria-label", lang === "en" ? el.dataset.enLabel : el.dataset.thLabel);
      });
      document.querySelectorAll("[data-en-ph]").forEach((el) => {
        if (!("thPh" in el.dataset)) el.dataset.thPh = el.placeholder;
        el.placeholder = lang === "en" ? el.dataset.enPh : el.dataset.thPh;
      });
      document.title = TITLE[lang];
      document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
      if (typeof renderHours === "function") renderHours(lang);
      subs.forEach((fn) => fn());
      try { localStorage.setItem("lang", lang); } catch (e) {}
    },
  };
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => api.set(b.dataset.lang)));
  return api;
})();
