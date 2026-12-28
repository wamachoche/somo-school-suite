// Motion for the public site and a little of the workspace.
//
// Seven things live here:
//   1. Section transitions   alternate sections wipe in as you scroll, the final
//                            call to action opens up, headings get a highlight sweep,
//                            and the menu shows which section you are in.
//   2. Page transitions      a curtain wipes between pages; workspace pages fade in.
//   3. Parallax              the hero, record sheet, stamp, photos and gallery move
//                            at their own speed.
//   4. Scroll animations     things rise in as they enter, numbers count up,
//                            a progress bar fills and a back-to-top button appears.
//   5. Cursor interactions   a follower ring, magnetic buttons, card spotlight and
//                            a tilt on the hero record sheet (mouse only).
//   6. Media showcase        a photo viewer with a grow-from-thumbnail opening,
//                            arrows, swipe, thumbnails, zoom and keyboard keys.
//   7. Micro interactions    button ripples and the small hover and press details
//                            in motion.css.
//
// Nothing here changes what React renders: it only adds classes, CSS variables
// and a few extra elements outside the React root. If the visitor asks their
// device for reduced motion, the animations stay off and the page reads as
// plain content. The photo viewer still works.

// ---------- small pure helpers (tested in tests/motion.test.js) ----------

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const wrapIndex = (i, len) => (len <= 0 ? 0 : ((i % len) + len) % len);

export const isAppPath = (p) => p === '/app' || String(p).startsWith('/app/');

// A curtain plays between pages, but not between two workspace pages.
export function shouldCurtain(prev, next) {
  if (prev == null || prev === next) return false;
  return !(isAppPath(prev) && isAppPath(next));
}

// 0 when a section's top edge is at the bottom of the window, 1 once it has
// risen about a third of the way up.
export function enterProgress(top, vh) {
  if (!(vh > 0)) return 1;
  return clamp((vh - top) / (vh * 0.7), 0, 1);
}

// How far to shift an element so it seems to move at `speed` times the page.
// A positive speed lags behind the scroll, a negative one runs ahead.
export function parallaxOffset(top, height, vh, speed, limit = 140) {
  const centre = top + height / 2;
  const off = -(centre - vh / 2) * speed;
  return clamp(Number.isFinite(off) ? off : 0, -limit, limit);
}

export const countValue = (target, t) => Math.round(target * easeOutCubic(t));

// Letters that settle left to right: used on the short words in the stats strip.
export function scrambleText(final, t, rnd = Math.random) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const settled = Math.floor(clamp(t, 0, 1) * final.length);
  let out = '';
  for (let i = 0; i < final.length; i += 1) {
    const ch = final[i];
    out += t >= 1 || i < settled || ch === ' ' ? ch : chars[Math.floor(rnd() * chars.length)];
  }
  return out;
}

// What a finger drag on the photo viewer means.
export function swipeIntent(dx, dy, min = 50) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (dy > 90 && ay > ax * 1.2) return 'close';
  if (ax >= min && ax > ay) return dx < 0 ? 'next' : 'prev';
  return null;
}

// Start state for the photo viewer's opening: the big image sits over its
// thumbnail (same centre, covering it) and is cropped to the thumbnail's shape.
// `from` and `to` are { left, top, width, height }.
export function flipFrom(from, to) {
  if (!from || !to || !(to.width > 0) || !(to.height > 0) || !(from.width > 0) || !(from.height > 0)) return null;
  const s = Math.max(from.width / to.width, from.height / to.height);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const ox = Math.max(0, (s * to.width - from.width) / 2 / s);
  const oy = Math.max(0, (s * to.height - from.height) / 2 / s);
  const r = (n) => Math.round(n * 100) / 100;
  return { transform: `translate(${r(dx)}px, ${r(dy)}px) scale(${Math.round(s * 1000) / 1000})`, clip: `inset(${r(oy)}px ${r(ox)}px)` };
}

// ---------- what gets animated ----------

// [selector, variant, delay]. A numeric delay is fixed; 'stagger' staggers the
// elements that share a parent, three to a row.
const REVEALS = [
  ['.section-head > div', 'up', 0],
  ['.section-head > p', 'up', 0.14],
  ['.stat-cell', 'up', 'stagger'],
  ['.preview-card', 'zoom', 'stagger'],
  ['.pathway-band', 'up', 0],
  ['.feature-group-title', 'left', 0],
  ['.feature', 'up', 'stagger'],
  ['.step', 'up', 'stagger'],
  ['.price-toggle', 'up', 0],
  ['.plan', 'zoom', 'stagger'],
  ['.quote', 'up', 'stagger'],
  ['.faq-grid > div:first-child', 'left', 0],
  ['.faq-item', 'up', 'stagger'],
  ['.g-wide', 'wipe', 0],
  ['.g-tile', 'wipe', 'stagger'],
  ['.cta-band .container > *', 'up', 'stagger'],
  ['.footer-grid > div', 'up', 'stagger'],
  ['.legal-head', 'up', 0],
  ['.path-card', 'up', 'stagger'],
];

// [selector, css variable, speed, limit]. See parallaxOffset for the speed.
const PARALLAX = [
  ['.hero', '--bgy', 0.18, 70],
  ['.hero-art', '--py', 0.05, 60],
  ['.sheet-back', '--py', 0.1, 70],
  ['.stamp', '--py', -0.06, 60],
  ['.photo-hero', '--py', 0.12, 70],
  ['.cta-star', '--py', 0.1, 90],
  ['.pathway-art', '--py', 0.05, 40],
  ['.g-wide > img, .g-wide > svg', '--py', 0.06, 36],
  ['.g-tile > img', '--py', 0.07, 28],
  ['[data-parallax]', '--py', null, 100],
];

const WIPES = ['.section-alt', '.cta-band'];
const SPOTLIGHT = '.feature, .plan, .step, .quote, .preview-card, .path-card';
const MAGNETIC = '.hero-actions .btn, .cta-band .btn, .nav-cta .btn';
const CLICKABLE = 'a[href], button, summary, label, select, [role="button"], .btn';
const RIPPLE = '.btn, .price-toggle button, .menu-toggle';
const SPY_IDS = ['screens', 'platform', 'pricing', 'faq'];
// How big the cursor ring is in each state.
const RING_SCALE = { idle: 1, link: 1.7, view: 2.4, zoom: 2.2, text: 0.5 };

// ---------- state ----------

const S = {
  started: false,
  on: false, // animations allowed (the visitor has not asked for less motion)
  fine: false, // a mouse or trackpad
  narrow: false,
  pub: true, // not inside the workspace
  prev: null,
  seen: new WeakSet(),
  parallax: new Map(), // element -> { prop, speed, limit, last }
  visible: new Set(),
  wipes: new Set(),
  raf: 0,
  els: {},
  mutate: 0,
  io: {},
  pointer: { x: -200, y: -200, tx: -200, ty: -200, s: 1, ts: 1, on: false, loop: 0, state: 'idle' },
  lb: null,
};

const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const hasDom = () => typeof window !== 'undefined' && typeof document !== 'undefined';

function make(tag, className, attrs) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// ---------- start ----------

export function startMotion() {
  if (!hasDom() || S.started) return;
  S.started = true;

  const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineMq = window.matchMedia('(hover: hover) and (pointer: fine)');
  const narrowMq = window.matchMedia('(max-width: 860px)');
  const apply = () => {
    S.on = !reduceMq.matches;
    S.fine = fineMq.matches;
    S.narrow = narrowMq.matches;
    document.documentElement.classList.toggle('motion', S.on);
    if (!S.on) resetEffects();
    schedule();
  };
  apply();
  for (const mq of [reduceMq, fineMq, narrowMq]) {
    if (mq.addEventListener) mq.addEventListener('change', apply);
  }

  buildChrome();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', hidePointer);
  document.documentElement.addEventListener('mouseleave', hidePointer);
  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.addEventListener('pointerup', () => {
    S.pointer.ts = RING_SCALE[S.pointer.state] || 1;
  });
  document.addEventListener('click', onLinkClick, true);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);

  if ('IntersectionObserver' in window) {
    S.io.reveal = new IntersectionObserver(onReveal, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    // A fully clipped (wipe) element has no visible area, so it needs threshold 0.
    S.io.wipe = new IntersectionObserver(onReveal, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
    S.io.visible = new IntersectionObserver(onVisible, { rootMargin: '18% 0px 18% 0px' });
    S.io.count = new IntersectionObserver(onCount, { threshold: 0.6 });
    S.io.seen = new IntersectionObserver(onSeen, { threshold: 0.25 });
  }

  const root = document.getElementById('root');
  if (root && 'MutationObserver' in window) {
    new MutationObserver(() => {
      if (S.mutate) return;
      S.mutate = window.requestAnimationFrame(() => {
        S.mutate = 0;
        scan();
      });
    }).observe(root, { childList: true, subtree: true });
  }
  scan();
}

// The extra elements live next to #root, so React never sees them.
function buildChrome() {
  const body = document.body;
  S.els.bar = make('div', 'mo-bar', { 'aria-hidden': 'true' });
  S.els.flow = make('div', 'mo-flow', { 'aria-hidden': 'true' });
  S.els.curtain = make('div', 'mo-curtain', { 'aria-hidden': 'true' });
  S.els.curtain.innerHTML = '<span class="mo-curtain-mark">Somo<em>.</em></span>';
  S.els.top = make('button', 'mo-top', { type: 'button', 'aria-label': 'Back to the top' });
  S.els.top.innerHTML =
    '<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="mo-top-track" cx="22" cy="22" r="19"/>' +
    '<circle class="mo-top-ring" cx="22" cy="22" r="19"/></svg><span aria-hidden="true">↑</span>';
  S.els.top.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: S.on ? 'smooth' : 'auto' });
  });
  S.els.ring = make('div', 'mo-cursor', { 'aria-hidden': 'true' });
  S.els.dot = make('div', 'mo-cursor-dot', { 'aria-hidden': 'true' });
  S.els.label = make('div', 'mo-cursor-label', { 'aria-hidden': 'true' });
  for (const el of [S.els.bar, S.els.flow, S.els.curtain, S.els.top, S.els.ring, S.els.dot, S.els.label]) body.appendChild(el);
}

// ---------- routes: page transitions ----------

// Called by the React glue whenever the address changes.
export function routeChanged(pathname, hash = '') {
  if (!hasDom() || !S.started) return;
  const first = S.prev === null;
  const samePath = S.prev === pathname;
  const curtain = shouldCurtain(S.prev, pathname);
  S.prev = pathname;
  S.pub = !isAppPath(pathname);
  document.documentElement.classList.toggle('mo-public', S.pub);
  if (S.pub === false) hidePointer();

  if (!samePath && !first) {
    if (curtain && S.on) revealCurtain();
    else if (S.on && isAppPath(pathname)) playFlow();
    // A new page starts at the top; a link to a section keeps its target.
    if (!hash) window.scrollTo(0, 0);
  }
  if (hash) {
    // The section may not be drawn yet on a first visit, so try again shortly.
    const go = () => {
      let id = hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* keep the raw text */
      }
      const target = document.getElementById(id);
      if (target) target.scrollIntoView({ block: 'start' });
      return Boolean(target);
    };
    if (!go()) window.setTimeout(go, 250);
  }
  scan();
  schedule();
}

// Two halves. Clicking a link first slides the curtain up over the old page
// (coverThen); when the new page is ready the curtain lifts away (revealCurtain).
// A change of address that did not come from a click skips the first half.
function coverThen(next) {
  const c = S.els.curtain;
  S.exiting = true;
  c.classList.remove('reveal');
  void c.offsetWidth;
  c.classList.add('cover');
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    next();
  };
  c.addEventListener('animationend', go, { once: true });
  window.setTimeout(go, 520);
  // If the address never changes, lift the curtain again.
  window.clearTimeout(S.coverGuard);
  S.coverGuard = window.setTimeout(() => {
    if (S.exiting) revealCurtain();
  }, 3000);
}

function playFlow() {
  const f = S.els.flow;
  if (!f) return;
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
  window.clearTimeout(S.flowTimer);
  S.flowTimer = window.setTimeout(() => f.classList.remove('go'), 1000);
}

function revealCurtain() {
  const c = S.els.curtain;
  if (!c) return;
  window.clearTimeout(S.coverGuard);
  c.classList.remove('cover');
  c.classList.remove('reveal');
  void c.offsetWidth; // restart the animation
  c.classList.add('reveal');
  document.body.classList.add('mo-entering');
  window.clearTimeout(S.enterTimer);
  S.enterTimer = window.setTimeout(() => {
    c.classList.remove('reveal');
    document.body.classList.remove('mo-entering');
    S.exiting = false;
  }, 1100);
}

// Capture-phase: hold an ordinary link click while the curtain closes, then
// send the same click again so the router handles it as usual.
function onLinkClick(e) {
  if (S.bypass || !S.on || S.lb || e.button !== 0) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  let url;
  try {
    url = new URL(a.href, window.location.href);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
  if (!shouldCurtain(window.location.pathname, url.pathname)) {
    // Between two workspace pages: the current page slides away, then the next flows in.
    if (!isAppPath(url.pathname) || !isAppPath(window.location.pathname) || S.exiting) return;
    e.preventDefault();
    e.stopPropagation();
    S.exiting = true;
    document.body.classList.add('mo-leaving');
    window.setTimeout(() => {
      S.bypass = true;
      try {
        a.click();
      } finally {
        S.bypass = false;
        S.exiting = false;
        window.setTimeout(() => document.body.classList.remove('mo-leaving'), 30);
      }
    }, 170);
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if (S.exiting) return;
  coverThen(() => {
    S.bypass = true;
    try {
      a.click();
    } finally {
      S.bypass = false;
    }
  });
}

// ---------- scanning the page for things to animate ----------

function inView(el) {
  const r = el.getBoundingClientRect();
  return r.top < window.innerHeight * 0.92 && r.bottom > 0;
}

function scan() {
  if (!hasDom()) return;
  const canIO = Boolean(S.io.reveal);

  // Forget elements that left the page.
  for (const el of Array.from(S.parallax.keys())) {
    if (el.isConnected) continue;
    S.parallax.delete(el);
    S.visible.delete(el);
    if (S.io.visible) S.io.visible.unobserve(el);
  }
  for (const el of Array.from(S.wipes)) {
    if (el.isConnected) continue;
    S.wipes.delete(el);
    S.visible.delete(el);
    if (S.io.visible) S.io.visible.unobserve(el);
  }

  if (canIO && S.on) {
    for (const [sel, variant, delay] of REVEALS) {
      const matches = $$(sel);
      matches.forEach((el) => {
        if (S.seen.has(el)) return;
        S.seen.add(el);
        if (inView(el)) return; // already on screen: no hidden state, no flash
        // A very tall block can never be 12% on screen, so it would stay hidden.
        if (el.getBoundingClientRect().height > window.innerHeight * 3) return;
        const idx = Array.prototype.indexOf.call(el.parentElement ? el.parentElement.children : [], el);
        const d = delay === 'stagger' ? Math.min(0.36, (Math.max(idx, 0) % 3) * 0.09) : delay;
        el.setAttribute('data-reveal', variant);
        el.style.setProperty('--d', `${d}s`);
        (variant === 'wipe' ? S.io.wipe : S.io.reveal).observe(el);
      });
    }
  }

  // Parallax, section wipes, counters and highlight sweeps.
  if (canIO) {
    for (const [sel, prop, speed, limit] of PARALLAX) {
      for (const el of $$(sel)) {
        if (S.parallax.has(el)) continue;
        const own = el.getAttribute && el.getAttribute('data-parallax');
        const sp = speed === null ? Number(own) || 0.08 : speed;
        S.parallax.set(el, { prop, speed: sp, limit, last: 0 });
        S.io.visible.observe(el);
      }
    }
    for (const sel of WIPES) {
      for (const el of $$(sel)) {
        if (S.wipes.has(el)) continue;
        S.wipes.add(el);
        S.io.visible.observe(el);
      }
    }
    for (const el of $$('.stat-cell b')) {
      if (S.seen.has(el)) continue;
      S.seen.add(el);
      S.io.count.observe(el);
    }
    for (const el of $$('.section-head, .cta-band, .pathway-band')) {
      if (el.dataset.moSeen === '1') continue;
      el.dataset.moSeen = '1';
      S.io.seen.observe(el);
    }
  }
}

function onReveal(entries) {
  for (const e of entries) {
    const el = e.target;
    const passed = !e.isIntersecting && e.boundingClientRect.top < 0;
    if (!e.isIntersecting && !passed) continue;
    S.io.reveal.unobserve(el);
    if (S.io.wipe) S.io.wipe.unobserve(el);
    if (passed) {
      el.removeAttribute('data-reveal');
      el.style.removeProperty('--d');
      continue;
    }
    el.classList.add('in');
    const wait = (parseFloat(el.style.getPropertyValue('--d')) || 0) * 1000 + 1200;
    window.setTimeout(() => {
      // The finished state equals the normal state, so nothing jumps.
      el.removeAttribute('data-reveal');
      el.classList.remove('in');
      el.style.removeProperty('--d');
    }, wait);
  }
}

function onVisible(entries) {
  for (const e of entries) {
    if (e.isIntersecting) S.visible.add(e.target);
    else S.visible.delete(e.target);
  }
  schedule();
}

function onSeen(entries) {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('is-seen');
    S.io.seen.unobserve(e.target);
  }
}

function onCount(entries) {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    S.io.count.unobserve(e.target);
    const node = e.target.firstChild;
    if (!node || node.nodeType !== 3 || !S.on) continue;
    const text = String(node.nodeValue);
    const n = /^\d+$/.test(text.trim()) ? Number(text) : null;
    if (n === null && !(text.trim().length >= 1 && text.trim().length <= 4)) continue;
    const start = performance.now();
    const dur = n === null ? 700 : 900;
    const tick = (now) => {
      const t = clamp((now - start) / dur, 0, 1);
      node.nodeValue = n === null ? scrambleText(text, t) : String(countValue(n, t));
      if (t < 1) window.requestAnimationFrame(tick);
      else node.nodeValue = text;
    };
    window.requestAnimationFrame(tick);
  }
}

// ---------- the scroll frame: parallax, wipes, progress, spy ----------

function schedule() {
  if (!S.raf && hasDom()) S.raf = window.requestAnimationFrame(frame);
}

function frame() {
  S.raf = 0;
  const y = window.scrollY || 0;
  const vh = window.innerHeight || 1;
  const max = Math.max(1, document.documentElement.scrollHeight - vh);
  const p = clamp(y / max, 0, 1);

  if (S.els.bar) S.els.bar.style.transform = `scaleX(${p})`;
  if (S.els.top) {
    S.els.top.classList.toggle('on', S.pub && y > 520);
    S.els.top.style.setProperty('--p', p.toFixed(4));
  }

  if (S.on) {
    const factor = S.narrow ? 0.5 : 1;
    for (const el of S.visible) {
      const cfg = S.parallax.get(el);
      if (cfg) {
        if (S.narrow && cfg.prop === '--bgy') continue; // no spare picture on small screens
        const r = el.getBoundingClientRect();
        // Take away our own last shift so the measurement is of the natural place.
        const natural = r.top - (cfg.prop === '--py' ? cfg.last : 0);
        const off = parallaxOffset(natural, r.height, vh, cfg.speed * factor, cfg.limit);
        cfg.last = off;
        el.style.setProperty(cfg.prop, `${off.toFixed(1)}px`);
      }
      if (S.wipes.has(el)) {
        el.style.setProperty('--wipe', enterProgress(el.getBoundingClientRect().top, vh).toFixed(3));
      }
    }
  }

  if (S.pub && document.documentElement.classList.contains('mo-public')) spy(vh);
}

function resetEffects() {
  for (const [el, cfg] of S.parallax) {
    el.style.removeProperty(cfg.prop);
    cfg.last = 0;
  }
  for (const el of S.wipes) el.style.removeProperty('--wipe');
  for (const el of $$('[data-reveal]')) {
    el.removeAttribute('data-reveal');
    el.style.removeProperty('--d');
  }
  hidePointer();
}

// Mark the menu link of the section being read.
function spy(vh) {
  const line = vh * 0.38;
  let active = null;
  for (const id of SPY_IDS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.top <= line && r.bottom > line) active = id;
  }
  for (const a of $$('.nav a[href^="/#"]')) {
    const id = a.getAttribute('href').slice(2);
    a.classList.toggle('is-active', id === active);
  }
}

// ---------- the mouse: cursor ring, magnet, spotlight, tilt ----------

function hidePointer() {
  S.pointer.on = false;
  if (S.els.ring) {
    S.els.ring.classList.remove('on');
    S.els.dot.classList.remove('on');
    S.els.label.classList.remove('on');
  }
  for (const el of $$(MAGNETIC)) el.style.removeProperty('translate');
  const art = document.querySelector('.hero-art');
  if (art) {
    art.style.removeProperty('--rx');
    art.style.removeProperty('--ry');
  }
}

function stateFor(target) {
  if (!(target instanceof Element)) return 'idle';
  if (S.lb) return target.closest('.mo-lb-stage img') ? 'zoom' : target.closest(CLICKABLE) ? 'link' : 'idle';
  if (target.closest('input, textarea, [contenteditable="true"]')) return 'text';
  if (target.closest('[data-cursor="view"]')) return 'view';
  if (target.closest(CLICKABLE)) return 'link';
  return 'idle';
}

function onPointerMove(e) {
  if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
  if (!(S.on && S.fine && (S.pub || S.lb))) return;
  const P = S.pointer;
  P.tx = e.clientX;
  P.ty = e.clientY;
  if (!P.on) {
    P.x = P.tx;
    P.y = P.ty;
    P.on = true;
    S.els.ring.classList.add('on');
    S.els.dot.classList.add('on');
  }
  const state = stateFor(e.target);
  if (state !== P.state) {
    P.state = state;
    S.els.ring.setAttribute('data-state', state);
    const text = state === 'view' ? 'View' : state === 'zoom' ? 'Zoom' : '';
    S.els.label.textContent = text;
    S.els.label.classList.toggle('on', Boolean(text));
    P.ts = RING_SCALE[state] || 1;
  }
  if (!P.loop) P.loop = window.requestAnimationFrame(cursorLoop);

  if (!S.on || !S.pub) return;
  const el = e.target instanceof Element ? e.target : null;
  if (el) {
    const card = el.closest(SPOTLIGHT);
    if (card) {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`);
      card.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
    }
  }
  magnet(e.clientX, e.clientY);
  tilt(e.clientX, e.clientY);
}

function cursorLoop() {
  const P = S.pointer;
  P.loop = 0;
  if (!P.on) return;
  P.x = lerp(P.x, P.tx, 0.2);
  P.y = lerp(P.y, P.ty, 0.2);
  P.s = lerp(P.s, P.ts, 0.22);
  S.els.ring.style.transform = `translate3d(${P.x.toFixed(1)}px, ${P.y.toFixed(1)}px, 0) scale(${P.s.toFixed(3)})`;
  S.els.dot.style.transform = `translate3d(${P.tx}px, ${P.ty}px, 0)`;
  S.els.label.style.transform = `translate3d(${P.x.toFixed(1)}px, ${P.y.toFixed(1)}px, 0)`;
  const settled = Math.abs(P.x - P.tx) < 0.2 && Math.abs(P.y - P.ty) < 0.2 && Math.abs(P.s - P.ts) < 0.01;
  if (!settled) P.loop = window.requestAnimationFrame(cursorLoop);
}

// Buttons lean a little towards the pointer when it is close.
function magnet(x, y) {
  for (const el of $$(MAGNETIC)) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = x - cx;
    const dy = y - cy;
    const reach = Math.max(r.width, r.height) / 2 + 56;
    if (Math.hypot(dx, dy) < reach) {
      el.style.setProperty('translate', `${clamp(dx * 0.22, -10, 10).toFixed(1)}px ${clamp(dy * 0.28, -8, 8).toFixed(1)}px`);
    } else if (el.style.getPropertyValue('translate')) {
      el.style.removeProperty('translate');
    }
  }
}

// The hero record sheet turns to face the pointer.
function tilt(x, y) {
  const art = document.querySelector('.hero-art');
  if (!art) return;
  const r = art.getBoundingClientRect();
  const near = x > r.left - 160 && x < r.right + 160 && y > r.top - 160 && y < r.bottom + 160;
  if (!near) {
    if (art.style.getPropertyValue('--rx')) {
      art.style.removeProperty('--rx');
      art.style.removeProperty('--ry');
    }
    return;
  }
  const px = clamp((x - (r.left + r.width / 2)) / (r.width / 2 + 160), -1, 1);
  const py = clamp((y - (r.top + r.height / 2)) / (r.height / 2 + 160), -1, 1);
  art.style.setProperty('--ry', `${(px * 9).toFixed(2)}deg`);
  art.style.setProperty('--rx', `${(-py * 7).toFixed(2)}deg`);
}

// ---------- micro interactions: ripple ----------

function onPointerDown(e) {
  if (!(e.target instanceof Element)) return;
  const el = e.target.closest(RIPPLE);
  if (S.pointer.on && S.on) S.pointer.ts = 0.82;
  if (!el || !S.on || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2.4;
  const dot = make('span', 'mo-ripple');
  dot.style.width = dot.style.height = `${size}px`;
  dot.style.left = `${e.clientX - r.left - size / 2}px`;
  dot.style.top = `${e.clientY - r.top - size / 2}px`;
  // The ripple is placed inside the button, so the button must be a positioning parent.
  const fixed = window.getComputedStyle(el).position === 'static';
  if (fixed) el.style.position = 'relative';
  el.classList.add('mo-rippling');
  el.appendChild(dot);
  window.setTimeout(() => {
    dot.remove();
    if (!el.querySelector('.mo-ripple')) {
      el.classList.remove('mo-rippling');
      if (fixed) el.style.removeProperty('position');
    }
  }, 650);
}

// ---------- media showcase: the photo viewer ----------

function itemData(el) {
  const img = el.querySelector('img');
  const cap = el.getAttribute('data-caption') || (el.querySelector('figcaption') || {}).textContent || (img && img.alt) || '';
  return {
    el,
    src: el.getAttribute('data-full') || (img && (img.currentSrc || img.src)) || '',
    thumb: (img && (img.currentSrc || img.src)) || '',
    alt: (img && img.alt) || cap,
    caption: String(cap).trim(),
  };
}

function onClick(e) {
  if (!(e.target instanceof Element)) return;
  const item = e.target.closest('[data-lightbox]');
  if (!item || S.lb) return;
  if (e.target.closest('a[href], button')) return;
  e.preventDefault();
  openViewer(item);
}

function onKeyDown(e) {
  if (S.lb) return viewerKey(e);
  if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof Element) {
    const item = e.target.closest('[data-lightbox]');
    if (item && item === e.target) {
      e.preventDefault();
      openViewer(item);
    }
  }
}

export function openViewer(trigger) {
  if (!hasDom() || S.lb || !trigger) return;
  const group = trigger.getAttribute('data-lightbox');
  const els = $$('[data-lightbox]').filter((el) => el.getAttribute('data-lightbox') === group);
  const items = els.map(itemData).filter((it) => it.src);
  const start = Math.max(0, els.indexOf(trigger));
  if (!items.length) return;

  const box = make('div', 'mo-lb', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Photo viewer' });
  box.innerHTML =
    '<div class="mo-lb-bg"></div>' +
    '<button type="button" class="mo-lb-close" aria-label="Close the viewer">✕</button>' +
    '<button type="button" class="mo-lb-nav prev" aria-label="Previous photo">‹</button>' +
    '<figure class="mo-lb-stage"><img alt="" draggable="false"><figcaption><span class="mo-lb-cap"></span><span class="mo-lb-count"></span></figcaption></figure>' +
    '<button type="button" class="mo-lb-nav next" aria-label="Next photo">›</button>' +
    '<div class="mo-lb-thumbs" role="group" aria-label="All photos"></div>';
  const thumbs = box.querySelector('.mo-lb-thumbs');
  items.forEach((it, i) => {
    const b = make('button', 'mo-lb-thumb', { type: 'button', 'aria-label': `Photo ${i + 1}: ${it.caption || it.alt}` });
    const im = make('img', '', { alt: '', draggable: 'false' });
    im.src = it.thumb || it.src;
    b.appendChild(im);
    b.addEventListener('click', () => show(i, i > lb.index ? 1 : -1));
    thumbs.appendChild(b);
  });

  const lb = {
    box,
    items,
    index: start,
    returnTo: document.activeElement instanceof HTMLElement ? document.activeElement : trigger,
    img: box.querySelector('.mo-lb-stage img'),
    stage: box.querySelector('.mo-lb-stage'),
    cap: box.querySelector('.mo-lb-cap'),
    count: box.querySelector('.mo-lb-count'),
    thumbs,
    zoomed: false,
    drag: null,
    first: true,
  };
  S.lb = lb;
  document.documentElement.classList.add('mo-viewing');

  // Lock the page behind the viewer without the scroll bar making it jump.
  const bar = window.innerWidth - document.documentElement.clientWidth;
  lb.saved = { overflow: document.body.style.overflow, pad: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (bar > 0) document.body.style.paddingRight = `${bar}px`;
  const root = document.getElementById('root');
  if (root) root.setAttribute('inert', '');

  document.body.appendChild(box);
  box.querySelector('.mo-lb-close').addEventListener('click', closeViewer);
  box.querySelector('.mo-lb-bg').addEventListener('click', closeViewer);
  box.querySelector('.prev').addEventListener('click', () => show(lb.index - 1, -1));
  box.querySelector('.next').addEventListener('click', () => show(lb.index + 1, 1));
  lb.stage.addEventListener('pointerdown', (ev) => {
    lb.drag = { x: ev.clientX, y: ev.clientY, moved: false };
  });
  lb.stage.addEventListener('pointermove', (ev) => {
    if (lb.zoomed) panZoom(ev);
    else if (lb.drag) {
      const dx = ev.clientX - lb.drag.x;
      if (Math.abs(dx) > 6) lb.drag.moved = true;
      if (lb.drag.moved && ev.pointerType !== 'mouse') lb.img.style.transform = `translateX(${dx * 0.5}px)`;
    }
  });
  lb.stage.addEventListener('pointerup', (ev) => {
    const d = lb.drag;
    lb.drag = null;
    if (!d) return;
    const dx = ev.clientX - d.x;
    const dy = ev.clientY - d.y;
    const intent = lb.zoomed ? null : swipeIntent(dx, dy);
    lb.img.style.transform = '';
    if (intent === 'next') show(lb.index + 1, 1);
    else if (intent === 'prev') show(lb.index - 1, -1);
    else if (intent === 'close') closeViewer();
    else if (!d.moved && ev.target === lb.img) toggleZoom(ev);
  });

  show(start, 0);
  window.requestAnimationFrame(() => {
    box.classList.add('open');
    box.querySelector('.mo-lb-close').focus({ preventScroll: true });
  });
}

function show(index, dir) {
  const lb = S.lb;
  if (!lb) return;
  const i = wrapIndex(index, lb.items.length);
  const it = lb.items[i];
  lb.index = i;
  lb.zoomed = false;
  lb.img.classList.remove('zoomed');
  lb.img.style.transformOrigin = '';
  lb.cap.textContent = it.caption;
  lb.count.textContent = `${i + 1} / ${lb.items.length}`;
  lb.thumbs.querySelectorAll('.mo-lb-thumb').forEach((b, n) => {
    b.classList.toggle('on', n === i);
    if (n === i) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
    if (n === i && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: lb.first || !S.on ? 'auto' : 'smooth' });
  });

  const img = lb.img;
  const opening = lb.first;
  lb.first = false;
  img.style.transition = 'none';
  img.style.clipPath = '';
  img.style.transform = '';
  img.style.opacity = '0';
  img.alt = it.alt;
  let ran = false;
  const run = () => {
    if (ran || S.lb !== lb || lb.index !== i) return;
    ran = true;
    if (S.on && opening) {
      // Grow out of the thumbnail.
      const f = flipFrom(it.el.getBoundingClientRect(), img.getBoundingClientRect());
      if (f) {
        img.style.opacity = '1';
        img.style.transform = f.transform;
        img.style.clipPath = f.clip;
        void img.offsetWidth;
        img.style.transition = 'transform .5s cubic-bezier(.2,.8,.2,1), clip-path .5s cubic-bezier(.2,.8,.2,1), scale .3s ease';
        img.style.transform = '';
        img.style.clipPath = 'inset(0px 0px)';
        return;
      }
    }
    if (S.on && dir) {
      img.style.transform = `translateX(${dir * 48}px)`;
      void img.offsetWidth;
      img.style.transition = 'transform .38s cubic-bezier(.2,.8,.2,1), opacity .3s ease, scale .3s ease';
      img.style.transform = '';
    } else {
      img.style.transition = 'opacity .3s ease, scale .3s ease';
    }
    img.style.opacity = '1';
  };
  img.onload = run;
  img.onerror = () => {
    if (S.lb === lb) img.style.opacity = '1';
  };
  img.src = it.src;
  if (img.complete && img.naturalWidth) run();
  // Warm up the photos on either side.
  for (const n of [i + 1, i - 1]) {
    const neighbour = lb.items[wrapIndex(n, lb.items.length)];
    if (neighbour) new Image().src = neighbour.src;
  }
}

function toggleZoom(ev) {
  const lb = S.lb;
  if (!lb) return;
  lb.zoomed = !lb.zoomed;
  lb.img.classList.toggle('zoomed', lb.zoomed);
  if (lb.zoomed) panZoom(ev);
  else lb.img.style.transformOrigin = '';
}

function panZoom(ev) {
  const lb = S.lb;
  if (!lb || !lb.zoomed) return;
  const r = lb.img.getBoundingClientRect();
  const x = clamp(((ev.clientX - r.left) / Math.max(r.width, 1)) * 100, 0, 100);
  const y = clamp(((ev.clientY - r.top) / Math.max(r.height, 1)) * 100, 0, 100);
  lb.img.style.transformOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
}

function viewerKey(e) {
  const lb = S.lb;
  if (!lb) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeViewer();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    show(lb.index + 1, 1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    show(lb.index - 1, -1);
  } else if (e.key === 'Home') {
    e.preventDefault();
    show(0, -1);
  } else if (e.key === 'End') {
    e.preventDefault();
    show(lb.items.length - 1, 1);
  } else if (e.key === 'Tab') {
    // Keep the focus inside the viewer.
    const focusable = Array.from(lb.box.querySelectorAll('button')).filter((b) => !b.disabled);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!lb.box.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
}

export function closeViewer() {
  const lb = S.lb;
  if (!lb) return;
  S.lb = null;
  const { box, img } = lb;
  const thumb = lb.items[lb.index] && lb.items[lb.index].el;
  const done = () => {
    box.remove();
    document.documentElement.classList.remove('mo-viewing');
    document.body.style.overflow = lb.saved.overflow;
    document.body.style.paddingRight = lb.saved.pad;
    const root = document.getElementById('root');
    if (root) root.removeAttribute('inert');
    if (lb.returnTo && document.contains(lb.returnTo)) lb.returnTo.focus({ preventScroll: true });
  };
  box.classList.remove('open');
  box.classList.add('closing');
  if (S.on && thumb && document.contains(thumb)) {
    const f = flipFrom(thumb.getBoundingClientRect(), img.getBoundingClientRect());
    const onScreen = thumb.getBoundingClientRect().bottom > 0 && thumb.getBoundingClientRect().top < window.innerHeight;
    if (f && onScreen) {
      img.style.transition = 'transform .38s cubic-bezier(.5,0,.2,1), clip-path .38s cubic-bezier(.5,0,.2,1), opacity .3s ease';
      img.style.transform = f.transform;
      img.style.clipPath = f.clip;
    }
    window.setTimeout(done, 380);
  } else {
    done();
  }
}

// ---------- test hooks ----------

export function _state() {
  return S;
}
