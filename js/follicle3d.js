/* Click Srushti — interactive 3D hair-follicle model (three.js r170, dynamically imported).
   Realistic stylised 3D block model: “Hair Follicle Model” by mint.gg (CC0, see CREDITS.md),
   loaded locally from public/models/hair-follicle-model.glb and lit to match the site palette.
   Drag to rotate, wheel / pinch to zoom, tap a numbered marker or a label to highlight that
   part. The static fallback is a pre-rendered image of the same model with numbered markers;
   no WebGL / reduced motion / load failure all keep that realistic fallback. */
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
  var GLB_URL = 'public/models/hair-follicle-model.glb';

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
    /* static fallback: mark the numbered dot on the pre-rendered image too */
    if (svg) {
      var dots = svg.querySelectorAll('.fol-dot');
      for (var d = 0; d < dots.length; d++) dots[d].classList.toggle('is-active', (d + 1) === n);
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
    /* static fallback: labels toggle the numbered markers, no canvas */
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
    if (svg) svg.style.display = '';
    dead = false; /* labels and the static model still work */
    CS.follicle = { live: false, setActive: setActive, getActive: function () { return current; } };
  }

  /* ---------- three.js scene ---------- */
  var THREE, renderer, scene, camera, rig, model = null, motes = null, raf = 0, running = false, visible = false, t0 = 0, lastT = 0, envTex;
  var SKY_L = 0xbfe0f7;
  /* anchors live in the same normalised space as the model rig (height ≈ 3.6 units) */
  var ANCHOR_DEF = [
    [0.05, 1.00, 0.15, 0xffd28a],   /* 1 hair shaft (above the skin) */
    [-0.50, -0.75, 0.95, 0xffd47a], /* 2 sebaceous gland */
    [-0.30, -1.14, 0.95, 0x8ec9f2], /* 3 hair follicle (outer root sheath / bulb) */
    [0.00, -1.42, 0.95, 0xffb08f],  /* 4 dermal papilla (base of the bulb) */
    [-0.55, -1.62, 0.90, 0xff8a7a]  /* 5 blood supply */
  ];
  var anchors = [], glows = [];
  var VIEW0 = { yaw: -0.55, pitch: 0.10, zoom: 1 };
  var view = { yaw: VIEW0.yaw, pitch: VIEW0.pitch, tYaw: VIEW0.yaw, tPitch: VIEW0.pitch, zoom: 1, tZoom: 1, drag: false, sx: 0, sy: 0, by: 0, bp: 0, sway: 1 };
  var pointers = {};
  var tmp = null;

  CS.gl.three().then(function (T) {
    if (dead) return;
    THREE = T;
    /* GLTFLoader is an ES module that imports “three”; index.html maps that via an import map. */
    return import('three/addons/loaders/GLTFLoader.js').then(function (mod) { return mod.GLTFLoader; });
  }).then(function (GLTFLoader) {
    if (dead || !GLTFLoader) return;
    try { init(GLTFLoader); } catch (e) { try { console.warn('follicle 3d unavailable', e); } catch (e2) {} fail(); }
  }, fail);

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

  /* soft halo ring drawn on a canvas, tinted per part */
  function glowTexture() {
    var c = doc.createElement('canvas'); c.width = 128; c.height = 128;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0.00, 'rgba(255,255,255,0.00)');
    grad.addColorStop(0.30, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.52, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.64, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.78, 'rgba(255,255,255,0.38)');
    grad.addColorStop(0.94, 'rgba(255,255,255,0.00)');
    grad.addColorStop(1.00, 'rgba(255,255,255,0.00)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function init(GLTFLoader) {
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

    rig = new THREE.Group();
    scene.add(rig);

    anchorSetup();

    /* floating motes for depth */
    var mN = 34, mPos = new Float32Array(mN * 3);
    for (var mi = 0; mi < mN; mi++) {
      mPos[mi * 3] = (Math.random() - 0.5) * 5.4; mPos[mi * 3 + 1] = (Math.random() - 0.5) * 6.2; mPos[mi * 3 + 2] = -2.6 - Math.random() * 2.6;
    }
    var mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ color: 0xc8a97e, size: 0.055, transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(motes);
    tmp = new THREE.Vector3();

    var loader = new GLTFLoader();
    loader.load(GLB_URL, function (gltf) {
      if (dead) return;
      try { onModel(gltf); } catch (e) { try { console.warn('follicle 3d model unavailable', e); } catch (e2) {} fail(); }
    }, undefined, function () { fail(); });
  }

  function anchorSetup() {
    var gTex = glowTexture();
    for (var i = 0; i < ANCHOR_DEF.length; i++) {
      var a = ANCHOR_DEF[i];
      var holder = new THREE.Object3D();
      holder.position.set(a[0], a[1], a[2]);
      rig.add(holder);
      var sm = new THREE.SpriteMaterial({ map: gTex, color: a[3], transparent: true, opacity: 0, depthTest: false, depthWrite: false });
      var sp = new THREE.Sprite(sm);
      sp.scale.set(0.9, 0.9, 0.9);
      sp.visible = false;
      sp.renderOrder = 12;
      holder.add(sp);
      anchors.push(holder); glows.push({ sprite: sp, mat: sm, k: 0, target: 0 });
    }
  }

  function onModel(gltf) {
    var root = gltf.scene;
    var box = new THREE.Box3().setFromObject(root);
    var size = box.getSize(new THREE.Vector3());
    var center = box.getCenter(new THREE.Vector3());
    if (!isFinite(size.y) || size.y <= 0) { fail(); return; }
    var s = 3.6 / size.y;
    root.scale.setScalar(s);
    root.position.sub(center.multiplyScalar(s));
    root.position.y = -0.05;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      for (var i = 0; i < mats.length; i++) {
        var m = mats[i];
        if (!m) continue;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        if ('envMapIntensity' in m) m.envMapIntensity = 0.9;
        m.needsUpdate = true;
      }
    });
    rig.add(root);
    model = root;

    /* hotspots */
    hotspots.innerHTML = '';
    hotspotBtns = [];
    for (var h = 1; h <= 5; h++) {
      var b = doc.createElement('button');
      b.type = 'button'; b.className = 'fol-hot'; b.setAttribute('data-fol', String(h)); b.setAttribute('aria-pressed', 'false');
      b.textContent = String(h);
      b.setAttribute('aria-label', String(h) + '. ' + t(NAMES[h - 1]));
      b.setAttribute('title', t(NAMES[h - 1]));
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
      if (tool === 'reset') { view.tYaw = VIEW0.yaw; view.tPitch = VIEW0.pitch; view.tZoom = VIEW0.zoom; }
      else if (tool === 'in') view.tZoom = clamp(view.tZoom * 1.28, VIEW0.zoom, 2.4);
      else if (tool === 'out') view.tZoom = clamp(view.tZoom / 1.28, VIEW0.zoom, 2.4);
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
        view.tZoom = clamp(view.pinchZoom * (d / view.pinchStart), VIEW0.zoom, 2.4);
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
      view.tZoom = clamp(view.tZoom * (e.deltaY < 0 ? 1.12 : 0.89), VIEW0.zoom, 2.4);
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
      else if (e.key === '+' || e.key === '=') { view.tZoom = clamp(view.tZoom * 1.15, VIEW0.zoom, 2.4); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { view.tZoom = clamp(view.tZoom / 1.15, VIEW0.zoom, 2.4); e.preventDefault(); }
      else if (e.key === '0' || e.key === 'Home') { view.tYaw = VIEW0.yaw; view.tPitch = VIEW0.pitch; view.tZoom = VIEW0.zoom; e.preventDefault(); }
      else return;
      schedule();
    });

    /* reveal the live canvas */
    live = true;
    art.classList.add('is-live');
    stage.classList.add('is-live');
    if (svg) svg.style.display = 'none';
    canvas.hidden = false;
    hotspots.hidden = false;
    tools.hidden = false;
    if (note) note.hidden = false;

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
    CS.follicle = {
      live: true, setActive: setActive, getActive: function () { return current; },
      reset: function () { view.tYaw = VIEW0.yaw; view.tPitch = VIEW0.pitch; view.tZoom = VIEW0.zoom; schedule(); }
    };
  }

  function resize() {
    if (!renderer) return;
    var w = stage.clientWidth || 360, h = stage.clientHeight || 420;
    renderer.setPixelRatio(CS.gl.dpr(1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* keep the whole follicle in view on narrower boxes */
    var baseZ = 9.2 * Math.max(1, 0.82 / Math.max(0.5, w / h));
    camera.userData = camera.userData || {};
    camera.userData.baseZ = baseZ;
    camera.updateProjectionMatrix();
  }

  function applyHighlight(n) {
    for (var i = 0; i < glows.length; i++) glows[i].target = (i + 1) === n ? 1 : 0;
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
    rig.rotation.y = view.yaw + sway;
    rig.rotation.x = view.pitch + Math.sin(t * 0.31) * 0.025;
    rig.position.y = Math.sin(t * 0.7) * 0.035;
    var baseZ = (camera.userData && camera.userData.baseZ) || 9.2;
    camera.position.z = baseZ / view.zoom;
    camera.position.y = 0.16;
    camera.lookAt(0, 0.12, 0);

    /* part highlight halos */
    for (var i = 0; i < glows.length; i++) {
      var gl = glows[i];
      gl.k += (gl.target - gl.k) * Math.min(1, dt * 8);
      if (gl.k < 0.001 && gl.target === 0) gl.k = 0;
      var pulse = gl.target ? (0.72 + 0.28 * Math.sin(t * 3.4 + i * 0.8)) : 0;
      if (gl.k > 0.01) {
        gl.sprite.visible = true;
        var sz = 0.72 + gl.k * 0.34 + (gl.target ? 0.05 * Math.sin(t * 3.4 + i * 0.8) : 0);
        gl.sprite.scale.set(sz, sz, sz);
        gl.mat.opacity = gl.k * (0.58 + 0.26 * pulse);
      } else {
        gl.sprite.visible = false;
      }
    }
    if (motes) motes.rotation.z = t * 0.03;

    renderer.render(scene, camera);

    /* project hotspot anchors */
    if (hotspotBtns.length === 5) {
      var w = stage.clientWidth || 1, h = stage.clientHeight || 1;
      for (var k = 0; k < 5; k++) {
        anchors[k].getWorldPosition(tmp).project(camera);
        var behind = tmp.z > 1;
        var sx = (tmp.x * 0.5 + 0.5) * w, sy = (-tmp.y * 0.5 + 0.5) * h;
        var b = hotspotBtns[k];
        var away = behind || sx < 8 || sx > w - 8 || sy < 8 || sy > h - 8;
        b.classList.toggle('is-away', away && (k + 1) !== current);
        b.style.left = clamp(sx, 16, w - 16).toFixed(1) + 'px';
        b.style.top = clamp(sy, 16, h - 16).toFixed(1) + 'px';
      }
    }

    /* idle when nothing is moving and no highlight animates */
    var busy = view.drag || Math.abs(view.tYaw - view.yaw) > 0.002 || Math.abs(view.tPitch - view.pitch) > 0.002 || Math.abs(view.tZoom - view.zoom) > 0.002;
    for (var q = 0; q < glows.length; q++) {
      if (Math.abs(glows[q].target - glows[q].k) > 0.004 || glows[q].target) { busy = true; break; }
    }
    if (!busy) { t0 = 0; lastT = 0; raf = 0; running = false; return; }
    running = true;
  }
})();
