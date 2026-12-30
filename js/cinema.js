/* Srushti Clinic — scroll cinema
   Drives the three reference-inspired set pieces: the pinned film with its light picker,
   the scroll-scrubbed colour clock ("One evening at Srushti"), and the pinned six-step list
   with a changing mosaic. The shared light choice also feeds the closing light-bar CTA. */
(function () {
  'use strict';

  var doc = document, win = window, root = doc.documentElement;
  var mqReduce = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mqReduce && mqReduce.matches);

  function lazyMedia() { return win.CS && win.CS.lazyMedia; }
  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
  function toArray(list) { return Array.prototype.slice.call(list || []); }

  /* ======================================================================
     Shared light system (film light picker + closing light bars)
     ====================================================================== */
  var LIGHTS = {
    golden: { name: 'Golden' },
    rose: { name: 'Rose' },
    aqua: { name: 'Aqua' },
    moon: { name: 'Moon' },
    sage: { name: 'Sage' }
  };

  function applyLight(key, persist) {
    if (!LIGHTS[key]) key = 'moon';
    root.setAttribute('data-light', key);
    var label = doc.getElementById('glowLightName');
    if (label) label.textContent = LIGHTS[key].name;
    var btns = doc.querySelectorAll('[data-light-btn]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-light-btn') === key;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (persist) {
      try { localStorage.setItem('cs-light', key); } catch (e) {}
    }
  }

  var savedLight = null;
  try { savedLight = localStorage.getItem('cs-light'); } catch (e) {}
  applyLight(savedLight || 'moon', false);

  doc.addEventListener('click', function (event) {
    var btn = event.target && event.target.closest ? event.target.closest('[data-light-btn]') : null;
    if (!btn) return;
    applyLight(btn.getAttribute('data-light-btn'), true);
    var sticky = doc.getElementById('filmSticky');
    if (sticky) {
      sticky.classList.remove('is-flash');
      void sticky.offsetWidth;
      sticky.classList.add('is-flash');
    }
  });

  /* ======================================================================
     1. Film — pinned cross-fading shots
     ====================================================================== */
  var film = {
    track: doc.getElementById('filmTrack'),
    sticky: doc.getElementById('filmSticky'),
    shots: toArray(doc.querySelectorAll('[data-film-shot]')),
    caps: toArray(doc.querySelectorAll('[data-film-caption]')),
    count: doc.getElementById('filmCount'),
    total: 5,
    active: -1
  };

  function setFilmStage(index) {
    if (index === film.active || !film.sticky) return;
    var lm = lazyMedia();
    if (lm) {
      if (film.shots[index]) lm.ensure(film.shots[index]);
      if (film.shots[index + 1]) lm.ensure(film.shots[index + 1]);
      if (film.shots[index - 1]) lm.ensure(film.shots[index - 1]);
    }
    film.active = index;
    film.sticky.setAttribute('data-film-stage', String(index));
    film.sticky.classList.toggle('is-lit', index === 4);
    for (var i = 0; i < film.shots.length; i++) {
      film.shots[i].classList.toggle('is-active', i === index);
    }
    for (var j = 0; j < film.caps.length; j++) {
      film.caps[j].classList.toggle('is-active', j === index);
    }
    if (film.count) film.count.textContent = (index + 1 < 10 ? '0' : '') + (index + 1);
  }

  function updateFilm() {
    if (reduced || !film.track) return;
    var rect = film.track.getBoundingClientRect();
    var vh = win.innerHeight || root.clientHeight;
    if (rect.bottom < -60 || rect.top > vh + 60) return;
    var span = rect.height - vh;
    if (span <= 0) return;
    var p = clamp(-rect.top / span, 0, 1);
    var index = Math.min(film.total - 1, Math.floor(p * film.total));
    setFilmStage(index);
  }

  if (lazyMedia()) {
    lazyMedia().defer(film.shots, function (img) { return img.closest('[data-film-shot]') === film.shots[0]; });
    lazyMedia().onNear(film.track, function () {
      if (film.shots[0]) lazyMedia().ensure(film.shots[0]);
      if (film.shots[1]) lazyMedia().ensure(film.shots[1]);
    });
  }
  setFilmStage(0);

  /* ======================================================================
     2. Clock — scroll-scrubbed time + colour + copy
     ====================================================================== */
  var CLOCK = [
    {
      time: '18:00', title: 'OPD opens',
      desc: 'Evening consultations begin at 6:00 PM.',
      bg1: [255, 226, 200], bg2: [255, 171, 126], bg3: [239, 134, 90],
      ink: [107, 42, 18], glow: [255, 217, 184], glowAmt: 0
    },
    {
      time: '18:45', title: 'Share your availability',
      desc: 'Tell us when you are generally free. The clinic checks its diary for an open slot.',
      bg1: [238, 247, 255], bg2: [182, 219, 247], bg3: [124, 178, 230],
      ink: [17, 58, 100], glow: [223, 241, 255], glowAmt: 0
    },
    {
      time: '19:30', title: 'Doctor-led consultation',
      desc: 'Dr. Sejal More, BAMS, Founder of Srushti Clinic, listens to your hair and scalp concerns.',
      bg1: [226, 251, 234], bg2: [143, 231, 184], bg3: [62, 189, 125],
      ink: [12, 58, 37], glow: [217, 255, 231], glowAmt: 0
    },
    {
      time: '20:15', title: 'A clear next step',
      desc: 'The clinician explains whether PRP is suitable, along with risks, alternatives and uncertain outcomes.',
      bg1: [255, 240, 204], bg2: [255, 180, 95], bg3: [239, 126, 48],
      ink: [94, 39, 8], glow: [255, 225, 176], glowAmt: 0.12
    },
    {
      time: '21:00', title: 'Confirmed on WhatsApp',
      desc: 'The clinic chooses an open slot and confirms your appointment on WhatsApp.',
      bg1: [255, 111, 82], bg2: [215, 40, 29], bg3: [125, 15, 10],
      ink: [255, 245, 234], glow: [255, 176, 138], glowAmt: 0.65
    },
    {
      time: '21:45', title: 'One call away',
      desc: 'Phone and WhatsApp: +91 84214 41704. OPD continues until 10:00 PM.',
      bg1: [58, 36, 22], bg2: [21, 13, 9], bg3: [7, 5, 4],
      ink: [255, 213, 154], glow: [255, 180, 94], glowAmt: 1
    },
    {
      time: '22:00', title: 'The clinic desk closes',
      desc: 'Send a consultation request anytime. The clinic checks its diary and contacts you when it reopens.',
      bg1: [26, 34, 44], bg2: [12, 17, 24], bg3: [6, 9, 13],
      ink: [238, 243, 248], glow: [169, 214, 245], glowAmt: 0.12
    }
  ];

  var clock = {
    track: doc.getElementById('clkTrack'),
    sticky: doc.getElementById('clkSticky'),
    time: doc.getElementById('clkTime'),
    ghost: doc.getElementById('clkTimeGhost'),
    title: doc.getElementById('clkTitle'),
    desc: doc.getElementById('clkDesc'),
    active: -1
  };

  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function rgb(c) {
    return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  }
  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a.toFixed(3) + ')';
  }
  function replay(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function setClockStage(index) {
    if (index === clock.active || !clock.sticky) return;
    var stage = CLOCK[index];
    var cms = win.CS && win.CS.cms;
    var stageTitle = cms ? cms.text('clock.' + index + '.title', stage.title) : stage.title;
    var stageDesc = cms ? cms.text('clock.' + index + '.desc', stage.desc) : stage.desc;
    var previous = clock.active;
    clock.active = index;
    clock.sticky.setAttribute('data-clock-stage', String(index));
    if (previous === -1 || reduced) {
      if (clock.time) clock.time.textContent = stage.time;
      if (clock.title) clock.title.textContent = stageTitle;
      if (clock.desc) clock.desc.textContent = stageDesc;
      return;
    }
    if (clock.ghost && clock.time) {
      clock.ghost.textContent = clock.time.textContent;
      replay(clock.ghost, 'is-out');
    }
    if (clock.time) {
      clock.time.textContent = stage.time;
      replay(clock.time, 'is-in');
    }
    if (clock.title) {
      clock.title.textContent = stageTitle;
      replay(clock.title, 'is-in');
    }
    if (clock.desc) {
      clock.desc.textContent = stageDesc;
      replay(clock.desc, 'is-in');
    }
  }

  function updateClock() {
    if (reduced || !clock.track || !clock.sticky) return;
    var rect = clock.track.getBoundingClientRect();
    var vh = win.innerHeight || root.clientHeight;
    if (rect.bottom < -80 || rect.top > vh + 80) return;
    var span = rect.height - vh;
    if (span <= 0) return;
    var p = clamp(-rect.top / span, 0, 1);
    var pos = p * (CLOCK.length - 1);
    var i0 = Math.floor(pos);
    var i1 = Math.min(CLOCK.length - 1, i0 + 1);
    var f = pos - i0;
    var a = CLOCK[i0], b = CLOCK[i1];

    var glow = mix(a.glow, b.glow, f);
    var glowAmt = a.glowAmt + (b.glowAmt - a.glowAmt) * f;

    clock.sticky.style.setProperty('--clk-bg1', rgb(mix(a.bg1, b.bg1, f)));
    clock.sticky.style.setProperty('--clk-bg2', rgb(mix(a.bg2, b.bg2, f)));
    clock.sticky.style.setProperty('--clk-bg3', rgb(mix(a.bg3, b.bg3, f)));
    clock.sticky.style.setProperty('--clk-ink', rgb(mix(a.ink, b.ink, f)));
    clock.sticky.style.setProperty('--clk-glow-strong', rgba(glow, glowAmt));
    clock.sticky.style.setProperty('--clk-glow-soft', rgba(glow, glowAmt * 0.5));
    clock.sticky.style.setProperty('--clk-glow-amt', glowAmt.toFixed(3));
    clock.sticky.style.setProperty('--clk-p', p.toFixed(4));

    setClockStage(Math.round(pos));
  }

  /* ======================================================================
     3. Six — pinned list + changing mosaic
     ====================================================================== */
  var SIX_COUNT = 6;
  var six = {
    track: doc.getElementById('sixTrack'),
    sticky: doc.getElementById('sixSticky'),
    items: toArray(doc.querySelectorAll('.six-item')),
    buttons: toArray(doc.querySelectorAll('.six-btn')),
    imgs: toArray(doc.querySelectorAll('[data-six-img]')),
    active: -1
  };

  function setSixStage(index) {
    if (index === six.active) return;
    var lm = lazyMedia();
    if (lm) {
      lm.ensureWhere(six.imgs, 'data-six-img', index);
      if (index + 1 < SIX_COUNT) lm.ensureWhere(six.imgs, 'data-six-img', index + 1);
      if (index > 0) lm.ensureWhere(six.imgs, 'data-six-img', index - 1);
    }
    six.active = index;
    if (six.sticky) six.sticky.setAttribute('data-six-stage', String(index));
    for (var i = 0; i < six.items.length; i++) {
      var on = i === index;
      six.items[i].classList.toggle('is-active', on);
      var btn = six.buttons[i];
      if (btn) {
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) btn.setAttribute('aria-current', 'step');
        else btn.removeAttribute('aria-current');
      }
    }
    for (var j = 0; j < six.imgs.length; j++) {
      six.imgs[j].classList.toggle('is-active', Number(six.imgs[j].getAttribute('data-six-img')) === index);
    }
  }

  function updateSix() {
    if (reduced || !six.track) return;
    var rect = six.track.getBoundingClientRect();
    var vh = win.innerHeight || root.clientHeight;
    if (rect.bottom < -60 || rect.top > vh + 60) return;
    var span = rect.height - vh;
    if (span <= 0) return;
    var p = clamp(-rect.top / span, 0, 1);
    var index = Math.min(SIX_COUNT - 1, Math.floor(p * SIX_COUNT));
    setSixStage(index);
  }

  function jumpToSix(index) {
    if (reduced || !six.track) return;
    var rect = six.track.getBoundingClientRect();
    var top = rect.top + (win.pageYOffset || win.scrollY || 0);
    var span = rect.height - (win.innerHeight || root.clientHeight);
    if (span <= 0) return;
    var y = top + ((index + 0.5) / SIX_COUNT) * span;
    y = Math.max(0, Math.min(y, doc.documentElement.scrollHeight - (win.innerHeight || root.clientHeight)));
    if (win.CS && win.CS.fx && win.CS.fx.lenis) {
      win.CS.fx.lenis.scrollTo(y, { duration: 1.1 });
    } else {
      try { win.scrollTo({ top: y, behavior: 'smooth' }); } catch (e) { win.scrollTo(0, y); }
    }
  }

  for (var b = 0; b < six.buttons.length; b++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        jumpToSix(Number(btn.getAttribute('data-six')) || 0);
      });
    })(six.buttons[b]);
  }

  if (lazyMedia()) {
    lazyMedia().defer(six.imgs, function (img) { return Number(img.getAttribute('data-six-img')) === 0; });
    lazyMedia().onNear(six.track, function () {
      lazyMedia().ensureWhere(six.imgs, 'data-six-img', 0);
      lazyMedia().ensureWhere(six.imgs, 'data-six-img', 1);
    });
  }
  setSixStage(0);

  /* ======================================================================
     Scroll loop
     ====================================================================== */
  var ticking = false;
  function update() {
    ticking = false;
    updateFilm();
    updateClock();
    updateSix();
  }
  function requestUpdate() {
    if (ticking || reduced) return;
    ticking = true;
    win.requestAnimationFrame(update);
  }

  win.addEventListener('scroll', requestUpdate, { passive: true });
  win.addEventListener('resize', requestUpdate);
  win.addEventListener('load', requestUpdate);
  doc.addEventListener('cs:rendered', requestUpdate);
  doc.addEventListener('cs:content', function () {
    /* Website content overrides arrived: re-read the current clock stage and static titles. */
    var cms = win.CS && win.CS.cms;
    CLOCK.forEach(function (stage, i) {
      if (!cms) return;
      stage.title = cms.text('clock.' + i + '.title', stage.title);
      stage.desc = cms.text('clock.' + i + '.desc', stage.desc);
    });
    if (clock.active !== -1) {
      var cur = clock.active;
      clock.active = -1;
      if (clock.title) clock.title.textContent = CLOCK[cur].title;
      if (clock.desc) clock.desc.textContent = CLOCK[cur].desc;
    }
    requestUpdate();
  });
  doc.addEventListener('cs:intro-done', requestUpdate);
  doc.addEventListener('cs:loader-done', requestUpdate);
  doc.addEventListener('cs:lenis', requestUpdate);
  win.setTimeout(requestUpdate, 500);
  win.setTimeout(requestUpdate, 1500);

  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener('change', function (event) {
      reduced = event.matches;
      if (!reduced) requestUpdate();
    });
  }

  requestUpdate();
})();
