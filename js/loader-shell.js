/* Click Srushti — intro loader shell.
   Owns the counter, arc, labels and the hard time cap (2000 ms, 700 ms reduced).
   The 3D stethoscope (three-loader.js) listens to the cs:loader-* events and paints the canvas;
   if WebGL or the CDN is unavailable the ring + counter below is what the visitor sees. */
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
  if (!loader || !window.CS_CONFIG) { if (loader) loader.hidden = true; return; }

  var seen = false;
  try { seen = sessionStorage.getItem('cs-intro') === '1'; } catch (e) {}
  if (seen) { loader.hidden = true; root.classList.add('intro-seen', 'intro-done'); done(); return; }

  var t = function (k) { return window.CS && window.CS.i18n ? window.CS.i18n.t(k) : k; };
  var countEl = doc.getElementById('loaderCount');
  var labelEl = doc.getElementById('loaderLabel');
  var arcEl = doc.getElementById('loaderArc');
  var skipBtn = doc.getElementById('loaderSkip');
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mqReduce && mqReduce.matches);
  var fxLevel = root.getAttribute('data-fx') || 'high';
  var MIN_MS = reduced ? 260 : 3200, MAX_MS = reduced ? 700 : 4800, READY_MS = reduced ? 160 : 2200;
  var FADE_MS = reduced ? 40 : 1050;
  var C = 2 * Math.PI * 92;

  loader.hidden = false;
  root.classList.add('is-loading');
  if (arcEl) {
    arcEl.style.strokeDasharray = C.toFixed(2);
    arcEl.style.strokeDashoffset = C.toFixed(2);
  }

  var pageLoaded = doc.readyState === 'complete';
  window.addEventListener('load', function () { pageLoaded = true; });

  var p = 0, t0 = performance.now(), finished = false, raf = null, lastPct = -1;
  var readyAt = 0, startAtReady = 0;
  var labels = ['loader.label1', 'loader.label2', 'loader.label3', 'loader.label4'];

  function easeOut(k) { return 1 - Math.pow(1 - k, 3); }

  function draw(pct) {
    if (countEl) countEl.textContent = String(pct).padStart(3, '0');
    loader.setAttribute('data-progress', String(pct));
    if (arcEl) arcEl.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(2);
    var key = pct < 28 ? labels[0] : pct < 68 ? labels[1] : pct < 100 ? labels[2] : labels[3];
    if (labelEl && labelEl.getAttribute('data-key') !== key) { labelEl.setAttribute('data-key', key); labelEl.textContent = t(key); }
    emit('cs:loader-progress', { pct: pct });
  }

  function finish(skipped) {
    if (finished) return;
    finished = true;
    if (raf) window.cancelAnimationFrame(raf);
    draw(100);
    emit('cs:loader-burst', { skipped: !!skipped });
    try { sessionStorage.setItem('cs-intro', '1'); } catch (e) {}
    root.classList.add('intro-done');
    /* Give the 3D stethoscope dive-in and particle burst a calm, enjoyable beat before dissolving into the page */
    var has3d = fxLevel === 'high' || fxLevel === 'medium';
    var wait = (reduced) ? 0 : skipped ? 60 : (has3d ? 520 : 260);
    window.setTimeout(function () {
      /* reveal the page as the overlay fades so the hand-off feels continuous */
      loader.classList.add('is-done');
      root.classList.remove('is-loading');
      emit('cs:loader-fade');
      window.setTimeout(function () {
        loader.hidden = true;
        emit('cs:loader-done');
        done();
      }, FADE_MS);
    }, wait);
  }

  function tick(now) {
    if (finished) return;
    var elapsed = now - t0;
    /* hard cap: the shell never holds the visitor longer than MAX_MS, even if a font or the network is slow */
    if (elapsed >= MAX_MS) { finish(false); return; }
    if (pageLoaded && !readyAt) { readyAt = now; startAtReady = p; }
    var target;
    if (readyAt) {
      /* page is ready: glide to 100 and land at a fixed time (at least MIN_MS, never past MAX_MS) */
      var finishAt = Math.min(MAX_MS, Math.max(MIN_MS, (readyAt - t0) + READY_MS));
      var k = Math.min(1, elapsed / finishAt);
      target = startAtReady + (100 - startAtReady) * easeOut(k);
    } else {
      /* still loading: ease toward 94 */
      target = Math.min(94, 88 * easeOut(Math.min(1, elapsed / (MAX_MS * 0.85))));
    }
    if (target > p) p = target;
    var pct = Math.min(100, Math.floor(p));
    if (pct !== lastPct) { lastPct = pct; draw(pct); }
    if (pct >= 100) { finish(false); return; }
    raf = window.requestAnimationFrame(tick);
  }

  draw(0);
  if (skipBtn) skipBtn.addEventListener('click', function () { finish(true); });
  doc.addEventListener('cs:lang', function () { if (labelEl) labelEl.setAttribute('data-key', ''); draw(lastPct < 0 ? 0 : lastPct); });
  raf = window.requestAnimationFrame(tick);
})();
