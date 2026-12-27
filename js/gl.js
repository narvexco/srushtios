/* Click Srushti — graphics helpers.
   Loads pinned CDN libraries lazily (three via dynamic import, GSAP + Lenis via script tags),
   caches the promises, and exposes capability / tier checks used by the 3D layers. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var root = document.documentElement;
  var V = (window.CS_CONFIG && window.CS_CONFIG.versions) || {};
  var CDN = 'https://cdn.jsdelivr.net/npm/';

  function timeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = window.setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
      promise.then(function (v) { if (!done) { done = true; window.clearTimeout(timer); resolve(v); } },
        function (e) { if (!done) { done = true; window.clearTimeout(timer); reject(e); } });
    });
  }

  var cache = {};
  function loadScript(url, globalName, ms) {
    if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
    if (cache[url]) return cache[url];
    cache[url] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = function () {
        if (!globalName || window[globalName]) resolve(window[globalName]);
        else reject(new Error('missing global ' + globalName));
      };
      s.onerror = function () { reject(new Error('failed ' + url)); };
      document.head.appendChild(s);
    });
    return timeout(cache[url], ms || 6500);
  }

  var threePromise = null;
  function three() {
    if (threePromise) return threePromise;
    threePromise = new Promise(function (resolve, reject) {
      try {
        import(/* webpackIgnore: true */ CDN + 'three@' + (V.three || '0.170.0') + '/build/three.module.min.js')
          .then(function (mod) { resolve(mod); }, reject);
      } catch (e) { reject(e); }
    });
    threePromise.catch(function () { threePromise = null; });
    return timeout(threePromise, 6500);
  }

  var gsapPromise = null;
  function gsap() {
    if (window.gsap && window.ScrollTrigger) return Promise.resolve({ gsap: window.gsap, ScrollTrigger: window.ScrollTrigger });
    if (gsapPromise) return gsapPromise;
    gsapPromise = loadScript(CDN + 'gsap@' + (V.gsap || '3.13.0') + '/dist/gsap.min.js', 'gsap')
      .then(function () { return loadScript(CDN + 'gsap@' + (V.gsap || '3.13.0') + '/dist/ScrollTrigger.min.js', 'ScrollTrigger'); })
      .then(function (ST) {
        if (window.gsap && ST && window.gsap.registerPlugin) { try { window.gsap.registerPlugin(ST); } catch (e) {} }
        return { gsap: window.gsap, ScrollTrigger: ST };
      });
    gsapPromise.catch(function () { gsapPromise = null; });
    return gsapPromise;
  }

  var lenisPromise = null;
  function lenis() {
    if (window.Lenis) return Promise.resolve(window.Lenis);
    if (lenisPromise) return lenisPromise;
    lenisPromise = loadScript(CDN + 'lenis@' + (V.lenis || '1.3.4') + '/dist/lenis.min.js', 'Lenis');
    lenisPromise.catch(function () { lenisPromise = null; });
    return lenisPromise;
  }

  /* WebGL capability probe (cached) */
  var glOk = null;
  function webgl() {
    if (glOk !== null) return glOk;
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      glOk = !!g;
      if (g && g.getExtension) { var lose = g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
    } catch (e) { glOk = false; }
    return glOk;
  }

  function tier() { return root.getAttribute('data-fx') || 'high'; }
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function coarse() { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); }
  function dpr(max) {
    var d = window.devicePixelRatio || 1;
    var cap = max || 2;
    /* Keep the same 3D layers on phones while reducing fill-rate on compact devices. */
    if (coarse()) cap = Math.min(cap, tier() === 'light' ? 1 : 1.25);
    return Math.min(cap, Math.max(1, d));
  }
  /* can this device run a WebGL layer of the given weight? */
  function can3d(weight) {
    if (!webgl() || reduced()) return false;
    var t = tier();
    /* Small touch devices get the real interactive scene at the capped mobile DPR. */
    if (t === 'light') return coarse() || weight === 'light';
    return true;
  }

  CS.gl = {
    three: three, gsap: gsap, lenis: lenis, webgl: webgl, tier: tier, reduced: reduced,
    coarse: coarse, dpr: dpr, can3d: can3d, timeout: timeout, loadScript: loadScript
  };
})();
