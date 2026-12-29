/* Click Srushti — interaction layer:
   effect level, Lenis smooth scroll + GSAP/ScrollTrigger (lazy CDN), reveals, advanced cursor,
   magnetic buttons, 3D tilt + glare, smooth FAQ accordions, hologram floor-plan drag, dock spy,
   optional sounds. Everything degrades to native behaviour if a library or capability is missing. */
(function () {
  'use strict';
  var root = document.documentElement, doc = document, body = doc.body;
  var CS = window.CS = window.CS || {};
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mqReduce && mqReduce.matches);
  var coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  var cores = navigator.hardwareConcurrency || 4;
  var mem = navigator.deviceMemory || 4;

  /* ---- Effect level: high / medium / light ---- */
  var level = 'high';
  if (reduced) level = 'light';
  else if (coarse) level = (cores <= 4 || mem <= 4) ? 'light' : 'medium';
  else if (cores <= 4 && mem <= 4) level = 'medium';
  root.setAttribute('data-fx', level);

  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener('change', function (e) {
      reduced = e.matches;
      root.setAttribute('data-motion', reduced ? 'reduced' : 'full');
      if (reduced) showAllReveals();
    });
  }
  root.setAttribute('data-motion', reduced ? 'reduced' : 'full');

  /* ---- Scroll reveals (IntersectionObserver) ---- */
  var io = null;
  function showAllReveals() {
    var els = doc.querySelectorAll('[data-reveal]');
    for (var i = 0; i < els.length; i++) els[i].classList.add('is-in');
  }
  if ('IntersectionObserver' in window && !reduced) {
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  }
  function observeReveals() {
    var els = doc.querySelectorAll('[data-reveal]:not(.is-in)');
    if (!io || reduced) { for (var i = 0; i < els.length; i++) els[i].classList.add('is-in'); return; }
    for (var j = 0; j < els.length; j++) {
      var r = els[j].getBoundingClientRect();
      if (r.top < window.innerHeight * 0.94 && r.bottom > 0) els[j].classList.add('is-in');
      else io.observe(els[j]);
    }
  }
  observeReveals();
  doc.addEventListener('cs:rendered', function () { observeReveals(); onScroll(); });
  window.addEventListener('load', observeReveals);

  /* ---- Smooth scrolling: Lenis driven by GSAP's ticker (skipped on touch primaries, light tier, reduced motion) ---- */
  var lenis = null, gsap = null, ScrollTrigger = null, smoothStarted = false;
  var gsapQueue = [];
  function whenGsap(cb) {
    if (gsap && ScrollTrigger) { try { cb(gsap, ScrollTrigger); } catch (e) {} return; }
    gsapQueue.push(cb);
  }
  function finePointer() {
    if (coarse) return false;
    return !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }
  function startSmooth() {
    if (smoothStarted || reduced || level === 'light' || !finePointer() || !CS.gl) return;
    smoothStarted = true;
    CS.gl.lenis().then(function (Lenis) {
      if (reduced || lenis) return;
      try {
        lenis = new Lenis({
          duration: 1.15,
          easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
          smoothWheel: true, wheelMultiplier: 0.92, touchMultiplier: 1.4, anchors: false,
          prevent: function (node) {
            if (!node || !node.closest) return false;
            return !!node.closest('[data-lenis-prevent], dialog[open], .chat-panel');
          }
        });
      } catch (e) { lenis = null; return; }
      CS.fx.lenis = lenis;
      root.classList.add('lenis', 'lenis-smooth');
      lenis.on('scroll', onScroll);
      try { doc.dispatchEvent(new CustomEvent('cs:lenis')); } catch (e) {}
      CS.gl.gsap().then(function (g) {
        if (reduced) return;
        gsap = g.gsap; ScrollTrigger = g.ScrollTrigger;
        if (!gsap || !ScrollTrigger) return;
        gsap.ticker.add(tickLenis);
        gsap.ticker.lagSmoothing(0);
        lenis.on('scroll', ScrollTrigger.update);
        CS.fx.gsap = gsap; CS.fx.ScrollTrigger = ScrollTrigger; CS.fx.hasGsap = true;
        try { ScrollTrigger.config({ ignoreMobileResize: true }); } catch (e) {}
        var q = gsapQueue.slice(); gsapQueue.length = 0;
        q.forEach(function (cb) { try { cb(gsap, ScrollTrigger); } catch (e) {} });
        try { ScrollTrigger.refresh(); } catch (e) {}
        try { doc.dispatchEvent(new CustomEvent('cs:gsap')); } catch (e) {}
      }).catch(function () {});
    }).catch(function () {});
  }
  function tickLenis(time) { if (lenis) lenis.raf(time * 1000); }
  function armSmooth() {
    if (smoothStarted) return;
    window.setTimeout(startSmooth, reduced ? 0 : 700);
  }
  if (root.classList.contains('intro-done') || root.classList.contains('intro-seen')) armSmooth();
  else doc.addEventListener('cs:intro-done', armSmooth, { once: true });
  window.addEventListener('load', function () { if (!smoothStarted) armSmooth(); });

  function scrollToTarget(target, opts) {
    opts = opts || {};
    var offset = typeof opts.offset === 'number' ? opts.offset : -84;
    if (lenis) { lenis.scrollTo(target, { offset: offset, duration: opts.duration || 1.25 }); return; }
    var el = typeof target === 'string' ? doc.querySelector(target) : target;
    if (!el) return;
    var y = el.getBoundingClientRect().top + (window.scrollY || 0) + offset;
    try { window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, y); }
  }

  /* ---- Optional sounds (muted by default; Web Audio, no files) ---- */
  var soundOn = false;
  try { soundOn = localStorage.getItem('cs-sound') === 'on'; } catch (e) {}
  var audio = null;
  function ensureAudio() {
    if (!audio) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audio = new Ctx();
    }
    if (audio.state === 'suspended' && audio.resume) audio.resume();
    return audio;
  }
  function tone(freq, start, dur, gain) {
    var ctx = ensureAudio(); if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime + start);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.03);
  }
  function play(name) {
    if (!soundOn || reduced) return;
    if (name === 'tick') tone(740, 0, 0.09, 0.035);
    else if (name === 'open') { tone(520, 0, 0.14, 0.04); tone(780, 0.07, 0.18, 0.035); }
    else if (name === 'done') { tone(520, 0, 0.16, 0.04); tone(660, 0.09, 0.18, 0.04); tone(880, 0.18, 0.26, 0.035); }
  }
  function reflectSound() {
    var btns = doc.querySelectorAll('[data-sound-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', soundOn ? 'true' : 'false');
      btns[i].classList.toggle('is-on', soundOn);
      if (CS.i18n) btns[i].setAttribute('aria-label', CS.i18n.t(soundOn ? 'sound.off' : 'sound.on'));
    }
  }
  function setSound(next) {
    soundOn = !!next;
    try { localStorage.setItem('cs-sound', soundOn ? 'on' : 'off'); } catch (e) {}
    if (soundOn) { ensureAudio(); play('open'); }
    reflectSound();
  }
  reflectSound();
  doc.addEventListener('cs:lang', reflectSound);

  /* ---- Dock scroll-spy + header state + parallax ---- */
  var spyIds = ['prp', 'services', 'clinic', 'faq', 'booking', 'contact'];
  var header = doc.getElementById('siteHeader');
  var dockLinks = doc.querySelectorAll('[data-spy]');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset;
    if (header) header.classList.toggle('is-scrolled', y > 16);
    var current = 'top';
    for (var i = 0; i < spyIds.length; i++) {
      var sec = doc.getElementById(spyIds[i]);
      if (sec && sec.getBoundingClientRect().top <= window.innerHeight * 0.42) current = spyIds[i];
    }
    for (var j = 0; j < dockLinks.length; j++) {
      var on = dockLinks[j].getAttribute('data-spy') === current;
      dockLinks[j].classList.toggle('is-active', on);
      if (on && dockLinks[j].tagName === 'A') dockLinks[j].setAttribute('aria-current', 'true'); else dockLinks[j].removeAttribute('aria-current');
    }
    parallax();
    timelineLight();
    /* fallback for very fast jumps: anything now in view reveals */
    if (!reduced) observeReveals();
  }
  /* Journey timeline: light each node as it crosses the reading line and grow the progress beam */
  function timelineLight() {
    var list = doc.getElementById('journeyList');
    if (!list) return;
    var items = list.querySelectorAll('.tl-item');
    if (!items.length) return;
    var line = window.innerHeight * 0.66;
    var lr = list.getBoundingClientRect();
    var lastY = 0;
    for (var i = 0; i < items.length; i++) {
      var r = items[i].getBoundingClientRect();
      var on = r.top + 14 <= line;
      items[i].classList.toggle('is-lit', on);
      if (on) {
        var node = items[i].querySelector('.tl-node');
        var nr = node ? node.getBoundingClientRect() : r;
        lastY = Math.max(lastY, nr.top + nr.height / 2 - lr.top);
      }
    }
    var bar = doc.getElementById('tlProgress');
    if (bar) bar.style.height = lastY > 24 ? Math.min(lr.height, lastY - 24).toFixed(1) + 'px' : '0px';
  }
  function requestScroll() { if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); } }
  window.addEventListener('scroll', requestScroll, { passive: true });
  window.addEventListener('resize', requestScroll);

  var pxEls = doc.querySelectorAll('[data-parallax]');
  function parallax() {
    if (reduced || level === 'light' || !pxEls.length) return;
    var vh = window.innerHeight;
    for (var i = 0; i < pxEls.length; i++) {
      var el = pxEls[i], r = el.getBoundingClientRect();
      if (r.bottom < -80 || r.top > vh + 80) continue;
      var speed = parseFloat(el.getAttribute('data-parallax')) || 0.05;
      var off = (r.top + r.height / 2 - vh / 2) * -speed;
      el.style.transform = 'translate3d(0,' + off.toFixed(1) + 'px,0)';
    }
  }
  onScroll();

  /* ---- Smooth anchor navigation ---- */
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('skip-link')) return;
    var href = a.getAttribute('href');
    if (!href || href === '#' || href.length < 2) return;
    var target = doc.getElementById(href.slice(1));
    if (!target) return;
    e.preventDefault();
    scrollToTarget(target, { offset: href === '#top' ? 0 : -84 });
    try { history.replaceState(null, '', href); } catch (er) {}
    /* keep keyboard / screen-reader context on the destination */
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    try { target.focus({ preventScroll: true }); } catch (er) {}
  });

  /* ---- Optional sounds + ripple on press ---- */
  doc.addEventListener('click', function (e) {
    var sBtn = e.target.closest && e.target.closest('[data-sound-toggle]');
    if (sBtn) { setSound(!soundOn); return; }
    var hit = e.target.closest && e.target.closest('.btn, .faq-q, .dock a, .dock button:not([data-sound-toggle]), [data-lang], [data-theme-toggle], .chip-btn, .fl-btn, .slot-chip, .cal-day');
    if (hit) play('tick');
  });
  doc.addEventListener('pointerdown', function (e) {
    if (reduced) return;
    var host = e.target.closest && e.target.closest('.btn, .dock a, .dock button, .icon-btn, .choice span, .faq-q, .slot-chip > span, .cal-day');
    if (!host) return;
    var r = host.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 2.1;
    var s = doc.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px';
    s.style.top = (e.clientY - r.top - size / 2) + 'px';
    host.appendChild(s);
    window.setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 680);
  });

  /* ---- FAQ accordions (smooth height animation, aria-expanded + hidden stay truthful) ---- */
  doc.addEventListener('click', function (e) {
    var q = e.target.closest && e.target.closest('.faq-q');
    if (!q) return;
    var open = q.getAttribute('aria-expanded') === 'true';
    var panel = doc.getElementById(q.getAttribute('aria-controls'));
    q.setAttribute('aria-expanded', open ? 'false' : 'true');
    if (!panel) return;
    if (panel._faqAnim) { try { panel._faqAnim.cancel(); } catch (er) {} panel._faqAnim = null; }
    if (!panel.animate || reduced) { panel.hidden = open; panel.style.height = ''; panel.style.opacity = ''; return; }
    var D = 300, easeOpen = 'cubic-bezier(0.22, 0.9, 0.24, 1)', easeClose = 'cubic-bezier(0.4, 0, 0.2, 1)';
    if (open) {
      var h = panel.scrollHeight;
      panel.style.height = h + 'px'; panel.style.opacity = '1';
      var a = panel.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 240, easing: easeClose });
      panel._faqAnim = a;
      a.onfinish = function () { panel.hidden = true; panel.style.height = ''; panel.style.opacity = ''; panel._faqAnim = null; };
      a.oncancel = function () { panel._faqAnim = null; };
    } else {
      panel.hidden = false;
      panel.style.height = '';
      var full = panel.scrollHeight;
      var b = panel.animate([{ height: '0px', opacity: 0 }, { height: full + 'px', opacity: 1 }], { duration: D, easing: easeOpen });
      panel._faqAnim = b;
      b.onfinish = function () { panel.style.height = ''; panel._faqAnim = null; };
      b.oncancel = function () { panel._faqAnim = null; };
    }
  });

  /* ---- Mobile menu ---- */
  var menuBtn = doc.getElementById('menuBtn'), menu = doc.getElementById('mobileMenu');
  function setMenu(open) {
    if (!menu || !menuBtn) return;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', CS.i18n ? CS.i18n.t(open ? 'header.closeMenu' : 'header.menu') : '');
    if (open) { var first = menu.querySelector('a,button'); if (first) first.focus(); }
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener('click', function () { setMenu(menu.hidden); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a, [data-book]')) setMenu(false); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
    doc.addEventListener('pointerdown', function (e) { if (!menu.hidden && !e.target.closest('#mobileMenu, #menuBtn')) setMenu(false); });
    doc.addEventListener('cs:lang', function () { if (CS.i18n) menuBtn.setAttribute('aria-label', CS.i18n.t(menu.hidden ? 'header.menu' : 'header.closeMenu')); });
  }

  /* ---- Advanced cursor (dot + lag ring + glow), magnetic buttons, 3D tilt + glare ---- */
  if (finePointer() && !reduced && level !== 'light') {
    root.classList.add('has-cursor');

    var cursor = doc.createElement('div');
    cursor.className = 'cursor'; cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<span class="cursor-glow"></span><span class="cursor-ring"></span><span class="cursor-dot"></span>';
    body.appendChild(cursor);
    var ring = cursor.querySelector('.cursor-ring');
    var glow = cursor.querySelector('.cursor-glow');
    var cx = -100, cy = -100, tx = -100, ty = -100, rx = -100, ry = -100, gx = -100, gy = -100;
    var raf = null, seen = false;

    function cursorTick() {
      cx += (tx - cx) * 0.24; cy += (ty - cy) * 0.24;
      rx += (tx - rx) * 0.13; ry += (ty - ry) * 0.13;
      gx += (tx - gx) * 0.06; gy += (ty - gy) * 0.06;
      cursor.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';
      ring.style.transform = 'translate3d(' + (rx - cx).toFixed(2) + 'px,' + (ry - cy).toFixed(2) + 'px,0)';
      glow.style.transform = 'translate3d(' + (gx - cx).toFixed(2) + 'px,' + (gy - cy).toFixed(2) + 'px,0)';
      if (Math.abs(tx - cx) + Math.abs(ty - cy) + Math.abs(tx - rx) + Math.abs(ty - ry) + Math.abs(tx - gx) + Math.abs(ty - gy) > 0.2) raf = window.requestAnimationFrame(cursorTick);
      else raf = null;
    }

    var magnet = null, tiltEl = null, tiltStrength = 6;

    function resetMagnet() { if (magnet) { magnet.style.transform = ''; magnet = null; } }
    function resetTilt() {
      if (tiltEl) {
        var el = tiltEl; tiltEl = null;
        el.classList.remove('is-tilting');
        el.style.transform = '';
        el.style.removeProperty('--mx'); el.style.removeProperty('--my');
      }
    }

    var HOT = 'a, button, [role="button"], label.choice, .faq-q, [data-tilt], [data-magnetic], .slot-chip, .cal-day, .fl-btn, .prp-step, .holo-stage, .chat-fab, .loader-skip';
    var TEXT = 'input[type="text"], input[type="tel"], input[type="date"], input[type="email"], input:not([type]), textarea, [contenteditable="true"]';

    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      tx = e.clientX; ty = e.clientY;
      if (!seen) { seen = true; cx = rx = gx = tx; cy = ry = gy = ty; cursor.classList.add('is-on'); }
      if (!raf) raf = window.requestAnimationFrame(cursorTick);
      if (!e.target || !e.target.closest) return;
      var hot = e.target.closest(HOT);
      var txt = e.target.closest(TEXT);
      cursor.classList.toggle('is-hot', !!hot && !txt);
      cursor.classList.toggle('is-text', !!txt);

      /* magnetic buttons */
      var m = e.target.closest('[data-magnetic]');
      if (m !== magnet) { resetMagnet(); magnet = m; }
      if (magnet) {
        var mr = magnet.getBoundingClientRect();
        var mx = (e.clientX - (mr.left + mr.width / 2)) * 0.16;
        var my = (e.clientY - (mr.top + mr.height / 2)) * 0.22;
        magnet.style.transform = 'translate3d(' + mx.toFixed(1) + 'px,' + my.toFixed(1) + 'px,0)';
      }

      /* 3D tilt cards / frames with a tracking glare highlight */
      var tl = e.target.closest('[data-tilt]');
      if (tl && tl.hasAttribute('data-reveal') && !tl.classList.contains('is-in')) tl = null;
      if (tl !== tiltEl) { resetTilt(); tiltEl = tl; }
      if (tiltEl) {
        var tr = tiltEl.getBoundingClientRect();
        var px = (e.clientX - (tr.left + tr.width / 2)) / (tr.width / 2);
        var py = (e.clientY - (tr.top + tr.height / 2)) / (tr.height / 2);
        px = Math.max(-1, Math.min(1, px)); py = Math.max(-1, Math.min(1, py));
        var strength = tiltEl.classList.contains('arch-frame') ? 8 : tiltEl.classList.contains('gal-tile') ? 7 : 5.5;
        tiltStrength = strength;
        tiltEl.classList.add('is-tilting');
        tiltEl.style.transform = 'perspective(1000px) rotateX(' + (-py * strength).toFixed(2) + 'deg) rotateY(' + (px * strength).toFixed(2) + 'deg)';
        tiltEl.style.setProperty('--mx', ((px + 1) * 50).toFixed(1) + '%');
        tiltEl.style.setProperty('--my', ((py + 1) * 50).toFixed(1) + '%');
      }
    }, { passive: true });

    doc.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch') cursor.classList.add('is-down'); });
    doc.addEventListener('pointerup', function () { cursor.classList.remove('is-down'); });
    doc.addEventListener('pointercancel', function () { cursor.classList.remove('is-down'); });
    root.addEventListener('mouseleave', function () { cursor.classList.remove('is-on', 'is-hot', 'is-text', 'is-down'); seen = false; resetMagnet(); resetTilt(); });
    window.addEventListener('blur', function () { cursor.classList.remove('is-down'); resetMagnet(); resetTilt(); });
  }

  /* ---- Holographic floor plan (CSS-3D): drag / arrow keys / double-click reset ---- */
  var holo = { stage: null, floor: null, rz: -28, rx: 58, tz: -28, tx: 58, drag: false, sx: 0, sy: 0, bz: 0, bx: 0, on: false, raf: 0, t0: 0, seen: false, io: null, model: false, defRz: -28, defRx: 58, minRz: -82, maxRz: 22, minRx: 34, maxRx: 74 };

  function holoApply(now) {
    if (!holo.floor) { holo.raf = 0; return; }
    if (!holo.drag) {
      var k = reduced || level === 'light' ? 1 : 0.1;
      holo.rz += (holo.tz - holo.rz) * k;
      holo.rx += (holo.tx - holo.rx) * k;
    } else {
      holo.rz += (holo.tz - holo.rz) * 0.28;
      holo.rx += (holo.tx - holo.rx) * 0.28;
    }
    var idle = (reduced || level === 'light' || holo.drag) ? 0 : Math.sin(now / 2300) * 3.2;
    holo.floor.style.setProperty('--rz', (holo.rz + idle).toFixed(2) + 'deg');
    holo.floor.style.setProperty('--rx', holo.rx.toFixed(2) + 'deg');
    var settle = Math.abs(holo.tz - holo.rz) + Math.abs(holo.tx - holo.rx);
    if (holo.drag || settle > 0.08 || (!reduced && level !== 'light' && holo.on && !doc.hidden)) {
      holo.raf = window.requestAnimationFrame(holoApply);
    } else holo.raf = 0;
  }
  function holoKick() { if (!holo.raf && holo.floor) holo.raf = window.requestAnimationFrame(holoApply); }
  function holoSync() {
    var stage = doc.querySelector('.holo-stage');
    if (!stage) { holo.stage = null; holo.floor = null; return; }
    if (stage === holo.stage) return;
    holo.stage = stage;
    holo.floor = stage.querySelector('.holo-floor');
    holo.model = !!(holo.floor && holo.floor.classList.contains('holo-floor--model'));
    /* a pre-rendered 3D model already looks down at the plan; keep its tilt gentle so it reads clearly */
    holo.defRz = holo.model ? -14 : -28;
    holo.defRx = holo.model ? 15 : 58;
    holo.minRz = holo.model ? -44 : -82;
    holo.maxRz = holo.model ? 24 : 22;
    holo.minRx = holo.model ? 2 : 34;
    holo.maxRx = holo.model ? 40 : 74;
    holo.rz = holo.tz = holo.defRz; holo.rx = holo.tx = holo.defRx; holo.drag = false;
    if (holo.io) holo.io.disconnect();
    if ('IntersectionObserver' in window) {
      holo.io = new IntersectionObserver(function (en) { holo.on = en[0].isIntersecting; if (holo.on) holoKick(); }, { threshold: 0.05 });
      holo.io.observe(stage);
    } else holo.on = true;
    holoKick();
  }
  doc.addEventListener('pointerdown', function (e) {
    var stage = e.target.closest && e.target.closest('.holo-stage');
    if (!stage) return;
    holoSync();
    if (!holo.floor || stage !== holo.stage) return;
    holo.drag = true; holo.sx = e.clientX; holo.sy = e.clientY; holo.bz = holo.tz; holo.bx = holo.tx;
    stage.classList.add('is-dragging');
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    holoKick();
  });
  doc.addEventListener('pointermove', function (e) {
    if (!holo.drag) return;
    var dx = e.clientX - holo.sx, dy = e.clientY - holo.sy;
    holo.tz = Math.max(holo.minRz, Math.min(holo.maxRz, holo.bz + dx * (holo.model ? 0.18 : 0.22)));
    holo.tx = Math.max(holo.minRx, Math.min(holo.maxRx, holo.bx - dy * (holo.model ? 0.14 : 0.2)));
  }, { passive: true });
  function holoEnd() {
    if (!holo.drag) return;
    holo.drag = false;
    if (holo.stage) holo.stage.classList.remove('is-dragging');
    holoKick();
  }
  doc.addEventListener('pointerup', holoEnd);
  doc.addEventListener('pointercancel', holoEnd);
  doc.addEventListener('dblclick', function (e) {
    if (e.target.closest && e.target.closest('.holo-stage')) { holo.tz = holo.defRz; holo.tx = holo.defRx; holoKick(); }
  });
  doc.addEventListener('keydown', function (e) {
    var stage = e.target.closest && e.target.closest('.holo-stage');
    if (!stage) return;
    holoSync();
    if (e.key === 'ArrowLeft') { holo.tz = Math.max(holo.minRz, holo.tz - 7); holoKick(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { holo.tz = Math.min(holo.maxRz, holo.tz + 7); holoKick(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { holo.tx = Math.max(holo.minRx, holo.tx - 4); holoKick(); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { holo.tx = Math.min(holo.maxRx, holo.tx + 4); holoKick(); e.preventDefault(); }
    else if (e.key === 'Home' || e.key === '0') { holo.tz = holo.defRz; holo.tx = holo.defRx; holoKick(); e.preventDefault(); }
  });
  window.setTimeout(holoSync, 0);
  doc.addEventListener('cs:rendered', function () { window.setTimeout(holoSync, 0); });
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) holoKick(); });

  CS.fx = {
    level: level, reduced: reduced, coarse: coarse, play: play, refresh: function () { observeReveals(); onScroll(); if (ScrollTrigger) { try { ScrollTrigger.refresh(); } catch (e) {} } },
    scrollTo: scrollToTarget, whenGsap: whenGsap, hasGsap: false, lenis: null, gsap: null, ScrollTrigger: null,
    cursorMode: finePointer() && !reduced && level !== 'light', holoSync: holoSync
  };
})();
