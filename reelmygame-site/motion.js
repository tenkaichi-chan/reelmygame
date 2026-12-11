// Shared motion for every bagu.in page: red-dot cursor, scroll progress bar, smooth scrolling and scroll reveals.
// Honors prefers-reduced-motion (does nothing). The cursor only runs on mouse/trackpad devices.
(function () {
  "use strict";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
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

  // ---- cursor: red dot + lagging ring; ring grows on links, says "Play" on videos ----
  if (!fine) return;
  const dot = d.createElement("div"), ring = d.createElement("div");
  dot.className = "bm-dot"; ring.className = "bm-ring";
  dot.setAttribute("aria-hidden", "true"); ring.setAttribute("aria-hidden", "true");
  d.body.append(dot, ring);
  root.classList.add("bm-cursor");
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, shown = false;
  addEventListener("pointermove", (e) => {
    x = e.clientX; y = e.clientY;
    if (!shown) { shown = true; rx = x; ry = y; root.classList.add("bm-on"); }
    dot.style.transform = `translate3d(${x}px,${y}px,0)`;
    const t = e.target.closest ? e.target : null;
    const typing = t && t.closest("input, textarea, select, [contenteditable]");
    const video = t && t.closest("video, .ex-card, .mg-phone, [data-cursor='play']");
    const link = t && t.closest("a, button, label, summary, [role='button'], .magnetic");
    root.classList.toggle("bm-hide", !!typing);
    ring.classList.toggle("is-play", !!video && !typing);
    ring.classList.toggle("is-link", !!link && !video && !typing);
  }, { passive: true });
  addEventListener("pointerdown", () => ring.classList.add("is-down"));
  addEventListener("pointerup", () => ring.classList.remove("is-down"));
  d.addEventListener("pointerleave", () => root.classList.remove("bm-on"));
  d.addEventListener("pointerenter", () => shown && root.classList.add("bm-on"));
  (function loop() {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    requestAnimationFrame(loop);
  })();
})();
