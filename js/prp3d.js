/* Click Srushti — PRP sticky stage (three.js r170).
   Five illustrative objects follow the five step cards: consultation → blood sample → centrifuge →
   separated plasma layers → application on the scalp. The stage is sticky beside the scrolling step rail
   (stacked on phones). Low-tier touch devices use a lower render scale; without WebGL / with reduced motion,
   an SVG fallback + step counter takes over. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var doc = document, win = window;
  var rail = doc.getElementById('prpSteps'), pin = doc.getElementById('prpPin'), canvas = doc.getElementById('prpCanvas'), fb = doc.getElementById('prpFallback');
  if (!rail || !pin || !canvas) return;
  var cfg = win.CS_CONFIG || {};
  var steps = (cfg.copy && cfg.copy.prp) || [];
  var currentStep = 1, lastApplied = -1, live = false, dead = false;

  var ICONS = [
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8.5A2.5 2.5 0 0 1 8.5 6h15A2.5 2.5 0 0 1 26 8.5v10a2.5 2.5 0 0 1-2.5 2.5H15l-5.5 4.5V21H8.5A2.5 2.5 0 0 1 6 18.5v-10Z"/><path d="M11 11.5h10M11 15.5h6"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 5h6M15 5v3.5L9.5 22a4 4 0 0 0 3.6 5.5h5.8a4 4 0 0 0 3.6-5.5L17 8.5V5"/><path d="M11.5 19.5h9"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="5.5"/><circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 5 27 11 16 17 5 11 16 5Z"/><path d="m5 16 11 6 11-6M5 21l11 6 11-6"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4.5s6.5 7.4 6.5 12.2a6.5 6.5 0 0 1-13 0C9.5 11.9 16 4.5 16 4.5Z"/><path d="M8.5 26.5c2.5-1.6 5-1.6 7.5 0s5 1.6 7.5 0"/></svg>'
  ];
  function t(k, v) { return CS.i18n && CS.i18n.t ? CS.i18n.t(k, v) : k; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOut(k) { return 1 - Math.pow(1 - k, 3); }

  /* ---------- step state + UI sync ---------- */
  function reflect(n) {
    currentStep = n;
    var cards = rail.querySelectorAll('.prp-step');
    for (var i = 0; i < cards.length; i++) {
      var on = i + 1 === n;
      cards[i].classList.toggle('is-active', on);
      if (on) cards[i].setAttribute('aria-current', 'step'); else cards[i].removeAttribute('aria-current');
      var btn = cards[i].querySelector('.prp-jump');
      if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var lab = doc.getElementById('prpStepLabel');
    if (lab) lab.textContent = t('prp.stepLabel', { n: n, total: steps.length || 5 });
    var cap = doc.getElementById('prpCaption');
    if (cap) cap.textContent = (steps[n - 1] && steps[n - 1].caption) || '';
    if (!live) {
      fb.hidden = false;
      var total = cards.length || 5;
      fb.innerHTML = '<div class="prp-fb-ico"><span class="prp-fb-num" aria-hidden="true">' + String(n).padStart(2, '0') + '</span>' + (ICONS[n - 1] || '') + '</div>';
      /* keep a compact, readable fallback state for assistive tech */
      fb.setAttribute('aria-hidden', 'true');
      fb.setAttribute('data-total', String(total));
    }
    if (live) showStage(n);
  }

  function setStep(n) {
    n = Math.max(1, Math.min(steps.length || 5, parseInt(n, 10) || 1));
    if (n === lastApplied) { reflect(n); return; }
    reflect(n);
  }
  lastApplied = 0;

  /* clicking a step card scrolls it to the reading line of the stage */
  rail.addEventListener('click', function (e) {
    var card = e.target.closest && e.target.closest('.prp-step');
    if (!card) return;
    var n = parseInt(card.getAttribute('data-step'), 10);
    if (!n) return;
    var wide = win.innerWidth >= 960;
    var r = card.getBoundingClientRect();
    var target = r.top + (win.scrollY || 0) - (wide ? win.innerHeight * 0.32 : 118);
    if (CS.fx && CS.fx.lenis) CS.fx.lenis.scrollTo(target, { duration: 0.9 });
    else try { win.scrollTo({ top: target, behavior: CS.fx && CS.fx.reduced ? 'auto' : 'smooth' }); } catch (er) { win.scrollTo(0, target); }
    setStep(n);
  });

  /* nearest card to the reading line becomes the active step */
  var section = doc.getElementById('prp');
  var inPrp = false, ticking = false;
  function pickStep() {
    ticking = false;
    if (!inPrp || !section) return;
    var cards = rail.querySelectorAll('.prp-step');
    if (!cards.length) return;
    var line = win.innerHeight * (win.innerWidth >= 960 ? 0.46 : 0.44);
    var best = currentStep, bestD = Infinity;
    for (var i = 0; i < cards.length; i++) {
      var r = cards[i].getBoundingClientRect();
      var d = Math.abs((r.top + r.bottom) / 2 - line);
      if (d < bestD) { bestD = d; best = i + 1; }
    }
    /* at the very start of the section keep the first step lit */
    var sr = section.getBoundingClientRect();
    if (sr.top > win.innerHeight * 0.25) best = 1;
    if (best !== lastApplied) { lastApplied = best; reflect(best); }
  }
  function onScroll() { if (!ticking) { ticking = true; win.requestAnimationFrame(pickStep); } }
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', onScroll);
  if ('IntersectionObserver' in win && section) {
    new IntersectionObserver(function (en) { inPrp = en[0].isIntersecting; if (inPrp) onScroll(); }, { rootMargin: '10% 0px 10% 0px' }).observe(section);
  } else inPrp = true;

  doc.addEventListener('cs:rendered', function () {
    /* content.js re-rendered the cards: re-apply the active state and labels on the next frame */
    win.setTimeout(function () {
      var keep = lastApplied || 1; lastApplied = 0;
      applyStep(keep);
      if (live) { lastApplied = keep; reflect(keep); }
      onScroll();
    }, 0);
  });
  function applyStep(n) { reflect(n); }

  win.CS.prp3d = { setStep: setStep, getStep: function () { return currentStep; } };

  /* ---------- 3D ---------- */
  if (!CS.gl || !CS.gl.can3d('prp')) { lastApplied = 1; reflect(1); return; }

  var THREE, renderer, scene, camera, world, stages = [], raf = 0, running = false, visible = false, t0 = 0, lastT = 0, envTex;
  var GOLD = 0xd8b57f, PALE = 0xf6efe3, SKY = 0x9fd0f2, SKY_L = 0xbfe0f7, RED = 0xb25050, PLASMA = 0xf0c878, IVORY = 0xfbf8f3, DARK = 0x3a3f4a;

  CS.gl.three().then(function (T) {
    if (dead) return;
    THREE = T;
    try { init(); } catch (e) { fail(); }
  }, fail);

  function fail() {
    live = false; dead = true;
    if (raf) win.cancelAnimationFrame(raf); raf = 0;
    canvas.hidden = true;
    pin.classList.remove('is-live');
    lastApplied = 0;
    reflect(currentStep);
  }

  function mat(color, o) {
    o = o || {};
    return new THREE.MeshPhysicalMaterial({
      color: color, roughness: o.r != null ? o.r : 0.34, metalness: o.m != null ? o.m : 0.05,
      clearcoat: o.cc != null ? o.cc : 0.7, clearcoatRoughness: 0.18,
      transparent: !!o.t, opacity: o.o != null ? o.o : 1,
      emissive: o.e != null ? o.e : 0x000000, emissiveIntensity: o.ei != null ? o.ei : 0,
      envMapIntensity: o.env != null ? o.env : 1.05, side: o.side != null ? o.side : THREE.FrontSide,
      depthWrite: o.dw != null ? o.dw : true
    });
  }
  function metal(color) { return new THREE.MeshStandardMaterial({ color: color, metalness: 0.95, roughness: 0.2, envMapIntensity: 1.4 }); }
  function mesh(geo, material, x, y, z) { var m = new THREE.Mesh(geo, material); if (x != null) m.position.set(x, y || 0, z || 0); return m; }

  function envTexture() {
    var c = doc.createElement('canvas'); c.width = 256; c.height = 128;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, '#e3f2ff'); grad.addColorStop(0.62, '#bfe0f7');
    grad.addColorStop(0.84, '#f3e7d4'); grad.addColorStop(1, '#b08d5c');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(26, 16, 56, 32); g.fillRect(168, 10, 44, 36);
    g.fillStyle = 'rgba(255,236,205,0.8)'; g.fillRect(108, 80, 66, 14);
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    var pm = new THREE.PMREMGenerator(renderer);
    var env = pm.fromEquirectangular(tex).texture;
    tex.dispose(); pm.dispose();
    return env;
  }

  /* --- step 1: consultation --- */
  function buildConsult() {
    var g = new THREE.Group();
    var body = mesh(new THREE.SphereGeometry(1, 48, 32), mat(SKY_L, { r: 0.16, cc: 1, env: 1.15 }), 0, 0.05, 0);
    body.scale.set(1.28, 0.92, 0.52); g.add(body);
    var tail = mesh(new THREE.ConeGeometry(0.3, 0.55, 28), mat(SKY_L, { r: 0.16, cc: 1, env: 1.15 }), -0.62, -0.86, 0.08);
    tail.rotation.z = 0.6; g.add(tail);
    var gm = metal(GOLD);
    [-0.42, 0, 0.42].forEach(function (x) { g.add(mesh(new THREE.SphereGeometry(0.125, 24, 18), gm, x, 0.06, 0.5)); });
    var ring = mesh(new THREE.TorusGeometry(1.5, 0.035, 12, 90), metal(0xe8cc9c), 0, 0.1, -0.45);
    ring.rotation.x = 1.15; ring.rotation.z = 0.2; g.add(ring);
    var dot = mesh(new THREE.SphereGeometry(0.09, 18, 14), mat(PALE, { e: 0xffe2b0, ei: 0.8 }), 1.22, 0.55, 0.32); g.add(dot);
    return {
      g: g, scale: 1, y: 0.05,
      u: function (t) { g.position.y = 0.05 + Math.sin(t * 1.3) * 0.09; body.rotation.y = Math.sin(t * 0.7) * 0.22; ring.rotation.z = 0.2 + Math.sin(t * 0.5) * 0.25; dot.position.y = 0.55 + Math.sin(t * 1.8) * 0.12; }
    };
  }

  /* --- step 2: blood sample vial --- */
  function buildVial() {
    var g = new THREE.Group(); var inner = new THREE.Group(); g.add(inner);
    inner.rotation.z = -0.32;
    inner.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 2.0, 44, 1, false), mat(0xe9f5ff, { r: 0.05, cc: 1, t: true, o: 0.26, env: 1.5, dw: false }), 0, 0, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.28, 36), mat(RED, { r: 0.25, cc: 0.9, e: 0x5a1414, ei: 0.25 }), 0, -0.28, 0));
    var surf = mesh(new THREE.CircleGeometry(0.36, 36), mat(0xd9736f, { r: 0.2, e: 0xc24c4c, ei: 0.3 }), 0, 0.36, 0);
    surf.rotation.x = -Math.PI / 2; inner.add(surf);
    inner.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.62, 44, 1, true), mat(IVORY, { r: 0.5, t: true, o: 0.86, cc: 0.2 }), 0, -0.28, 0));
    var gm = metal(GOLD);
    inner.add(mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 40), gm, 0, 1.08, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.2, 24, 18), gm, 0, 1.3, 0));
    var lip = mesh(new THREE.TorusGeometry(0.44, 0.05, 12, 44), mat(0xe9f5ff, { r: 0.05, cc: 1, t: true, o: 0.5, env: 1.5, dw: false }), 0, 0.88, 0);
    lip.rotation.x = Math.PI / 2; inner.add(lip);
    /* a few rising bubbles in the sample */
    var bubbles = [];
    for (var i = 0; i < 6; i++) {
      var b = mesh(new THREE.SphereGeometry(0.045 + (i % 3) * 0.015, 12, 10), mat(0xf1a29d, { r: 0.2, e: 0xd45a5a, ei: 0.4, t: true, o: 0.75, dw: false }), (i % 2 ? 0.13 : -0.12), -0.7, 0.08);
      inner.add(b); bubbles.push(b);
    }
    return {
      g: g, scale: 0.95, y: 0,
      u: function (t) {
        inner.rotation.y = t * 0.55; g.position.y = Math.sin(t * 1.1) * 0.07;
        for (var i = 0; i < bubbles.length; i++) {
          var b = bubbles[i], ph = (t * 0.32 + i / bubbles.length) % 1;
          b.position.y = -0.82 + ph * 1.1; b.position.x = (i % 2 ? 0.14 : -0.13) * (1 - ph * 0.5);
          b.scale.setScalar(0.7 + 0.5 * Math.sin(ph * Math.PI));
        }
      }
    };
  }

  /* --- step 3: centrifuge --- */
  function buildCentrifuge() {
    var g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(1.22, 1.36, 0.46, 56), mat(PALE, { r: 0.32, m: 0.25, cc: 0.6 }), 0, -0.95, 0));
    g.add(mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 56), mat(SKY_L, { r: 0.25, m: 0.1, cc: 0.8 }), 0, -0.68, 0));
    g.add(mesh(new THREE.TorusGeometry(1.2, 0.06, 14, 70), metal(GOLD), 0, -0.72, 0).rotateX(Math.PI / 2));
    var rotor = new THREE.Group(); g.add(rotor);
    rotor.add(mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.2, 52), metal(0xe0c08c), 0, -0.5, 0));
    rotor.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 28), metal(GOLD), 0, -0.24, 0));
    rotor.add(mesh(new THREE.SphereGeometry(0.14, 22, 16), mat(PALE, { e: 0xffe6c0, ei: 0.5 }), 0, 0.05, 0));
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2, holder = new THREE.Group();
      holder.position.set(Math.cos(a) * 0.64, -0.38, Math.sin(a) * 0.64);
      holder.rotation.y = -a; holder.rotation.z = 0.42;
      holder.add(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.72, 22), mat(0xe9f5ff, { r: 0.06, cc: 1, t: true, o: 0.34, env: 1.4, dw: false }), 0, 0, 0));
      holder.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 20), mat(RED, { r: 0.25, e: 0x5a1414, ei: 0.25 }), 0, -0.1, 0));
      holder.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 20), metal(GOLD), 0, 0.36, 0));
      rotor.add(holder);
    }
    var ring = mesh(new THREE.TorusGeometry(1.02, 0.025, 10, 80), mat(SKY_L, { t: true, o: 0.7, e: 0x7fc0ee, ei: 0.5, r: 0.1 }), 0, -0.38, 0);
    ring.rotation.x = Math.PI / 2; g.add(ring);
    var spin = 0;
    return {
      g: g, scale: 1.0, y: 0.15,
      onEnter: function () { spin = 0; },
      u: function (t, dt) {
        spin = Math.min(1, spin + dt * 0.9);
        rotor.rotation.y -= dt * (2.2 + spin * 9.5);
        g.position.y = 0.15 + Math.sin(t * 1.2) * 0.04;
        ring.material.emissiveIntensity = 0.35 + 0.35 * Math.sin(t * 3);
      }
    };
  }

  /* --- step 4: separated plasma layers --- */
  function buildLayers() {
    var g = new THREE.Group(); var inner = new THREE.Group(); g.add(inner);
    inner.rotation.z = 0.22;
    inner.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.05, 48, 1, true), mat(0xe9f5ff, { r: 0.05, cc: 1, t: true, o: 0.22, env: 1.5, dw: false, side: THREE.DoubleSide }), 0, 0, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.08, 44), mat(0xe8d3b0, { r: 0.4 }), 0, 0.3, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.95, 44), mat(0xa94444, { r: 0.35, e: 0x4a1010, ei: 0.3 }), 0, -0.215, 0));
    var plasma = mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.84, 44), mat(PLASMA, { r: 0.12, cc: 1, e: 0xe0a94a, ei: 0.55, t: true, o: 0.86, env: 1.25 }), 0, 0.76, 0);
    inner.add(plasma);
    var top = mesh(new THREE.CircleGeometry(0.51, 44), mat(0xffe4ad, { r: 0.1, cc: 1, e: 0xffd37a, ei: 0.75, t: true, o: 0.92 }), 0, 1.18, 0);
    top.rotation.x = -Math.PI / 2; inner.add(top);
    var gm = metal(GOLD);
    inner.add(mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.14, 44), gm, 0, 1.12, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.12, 44), gm, 0, -1.04, 0));
    /* rising golden motes out of the plasma layer */
    var motes = [];
    for (var i = 0; i < 14; i++) {
      var m = mesh(new THREE.SphereGeometry(0.045 + (i % 3) * 0.02, 14, 10), mat(0xffdf9e, { r: 0.2, e: 0xffc45e, ei: 1.1, t: true, o: 0.9, dw: false }), 0, 0, 0);
      inner.add(m); motes.push(m);
    }
    return {
      g: g, scale: 0.95, y: 0,
      u: function (t) {
        inner.rotation.y = t * 0.45 + 0.25; g.position.y = Math.sin(t * 1.05) * 0.06;
        plasma.material.emissiveIntensity = 0.5 + 0.15 * Math.sin(t * 2.1);
        for (var i = 0; i < motes.length; i++) {
          var m = motes[i], ph = (t * 0.22 + i / motes.length) % 1, a = i * 1.9 + t * 0.25, rad = 0.18 + (i % 3) * 0.1;
          m.position.set(Math.cos(a) * rad, 0.75 + ph * 0.42, Math.sin(a) * rad);
          m.scale.setScalar(Math.sin(ph * Math.PI) * 1.1 + 0.01);
        }
      }
    };
  }

  /* --- step 5: application on the scalp --- */
  function buildApply() {
    var g = new THREE.Group();
    var scalp = mesh(new THREE.SphereGeometry(1.5, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xecdccb, { r: 0.62, cc: 0.25, env: 0.8 }), 0, -0.72, 0);
    scalp.scale.set(1, 0.56, 1); g.add(scalp);
    var rim = mesh(new THREE.TorusGeometry(1.5, 0.075, 14, 72), mat(0xf7efe4, { r: 0.5, cc: 0.3 }), 0, -0.72, 0);
    rim.rotation.x = Math.PI / 2; g.add(rim);
    /* hair shafts + tiny follicles */
    var hairMat = mat(DARK, { r: 0.4, cc: 0.3, env: 0.6 }), bulbMat = metal(GOLD);
    var shafts = [];
    for (var i = 0; i < 18; i++) {
      var a = i * 2.399, rad = 0.25 + (i / 18) * 0.95;
      var px = Math.cos(a) * rad, pz = Math.sin(a) * rad;
      var py = -0.72 + Math.sqrt(Math.max(0, 1 - Math.pow(rad / 1.5, 2))) * 0.84;
      var h = new THREE.Group();
      var shaft = mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.66 + (i % 3) * 0.12, 10), hairMat, 0, 0.35, 0);
      h.add(shaft);
      h.add(mesh(new THREE.SphereGeometry(0.06, 14, 10), bulbMat, 0, 0.03, 0));
      h.position.set(px * 0.86, py - 0.02, pz * 0.86);
      h.rotation.z = -px * 0.3 + Math.sin(i * 1.7) * 0.14;
      h.rotation.x = pz * 0.32 + Math.cos(i * 2.3) * 0.1;
      g.add(h); shafts.push(h);
    }
    /* dropper */
    var drop = new THREE.Group(); drop.position.set(0.62, 1.02, 0.18); drop.rotation.z = -0.5; g.add(drop);
    drop.add(mesh(new THREE.CylinderGeometry(0.11, 0.035, 1.0, 24), mat(0xe9f5ff, { r: 0.05, cc: 1, t: true, o: 0.34, env: 1.5, dw: false }), 0, 0, 0));
    drop.add(mesh(new THREE.CylinderGeometry(0.062, 0.022, 0.62, 20), mat(PLASMA, { r: 0.15, e: 0xe0a94a, ei: 0.7, t: true, o: 0.9, dw: false }), 0, -0.14, 0));
    drop.add(mesh(new THREE.TorusGeometry(0.11, 0.035, 12, 28), metal(GOLD), 0, 0.5, 0).rotateX(Math.PI / 2));
    var bulb = mesh(new THREE.SphereGeometry(0.2, 24, 18), mat(PALE, { r: 0.3, cc: 0.6 }), 0, 0.78, 0);
    bulb.scale.set(1, 1.3, 1); drop.add(bulb);
    /* falling plasma droplets to the scalp */
    var drops = [];
    for (var d = 0; d < 3; d++) {
      var dm = mesh(new THREE.SphereGeometry(0.1, 20, 14), mat(0xffd98c, { r: 0.12, cc: 1, e: 0xf0b34a, ei: 0.85, t: true, o: 0.95, dw: false }), 0, 0, 0);
      dm.scale.set(1, 1.35, 1); g.add(dm); drops.push(dm);
    }
    var tgt = { x: 0.34, y: 0.02, z: 0.24 };
    return {
      g: g, scale: 0.92, y: 0.2,
      u: function (t) {
        g.position.y = 0.2 + Math.sin(t * 1.1) * 0.035;
        drop.position.y = 1.02 + Math.sin(t * 1.7) * 0.05;
        bulb.scale.y = 1.3 - Math.max(0, Math.sin(t * 2.2)) * 0.12;
        for (var i = 0; i < drops.length; i++) {
          var ph = (t * 0.55 + i / drops.length) % 1;
          drops[i].position.set(tgt.x - ph * 0.08, 0.76 - easeOut(ph) * 0.72, tgt.z);
          var s = Math.sin(Math.min(1, ph * 1.25) * Math.PI);
          drops[i].scale.set(s * 0.95, s * 1.3, s * 0.95);
        }
      }
    };
  }

  function init() {
    var lowPower = CS.gl.tier() === 'light';
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !lowPower, powerPreference: lowPower ? 'low-power' : 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1.3, 0.1, 60);
    camera.position.set(0, 0.25, 7.2); camera.lookAt(0, 0.05, 0);
    try { envTex = envTexture(); scene.environment = envTex; } catch (e) {}
    var key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(3, 5, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0xa9d6f5, 1.5); rim.position.set(-5, 2, 3); scene.add(rim);
    var warm = new THREE.PointLight(0xffd9a8, 16, 12, 2); warm.position.set(1.4, -1.2, 3.4); scene.add(warm);
    scene.add(new THREE.AmbientLight(0xfbf8f3, 0.55));

    world = new THREE.Group(); scene.add(world);
    var builders = [buildConsult, buildVial, buildCentrifuge, buildLayers, buildApply];
    for (var i = 0; i < builders.length; i++) {
      var st = builders[i]();
      st.g.visible = false; st.enter = 0; st.target = 0; st.baseScale = st.scale || 1; st.baseY = st.y || 0;
      world.add(st.g); stages.push(st);
    }

    live = true;
    pin.classList.add('is-live');
    fb.hidden = true;
    canvas.hidden = false;
    lastApplied = 0;
    reflect(currentStep);
    resize();
    win.addEventListener('resize', resize);
    if ('IntersectionObserver' in win) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; schedule(); }, { threshold: 0.05 }).observe(pin);
    else visible = true;
    doc.addEventListener('visibilitychange', schedule);
    schedule();
  }

  function resize() {
    if (!renderer) return;
    var w = pin.clientWidth || 480, h = pin.clientHeight || 420;
    renderer.setPixelRatio(CS.gl.dpr(1.5));
    renderer.setSize(w, h, false);
    var aspect = w / h;
    camera.aspect = aspect;
    camera.position.z = aspect < 0.8 ? 8.2 : aspect > 1.5 ? 6.4 : 7.2;
    camera.updateProjectionMatrix();
  }

  function showStage(n) {
    for (var i = 0; i < stages.length; i++) stages[i].target = (i === n - 1) ? 1 : 0;
    if (stages[n - 1] && stages[n - 1].onEnter) stages[n - 1].onEnter();
    schedule();
  }

  function schedule() {
    if (!live || dead) return;
    var want = visible && !doc.hidden;
    if (want && !raf) { lastT = 0; raf = win.requestAnimationFrame(frame); }
    if (!want && raf) { win.cancelAnimationFrame(raf); raf = 0; }
  }

  function frame(now) {
    raf = 0;
    if (!live || dead) return;
    if (!visible || doc.hidden) return;
    raf = win.requestAnimationFrame(frame);
    if (!t0) t0 = now;
    var t = (now - t0) / 1000, dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016; lastT = now;

    for (var i = 0; i < stages.length; i++) {
      var st = stages[i];
      var d = st.target - st.enter;
      if (Math.abs(d) > 0.002) st.enter += d * Math.min(1, dt * 9); else st.enter = st.target;
      var on = st.enter > 0.012;
      st.g.visible = on;
      if (on) {
        var e = easeOut(st.enter);
        var pop = 0.84 + 0.16 * e + 0.05 * Math.sin(Math.min(1, st.enter) * Math.PI);
        st.g.scale.setScalar(st.baseScale * pop);
        st.g.position.y = st.baseY - (1 - e) * 0.3;
        st.g.rotation.y = (1 - e) * -0.5;
        if (st.u) st.u(t + i * 3.1, dt);
      }
    }
    world.rotation.y = Math.sin(t * 0.35) * 0.07;
    renderer.render(scene, camera);
  }

  lastApplied = 1;
  reflect(1);
  onScroll();
})();
