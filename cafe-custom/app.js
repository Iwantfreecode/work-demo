/* Page behaviour for the Custom demo. Everything here is an extra: the page reads fully without it.
   1. TH/EN switch  2. Full/Simple switch  3. smooth "squircle" corners  4. scroll reveal
   5. timeline rail  6. price roll  7. gentle photo drift in the hero */
(() => {
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: fine */ } },
  };

  /* ---- 1 and 2. Switches ---- */
  function press(attr, value) {
    document.querySelectorAll(`[${attr}]`).forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)));
  }
  function setLang(l) { root.dataset.lang = l; root.lang = l; press("data-lang-btn", l); store.set("cc-lang", l); }
  function setMode(m) { root.dataset.mode = m; press("data-mode-btn", m); store.set("cc-mode", m); applyMotion(); }
  document.querySelectorAll("[data-lang-btn]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.langBtn)));
  document.querySelectorAll("[data-mode-btn]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.modeBtn)));
  setLang(store.get("cc-lang") === "en" ? "en" : "th");
  root.dataset.mode = store.get("cc-mode") === "simple" ? "simple" : "full";
  press("data-mode-btn", root.dataset.mode);

  const motionOn = () => !reduced.matches && root.dataset.mode !== "simple";

  /* ---- 3. Smooth continuous corners (the iOS "squircle"): a clip path that eases into the straight edge ---- */
  function squirclePath(w, h, r) {
    const k = Math.min(r * 1.53, w / 2, h / 2);   // how far the curve reaches along each edge
    const c = 0.26 * k;                            // control distance: smaller = squarer, bigger = rounder
    const f = (n) => n.toFixed(1);
    return `M${f(k)} 0 L${f(w - k)} 0 C${f(w - c)} 0 ${f(w)} ${f(c)} ${f(w)} ${f(k)} L${f(w)} ${f(h - k)} ` +
           `C${f(w)} ${f(h - c)} ${f(w - c)} ${f(h)} ${f(w - k)} ${f(h)} L${f(k)} ${f(h)} ` +
           `C${f(c)} ${f(h)} 0 ${f(h - c)} 0 ${f(h - k)} L0 ${f(k)} C0 ${f(c)} ${f(c)} 0 ${f(k)} 0Z`;
  }
  const cornerObserver = new ResizeObserver((entries) => {
    entries.forEach(({ target: el }) => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h) return;
      const r = parseFloat(getComputedStyle(el).getPropertyValue("--r")) || 28;
      el.style.clipPath = `path('${squirclePath(w, h, r)}')`;
    });
  });
  document.querySelectorAll(".sq").forEach((el) => cornerObserver.observe(el));

  /* ---- 4. Scroll reveal ---- */
  root.classList.add("js");
  const reveals = [...document.querySelectorAll("[data-reveal]")];
  const revealer = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); revealer.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  reveals.forEach((el) => revealer.observe(el));

  /* ---- 5. Timeline rail: the time you are reading is underlined ---- */
  const links = [...document.querySelectorAll(".rail a")];
  const marks = links.map((a) => document.getElementById(a.dataset.t));
  const railObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.setAttribute("aria-current", String(a.dataset.t === e.target.id)));
    });
  }, { rootMargin: "-35% 0px -55% 0px" });
  marks.forEach((m) => m && railObserver.observe(m));

  /* ---- 6. Prices roll into place, digit by digit ---- */
  document.querySelectorAll("[data-price]").forEach((el) => {
    const value = el.dataset.price;
    el.innerHTML = `<span class="sr">${value} baht</span>` + [...value].map((d) =>
      `<span class="digit" aria-hidden="true"><span data-d="${d}">${"0123456789".replace(/./g, (n) => `<b>${n}</b>`)}</span></span>`).join("");
  });
  const rolls = [...document.querySelectorAll(".digit > span")];
  function setDigits(on) {
    rolls.forEach((s) => { s.style.transform = on ? `translateY(${-1.4 * Number(s.dataset.d)}em)` : "translateY(0)"; });
  }
  const rowObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.querySelectorAll(".digit > span").forEach((s, i) => {
        s.style.transitionDelay = `${i * 60}ms`;
        s.style.transform = `translateY(${-1.4 * Number(s.dataset.d)}em)`;
      });
      rowObserver.unobserve(e.target);
    });
  }, { threshold: 0.6 });
  function applyMotion() {
    if (motionOn()) { setDigits(false); document.querySelectorAll(".row").forEach((r) => rowObserver.observe(r)); }
    else { rowObserver.disconnect(); setDigits(true); }
  }
  applyMotion();
  reduced.addEventListener("change", applyMotion);

  /* ---- 7. The hero photo drifts a little slower than the page ---- */
  const heroBox = document.querySelector(".hero-photo");
  const heroImg = heroBox && heroBox.querySelector("img");
  let heroVisible = false, ticking = false;
  new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; update(); }).observe(heroBox);
  function update() {
    if (!heroImg) return;
    if (!heroVisible || !motionOn()) { heroImg.style.transform = ""; return; }
    const box = heroBox.getBoundingClientRect();
    const progress = (innerHeight - box.top) / (innerHeight + box.height);   // 0 entering, 1 leaving
    heroImg.style.transform = `translate3d(0, ${((progress - 0.5) * -6).toFixed(2)}%, 0) scale(1.1)`;
  }
  addEventListener("scroll", () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { update(); ticking = false; });
  }, { passive: true });
})();
