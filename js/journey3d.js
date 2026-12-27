/* Click Srushti — continuous scroll-driven 3D journey (fixed canvas behind the page content).
   A constellation travels with the visitor: stethoscope loop → portrait orb → hair helix → scalp dome →
   follicle droplet → clinic pavilion → calendar tiles → closing spiral, morphing between stops as each
   section passes the middle of the viewport. Decorative only (aria-hidden); low-tier touch devices use a
   smaller particle budget, while reduced motion or missing WebGL keeps the aurora fallback. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var doc = document, win = window;
  var canvas = doc.getElementById('journeyCanvas');
  if (!canvas || !CS.gl || !CS.gl.can3d('journey')) { if (canvas) canvas.hidden = true; return; }
  if (rootSaysReduced()) { canvas.hidden = true; return; }

  function rootSaysReduced() { return doc.documentElement.getAttribute('data-motion') === 'reduced'; }

  var STOPS = [
    { id: 'top', shape: 'ring', c1: [0.79, 0.66, 0.49], c2: [0.66, 0.84, 0.96] },
    { id: 'prp', shape: 'drop', c1: [0.66, 0.84, 0.96], c2: [0.79, 0.66, 0.49] },
    { id: 'services', shape: 'octa', c1: [0.79, 0.66, 0.49], c2: [0.66, 0.84, 0.96] },
    { id: 'follicle', shape: 'dome', c1: [0.66, 0.84, 0.96], c2: [0.92, 0.86, 0.78] },
    { id: 'clinic', shape: 'box', c1: [0.66, 0.84, 0.96], c2: [0.79, 0.66, 0.49] },
    { id: 'faq', shape: 'torus', c1: [0.86, 0.81, 0.72], c2: [0.66, 0.84, 0.96] },
    { id: 'booking', shape: 'cal', c1: [0.79, 0.66, 0.49], c2: [0.66, 0.84, 0.96] },
    { id: 'contact', shape: 'spiral', c1: [0.66, 0.84, 0.96], c2: [0.79, 0.66, 0.49] }
  ];
  var mobileLite = CS.gl.tier() === 'light';
  var N = mobileLite ? 144 : 240, DUST = mobileLite ? 180 : 520;
  var active = -1, morph = 0, scrollNorm = 0, scrollP = 0, pointerX = 0, pointerY = 0;
  var raf = 0, lastDraw = 0, dead = false;
  var THREEm, renderer, scene, camera, group, points, geom, posAttr, colAttr, dust, dustMat, objMat;
  var shapes = {}, tops = [], colA = new Float32Array(N * 3), colB = new Float32Array(N * 3);
  var curCol = new Float32Array(N * 3);
  var objScale = 1, narrow = false, focal = { x: 0, y: 0 };
  var smooth = { jp: 0, scroll: 0, px: 0, py: 0 };

  CS.gl.three().then(function (THREE) {
    if (dead || rootSaysReduced()) { canvas.hidden = true; return; }
    THREEm = THREE;
    try { init(THREE); } catch (e) { fail(); }
  }, fail);

  function fail() {
    canvas.hidden = true;
    if (raf) win.cancelAnimationFrame(raf);
  }

  /* ---------- procedural stop shapes (all centred on the origin, ~1.2 units radius) ---------- */
  function buildShapes() {
    var s, i, a, b, r, t;
    var ring = new Float32Array(N * 3), orb = new Float32Array(N * 3), helix = new Float32Array(N * 3);
    var drop = new Float32Array(N * 3), octa = new Float32Array(N * 3), dome = new Float32Array(N * 3);
    var box = new Float32Array(N * 3), torus = new Float32Array(N * 3), cal = new Float32Array(N * 3), spiral = new Float32Array(N * 3);
    var GOLDEN = Math.PI * (3 - Math.sqrt(5));
    for (i = 0; i < N; i++) {
      /* ring (stethoscope loop) */
      a = (i / N) * Math.PI * 2; b = (i % 3) * 2.09 + a * 2;
      r = 0.36 + 0.07 * Math.sin(a * 3);
      ring[i * 3] = Math.cos(a) * (1.12 + Math.cos(b) * r * 0.9);
      ring[i * 3 + 1] = Math.sin(b) * r + 0.18 * Math.sin(a * 2);
      ring[i * 3 + 2] = Math.sin(a) * (1.12 + Math.cos(b) * r * 0.9) * 0.55;
      /* orb (fibonacci shell) */
      var y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(Math.max(0, 1 - y * y)), th = GOLDEN * i;
      r = 1.02 + 0.28 * Math.sin(i * 1.7);
      orb[i * 3] = Math.cos(th) * rad * r; orb[i * 3 + 1] = y * r; orb[i * 3 + 2] = Math.sin(th) * rad * r;
      /* double helix */
      t = (i / (N - 1)) * 2 - 1; var side = i % 2 ? Math.PI : 0, ang = t * Math.PI * 2.6 + side;
      helix[i * 3] = Math.cos(ang) * 0.62; helix[i * 3 + 1] = t * 1.45; helix[i * 3 + 2] = Math.sin(ang) * 0.62;
      /* droplet */
      var v = (i / (N - 1)) * Math.PI, u = i * GOLDEN;
      var dr = 0.82 * Math.pow(Math.sin(v), 0.85) * (1 - 0.28 * Math.cos(v));
      drop[i * 3] = Math.cos(u) * Math.sin(v) * dr;
      drop[i * 3 + 1] = Math.cos(v) * 1.28 - 0.1;
      drop[i * 3 + 2] = Math.sin(u) * Math.sin(v) * dr;
      /* octahedron shell */
      var f = i % 8, sg1 = (f & 1) ? 1 : -1, sg2 = (f & 2) ? 1 : -1, ax = f & 4 ? 0 : 1;
      var p1 = Math.random(), p2 = Math.random(); if (p1 + p2 > 1) { p1 = 1 - p1; p2 = 1 - p2; }
      var p3 = 1 - p1 - p2;
      var vx = [0, 0, 0], S = 1.38;
      if (ax === 0) { vx[0] = sg1 * p1 * S; vx[1] = sg2 * p2 * S; vx[2] = p3 * S; }
      else { vx[0] = p3 * S; vx[1] = sg1 * p1 * S; vx[2] = sg2 * p2 * S; }
      octa[i * 3] = vx[0]; octa[i * 3 + 1] = vx[1]; octa[i * 3 + 2] = vx[2];
      /* scalp dome (upper hemisphere with grid feel) */
      var row = Math.floor(i / 24), cIdx = i % 24; var vv = (row + 0.5) / 10, uu = (cIdx / 24) * Math.PI * 2;
      var pr = Math.sin(vv * Math.PI * 0.5) * 1.22;
      dome[i * 3] = Math.cos(uu) * pr; dome[i * 3 + 1] = Math.cos(vv * Math.PI * 0.5) * 1.05 - 0.25; dome[i * 3 + 2] = Math.sin(uu) * pr;
      /* pavilion box (wireframe-like shell) */
      var e = i % 12, l = ((i / 12) | 0) / (N / 12);
      var hx = 1.05, hy = 0.72, hz = 1.05;
      var bx, by, bz;
      if (e < 4) { bx = (e === 0 || e === 1) ? -hx : hx; bz = (e === 0 || e === 2) ? -hz : hz; by = -hy + l * 2 * hy; }
      else if (e < 8) { by = (e < 6) ? hy : -hy; bz = (e === 4 || e === 6) ? -hz : hz; bx = -hx + l * 2 * hx; }
      else { by = (e < 10) ? -hy : hy; bx = (e === 8 || e === 10) ? -hx : hx; bz = -hz + l * 2 * hz; }
      box[i * 3] = bx; box[i * 3 + 1] = by; box[i * 3 + 2] = bz;
      /* torus */
      a = (i / N) * Math.PI * 2; b = a * 5; r = 0.3;
      torus[i * 3] = Math.cos(a) * (1.05 + Math.cos(b) * r);
      torus[i * 3 + 1] = Math.sin(a) * (1.05 + Math.cos(b) * r) * 0.82;
      torus[i * 3 + 2] = Math.sin(b) * r;
      /* calendar tile grid 6×5 */
      var cols = 6, rows = 5, ci = i % cols, ri = Math.floor(i / cols) % rows, sub = Math.floor(i / (cols * rows));
      var gx = (ci - (cols - 1) / 2) * 0.44, gy = (ri - (rows - 1) / 2) * 0.44;
      var ox = [0, 0.11, 0.11, -0.11][sub % 4], oy = [0.11, 0.11, -0.11, -0.11][sub % 4];
      cal[i * 3] = gx + ox * (0.8 + 0.3 * ((i * 7) % 3)); cal[i * 3 + 1] = gy + oy; cal[i * 3 + 2] = Math.sin(gx * 2 + gy * 2) * 0.12;
      /* closing spiral */
      t = i / (N - 1); a = t * Math.PI * 4.2; r = 0.25 + t * 1.15;
      spiral[i * 3] = Math.cos(a) * r; spiral[i * 3 + 1] = (t - 0.5) * 1.4 + Math.sin(a) * 0.18; spiral[i * 3 + 2] = Math.sin(a) * r * 0.7;
    }
    shapes = { ring: ring, orb: orb, helix: helix, drop: drop, octa: octa, dome: dome, box: box, torus: torus, cal: cal, spiral: spiral };
  }

  function makeDust(THREE) {
    var pos = new Float32Array(DUST * 3), col = new Float32Array(DUST * 3), siz = new Float32Array(DUST), rnd = new Float32Array(DUST);
    var pal = [[0.66, 0.84, 0.96], [0.79, 0.66, 0.49], [1, 0.98, 0.95], [0.92, 0.87, 0.8]];
    for (var i = 0; i < DUST; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 19;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 13;
      pos[i * 3 + 2] = -14 + Math.random() * 15;
      var c = pal[i % 4]; col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      siz[i] = 0.7 + Math.random() * 1.9; rnd[i] = Math.random();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: { uTime: { value: 0 }, uDpr: { value: CS.gl.dpr(2) }, uOpacity: { value: 0 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aRand;',
        'uniform float uTime; uniform float uDpr;',
        'varying vec3 vColor; varying float vA;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float tw = 0.55 + 0.45 * sin(uTime * 0.9 + aRand * 40.0);',
        '  vColor = aColor; vA = 0.2 + 0.5 * tw;',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = aSize * uDpr * 2.3 * (0.75 + 0.35 * tw);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor; varying float vA;',
        'void main(){',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  float a = smoothstep(0.5, 0.05, d) * vA;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '}'
      ].join('\n')
    });
    dust = new THREE.Points(g, dustMat);
    dust.frustumCulled = false;
    return dust;
  }

  function init(THREE) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(CS.gl.dpr(1.5));
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
    camera.position.set(0, 0, 6.6);

    buildShapes();

    /* main constellation */
    geom = new THREE.BufferGeometry();
    posAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3); posAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3); colAttr.setUsage(THREE.DynamicDrawUsage);
    var rndA = new Float32Array(N), sizA = new Float32Array(N);
    for (var i = 0; i < N; i++) { rndA[i] = Math.random(); sizA[i] = 0.85 + Math.random() * 1.1; }
    geom.setAttribute('position', posAttr);
    geom.setAttribute('aColor', colAttr);
    geom.setAttribute('aRand', new THREE.BufferAttribute(rndA, 1));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizA, 1));
    objMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.NormalBlending,
      uniforms: { uTime: { value: 0 }, uDpr: { value: CS.gl.dpr(2) }, uOpacity: { value: 0 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aRand; attribute float aSize;',
        'uniform float uTime; uniform float uDpr;',
        'varying vec3 vColor; varying float vA;',
        'void main(){',
        '  vec3 p = position;',
        '  p.xy *= 1.0 + 0.025 * sin(uTime * 0.8 + aRand * 20.0);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float tw = 0.62 + 0.38 * sin(uTime * 1.3 + aRand * 50.0);',
        '  vColor = aColor; vA = 0.42 + 0.5 * tw;',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = aSize * uDpr * 3.1 * (0.85 + 0.25 * tw);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor; varying float vA;',
        'void main(){',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  float a = smoothstep(0.5, 0.08, d) * vA;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '}'
      ].join('\n')
    });
    group = new THREE.Group();
    points = new THREE.Points(geom, objMat);
    points.frustumCulled = false;
    group.add(points);
    scene.add(group);
    scene.add(makeDust(THREE));

    measure();
    layout();
    win.addEventListener('resize', function () { layout(); measure(); });
    win.addEventListener('scroll', measure, { passive: true });
    win.addEventListener('pointermove', function (e) { pointerX = (e.clientX / win.innerWidth) * 2 - 1; pointerY = (e.clientY / win.innerHeight) * 2 - 1; }, { passive: true });
    doc.addEventListener('cs:rendered', function () { win.setTimeout(measure, 50); });
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && !raf) loop(performance.now()); });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { win.setTimeout(measure, 60); });
    win.setTimeout(measure, 400);

    active = -1;
    ensureValues();
    renderOnce(performance.now());
    raf = win.requestAnimationFrame(loop);
  }

  function layout() {
    var w = win.innerWidth, h = win.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    narrow = w < 760 || w / h < 1.05;
    objScale = narrow ? 0.62 : 1.0;
    focal.x = narrow ? 0 : 2.55;
    focal.y = narrow ? 1.05 : 0.15;
    dustMat.uniforms.uDpr.value = CS.gl.dpr(2); objMat.uniforms.uDpr.value = CS.gl.dpr(2);
  }

  function measure() {
    var y = win.scrollY || 0, h = win.innerHeight, mid = y + h * 0.45;
    tops = STOPS.map(function (s) {
      var el = doc.getElementById(s.id);
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { top: r.top + y, h: r.height };
    });
    var docH = Math.max(1, doc.documentElement.scrollHeight - h);
    scrollNorm = Math.max(0, Math.min(1, y / docH));
    /* anchor[i] = scroll position at which section i sits at the reading line. While a section is being
       read its object holds still; during the last ~35% of the way to the next anchor it morphs over. */
    var anchors = tops.map(function (s, i) {
      if (!s) return i * 600;
      return s.top + s.h * 0.45 - h * 0.45;
    });
    var jp = 0;
    if (mid <= anchors[0]) jp = 0;
    else {
      jp = STOPS.length - 1;
      for (var i = 0; i < anchors.length - 1; i++) {
        if (mid < anchors[i + 1]) {
          var p = (mid - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
          jp = i + smooth01(Math.max(0, Math.min(1, (p - 0.62) / 0.38)));
          break;
        }
      }
    }
    targetJp = jp;
  }
  var targetJp = 0;

  function smooth01(k) { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); }

  function writeMorph(a, b, m, outPos, outCol) {
    var A = shapes[STOPS[a].shape], B = shapes[STOPS[b].shape];
    var ca = STOPS[a], cb = STOPS[b];
    var k = smooth01(m);
    for (var i = 0; i < N; i++) {
      var j = i * 3;
      outPos[j] = A[j] + (B[j] - A[j]) * k;
      outPos[j + 1] = A[j + 1] + (B[j + 1] - A[j + 1]) * k;
      outPos[j + 2] = A[j + 2] + (B[j + 2] - A[j + 2]) * k;
      var c = (i % 3 === 0) ? ca.c1 : (i % 3 === 1) ? ca.c2 : [(ca.c1[0] + ca.c2[0]) / 2, (ca.c1[1] + ca.c2[1]) / 2, (ca.c1[2] + ca.c2[2]) / 2];
      var c2 = (i % 3 === 0) ? cb.c1 : (i % 3 === 1) ? cb.c2 : [(cb.c1[0] + cb.c2[0]) / 2, (cb.c1[1] + cb.c2[1]) / 2, (cb.c1[2] + cb.c2[2]) / 2];
      outCol[j] = c[0] + (c2[0] - c[0]) * k;
      outCol[j + 1] = c[1] + (c2[1] - c[1]) * k;
      outCol[j + 2] = c[2] + (c2[2] - c[2]) * k;
    }
  }

  var curPos = new Float32Array(N * 3);
  function ensureValues() {
    measure();
    smooth.jp = targetJp;
    var lo = Math.max(0, Math.min(STOPS.length - 1, Math.floor(smooth.jp)));
    var hi = Math.min(STOPS.length - 1, lo + (smooth.jp > lo ? 1 : 0));
    writeMorph(lo, hi, smooth.jp - lo, curPos, curCol);
    smooth.scroll = scrollNorm;
  }

  function loop(now) {
    if (dead) return;
    raf = win.requestAnimationFrame(loop);
    if (doc.hidden) return;
    if (now - lastDraw < (mobileLite ? 33 : 26)) return; /* keep low tier phones near 30 fps */
    lastDraw = now;
    renderOnce(now);
  }

  function renderOnce(now) {
    var t = now / 1000, dt = Math.min(0.06, 0.03);
    /* ease the journey state toward the scroll target */
    smooth.jp += (targetJp - smooth.jp) * Math.min(1, dt * 4.5);
    smooth.scroll += (scrollNorm - smooth.scroll) * Math.min(1, dt * 4);
    smooth.px += (pointerX - smooth.px) * Math.min(1, dt * 3);
    smooth.py += (pointerY - smooth.py) * Math.min(1, dt * 3);

    /* morph between the two nearest stops */
    var clamped = Math.max(0, Math.min(STOPS.length - 1, smooth.jp));
    var lo = Math.floor(clamped + 0.0001), hi = Math.min(STOPS.length - 1, lo + 1);
    if (clamped >= STOPS.length - 1) { lo = STOPS.length - 1; hi = lo; }
    var blend = hi > lo ? smooth.jp - lo : 0;
    if (blend < 0) blend = 0; if (blend > 1) blend = 1;

    writeMorph(lo, hi, blend, curPos, curCol);
    posAttr.array.set(curPos); posAttr.needsUpdate = true;
    colAttr.array.set(curCol); colAttr.needsUpdate = true;

    group.position.x = focal.x + smooth.px * 0.18;
    group.position.y = focal.y - (smooth.scroll - 0.5) * 0.55 - smooth.py * 0.12;
    group.scale.setScalar(objScale * (1 + 0.04 * Math.sin(t * 0.7)));
    group.rotation.y = t * 0.22 + smooth.scroll * 2.6;
    group.rotation.x = Math.sin(t * 0.31) * 0.22 + smooth.py * 0.12;
    group.rotation.z = Math.sin(t * 0.19) * 0.08;

    objMat.uniforms.uTime.value = t;
    dustMat.uniforms.uTime.value = t;
    var op = smooth.scroll < 0.01 ? 0.9 : 0.78;
    objMat.uniforms.uOpacity.value = op;
    dustMat.uniforms.uOpacity.value = 0.7;
    dust.rotation.y = smooth.scroll * 1.1 + smooth.px * 0.05;
    dust.position.y = -(smooth.scroll - 0.5) * 2.4;

    camera.position.x = smooth.px * 0.4;
    camera.position.y = -smooth.py * 0.28 + (smooth.scroll - 0.5) * 0.4;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    if (!canvas.classList.contains('is-on')) canvas.classList.add('is-on');
  }

  CS.journey = { stop: function () { return targetJp; } };
})();
