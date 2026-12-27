/* Click Srushti — 3D stethoscope intro loader (three.js r170, dynamically imported).
   Listens to cs:loader-progress / cs:loader-burst from loader-shell.js. When three/WebGL is
   unavailable the shell's ring + counter simply stays; nothing here is required to finish. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var doc = document, root = doc.documentElement;
  var loader = doc.getElementById('loader');
  var canvas = doc.getElementById('loaderCanvas');
  if (!loader || !canvas || !CS.gl) return;
  if (!CS.gl.can3d('loader')) { canvas.hidden = true; return; }
  var seen = false;
  try { seen = sessionStorage.getItem('cs-intro') === '1'; } catch (e) {}
  if (seen) { canvas.hidden = true; return; }

  var pct = 0, burstAt = -1, diving = false, diveT = 0, raf = 0, running = false, ready = false, dead = false;
  var api = { setProgress: function (v) { pct = Math.max(0, Math.min(100, Number(v) || 0)); }, burst: function () { triggerBurst(); }, dispose: dispose };
  window.CS.loader3d = api;

  function triggerBurst() {
    if (burstAt < 0) burstAt = performance.now();
    diving = true; diveT = 0;
    loader.classList.add('is-diving');
    if (ready) spawnBurst();
  }

  doc.addEventListener('cs:loader-progress', function (e) { api.setProgress(e.detail && e.detail.pct); });
  doc.addEventListener('cs:loader-burst', function () { triggerBurst(); });
  doc.addEventListener('cs:loader-done', function () { dispose(); });

  CS.gl.timeout(CS.gl.three(), 3600).then(function (THREE) {
    if (dead) return;
    try { start(THREE); } catch (err) { fail(err); }
  }, function () { fail(); });

  function fail() {
    canvas.hidden = true;
    loader.classList.remove('is-3d');
  }

  function dispose() {
    dead = true; running = false;
    if (raf) window.cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    try { if (renderer) { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); } } catch (e) {}
    ready = false;
  }

  var renderer, scene, camera, clock, rig, envTex, onResize;
  var tube, tubeCount = 0, branchL, branchR, brLCount = 0, brRCount = 0, junction;
  var chest, chestBody, chestRim, chestDisc, chestRing, glowRing, ecg, ecgMat, dust;
  var earL, earR, burstPts, burstVel = [], lastP = -1, ecgBase = null;

  function envTexture(THREE) {
    var c = doc.createElement('canvas'); c.width = 256; c.height = 128;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, '#dcefff'); grad.addColorStop(0.62, '#a9d6f5');
    grad.addColorStop(0.82, '#eadfce'); grad.addColorStop(1, '#9c7b4f');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(24, 18, 54, 30); g.fillRect(168, 10, 40, 34);
    g.fillStyle = 'rgba(255,236,205,0.85)'; g.fillRect(110, 78, 60, 16);
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    var pmrem = new THREE.PMREMGenerator(renderer);
    var env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    return env;
  }

  function tubeMesh(THREE, points, radius, material, tubular) {
    var curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }), false, 'catmullrom', 0.5);
    var geo = new THREE.TubeGeometry(curve, tubular || 120, radius, 18, false);
    var mesh = new THREE.Mesh(geo, material);
    return mesh;
  }

  function start(THREE) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    camera.position.set(0, 0.22, 9.6);
    camera.lookAt(0, 0.05, 0.2);
    clock = new THREE.Clock();

    try { envTex = envTexture(THREE); scene.environment = envTex; } catch (e) {}

    var key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0xa9d6f5, 1.6); rim.position.set(-5, 2, 3); scene.add(rim);
    var warm = new THREE.PointLight(0xffd9a8, 18, 12, 2); warm.position.set(1.6, -1.4, 3.2); scene.add(warm);
    scene.add(new THREE.AmbientLight(0xfbf8f3, 0.5));

    var skyMat = new THREE.MeshPhysicalMaterial({
      color: 0x6fb9e8, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.15
    });
    var goldMat = new THREE.MeshStandardMaterial({ color: 0xd8b57f, roughness: 0.2, metalness: 0.96, envMapIntensity: 1.35 });
    var paleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6efe3, roughness: 0.3, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.25, envMapIntensity: 1.0
    });

    rig = new THREE.Group();
    rig.scale.setScalar(0.86);
    scene.add(rig);

    /* main tube: chest piece → loop on the left → Y junction */
    tube = tubeMesh(THREE, [
      [0, 0.94, 0.3], [-0.38, 1.08, 0.34], [-0.72, 1.38, 0.24], [-0.66, 1.78, 0.04], [-0.28, 1.96, -0.04], [0, 1.86, 0]
    ], 0.112, skyMat, 140);
    tube.geometry.setDrawRange(0, 0);
    tubeCount = tube.geometry.index.count;
    rig.add(tube);

    /* gold Y junction */
    junction = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 18), goldMat);
    junction.position.set(0, 1.86, 0);
    junction.scale.setScalar(0.001);
    rig.add(junction);

    /* binaural tubes + earpieces */
    branchL = tubeMesh(THREE, [
      [0, 1.86, 0], [-0.22, 2.1, 0.02], [-0.64, 2.32, 0.12], [-0.98, 2.2, 0.3], [-1.06, 2.12, 0.36]
    ], 0.05, goldMat, 64);
    branchL.geometry.setDrawRange(0, 0); brLCount = branchL.geometry.index.count;
    rig.add(branchL);
    branchR = tubeMesh(THREE, [
      [0, 1.86, 0], [0.22, 2.1, 0.02], [0.64, 2.32, 0.12], [0.98, 2.2, 0.3], [1.06, 2.12, 0.36]
    ], 0.05, goldMat, 64);
    branchR.geometry.setDrawRange(0, 0); brRCount = branchR.geometry.index.count;
    rig.add(branchR);

    earL = new THREE.Group();
    var eL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), paleMat); eL.scale.set(0.78, 1.25, 0.78);
    var cL = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.032, 12, 28), goldMat); cL.rotation.x = Math.PI / 2; cL.position.y = -0.1;
    earL.add(eL); earL.add(cL);
    earL.position.set(-1.1, 2.05, 0.4); earL.rotation.z = 0.62; earL.scale.setScalar(0.001);
    rig.add(earL);
    earR = new THREE.Group();
    var eR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), paleMat); eR.scale.set(0.78, 1.25, 0.78);
    var cR = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.032, 12, 28), goldMat); cR.rotation.x = Math.PI / 2; cR.position.y = -0.1;
    earR.add(eR); earR.add(cR);
    earR.position.set(1.1, 2.05, 0.4); earR.rotation.z = -0.62; earR.scale.setScalar(0.001);
    rig.add(earR);

    /* chest piece (faces the camera) */
    chest = new THREE.Group();
    chest.position.set(0, 0, 0.3);
    rig.add(chest);

    chestBody = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 0.22, 72, 1), goldMat);
    chestBody.rotation.x = Math.PI / 2;
    chest.add(chestBody);

    chestRim = new THREE.Mesh(new THREE.TorusGeometry(0.91, 0.085, 22, 96), new THREE.MeshStandardMaterial({ color: 0xe8cc9c, roughness: 0.16, metalness: 0.98, envMapIntensity: 1.45 }));
    chestRim.position.z = 0.11;
    chest.add(chestRim);

    chestRing = new THREE.Mesh(new THREE.TorusGeometry(0.755, 0.03, 14, 84), new THREE.MeshStandardMaterial({ color: 0xf3e6cf, roughness: 0.22, metalness: 0.85, envMapIntensity: 1.3 }));
    chestRing.position.z = 0.125;
    chest.add(chestRing);

    /* frosted sky disc behind the DOM counter */
    chestDisc = new THREE.Mesh(new THREE.CircleGeometry(0.73, 72), new THREE.MeshPhysicalMaterial({
      color: 0xeaf5fd, roughness: 0.16, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.1,
      emissive: 0x8fc8f0, emissiveIntensity: 0.28, envMapIntensity: 1.0
    }));
    chestDisc.position.z = 0.121;
    chest.add(chestDisc);

    /* connector stub at the top of the chest piece */
    var stub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.26, 24), goldMat);
    stub.position.set(0, 0.98, 0.02); stub.rotation.x = -0.12;
    chest.add(stub);

    /* ECG trace across the lower part of the disc */
    var N = 132;
    ecgBase = [];
    for (var i = 0; i < N; i++) {
      var u = i / (N - 1), x = -0.55 + u * 1.1;
      var ty = 0.0;
      var a = (u * 3.0) % 1;              /* three beats across the width */
      if (a > 0.30 && a < 0.34) ty = 0.05;
      else if (a >= 0.34 && a < 0.38) ty = -0.07;
      else if (a >= 0.38 && a < 0.43) ty = 0.30;
      else if (a >= 0.43 && a < 0.47) ty = -0.2;
      else if (a >= 0.47 && a < 0.53) ty = 0.04;
      ecgBase.push(x, ty, 0);
    }
    var ecgGeo = new THREE.BufferGeometry();
    ecgGeo.setAttribute('position', new THREE.Float32BufferAttribute(ecgBase.slice(), 3));
    ecgMat = new THREE.LineBasicMaterial({ color: 0x17324d, transparent: true, opacity: 0 });
    ecg = new THREE.Line(ecgGeo, ecgMat);
    ecg.position.set(0, -0.46, 0.135);
    chest.add(ecg);

    /* soft glow ring that blooms on the beat */
    glowRing = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.12, 80), new THREE.MeshBasicMaterial({ color: 0xbfe2fb, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    glowRing.position.z = -0.02;
    chest.add(glowRing);

    /* orbiting dust */
    var DN = 90, dPos = new Float32Array(DN * 3);
    for (var d = 0; d < DN; d++) {
      var ang = Math.random() * Math.PI * 2, rad = 1.5 + Math.random() * 1.3;
      dPos[d * 3] = Math.cos(ang) * rad; dPos[d * 3 + 1] = Math.sin(ang) * rad * 0.85 + 0.6; dPos[d * 3 + 2] = (Math.random() - 0.5) * 1.6;
    }
    var dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ color: 0xc8a97e, size: 0.05, transparent: true, opacity: 0, depthWrite: false }));
    rig.add(dust);

    /* burst particles (hidden until 100%) */
    var BN = 260, bPos = new Float32Array(BN * 3), bCol = new Float32Array(BN * 3);
    var palette = [[0.66, 0.84, 0.96], [0.87, 0.72, 0.5], [1, 0.98, 0.94]];
    for (var b = 0; b < BN; b++) {
      var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), sp = 0.8 + Math.random() * 2.6;
      var vx = Math.sin(ph) * Math.cos(th) * sp, vy = Math.cos(ph) * sp, vz = Math.sin(ph) * Math.sin(th) * sp * 0.5;
      burstVel.push([vx, vy, vz]);
      bPos[b * 3] = 0; bPos[b * 3 + 1] = 0; bPos[b * 3 + 2] = 0.35;
      var c = palette[b % 3]; bCol[b * 3] = c[0]; bCol[b * 3 + 1] = c[1]; bCol[b * 3 + 2] = c[2];
    }
    var bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    burstPts = new THREE.Points(bGeo, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    burstPts.visible = false; burstPts.frustumCulled = false;
    scene.add(burstPts);

    onResize = function () {
      var w = canvas.clientWidth || canvas.parentNode.clientWidth || 360;
      var h = canvas.clientHeight || w;
      renderer.setPixelRatio(CS.gl.dpr(2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w / h < 0.85 ? 40 : 36;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onResize);
    onResize();

    ready = true;
    loader.classList.add('is-3d');
    canvas.hidden = false;
    running = true;
    api.setProgress(pct);
    /* the shell may already have finished while three was loading */
    if (burstAt >= 0) { diving = true; loader.classList.add('is-diving'); spawnBurst(); }
    raf = window.requestAnimationFrame(frame);
  }

  function spawnBurst() {
    if (!burstPts || burstPts.visible) return;
    burstPts.visible = true;
    burstPts.material.opacity = 1;
  }

  function easeOut(k) { return 1 - Math.pow(1 - k, 2); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(p, a, b) { return easeOut(clamp01((p - a) / (b - a))); }
  function beat(t) {
    /* double thump, ~72 bpm */
    var ph = (t * 1.2) % 1;
    var b1 = Math.exp(-Math.pow((ph - 0.12) / 0.055, 2));
    var b2 = 0.6 * Math.exp(-Math.pow((ph - 0.31) / 0.06, 2));
    return b1 + b2;
  }

  function frame(now) {
    if (!running || dead) return;
    raf = window.requestAnimationFrame(frame);
    var t = now / 1000, dt = Math.min(0.05, clock.getDelta());
    var p = clamp01(pct / 100);

    if (p !== lastP) {
      lastP = p;
      tube.geometry.setDrawRange(0, Math.floor(tubeCount * seg(p, 0.02, 0.46) / 6) * 6);
      var bc = Math.floor(seg(p, 0.48, 0.8) * 32) * 6;
      branchL.geometry.setDrawRange(0, Math.min(brLCount, bc));
      branchR.geometry.setDrawRange(0, Math.min(brRCount, bc));
      junction.scale.setScalar(Math.max(0.001, seg(p, 0.42, 0.56)));
      var ek = seg(p, 0.72, 0.9);
      earL.scale.setScalar(Math.max(0.001, ek)); earR.scale.setScalar(Math.max(0.001, ek));
      ecgMat.opacity = 0.72 * seg(p, 0.66, 0.9);
      dust.material.opacity = 0.55 * seg(p, 0.55, 0.95);
    }

    /* chest piece clicks into place, then beats */
    var ck = seg(p, 0.24, 0.62);
    var b = beat(t) * (0.35 + 0.65 * ck);
    chest.scale.setScalar(Math.max(0.001, (0.18 + 0.82 * ck) * (1 + 0.035 * b)));
    chest.position.z = 0.3 - (1 - ck) * 1.1;
    chest.rotation.z = (1 - ck) * 1.7 + Math.sin(t * 0.4) * 0.03;
    chestDisc.material.emissiveIntensity = 0.24 + 0.55 * b;
    glowRing.material.opacity = (0.1 + 0.5 * b) * ck * (0.75 + 0.25 * Math.sin(t * 2.2));
    glowRing.scale.setScalar(1 + 0.05 * b);

    /* orbit + float */
    if (!diving) {
      rig.rotation.y = Math.sin(t * 0.55) * 0.2 + Math.sin(t * 0.21) * 0.08;
      rig.rotation.x = Math.sin(t * 0.43) * 0.045;
      rig.rotation.z = Math.sin(t * 0.3) * 0.025;
      rig.position.y = Math.sin(t * 0.8) * 0.05 * ck;
    }
    dust.rotation.z = t * 0.07;
    dust.rotation.y = Math.sin(t * 0.2) * 0.25;

    /* live ECG scroll */
    if (ecg && ecgMat.opacity > 0.01) {
      var arr = ecg.geometry.attributes.position.array, N = arr.length / 3;
      var shift = (t * 0.55) % 1;
      for (var i = 0; i < N; i++) {
        var src = (i + Math.floor(shift * 8)) % N;
        arr[i * 3] = ecgBase[src * 3];
        arr[i * 3 + 1] = ecgBase[src * 3 + 1] * (0.7 + 0.5 * b);
      }
      ecg.geometry.attributes.position.needsUpdate = true;
    }

    /* dive-in + particle burst */
    if (diving) {
      diveT += dt;
      var dk = clamp01(diveT / 0.42), de = dk * dk;
      camera.position.z = 9.6 - de * 6.4;
      camera.position.y = 0.22 - de * 0.1;
      camera.lookAt(0, 0.05, 0.2);
      rig.rotation.y += dt * (0.5 + de * 3.2);
      rig.scale.setScalar(0.86 * (1 - de * 0.28));
      if (burstPts && burstPts.visible) {
        var bp = burstPts.geometry.attributes.position.array;
        var fade = clamp01(1 - diveT / 0.65);
        for (var k = 0; k < burstVel.length; k++) {
          var v = burstVel[k];
          bp[k * 3] += v[0] * dt; bp[k * 3 + 1] += v[1] * dt; bp[k * 3 + 2] += v[2] * dt;
          v[0] *= 0.965; v[1] *= 0.965; v[2] *= 0.965;
        }
        burstPts.geometry.attributes.position.needsUpdate = true;
        burstPts.material.opacity = fade;
      }
    }

    renderer.render(scene, camera);
    if (diving && diveT > 0.86) { running = false; }
  }
})();
