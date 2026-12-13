/* The "one day by the river" layout: colour per part of the day, the sun clock,
   today's sunset numbers, the walking map routes, and reveal-on-scroll.
   Uses SUN (sun.js) and I18N (lang.js). */
(() => {
  const $ = (id) => document.getElementById(id);
  const t = (en, th) => I18N.t(en, th);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Today's numbers ---------- */
  function today() {
    const d = SUN.thaiToday(), set = SUN.sunset(d.y, d.m, d.d);
    return { now: d.min, set, come: Math.floor((set - 40) / 5) * 5 };
  }
  function renderToday() {
    const x = today();
    $("t-now").textContent = SUN.hhmm(x.now);
    $("t-sunset").textContent = SUN.hhmm(x.set);
    $("t-come").textContent = SUN.hhmm(x.come);
    $("sunset-time").textContent = SUN.hhmm(x.set);
    $("seat-tip").innerHTML = x.now > x.set
      ? t(`Orange tables: the 8 rail seats. Sunset was <b>${SUN.hhmm(x.set)}</b> today; tomorrow come about 40 minutes before.`,
          `โต๊ะสีส้มคือ 8 ที่ริมราว วันนี้พระอาทิตย์ตก <b>${SUN.hhmm(x.set)}</b> แล้ว พรุ่งนี้มาก่อนราว 40 นาที`)
      : t(`Orange tables: the 8 rail seats. Today, come by <b>${SUN.hhmm(x.come)}</b>.`,
          `โต๊ะสีส้มคือ 8 ที่ริมราว วันนี้มาก่อน <b>${SUN.hhmm(x.come)}</b>`);
  }

  /* ---------- Text inside the drawn SVGs ---------- */
  function renderSvgText() {
    document.querySelectorAll("[data-svg-th]").forEach((el) => {
      if (!el.dataset.svgEn) el.dataset.svgEn = el.textContent;
      el.textContent = I18N.lang === "th" ? el.dataset.svgTh : el.dataset.svgEn;
    });
  }

  /* ---------- Part of the day: colour + sun clock ----------
     Each part has an anchor time; between anchors the clock moves smoothly with the scroll. */
  const LABELS = { morning: ["Morning", "เช้า"], afternoon: ["Afternoon", "บ่าย"], sunset: ["Sunset", "พระอาทิตย์ตก"], night: ["Evening", "ค่ำ"] };
  const parts = ["morning", "afternoon", "sunset", "night"].map((id) => $(id));
  function anchors() {
    const set = today().set;
    return [8 * 60, 12 * 60 + 30, set - 20, 19 * 60 + 30];   // minutes for morning, afternoon, sunset, night
  }
  let phase = "morning";
  function onScroll() {
    const mid = window.scrollY + innerHeight * 0.55;
    const tops = parts.map((p) => p.getBoundingClientRect().top + window.scrollY + p.offsetHeight * 0.35);
    const a = anchors();
    let minute = a[0], idx = 0;
    if (mid >= tops[3]) { minute = a[3]; idx = 3; }
    else {
      for (let i = 0; i < 3; i++) {
        if (mid >= tops[i] && mid < tops[i + 1]) {
          const f = (mid - tops[i]) / (tops[i + 1] - tops[i]);
          minute = a[i] + f * (a[i + 1] - a[i]); idx = f > 0.5 ? i + 1 : i;
        }
      }
    }
    // Sections after the night part (map, FAQ, visit) keep the night look
    const next = mid < tops[0] ? "morning" : ["morning", "afternoon", "sunset", "night"][idx];
    document.querySelector(".clock").classList.toggle("show", window.scrollY > innerHeight * 0.6);
    if (next !== phase) { phase = next; document.body.dataset.phase = phase; }
    // Sun on the arc: 08:00 left, sunset right at the ground, after that below the line
    const set = a[2] + 20;
    const f = Math.min(1, (minute - 8 * 60) / (set - 8 * 60));
    const ang = Math.PI * (1 - f);
    const sun = $("clock-sun");
    sun.setAttribute("cx", (60 + 52 * Math.cos(ang)).toFixed(1));
    sun.setAttribute("cy", (46 - 40 * Math.sin(ang) + (minute > set ? 10 : 0)).toFixed(1));
    sun.style.opacity = minute > set ? .35 : 1;
    $("clock-time").textContent = SUN.hhmm(Math.round(minute / 5) * 5);
    $("clock-label").textContent = t(...LABELS[phase]);
  }
  let ticking = false;
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); } }, { passive: true });
  addEventListener("resize", onScroll);

  /* ---------- Walking routes ---------- */
  const buttons = document.querySelectorAll(".routes button");
  function showRoute(r) {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.route === r)));
    document.querySelectorAll(".rt").forEach((p) => p.classList.toggle("on", p.dataset.route === r));
  }
  buttons.forEach((b) => b.addEventListener("click", () => showRoute(b.dataset.route)));
  showRoute("pho");

  /* ---------- Reveal on scroll ---------- */
  const items = document.querySelectorAll("[data-reveal]");
  if (reduce || !("IntersectionObserver" in window)) items.forEach((el) => el.classList.add("in"));
  else {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -10% 0px" });
    items.forEach((el) => io.observe(el));
  }

  function renderAll() { renderToday(); renderSvgText(); onScroll(); }
  I18N.onChange(renderAll);
  let saved = "en";
  try { saved = localStorage.getItem("rivercafe-lang") === "th" ? "th" : "en"; } catch (e) {}
  I18N.set(saved);
  renderAll();
  setInterval(renderToday, 60000);
})();
