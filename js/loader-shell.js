/* Click Srushti — intro loader shell.
   Owns the 0-100 counter, the progress ring, the label sequence and the hard time cap.
   The hero is a pre-rendered realistic stethoscope (public/images/stethoscope-3d.webp, from
   the CC0 mint.gg model, see CREDITS.md) animated in CSS 3D; no WebGL or CDN is required, so
   the intro never delays or blocks the page. The counter counts 0-100 over ~4.8 s and a hard
   timer dismisses the overlay shortly after 5.5 s even on a slow network or a throttled tab. */
(function () {
  'use strict';
  var root = document.documentElement, doc = document;
  var loader = doc.getElementById('loader');
  function emit(name, detail) {
    try { doc.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) {}
  }
  var done = function () {
    emit('cs:intro-done');
    if (window.CS && window.CS.fx && window.CS.fx.refresh) window.CS.fx.refresh();
  };
  if (!loader) { done(); return; }

  var t = function (k) { return window.CS && window.CS.i18n ? window.CS.i18n.t(k) : k; };
  var countEl = doc.getElementById('loaderCount');
  var labelEl = doc.getElementById('loaderLabel');
  var arcEl = doc.getElementById('loaderArc');
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mqReduce && mqReduce.matches);
  var COUNT_MS = reduced ? 900 : 4800;       /* 0 -> 100 */
  var HOLD_MS = reduced ? 40 : 300;          /* a beat on 100% before the overlay fades */
  var HARD_CAP_MS = reduced ? 1500 : 5600;   /* absolute cap: the loader never owns the page longer than this */
  var FADE_MS = reduced ? 40 : 950;
  var C = 2 * Math.PI * 92;
  var labels = ['loader.label1', 'loader.label2', 'loader.label3', 'loader.label4'];
  var p = 0, t0 = performance.now(), finished = false, raf = 0, lastPct = -1, hardTimer = 0;

  loader.hidden = false;
  root.classList.add('is-loading');
  if (arcEl) {
    arcEl.style.strokeDasharray = C.toFixed(2);
    arcEl.style.strokeDashoffset = C.toFixed(2);
  }

  function draw(pct) {
    if (countEl) countEl.textContent = String(pct).padStart(3, '0');
    loader.setAttribute('data-progress', String(pct));
    if (arcEl) arcEl.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(2);
    var key = pct < 24 ? labels[0] : pct < 56 ? labels[1] : pct < 100 ? labels[2] : labels[3];
    if (labelEl && labelEl.getAttribute('data-key') !== key) { labelEl.setAttribute('data-key', key); labelEl.textContent = t(key); }
    emit('cs:loader-progress', { pct: pct });
  }

  function finish(forced) {
    if (finished) return;
    finished = true;
    if (raf) window.cancelAnimationFrame(raf);
    if (hardTimer) window.clearTimeout(hardTimer);
    draw(100);
    emit('cs:loader-burst', { forced: !!forced });
    root.classList.add('intro-done');
    /* a short beat on 100% and the welcome line, then the overlay dissolves into the page */
    window.setTimeout(function () {
      loader.classList.add('is-done');
      root.classList.remove('is-loading');
      emit('cs:loader-fade');
      window.setTimeout(function () {
        loader.hidden = true;
        emit('cs:loader-done');
        done();
      }, FADE_MS);
    }, forced ? 40 : HOLD_MS);
  }

  /* gentle ease that still moves early: ~60% counted by the halfway point */
  function ease(k) { return k <= 0 ? 0 : k >= 1 ? 1 : 0.62 * k + 0.38 * (1 - Math.pow(1 - k, 2.2)); }

  function tick(now) {
    if (finished) return;
    var k = Math.min(1, (now - t0) / COUNT_MS);
    p = 100 * ease(k);
    var pct = Math.min(100, Math.floor(p));
    if (pct !== lastPct) { lastPct = pct; draw(pct); }
    if (k >= 1) { finish(false); return; }
    raf = window.requestAnimationFrame(tick);
  }

  var skipBtn = doc.getElementById('loaderSkip');
  if (skipBtn) skipBtn.addEventListener('click', function () { finish(true); });
  draw(0);
  /* hard cap on a timer (not rAF) so a paused/throttled tab still releases the page */
  hardTimer = window.setTimeout(function () { finish(true); }, HARD_CAP_MS);
  doc.addEventListener('cs:lang', function () { if (labelEl) labelEl.setAttribute('data-key', ''); draw(lastPct < 0 ? 0 : lastPct); });
  raf = window.requestAnimationFrame(tick);
})();
