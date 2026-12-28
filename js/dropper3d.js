/* Srushti Clinic — interactive 3D serum dropper (Three.js r170, dynamically imported).
   Built from simple geometry: glass pipette, gold collar, navy bulb and a slow-falling drop.
   Drag (or arrow keys) to rotate; lazy-initialised when scrolled into view; the static SVG stays
   in place when WebGL is unavailable, on reduced-motion, or if the CDN module fails. */
(function () {
  'use strict';
  var doc = document, win = window, CS = win.CS = win.CS || {};
  var card = doc.getElementById('dropperCard');
  var stage = doc.getElementById('dropperStage');
  var canvas = doc.getElementById('dropperCanvas');
  var fallback = doc.getElementById('dropperFallback');
  if (!card || !stage || !canvas) return;

  function showFallback() {
    card.classList.remove('is-live', 'is-dragging');
    canvas.hidden = true;
    if (fallback) fallback.style.display = '';
  }
  if (!CS.gl || !CS.gl.can3d('dropper')) { showFallback(); return; }

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  var THREE, renderer, scene, camera, model, drop = null, bulb = null, envTex;
  var raf = 0, live = false, dead = false, visible = false, t0 = 0, lastT = 0;
  var GOLD = 0xd8b57f, NAVY = 0x17324d, SKY = 0x9fd0f2;
  var view = { yaw: 0.38, pitch: 0.04, tYaw: 0.38, tPitch: 0.04, drag: false, sx: 0, sy: 0, by: 0, bp: 0 };
  var pointers = {};

  CS.gl.three().then(function (T) {
    if (dead) return;
    THREE = T;
    try { init(); } catch (e) { fail(); }
  }, fail);

  function fail() {
    dead = true; live = false;
    if (raf) win.cancelAnimationFrame(raf); raf = 0;
    showFallback();
  }

  function mat(color, o) {
    o = o || {};
    return new THREE.MeshPhysicalMaterial({
      color: color, roughness: o.r != null ? o.r : 0.34, metalness: o.m != null ? o.m : 0.04,
      clearcoat: o.cc != null ? o.cc : 0.6, clearcoatRoughness: 0.22,
      transparent: !!o.t, opacity: o.o != null ? o.o : 1,
      emissive: o.e != null ? o.e : 0x000000, emissiveIntensity: o.ei != null ? o.ei : 0,
      envMapIntensity: o.env != null ? o.env : 1.0,
      side: o.side != null ? o.side : THREE.FrontSide,
      depthWrite: o.dw != null ? o.dw : true
    });
  }
  function metal(color) {
    return new THREE.MeshStandardMaterial({ color: color, metalness: 0.92, roughness: 0.24, envMapIntensity: 1.35 });
  }
  function mesh(geo, material, x, y, z) {
    var m = new THREE.Mesh(geo, material);
    if (x != null) m.position.set(x, y || 0, z || 0);
    return m;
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

  function init() {
    var lowPower = CS.gl.tier() === 'light';
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !lowPower, powerPreference: lowPower ? 'low-power' : 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0.18, 6.9);
    camera.lookAt(0, 0.02, 0);
    try { envTex = envTexture(); scene.environment = envTex; } catch (e) {}

    var key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0xa9d6f5, 1.6); rim.position.set(-5, 2.4, 3.2); scene.add(rim);
    var warm = new THREE.PointLight(0xffd9a8, 10, 12, 2); warm.position.set(1.8, -1.4, 3.6); scene.add(warm);
    scene.add(new THREE.AmbientLight(0xfbf8f3, 0.6));

    model = new THREE.Group();
    model.position.y = -0.12;
    scene.add(model);

    /* pedestal rings */
    var ringA = mesh(new THREE.TorusGeometry(0.74, 0.016, 10, 84), metal(GOLD), 0, -1.46, 0);
    ringA.rotation.x = Math.PI / 2; model.add(ringA);
    var ringB = mesh(new THREE.TorusGeometry(0.46, 0.011, 8, 64), mat(SKY, { r: 0.2, cc: 0.8, t: true, o: 0.75 }), 0, -1.455, 0);
    ringB.rotation.x = Math.PI / 2; model.add(ringB);

    /* serum inside the glass pipette */
    var serum = mesh(new THREE.CylinderGeometry(0.255, 0.075, 0.8, 36), mat(0xf4d699, {
      r: 0.16, cc: 1, t: true, o: 0.86, e: 0xd9a95a, ei: 0.38, env: 1.25, dw: false
    }), 0, -0.49, 0);
    model.add(serum);

    /* glass pipette: open tapered tube + tip */
    var glass = mat(0xe9f5ff, { r: 0.04, cc: 1, t: true, o: 0.3, env: 1.55, dw: false, side: THREE.DoubleSide });
    model.add(mesh(new THREE.CylinderGeometry(0.34, 0.165, 1.42, 44, 1, true), glass, 0, 0.06, 0));
    model.add(mesh(new THREE.CylinderGeometry(0.165, 0.03, 0.3, 36, 1, true), glass, 0, -0.8, 0));

    /* slim highlight on the glass */
    var shine = mesh(new THREE.CylinderGeometry(0.022, 0.015, 1.1, 12), mat(0xffffff, { r: 0.2, cc: 1, t: true, o: 0.5, dw: false }), -0.22, 0.14, 0.16);
    shine.rotation.z = 0.07; model.add(shine);

    /* gold collar */
    var collar = metal(GOLD);
    model.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 44), collar, 0, 0.88, 0));
    var lipLo = mesh(new THREE.TorusGeometry(0.4, 0.03, 12, 48), collar, 0, 0.76, 0); lipLo.rotation.x = Math.PI / 2; model.add(lipLo);
    var lipHi = mesh(new THREE.TorusGeometry(0.4, 0.03, 12, 48), collar, 0, 1.0, 0); lipHi.rotation.x = Math.PI / 2; model.add(lipHi);

    /* navy rubber bulb */
    bulb = mesh(new THREE.SphereGeometry(0.34, 40, 28), mat(NAVY, { r: 0.62, cc: 0.18, m: 0.08, env: 0.85 }), 0, 1.34, 0);
    bulb.scale.set(1, 1.28, 1);
    model.add(bulb);
    model.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 32), mat(NAVY, { r: 0.6, cc: 0.2, m: 0.08, env: 0.85 }), 0, 1.06, 0));

    /* slow-falling drop below the tip */
    drop = mesh(new THREE.SphereGeometry(0.075, 24, 18), mat(0x9fd0f2, {
      r: 0.08, cc: 1, t: true, o: 0.92, e: 0x5aa7e0, ei: 0.55, env: 1.5, dw: false
    }), 0, -1.1, 0);
    drop.scale.set(0.9, 1.3, 0.9);
    model.add(drop);

    /* pointer drag */
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pointers).length === 1) {
        view.drag = true; view.sx = e.clientX; view.sy = e.clientY; view.by = view.tYaw; view.bp = view.tPitch;
        card.classList.add('is-dragging');
      }
      schedule();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId] || !view.drag) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      view.tYaw = clamp(view.by + (e.clientX - view.sx) * 0.011, -2.7, 2.7);
      view.tPitch = clamp(view.bp + (e.clientY - view.sy) * 0.007, -0.5, 0.55);
      schedule();
    });
    function endPointer(e) {
      delete pointers[e.pointerId];
      if (!Object.keys(pointers).length) { view.drag = false; card.classList.remove('is-dragging'); }
      schedule();
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);

    /* keyboard rotate */
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.addEventListener('keydown', function (e) {
      var step = 0.16;
      if (e.key === 'ArrowLeft') view.tYaw = clamp(view.tYaw - step, -2.7, 2.7);
      else if (e.key === 'ArrowRight') view.tYaw = clamp(view.tYaw + step, -2.7, 2.7);
      else if (e.key === 'ArrowUp') view.tPitch = clamp(view.tPitch - 0.08, -0.5, 0.55);
      else if (e.key === 'ArrowDown') view.tPitch = clamp(view.tPitch + 0.08, -0.5, 0.55);
      else if (e.key === '0' || e.key === 'Home') { view.tYaw = 0.38; view.tPitch = 0.04; }
      else return;
      e.preventDefault();
      schedule();
    });

    live = true;
    card.classList.add('is-live');
    if (fallback) fallback.style.display = 'none';
    canvas.hidden = false;
    resize();
    if (win.ResizeObserver) new ResizeObserver(resize).observe(stage);
    else win.addEventListener('resize', resize);
    if ('IntersectionObserver' in win) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; schedule(); }, { threshold: 0.05, rootMargin: '120px 0px' }).observe(stage);
    } else visible = true;
    doc.addEventListener('visibilitychange', schedule);
    schedule();
  }

  function resize() {
    if (!renderer) return;
    var w = stage.clientWidth || 260, h = stage.clientHeight || 210;
    renderer.setPixelRatio(CS.gl.dpr(1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = 6.9 * Math.max(1, 1.06 / Math.max(0.62, w / h));
    camera.updateProjectionMatrix();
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
    var t = (now - t0) / 1000, dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;

    var k = Math.min(1, dt * 9);
    view.yaw += (view.tYaw - view.yaw) * k;
    view.pitch += (view.tPitch - view.pitch) * k;
    model.rotation.y = view.yaw + Math.sin(t * 0.42) * 0.11;
    model.rotation.x = view.pitch + Math.sin(t * 0.33) * 0.025;
    model.position.y = -0.12 + Math.sin(t * 0.9) * 0.035;

    /* the drop swells and falls in a slow loop; the bulb gently answers */
    var beat = 0.5 - 0.5 * Math.cos(t * 1.75);
    if (drop) {
      drop.position.y = -1.06 - beat * 0.26;
      var s = 0.78 + beat * 0.3;
      drop.scale.set(s, s * 1.38, s);
    }
    if (bulb) {
      bulb.scale.set(1 + beat * 0.025, 1.28 - beat * 0.02, 1 + beat * 0.025);
    }
    renderer.render(scene, camera);
  }
})();
