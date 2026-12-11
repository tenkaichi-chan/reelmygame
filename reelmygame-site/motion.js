// Shared motion for every bagu.in page: scroll progress bar, smooth scrolling and scroll reveals.
// Honors prefers-reduced-motion (does nothing).
(function () {
  "use strict";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const d = document, root = d.documentElement;

  // ---- scroll progress (thin red line under the header) ----
  const bar = d.createElement("div");
  bar.className = "bm-progress"; bar.setAttribute("aria-hidden", "true");
  d.body.appendChild(bar);
  const onScroll = () => {
    const max = root.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // ---- smooth scrolling (the homepage starts its own Lenis) ----
  if (!window.Lenis && !d.querySelector("form textarea, #drop, video[controls]")) {
    const s = d.createElement("script");
    s.src = "https://unpkg.com/lenis@1.1.13/dist/lenis.min.js";
    s.onload = () => { const l = new window.Lenis({ lerp: 0.1, smoothWheel: true }); (function raf(t) { l.raf(t); requestAnimationFrame(raf); })(performance.now()); };
    d.head.appendChild(s);
  }

  // ---- scroll reveals for pages without their own (guides, legal) ----
  if (!d.querySelector(".reveal")) {
    const els = d.querySelectorAll("main h2, main h3, main p, main li, main figure, main pre, main table, article > *");
    if ("IntersectionObserver" in window && els.length) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("bm-in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
      els.forEach((el) => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add("bm-rv"); io.observe(el); } });
    }
  }

})();
