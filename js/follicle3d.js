/* Click Srushti — interactive 3D hair-follicle schematic (three.js r170, dynamically imported).
   A beige tissue slab, translucent outer root sheath and bulb, dermal papilla, sebaceous gland,
   hair shaft with a golden highlight, and blood vessels at the base. Drag to rotate, wheel / pinch
   to zoom, tap a numbered marker or a label to highlight that part. Low-tier touch devices use a
   lower render scale; no WebGL / reduced motion keeps the static SVG illustration. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var doc = document, win = window;
  var stage = doc.getElementById('follicleStage');
  if (!stage) return;
  var art = stage.closest('.fol-art') || stage.parentNode;
  var svg = doc.getElementById('folSvg'), canvas = doc.getElementById('folCanvas');
  var hotspots = doc.getElementById('folHotspots'), tools = doc.getElementById('folTools'), note = doc.getElementById('folNote');
  var labels = doc.getElementById('follicleLabels');
  var NAMES = ['follicle.l1', 'follicle.l2', 'follicle.l3', 'follicle.l4', 'follicle.l5'];

  var active = 0, live = false, dead = false, current = 0, lastApplied = 0;
  var hotspotBtns = [];
  function t(k, v) { return CS.i18n && CS.i18n.t ? CS.i18n.t(k, v) : k; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- label / hotspot sync ---------- */
  function reflect(n) {
    current = n;
    var items = labels ? labels.querySelectorAll('.fl-item') : [];
    for (var i = 0; i < items.length; i++) {
      var on = (i + 1) === n;
      items[i].classList.toggle('is-active', on);
      var b = items[i].querySelector('.fl-btn');
      if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    for (var j = 0; j < hotspotBtns.length; j++) {
      var h = hotspotBtns[j];
      h.classList.toggle('is-active', (j + 1) === n);
      h.setAttribute('aria-pressed', (j + 1) === n ? 'true' : 'false');
    }
    if (live) applyHighlight(n);
    lastApplied = n;
  }
  function setActive(n) {
    n = parseInt(n, 10) || 0;
    if (n < 1 || n > 5) n = 0;
    reflect(n);
  }
  if (labels) labels.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.fl-btn[data-fol]');
    if (!b) return;
    var n = parseInt(b.getAttribute('data-fol'), 10) || 0;
    setActive(current === n ? 0 : n);
  });

  if (!CS.gl || !CS.gl.can3d('follicle')) {
    /* static SVG fallback: labels toggle, no canvas */
    reflect(0);
    doc.addEventListener('cs:rendered', function () { win.setTimeout(function () { var keep = current; reflect(keep); }, 0); });
    CS.follicle = { live: false, setActive: setActive, getActive: function () { return current; } };
    return;
  }

  function fail() {
    live = false; dead = true;
    if (raf) win.cancelAnimationFrame(raf); raf = 0;
    art.classList.remove('is-live', 'is-dragging');
    stage.classList.remove('is-live');
    if (canvas) { canvas.hidden = true; }
    if (hotspots) { hotspots.hidden = true; hotspots.innerHTML = ''; hotspotBtns = []; }
    if (tools) tools.hidden = true;
    if (note) note.hidden = false;
    if (svg) svg.style.display = '';
    dead = false; /* labels still work */
    CS.follicle = { live: false, setActive: setActive, getActive: function () { return current; } };
  }

  /* ---------- three.js scene ---------- */
  var THREE, renderer, scene, camera, model, motes = null, raf = 0, running = false, visible = false, t0 = 0, lastT = 0, envTex;
  var GOLD = 0xd8b57f, PALE = 0xf6efe3, SKY = 0x9fd0f2, SKY_L = 0xbfe0f7, IVORY = 0xfbf8f3, DARK = 0x3a2c26, BLOOD = 0xbf5750, ROSE = 0xd99a86;
  var parts = [];
  var view = { yaw: -0.3, pitch: 0.06, tYaw: -0.3, tPitch: 0.06, zoom: 1, tZoom: 1, drag: false, sx: 0, sy: 0, by: 0, bp: 0, sway: 1 };
  var pointers = {};
  var tmp = null, anchor = null;

  CS.gl.three().then(function (T) {
    if (dead) return;
    THREE = T;
    try { init(); } catch (e) { try { console.warn('follicle 3d unavailable', e); } catch (e2) {} fail(); }
  }, fail);

  function mat(color, o) {
    o = o || {};
    return new THREE.MeshPhysicalMaterial({
      color: color, roughness: o.r != null ? o.r : 0.36, metalness: o.m != null ? o.m : 0.04,
      clearcoat: o.cc != null ? o.cc : 0.6, clearcoatRoughness: 0.2,
      transparent: !!o.t, opacity: o.o != null ? o.o : 1,
      emissive: o.e != null ? o.e : 0x000000, emissiveIntensity: o.ei != null ? o.ei : 0,
      envMapIntensity: o.env != null ? o.env : 1.0, side: o.side != null ? o.side : THREE.FrontSide,
      depthWrite: o.dw != null ? o.dw : true, flatShading: !!o.flat
    });
  }
  function metal(color) { return new THREE.MeshStandardMaterial({ color: color, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.35 }); }
  function mesh(geo, material, x, y, z) { var m = new THREE.Mesh(geo, material); if (x != null) m.position.set(x, y || 0, z || 0); return m; }
  function tube(points, radius, material, segs, radial) {
    var curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }), false, 'catmullrom', 0.5);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, segs || 64, radius, radial || 12, false), material);
  }

  function envTexture() {
    var c = doc.createElement('canvas'); c.width = 256; c.height = 128;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, '#e6f3ff'); grad.addColorStop(0.62, '#bfe0f7');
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

  /* register a part: its group, highlight colour + anchors */
  function part(group, mats, glow) {
    var list = mats.map(function (m) {
      return { m: m, e0: m.emissive ? m.emissive.getHex() : 0, ei0: m.emissiveIntensity || 0, o0: m.opacity != null ? m.opacity : 1, t: !!m.transparent };
    });
    parts.push({ g: group, list: list, glow: glow || 0xffd28a, k: 0, target: 0, mats: mats });
  }

  function init() {
    var lowPower = CS.gl.tier() === 'light';
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !lowPower, powerPreference: lowPower ? 'low-power' : 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(0, 0.16, 9.2);
    camera.lookAt(0, 0.12, 0);
    try { envTex = envTexture(); scene.environment = envTex; } catch (e) {}
    var key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(3.2, 5.2, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0xa9d6f5, 1.5); rim.position.set(-5, 2.4, 3.2); scene.add(rim);
    var warm = new THREE.PointLight(0xffd9a8, 15, 14, 2); warm.position.set(1.8, -1.6, 3.8); scene.add(warm);
    scene.add(new THREE.AmbientLight(0xfbf8f3, 0.58));

    model = new THREE.Group();
    model.position.y = -0.05;
    scene.add(model);

    /* --- tissue slab (epidermis + dermis) --- */
    var tissueMat = mat(0xefd9c6, { r: 0.62, cc: 0.25, t: true, o: 0.9, env: 0.7 });
    var tissue = mesh(new THREE.CylinderGeometry(1.95, 2.1, 0.62, 64, 1), tissueMat, 0, 1.0, 0);
    tissue.scale.z = 0.62; model.add(tissue);
    var tissueRim = mesh(new THREE.TorusGeometry(1.95, 0.055, 14, 80), mat(0xf8ecdf, { r: 0.5, cc: 0.3 }), 0, 1.31, 0);
    tissueRim.rotation.x = Math.PI / 2; tissueRim.scale.y = 0.62; model.add(tissueRim);
    /* soft pores on the surface */
    var poreMat = mat(0xdcbfa8, { r: 0.8 });
    for (var pi = 0; pi < 14; pi++) {
      var pa = pi * 2.399, pr = 0.55 + (pi % 5) * 0.26;
      var pore = mesh(new THREE.SphereGeometry(0.045, 10, 8), poreMat, Math.cos(pa) * pr, 1.31, Math.sin(pa) * pr * 0.6);
      pore.scale.y = 0.35; model.add(pore);
    }

    /* --- 3. hair follicle: outer root sheath + bulb --- */
    var gSheath = new THREE.Group(); model.add(gSheath);
    var sheathMat = mat(SKY_L, { r: 0.12, cc: 1, t: true, o: 0.36, env: 1.45, dw: false, side: THREE.DoubleSide, e: 0x5aa6dd, ei: 0.12 });
    var bulbMat = mat(0xf2d7c9, { r: 0.2, cc: 0.9, t: true, o: 0.72, env: 1.1, dw: false, e: 0xd98b74, ei: 0.12 });
    var prof = [];
    var topR = 0.3, midR = 0.34, bulbR = 0.64, bulbY = -1.42;
    prof.push(new THREE.Vector2(0.26, 1.34));
    prof.push(new THREE.Vector2(topR, 1.0));
    prof.push(new THREE.Vector2(midR, 0.2));
    prof.push(new THREE.Vector2(0.36, -0.55));
    prof.push(new THREE.Vector2(0.44, -1.05));
    prof.push(new THREE.Vector2(0.6, -1.3));
    prof.push(new THREE.Vector2(bulbR, bulbY));
    var sheath = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), sheathMat);
    gSheath.add(sheath);
    var bulb = mesh(new THREE.SphereGeometry(bulbR, 44, 28), bulbMat, 0, bulbY, 0);
    bulb.scale.set(1, 1.04, 1); gSheath.add(bulb);
    /* inner root sheath (thin ivory sleeve) */
    var innerSheath = mesh(new THREE.CylinderGeometry(0.2, 0.29, 2.1, 36, 1, true), mat(IVORY, { r: 0.3, cc: 0.6, t: true, o: 0.5, dw: false, side: THREE.DoubleSide, e: 0xe8d6bd, ei: 0.05 }), 0, 0.2, 0);
    gSheath.add(innerSheath);
    part(gSheath, [sheathMat, bulbMat, innerSheath.material], 0x8ec9f2);

    /* --- 4. dermal papilla (inside the bulb) --- */
    var gPap = new THREE.Group(); model.add(gPap);
    var papMat = mat(ROSE, { r: 0.28, cc: 0.9, e: 0xc4604f, ei: 0.35, env: 1.0 });
    var pap = mesh(new THREE.SphereGeometry(0.3, 32, 22), papMat, 0, -1.58, 0);
    pap.scale.set(1, 1.08, 1); gPap.add(pap);
    var papCore = mesh(new THREE.SphereGeometry(0.18, 24, 16), mat(0xf3b9a6, { r: 0.2, cc: 1, e: 0xffb08f, ei: 0.6 }), 0, -1.58, 0.05);
    gPap.add(papCore);
    var papRing = mesh(new THREE.TorusGeometry(0.32, 0.022, 10, 48), mat(0xffe0c9, { r: 0.2, cc: 1, e: 0xffc79a, ei: 0.45 }), 0, -1.58, 0);
    papRing.rotation.x = Math.PI / 2; gPap.add(papRing);
    part(gPap, [papMat, papCore.material, papRing.material], 0xffb08f);

    /* --- 5. blood supply at the base --- */
    var gVes = new THREE.Group(); model.add(gVes);
    var vesMat = mat(BLOOD, { r: 0.32, cc: 0.5, e: 0x6e1a1a, ei: 0.25 });
    var vesA = tube([[0.05, -2.5, 0.02], [0.05, -2.1, 0.02], [0.04, -1.82, 0.02], [0, -1.68, 0.04]], 0.075, vesMat, 40, 12);
    var vesL = tube([[0.04, -2.02, 0.02], [-0.32, -2.05, 0.04], [-0.62, -2.1, 0.02], [-0.92, -2.02, -0.04], [-1.15, -1.86, -0.1]], 0.058, vesMat, 48, 10);
    var vesR = tube([[0.04, -2.02, 0.02], [0.36, -2.06, 0.03], [0.7, -2.12, 0], [0.98, -2.04, -0.06], [1.2, -1.84, -0.12]], 0.058, vesMat, 48, 10);
    var vesL2 = tube([[-0.62, -2.1, 0.02], [-0.7, -1.98, 0.06], [-0.82, -1.9, 0.04], [-0.95, -1.94, 0]], 0.036, vesMat, 24, 8);
    var vesR2 = tube([[0.7, -2.12, 0], [0.76, -2.0, 0.04], [0.88, -1.92, 0.02], [1.02, -1.96, -0.02]], 0.036, vesMat, 24, 8);
    var cap1 = tube([[-0.28, -1.72, 0.1], [-0.18, -1.5, 0.3], [0.04, -1.4, 0.36], [0.24, -1.5, 0.3], [0.3, -1.76, 0.08]], 0.034, mat(0xd96a5f, { r: 0.3, cc: 0.6, e: 0x8a2a22, ei: 0.3 }), 36, 8);
    gVes.add(vesA); gVes.add(vesL); gVes.add(vesR); gVes.add(vesL2); gVes.add(vesR2); gVes.add(cap1);
    part(gVes, [vesMat, cap1.material], 0xff8a7a);

    /* --- 2. sebaceous gland (lobed acini on the upper follicle) --- */
    var gGland = new THREE.Group(); model.add(gGland);
    var glandMat = mat(0xf3dfa4, { r: 0.34, cc: 0.7, e: 0xc79a3f, ei: 0.18, env: 0.95 });
    var lobes = [
      [0.42, 0.6, 0.06, 0.3], [0.75, 0.7, 0.1, 0.27], [0.68, 0.42, 0.16, 0.24], [0.46, 0.36, 0.2, 0.2], [0.9, 0.52, 0.02, 0.17]
    ];
    lobes.forEach(function (l) {
      var s = mesh(new THREE.SphereGeometry(l[3], 28, 20), glandMat, l[0], l[1], l[2]);
      s.scale.set(1, 0.9, 0.92); gGland.add(s);
    });
    var duct = mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.34, 16), glandMat, 0.24, 0.78, 0.03);
    duct.rotation.z = 0.95; gGland.add(duct);
    part(gGland, [glandMat], 0xffd47a);

    /* --- 1. hair shaft + golden inner core --- */
    var gHair = new THREE.Group(); model.add(gHair);
    var shaftMat = mat(DARK, { r: 0.36, cc: 0.7, e: 0x3a2416, ei: 0.05, env: 0.75 });
    var shaftPts = [[0.0, -1.28, 0.02], [-0.02, -0.5, 0.02], [-0.05, 0.3, 0.01], [-0.03, 1.1, 0], [0.02, 1.62, 0.02], [0.2, 2.18, 0.06], [0.52, 2.58, 0.08], [0.9, 2.74, 0.02]];
    var shaft = tube(shaftPts, 0.115, shaftMat, 96, 14);
    gHair.add(shaft);
    var coreMat = mat(0xe2c28e, { r: 0.24, cc: 0.9, e: 0x9a7238, ei: 0.35, env: 1.15 });
    var corePts = shaftPts.map(function (p) { return [p[0] - 0.035, p[1], p[2] + 0.085]; });
    var core = tube(corePts, 0.036, coreMat, 80, 8);
    gHair.add(core);
    /* tiny cuticle rings along the exposed shaft for texture */
    var ringMat = mat(0x5a4336, { r: 0.4, cc: 0.5 });
    for (var ri = 0; ri < 6; ri++) {
      var ry = 1.72 + ri * 0.16, rx = 0.02 + ri * ri * 0.012, rr = 0.12 - ri * 0.006;
      var ring = mesh(new THREE.TorusGeometry(rr, 0.016, 8, 20), ringMat, rx + ri * 0.012, ry, 0.03 + ri * 0.004);
      ring.rotation.x = Math.PI / 2 + 0.25; ring.rotation.z = -0.25 - ri * 0.06; gHair.add(ring);
    }
    part(gHair, [shaftMat, coreMat, ringMat], 0xffd28a);

    /* floating motes for depth */
    var mN = 46, mPos = new Float32Array(mN * 3);
    for (var mi = 0; mi < mN; mi++) {
      mPos[mi * 3] = (Math.random() - 0.5) * 5.4; mPos[mi * 3 + 1] = (Math.random() - 0.5) * 6.2; mPos[mi * 3 + 2] = -2.2 - Math.random() * 2.6;
    }
    var mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ color: 0xc8a97e, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false }));
    scene.add(motes);

    anchor = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    tmp = new THREE.Vector3();

    /* hotspots */
    hotspots.innerHTML = '';
    hotspotBtns = [];
    for (var h = 1; h <= 5; h++) {
      var b = doc.createElement('button');
      b.type = 'button'; b.className = 'fol-hot'; b.setAttribute('data-fol', String(h)); b.setAttribute('aria-pressed', 'false');
      b.textContent = String(h);
      hotspots.appendChild(b); hotspotBtns.push(b);
    }
    hotspots.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.fol-hot[data-fol]');
      if (!b) return;
      var n = parseInt(b.getAttribute('data-fol'), 10) || 0;
      setActive(current === n ? 0 : n);
    });

    /* tools */
    tools.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-fol-tool]');
      if (!b) return;
      var tool = b.getAttribute('data-fol-tool');
      if (tool === 'reset') { view.tYaw = -0.3; view.tPitch = 0.06; view.tZoom = 1; }
      else if (tool === 'in') view.tZoom = clamp(view.tZoom * 1.28, 1, 2.4);
      else if (tool === 'out') view.tZoom = clamp(view.tZoom / 1.28, 1, 2.4);
      schedule();
    });

    /* pointer drag / pinch */
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        view.drag = true; view.sx = e.clientX; view.sy = e.clientY; view.by = view.tYaw; view.bp = view.tPitch;
        art.classList.add('is-dragging');
      } else if (ids.length === 2) {
        view.drag = false; art.classList.remove('is-dragging');
        view.pinchStart = pinchDist(); view.pinchZoom = view.tZoom;
      }
      schedule();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2 && view.pinchStart) {
        var d = pinchDist();
        view.tZoom = clamp(view.pinchZoom * (d / view.pinchStart), 1, 2.4);
      } else if (view.drag) {
        var dx = e.clientX - view.sx, dy = e.clientY - view.sy;
        view.tYaw = clamp(view.by + dx * 0.0085, -2.6, 2.6);
        view.tPitch = clamp(view.bp + dy * 0.005, -0.55, 0.6);
      }
      schedule();
    });
    function endPointer(e) {
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) view.pinchStart = 0;
      if (!Object.keys(pointers).length) { view.drag = false; art.classList.remove('is-dragging'); }
      schedule();
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);
    function pinchDist() {
      var ids = Object.keys(pointers); if (ids.length < 2) return 0;
      var a = pointers[ids[0]], b = pointers[ids[1]];
      return Math.hypot(a.x - b.x, a.y - b.y) || 1;
    }
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      view.tZoom = clamp(view.tZoom * (e.deltaY < 0 ? 1.12 : 0.89), 1, 2.4);
      schedule();
    }, { passive: false });
    /* keyboard on canvas: arrows rotate, +/- zoom */
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', t('follicle.hint'));
    canvas.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { view.tYaw = clamp(view.tYaw - 0.16, -2.6, 2.6); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { view.tYaw = clamp(view.tYaw + 0.16, -2.6, 2.6); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { view.tPitch = clamp(view.tPitch - 0.08, -0.55, 0.6); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { view.tPitch = clamp(view.tPitch + 0.08, -0.55, 0.6); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { view.tZoom = clamp(view.tZoom * 1.15, 1, 2.4); e.preventDefault(); }
      else if (e.key === '-') { view.tZoom = clamp(view.tZoom / 1.15, 1, 2.4); e.preventDefault(); }
      else if (e.key === '0' || e.key === 'Home') { view.tYaw = -0.3; view.tPitch = 0.06; view.tZoom = 1; e.preventDefault(); }
      else return;
      schedule();
    });

    /* reveal the live canvas */
    live = true;
    art.classList.add('is-live');
    stage.classList.add('is-live');
    svg.style.display = 'none';
    canvas.hidden = false;
    hotspots.hidden = false;
    tools.hidden = false;
    if (note) note.hidden = false;
    for (var hi = 0; hi < hotspotBtns.length; hi++) {
      hotspotBtns[hi].setAttribute('aria-label', String(hi + 1) + '. ' + t(NAMES[hi]));
      hotspotBtns[hi].setAttribute('title', t(NAMES[hi]));
    }

    resize();
    win.addEventListener('resize', resize);
    if ('IntersectionObserver' in win) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; schedule(); }, { threshold: 0.04, rootMargin: '80px 0px' }).observe(stage);
    } else visible = true;
    doc.addEventListener('visibilitychange', schedule);
    doc.addEventListener('cs:rendered', function () {
      win.setTimeout(function () {
        for (var i2 = 0; i2 < hotspotBtns.length; i2++) {
          hotspotBtns[i2].setAttribute('aria-label', String(i2 + 1) + '. ' + t(NAMES[i2]));
          hotspotBtns[i2].setAttribute('title', t(NAMES[i2]));
        }
        canvas.setAttribute('aria-label', t('follicle.hint'));
        reflect(current);
      }, 0);
    });

    lastApplied = -1;
    reflect(current);
    schedule();
    CS.follicle = { live: true, setActive: setActive, getActive: function () { return current; }, reset: function () { view.tYaw = -0.3; view.tPitch = 0.06; view.tZoom = 1; schedule(); } };
  }

  function resize() {
    if (!renderer) return;
    var w = stage.clientWidth || 360, h = stage.clientHeight || 420;
    renderer.setPixelRatio(CS.gl.dpr(1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* keep the whole follicle in view on narrower boxes */
    var baseZ = 9.2 * Math.max(1, 0.92 / Math.max(0.55, w / h));
    camera.userData = camera.userData || {};
    camera.userData.baseZ = baseZ;
    camera.updateProjectionMatrix();
  }

  function applyHighlight(n) {
    for (var i = 0; i < parts.length; i++) parts[i].target = (i + 1) === n ? 1 : 0;
    schedule();
  }

  function schedule() {
    if (dead || !live) return;
    var want = visible && !doc.hidden;
    if (want && !raf) { lastT = 0; raf = win.requestAnimationFrame(frame); }
    if (!want && raf) { win.cancelAnimationFrame(raf); raf = 0; }
  }

  function frame(now) {
    raf = 0;
    if (dead || !live) return;
    if (!visible || doc.hidden) return;
    raf = win.requestAnimationFrame(frame);
    if (!t0) t0 = now;
    var t = (now - t0) / 1000, dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016; lastT = now;

    if (!view.drag) {
      view.yaw += (view.tYaw - view.yaw) * Math.min(1, dt * 9);
      view.pitch += (view.tPitch - view.pitch) * Math.min(1, dt * 9);
    } else {
      view.yaw += (view.tYaw - view.yaw) * Math.min(1, dt * 16);
      view.pitch += (view.tPitch - view.pitch) * Math.min(1, dt * 16);
    }
    view.zoom += (view.tZoom - view.zoom) * Math.min(1, dt * 8);

    var sway = view.drag ? 0 : Math.sin(t * 0.4) * 0.16;
    model.rotation.y = view.yaw + sway;
    model.rotation.x = view.pitch + Math.sin(t * 0.31) * 0.025;
    model.position.y = -0.05 + Math.sin(t * 0.7) * 0.035;
    var baseZ = (camera.userData && camera.userData.baseZ) || 9.2;
    camera.position.z = baseZ / view.zoom;
    camera.position.y = 0.16;
    camera.lookAt(0, 0.08, 0);

    for (var i = 0; i < parts.length; i++) {
      var pt = parts[i];
      pt.k += (pt.target - pt.k) * Math.min(1, dt * 8);
      if (pt.k < 0.001 && pt.target === 0) pt.k = 0;
      var pulse = pt.target ? (0.72 + 0.28 * Math.sin(t * 3.4 + i)) : 0;
      for (var j = 0; j < pt.list.length; j++) {
        var it = pt.list[j], m = it.m;
        if (m.emissive) {
          m.emissive.setHex(pt.k > 0.02 ? pt.glow : it.e0);
          m.emissiveIntensity = it.ei0 + pt.k * (0.5 + 0.7 * pulse);
        }
        if (it.t) {
          var o = it.o0 + pt.k * (1 - it.o0) * 0.42;
          m.opacity = Math.min(1, o);
        }
      }
      if (pt.g && pt.g !== undefined) {
        var s = 1 + 0.035 * Math.sin(pt.k * Math.PI) + (pt.target ? 0.025 : 0);
        pt.g.scale.setScalar(s);
      }
    }
    if (motes) motes.rotation.z = t * 0.03;

    renderer.render(scene, camera);

    /* project hotspot anchors */
    if (hotspotBtns.length === 5) {
      var w = stage.clientWidth || 1, h = stage.clientHeight || 1;
      var pts = [
        [0.1, 2.08, 0.07],     /* 1 hair shaft (above the skin) */
        [0.9, 0.64, 0.12],     /* 2 sebaceous gland */
        [-0.34, 0.34, 0.1],    /* 3 hair follicle sheath */
        [0.34, -1.46, 0.34],   /* 4 dermal papilla */
        [-0.92, -2.06, -0.04]  /* 5 blood supply */
      ];
      model.updateMatrixWorld();
      for (var k = 0; k < 5; k++) {
        tmp.set(pts[k][0], pts[k][1], pts[k][2]).applyMatrix4(model.matrixWorld).project(camera);
        var sx = (tmp.x * 0.5 + 0.5) * w, sy = (-tmp.y * 0.5 + 0.5) * h;
        var b = hotspotBtns[k];
        b.style.left = sx.toFixed(1) + 'px';
        b.style.top = sy.toFixed(1) + 'px';
        var away = tmp.z > 1 || sx < 8 || sx > w - 8 || sy < 8 || sy > h - 8;
        /* keep the active marker reachable even when it sits near an edge */
        if ((k + 1) === current && sx < 18) sx = 18;
        b.classList.toggle('is-away', away && (k + 1) !== current);
        b.style.left = clamp(sx, 16, w - 16).toFixed(1) + 'px';
        b.style.top = clamp(sy, 16, h - 16).toFixed(1) + 'px';
      }
    }

    /* idle when nothing is moving and no highlight is animating */
    var busy = view.drag || Math.abs(view.tYaw - view.yaw) > 0.002 || Math.abs(view.tPitch - view.pitch) > 0.002 || Math.abs(view.tZoom - view.zoom) > 0.002;
    for (var q = 0; q < parts.length; q++) { if (Math.abs(parts[q].target - parts[q].k) > 0.004 || parts[q].target) { busy = true; break; } }
    if (!busy) { t0 = 0; lastT = 0; raf = 0; running = false; return; }
    running = true;
  }
})();
