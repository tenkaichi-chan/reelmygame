# Redesign brief: bagu.in (for Freebuff)

You are redesigning the static site in `reelmygame-site/`. Bagu Clips turns long gameplay / stream VODs into vertical
YouTube Shorts in the browser. Bagu Studio (bagu.in/studio) is a YouTube channel analytics tool. The audience is
gamers and streamers aged 16–30. The site should feel like a **highlight reel**, not a SaaS template.

## Goal
Make every page more striking and more alive: a new colour palette, better type, scroll-driven motion,
a custom cursor and smooth scrolling. Keep it fast and readable.

## Look at these for inspiration (motion, scroll and cursor ideas; never copy them)
- medal.tv and outplayed.tv (gaming clips: energy, game imagery)
- linear.app and raycast.com (crisp dark UI, restraint)
- lusion.co and activetheory.net (scroll-driven motion, custom cursor)
- arc.net and framer.com (playful micro-interactions)

## Design direction (follow it unless you find something clearly better)
- **Palette "Replay":** a deep blue-black base (`#07080d`), panels `#10131c`, lines `#1f2433`, text `#eef1f8`,
  muted text `#8a93a8`. Main accent **"rec red" `#ff3b4e`** (like the recording dot) for buttons and live moments.
  A second accent, **cyan `#29e6ff`**, used sparingly for data and highlights. Drop the current indigo `#818cf8`.
  Avoid acid green, cream backgrounds and purple gradients.
- **Type:** keep Archivo (it's already loaded and has a width axis). Use its expanded width at a heavy weight for
  headlines, and normal width for body text. No all-caps labels above headings, and no single highlighted word in a headline.
- **Motion (one strong idea per section, not fades everywhere):**
  - Hero: a timeline scrubber that plays across a gameplay strip as you scroll, with "spikes" where the highlights are.
    Reuse and upgrade the existing "Watch it work" demo in `fx.js`.
  - Sections pin briefly and reveal with scroll progress (IntersectionObserver plus CSS, or a tiny scroll-timeline).
  - Lenis smooth scrolling is already loaded. Tune it (`lerp ≈ 0.1`) and keep it.
- **Cursor:** a small red dot with a lagging ring that grows over links and buttons and shows "Play" over video cards.
  Only on `(hover: hover) and (pointer: fine)`. Never hide the real cursor over inputs or text fields.
- Buttons get a short press or magnetic effect. Cards get a spotlight that follows the pointer (the MagicBento code in `fx.js` already does this).

## Hard rules (don't break the site)
1. **Keep all text content, links, ids, `data-*` attributes, forms and inline `<script>` logic.** `index.html`
   pricing uses `data-tier`, `data-amt`, `data-per`, `data-fine` and `data-buy`. `try.html` is the working app: change only its CSS.
2. Don't touch `functions/`, `core/`, `_headers`, `_redirects`, the JSON-LD blocks or `login.html`'s first `<script>`.
3. The header/footer live in `site-chrome.css` and are shared with Bagu Studio. You may restyle them, but keep the
   class names (`.bn`, `.bf` …) and the HTML structure the same.
4. Respect `prefers-reduced-motion`: no smooth scrolling, no cursor effect, no auto-play motion.
5. Keyboard focus must stay visible. Text contrast must be at least 4.5:1.
6. No frameworks and no build step. Plain HTML/CSS/JS only. Keep each new JS file under 15 KB. Use CDNs only if already used.
7. Must work at 390px, 768px and 1440px wide, with no sideways scrolling.
8. After CSS/JS changes, bump the `?v=` number on the changed links (e.g. `styles.css?v=4`, `site-chrome.css?v=3`).
9. **Don't deploy and don't commit.** When done, write a short list of what changed into `REDESIGN-DONE.md`.

## Local AI review
`DESIGN-REVIEW.md` is a critique of the current site by a local AI model (screenshots are in `review-shots/`). Fix the points
that are real, and check them against the screenshots, because a small model sometimes imagines problems. When you're done,
run `node design-review.mjs http://localhost:8788` against a local preview (`npx wrangler pages dev reelmygame-site`)
and fix anything new it finds.

## Order of work
1. `styles.css` + `site-chrome.css`: new palette tokens and type scale.
2. `index.html` hero, then the other sections of `index.html`.
3. Cursor + scroll motion in `fx.js` (or a new `motion.js`).
4. Apply the new look to `guides/*.html`, `privacy/terms/refunds/404/reset.html`, then `try.html` (CSS only).
