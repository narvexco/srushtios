/* Click Srushti — hero portrait point cloud (three.js r170, dynamically imported).
   The clinic-supplied portrait (public/images/dr-sejal-profile.webp) is sampled pixel-by-pixel so every point keeps the
   colour and position of the photo. Points fly in over ~2.6 s, get one light sweep, then answer the
   pointer with a soft light + <= 8 degree tilt. Reduced motion / no WebGL / light devices keep the <img>. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var doc = document, root = doc.documentElement, win = window;
  var figure = doc.getElementById('heroPortrait');
  if (!figure || !CS.gl || !CS.gl.can3d('hero')) return;
  if (!win.IntersectionObserver || !win.ResizeObserver) return;
  var cfg = win.CS_CONFIG || {};
  var SRC = (cfg.assets && cfg.assets.cutout) || 'public/images/dr-sejal-profile.webp';
  var IMG_W = 1169, IMG_H = 1280;

  var tier = CS.gl.tier(), coarse = CS.gl.coarse();
  var COUNT = tier === 'light' ? 14000 : (coarse || win.innerWidth < 760) ? 25000 : tier === 'medium' ? 42000 : 60000;

  var state = 0; /* 0 idle · 1 loading · 2 live · 3 dead */
  var canvas, renderer, scene, camera, points, material, raf = 0, onScreen = false, dead = false;
  var aspect = 0.8, t0 = 0, startedAt = -1, lastNow = 0;
  var pointer = { x: 0, y: 0, tx: 0, ty: 0, hover: 0, hoverT: 0 };
  var tilt = { x: 0, y: 0 };
  var clockStart = 0;
  var sweepStart = -1, sweepDone = false, hasClass = false;
  var io, ro;

  win.addEventListener('cs:intro-done', arm);
  if (root.classList.contains('intro-done') || root.classList.contains('intro-seen')) arm();
  else if (sessionStorage) { /* loader may have been skipped in a previous page view */ }

  function arm() { if (state === 0) boot(); }

  function boot() {
    if (dead) return;
    state = 1;
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () { if (!dead) sampleAndStart(img); };
    img.onerror = function () { cleanup(); };
    img.src = SRC;

    /* sample pixels via an offscreen canvas (same-origin; if tainted the getImageData throws → fallback) */
  }

  function sampleAndStart(img) {
    var sw = 560, sh = Math.round(sw * IMG_H / IMG_W);
    var c = doc.createElement('canvas'); c.width = sw; c.height = sh;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    var data;
    try { data = ctx.getImageData(0, 0, sw, sh).data; } catch (e) { data = null; }
    if (!data) { cleanup(); return; }

    /* collect opaque pixels */
    var max = sw * sh, ox = [], oy = [], or = [], og = [], ob = [];
    for (var i = 0; i < max; i++) {
      var a = data[i * 4 + 3];
      if (a > 110) {
        ox.push(i % sw); oy.push((i / sw) | 0);
        or.push(data[i * 4]); og.push(data[i * 4 + 1]); ob.push(data[i * 4 + 2]);
      }
    }
    var total = ox.length;
    if (total < 400) { cleanup(); return; }

    var n = Math.min(COUNT, total);
    /* partial Fisher-Yates so the chosen points are evenly spread over the silhouette */
    var idx = new Int32Array(total);
    for (var k = 0; k < total; k++) idx[k] = k;
    for (var s = 0; s < n; s++) {
      var j = s + Math.floor(Math.random() * (total - s));
      var tmp = idx[s]; idx[s] = idx[j]; idx[j] = tmp;
    }

    var pos = new Float32Array(n * 3), start = new Float32Array(n * 3), col = new Float32Array(n * 3);
    var rnd = new Float32Array(n), siz = new Float32Array(n);
    var planeW = (IMG_W / IMG_H);
    for (var p = 0; p < n; p++) {
      var id = idx[p];
      var u = (ox[id] + 0.5) / sw, v = (oy[id] + 0.5) / sh;
      pos[p * 3] = (u - 0.5) * planeW + (Math.random() - 0.5) * 0.003;
      pos[p * 3 + 1] = (0.5 - v) + (Math.random() - 0.5) * 0.003;
      pos[p * 3 + 2] = (Math.random() - 0.5) * 0.05;
      /* scatter ring: start outside the frame on an ellipse, fly in with a swirl */
      var ang = Math.random() * Math.PI * 2, rad = 0.42 + Math.random() * 0.55;
      start[p * 3] = Math.cos(ang) * rad * 0.98 + (Math.random() - 0.5) * 0.2;
      start[p * 3 + 1] = Math.sin(ang) * rad * 0.82 + (Math.random() - 0.5) * 0.16;
      start[p * 3 + 2] = (Math.random() - 0.5) * 0.8;
      col[p * 3] = or[id] / 255; col[p * 3 + 1] = og[id] / 255; col[p * 3 + 2] = ob[id] / 255;
      rnd[p] = Math.random(); siz[p] = 0.78 + Math.random() * 0.52;
    }

    CS.gl.three().then(function (THREE) {
      if (dead) return;
      try { start(THREE, { n: n, pos: pos, start: start, col: col, rnd: rnd, siz: siz }); }
      catch (e) { cleanup(); }
    }, function () { cleanup(); });
  }

  function start(THREE, d) {
    canvas = doc.createElement('canvas');
    canvas.className = 'portrait-canvas';
    canvas.id = 'heroCanvas';
    canvas.setAttribute('aria-hidden', 'true');
    figure.insertBefore(canvas, figure.querySelector('.portrait-cap'));
    /* remove an older canvas if the language re-render ever re-created the figure */
    var old = figure.querySelectorAll('.portrait-canvas');
    for (var o = 0; o < old.length; o++) if (old[o] !== canvas) old[o].parentNode.removeChild(old[o]);

    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(CS.gl.dpr(2));

    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-0.4, 0.4, 0.5, -0.5, 0.1, 10);
    camera.position.set(0, 0, 2);

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    geo.setAttribute('aStart', new THREE.BufferAttribute(d.start, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(d.col, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(d.rnd, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(d.siz, 1));

    material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        uProgress: { value: 0 }, uTime: { value: 0 }, uSweep: { value: -2 }, uHover: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) }, uSize: { value: 2.2 }
      },
      vertexShader: [
        'attribute vec3 aStart;',
        'attribute vec3 aColor;',
        'attribute float aRand;',
        'attribute float aSize;',
        'uniform float uProgress;',
        'uniform float uTime;',
        'uniform float uSweep;',
        'uniform float uHover;',
        'uniform vec2 uPointer;',
        'uniform float uSize;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'float easeOutCubic(float x){ return 1.0 - pow(1.0 - x, 3.0); }',
        'void main(){',
        '  float delay = aRand * 0.38;',
        '  float k = clamp((uProgress - delay) / 0.62, 0.0, 1.0);',
        '  k = easeOutCubic(k);',
        '  vec3 target = position;',
        '  target.z += sin(uTime * 0.9 + aRand * 31.0) * 0.012 * k;',
        '  vec3 pos = mix(aStart, target, k);',
        '  float ang = (1.0 - k) * 1.9 * (aRand - 0.5);',
        '  float ca = cos(ang), sa = sin(ang);',
        '  pos.xy = mat2(ca, -sa, sa, ca) * pos.xy;',
        '  float dx = pos.x - uPointer.x;',
        '  float dy = pos.y - uPointer.y;',
        '  float dd = length(vec2(dx, dy * 0.72));',
        '  float glow = smoothstep(0.46, 0.0, dd) * uHover;',
        '  pos.z += glow * 0.1;',
        '  pos.x += dx * glow * 0.16;',
        '  pos.y += dy * glow * 0.16;',
        '  float band = position.x * 0.78 + position.y * 0.62;',
        '  float sw = smoothstep(0.15, 0.0, abs(band - uSweep)) * k;',
        '  float shade = 1.0 - 0.1 * aRand * (1.0 - k);',
        '  vColor = clamp(aColor * shade + vec3(0.62, 0.55, 0.44) * sw * 0.8 + vec3(0.95, 0.8, 0.55) * glow * 0.4, 0.0, 1.0);',
        '  vAlpha = clamp(smoothstep(0.0, 0.28, k) * 0.94 + sw * 0.18 + glow * 0.14, 0.0, 1.0);',
        '  vec4 mv = modelViewMatrix * vec4(pos, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = uSize * aSize * (0.72 + 0.5 * k + sw * 0.85 + glow * 0.75);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main(){',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  float a = smoothstep(0.5, 0.2, d);',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(vColor, a * vAlpha);',
        '}'
      ].join('\n')
    });

    points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    scene.add(points);

    /* observe visibility + size */
    io = new IntersectionObserver(function (en) {
      onScreen = en[0].isIntersecting;
      schedule();
    }, { threshold: 0.02 });
    io.observe(figure);
    ro = new ResizeObserver(resize); ro.observe(figure);
    resize();

    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cleanup(); }, false);

    state = 2;
    clockStart = performance.now();
    schedule();
  }

  function resize() {
    if (!renderer) return;
    var w = figure.clientWidth || 340, h = figure.clientHeight || 425;
    aspect = w / h;
    renderer.setSize(w, h, false);
    camera.left = -aspect / 2; camera.right = aspect / 2; camera.top = 0.5; camera.bottom = -0.5;
    camera.updateProjectionMatrix();
    var devH = h * CS.gl.dpr(2);
    material.uniforms.uSize.value = Math.max(1.7, Math.min(3.4, devH * 0.00275));
  }

  function schedule() {
    if (dead || state !== 2) return;
    var visible = onScreen && !doc.hidden;
    if (visible && !raf) raf = win.requestAnimationFrame(frame);
    if (!visible && raf) { win.cancelAnimationFrame(raf); raf = 0; }
  }
  doc.addEventListener('visibilitychange', schedule);

  function frame(now) {
    raf = 0;
    if (dead || state !== 2) return;
    if (!onScreen || doc.hidden) return;
    var dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0.016); lastNow = now;

    if (startedAt < 0) startedAt = now;
    var elapsed = (now - startedAt) / 1000;
    var prog = Math.min(1, elapsed / 2.6);
    material.uniforms.uProgress.value = prog;
    material.uniforms.uTime.value = elapsed;
    if (prog >= 1 && !sweepDone) {
      if (sweepStart < 0) sweepStart = now;
      var sk = Math.min(1, (now - sweepStart) / 1500);
      var se = sk < 0.5 ? 2 * sk * sk : 1 - Math.pow(-2 * sk + 2, 2) / 2;
      material.uniforms.uSweep.value = -0.95 + 1.9 * se;
      if (sk >= 1) sweepDone = true;
    } else if (sweepDone) {
      material.uniforms.uSweep.value = -2;
    }

    /* pointer light + gentle tilt (max 8 degrees) */
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 9);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 9);
    pointer.hover += (pointer.hoverT - pointer.hover) * Math.min(1, dt * 5);
    material.uniforms.uHover.value = pointer.hover;
    material.uniforms.uPointer.value.set(pointer.x * aspect / 2, -pointer.y * 0.5);
    var aimX = -pointer.y * 6.2 * pointer.hover, aimY = pointer.x * 8 * pointer.hover;
    tilt.x += (aimX - tilt.x) * Math.min(1, dt * 6);
    tilt.y += (aimY - tilt.y) * Math.min(1, dt * 6);
    canvas.style.transform = 'perspective(900px) rotateX(' + tilt.x.toFixed(2) + 'deg) rotateY(' + tilt.y.toFixed(2) + 'deg)';

    renderer.render(scene, camera);
    if (!hasClass && prog > 0.04) { hasClass = true; figure.classList.add('has-points'); }
    /* keep rendering while the pointer/tilt or the intro animation is active; otherwise idle at rest */
    var active = prog < 1 || !sweepDone || pointer.hover > 0.01 || Math.abs(pointer.x - pointer.tx) > 0.002 || Math.abs(pointer.y - pointer.ty) > 0.002 || Math.abs(tilt.x - aimX) > 0.02 || Math.abs(tilt.y - aimY) > 0.02;
    if (active) raf = win.requestAnimationFrame(frame);
    else lastNow = 0;
  }

  /* pointer / touch input */
  function onMove(e) {
    if (dead) return;
    var r = figure.getBoundingClientRect();
    var px = ((e.clientX - r.left) / r.width) * 2 - 1;
    var py = ((e.clientY - r.top) / r.height) * 2 - 1;
    pointer.tx = Math.max(-1.2, Math.min(1.2, px));
    pointer.ty = Math.max(-1.2, Math.min(1.2, py));
    pointer.hoverT = 1;
    if (e.pointerType !== 'touch') pointer.touch = false; else pointer.touch = true;
    if (state === 2) schedule();
  }
  function onLeave() { pointer.hoverT = 0; pointer.tx = 0; pointer.ty = 0; if (state === 2) schedule(); }
  function onDown(e) { pointer.hoverT = 1; onMove(e); }
  function onUp() { if (pointer.touch) { pointer.hoverT = 0; pointer.tx = 0; pointer.ty = 0; } }

  figure.addEventListener('pointermove', onMove, { passive: true });
  figure.addEventListener('pointerdown', onDown, { passive: true });
  figure.addEventListener('pointerleave', onLeave, { passive: true });
  figure.addEventListener('pointercancel', onUp, { passive: true });
  figure.addEventListener('pointerup', onUp, { passive: true });

  /* if the visitor asks for reduced motion mid-session, fall back to the still portrait */
  if (win.matchMedia) {
    var mq = win.matchMedia('(prefers-reduced-motion: reduce)');
    var onMq = function (e) { if (e.matches) cleanup(); };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
  }

  function cleanup() {
    if (dead) return;
    dead = true; state = 3;
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    if (io) { try { io.disconnect(); } catch (e) {} }
    if (ro) { try { ro.disconnect(); } catch (e) {} }
    figure.classList.remove('has-points');
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    try { if (points) { points.geometry.dispose(); material.dispose(); } if (renderer) { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); } } catch (e) {}
    renderer = null; points = null; canvas = null;
  }

  CS.heroPoints = { count: COUNT, dispose: cleanup };
})();
