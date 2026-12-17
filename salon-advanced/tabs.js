/* Service tabs (from salon-custom/custom.js). In Advanced the sample "free times" strip is replaced by booking.js.
   Original note:
   The free times are SAMPLE data made from the date, so the demo always shows a believable week.
   In a real job the shop keeps them in a Google Sheet (one row per barber per day, times separated by spaces)
   and this file reads the published CSV, like the Brand plan's service list. Nothing is booked from this page:
   a time opens LINE with the booking text ready, and the shop confirms it by hand. */
(() => {
  const T = (th, en) => I18N.t(th, en);
  const $ = (id) => document.getElementById(id);
  const LINE_ID = "%40your-shop-id";                       // demo: LINE buttons open ../line-demo/. A real job links https://line.me/R/oaMessage/<the shop's id>/?

  /* ---------- tabs (arrow keys move between them, like native tabs) ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const p = $(t.getAttribute("aria-controls"));
      p.hidden = !on; p.classList.toggle("on", on);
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

})();
