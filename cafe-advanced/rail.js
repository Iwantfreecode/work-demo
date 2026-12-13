/* Page motion from the Custom page (cafe-custom/app.js parts 4, 5 and 7): scroll reveal, the time rail, the hero photo drift.
   TH/EN is lang.js and the pre-order is order.js, both unchanged from the Advanced page. Everything here is an extra. */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reveals = [...document.querySelectorAll("[data-reveal]")];
  if (reduce || !("IntersectionObserver" in window)) { reveals.forEach((el) => el.classList.add("in")); }
  else {
    const revealer = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); revealer.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    reveals.forEach((el) => revealer.observe(el));
  }

  /* the time you are reading is underlined in the rail */
  const links = [...document.querySelectorAll(".rail a")];
  const marks = links.map((a) => document.getElementById(a.dataset.t));
  if ("IntersectionObserver" in window) {
    const railObserver = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => a.setAttribute("aria-current", String(a.dataset.t === e.target.id)));
      });
    }, { rootMargin: "-35% 0px -55% 0px" });
    marks.forEach((m) => m && railObserver.observe(m));
  }

  /* the hero photo drifts a little slower than the page */
  const heroBox = document.querySelector(".hero-photo"), heroImg = heroBox && heroBox.querySelector("img");
  if (!heroImg || reduce) { if (heroImg) heroImg.style.transform = "none"; return; }
  let visible = false, ticking = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(heroBox);
  function update() {
    if (!visible) return;
    const box = heroBox.getBoundingClientRect();
    const progress = (innerHeight - box.top) / (innerHeight + box.height);
    heroImg.style.transform = `translate3d(0, ${((progress - 0.5) * -6).toFixed(2)}%, 0) scale(1.1)`;
  }
  addEventListener("scroll", () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { update(); ticking = false; }); }, { passive: true });
})();
