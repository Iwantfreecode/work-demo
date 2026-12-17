/* Colour picker with a drawn hand and the lookbook tabs (same as the Custom page), wired into the booking.
   The picked colour, or a lookbook set, is what window.NailLook() returns: booking.js puts it in the summary,
   the confirmation and the shop's LINE card. "Book this set" also fills in the design level (window.NailBook.setArt).
   In a real job the swatches are the studio's own polish range (names and colours from their bottles).
   Load before booking.js: booking.js sets the language once both have registered. */
(() => {
  const T = (th, en) => I18N.t(th, en);
  const $ = (id) => document.getElementById(id);
  const LINE_ID = "%40your-shop-id";                       // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?
  const lineURL = (text) => `../line-demo/?text=${encodeURIComponent(text)}`;
  const root = document.documentElement.style;

  /* ---------- the drawn hand ---------- */
  const SVG = "http://www.w3.org/2000/svg";
  // fingers: x, width, top of the fingertip (the thumb is drawn separately, tilted)
  const FINGERS = [[78, 42, 78], [126, 44, 46], [176, 42, 62], [222, 36, 108]];
  const EXT = { almond: 30, square: 20, short: 4 };    // how far the nail grows past the fingertip
  function nailPath(x, w, top, base, shape) {
    if (shape === "almond") {
      const h = base - top, m = top + h * 0.42;
      return `M${x} ${base} V${m} C${x} ${top + h * 0.1} ${x + w * 0.3} ${top} ${x + w / 2} ${top} C${x + w * 0.7} ${top} ${x + w} ${top + h * 0.1} ${x + w} ${m} V${base} Q${x + w / 2} ${base + 8} ${x} ${base} Z`;
    }
    if (shape === "square") return `M${x} ${base} V${top + 6} Q${x} ${top} ${x + 6} ${top} H${x + w - 6} Q${x + w} ${top} ${x + w} ${top + 6} V${base} Q${x + w / 2} ${base + 8} ${x} ${base} Z`;
    return `M${x} ${base} V${top + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${top + w / 2} V${base} Q${x + w / 2} ${base + 8} ${x} ${base} Z`;
  }
  function finger(g, x, w, top, shape) {
    const f = document.createElementNS(SVG, "rect");
    Object.entries({ x, y: top, width: w, height: 360 - top, rx: w / 2, fill: "var(--skin)" }).forEach(([k, v]) => f.setAttribute(k, v));
    g.append(f);
    const crease = document.createElementNS(SVG, "path");
    crease.setAttribute("d", `M${x + 8} ${top + 74} q${w / 2 - 8} 6 ${w - 16} 0`);
    crease.setAttribute("stroke", "rgb(150 95 70 / .35)"); crease.setAttribute("fill", "none"); crease.setAttribute("stroke-width", "2");
    g.append(crease);
    const nx = x + 6, nw = w - 12, base = top + 40, ntop = top + 6 - EXT[shape];
    const n = document.createElementNS(SVG, "path");
    n.setAttribute("d", nailPath(nx, nw, ntop, base, shape)); n.setAttribute("class", "nail");
    n.setAttribute("fill", "var(--polish)"); n.setAttribute("stroke", "rgb(0 0 0 / .12)");
    g.append(n);
    const shine = document.createElementNS(SVG, "path");
    shine.setAttribute("d", nailPath(nx + 3, nw * 0.32, ntop + 10, base - 10, shape === "square" ? "square" : "short"));
    shine.setAttribute("class", "shine"); shine.setAttribute("fill", "#fff");
    g.append(shine);
  }
  function drawHand() {
    const svg = $("hand"); svg.replaceChildren();
    svg.setAttribute("viewBox", "-14 0 320 370");
    const palm = document.createElementNS(SVG, "rect");
    Object.entries({ x: 70, y: 200, width: 196, height: 200, rx: 60, fill: "var(--skin)" }).forEach(([k, v]) => palm.setAttribute(k, v));
    svg.append(palm);
    FINGERS.forEach(([x, w, top]) => finger(svg, x, w, top, state.shape));
    const thumb = document.createElementNS(SVG, "g");
    thumb.setAttribute("transform", "rotate(-30 100 340)");
    finger(thumb, 64, 46, 196, state.shape);
    svg.append(thumb);
    svg.querySelectorAll(".shine").forEach((s) => s.setAttribute("opacity", state.finish === "gloss" ? ".38" : "0"));
    svg.querySelectorAll(".nail").forEach((n) => n.setAttribute("filter", state.finish === "matte" ? "saturate(.85)" : ""));
  }

  /* ---------- picker state ---------- */
  const state = { sw: document.querySelector(".sw[aria-pressed='true']"), shape: "almond", finish: "gloss", set: null };
  // a darker copy of the polish for text, dark enough to read on the light wall (4.5:1)
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  function readable(hex) {
    let k = 1, out = hex;
    while (k > 0.1) {
      out = "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
      if ((lum("#F5F3F0") + 0.05) / (lum(out) + 0.05) >= 4.8) break;
      k -= 0.05;
    }
    return out;
  }
  function apply() {
    const c = state.sw.dataset.c;
    root.setProperty("--polish", c);
    root.setProperty("--accent-ink", readable(c));
    document.querySelectorAll(".sw").forEach((b) => b.setAttribute("aria-pressed", String(b === state.sw)));
    document.querySelectorAll("[data-shape]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.shape === state.shape)));
    document.querySelectorAll("[data-finish]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.finish === state.finish)));
    $("sw-name").textContent = T(state.sw.dataset.th, state.sw.dataset.nameEn);
    drawHand();
    const shape = document.querySelector(`[data-shape="${state.shape}"]`).textContent;
    const finish = document.querySelector(`[data-finish="${state.finish}"]`).textContent;
    paintLook();
    $("send-colour").href = lineURL([T("สนใจทาสีนี้ครับ/ค่ะ", "I'd like this colour"),
      `${T("สี", "Colour")}: ${T(state.sw.dataset.th, state.sw.dataset.nameEn)}`, `${T("ทรง", "Shape")}: ${shape}`, `${T("ความเงา", "Finish")}: ${finish}`,
      T("ขอดูวันว่างและราคาด้วย", "Which days are free, and what is the price?")].join("\n"));
  }
  // touching the picker again means "my own colour", not the lookbook set
  document.querySelectorAll(".sw").forEach((b) => b.addEventListener("click", () => { state.sw = b; state.set = null; apply(); }));
  document.querySelectorAll("[data-shape]").forEach((b) => b.addEventListener("click", () => { state.shape = b.dataset.shape; state.set = null; apply(); }));
  document.querySelectorAll("[data-finish]").forEach((b) => b.addEventListener("click", () => { state.finish = b.dataset.finish; state.set = null; apply(); }));

  /* ---------- what goes into the booking: the picked colour, or a lookbook set ---------- */
  function lookText() {
    if (state.set) return { th: `ลาย ${state.set.dataset.setTh} (${state.set.dataset.occTh})`, en: `${state.set.dataset.setEn} set (${state.set.dataset.occEn})` };
    const shape = document.querySelector(`[data-shape="${state.shape}"]`), finish = document.querySelector(`[data-finish="${state.finish}"]`);
    // both languages are kept, so the shop's card can show Thai and English like the rest of it
    const th = (el) => el.dataset.th || el.textContent;           // lang.js keeps the Thai in data-th once it has run
    return { th: `${state.sw.dataset.th} · ${th(shape)} · ${th(finish)}`, en: `${state.sw.dataset.nameEn} · ${shape.dataset.en} · ${finish.dataset.en}` };
  }
  window.NailLook = lookText;
  function paintLook() {
    const t = lookText();
    $("b-look-text").textContent = T(t.th, t.en);
    document.querySelector("#b-look .dot").classList.toggle("set", !!state.set);
    $("b-look-label").textContent = state.set ? T("ลายที่เลือก", "Your set") : T("สีที่เลือก", "Your colour");
    window.NailBook?.refresh();
  }
  document.querySelectorAll(".ask").forEach((a) => a.addEventListener("click", () => {
    state.set = a; paintLook();
    window.NailBook?.setArt(Number(a.dataset.art));
  }));

  /* ---------- lookbook tabs (arrow keys move between them, like native tabs) ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      const p = $(t.getAttribute("aria-controls")); p.hidden = !on; p.classList.toggle("on", on);
    });
    if (focus) tab.focus();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });
  I18N.onChange(apply);
})();
