/* Srushti Clinic — lazy scroll media
   Defers hidden scroll-animated images until their stage is needed, preloads the
   active/next stage near the viewport, pauses offscreen CSS animations, and adds
   a light scroll reveal to lazy below-the-fold images. Reduced-motion and no-JS
   visitors keep normal native lazy loading with no extra animation. */
(function () {
  'use strict';

  var doc = document, win = window;
  var root = doc.documentElement;
  var reduce = false;
  try { reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  function toArray(list) { return Array.prototype.slice.call(list || []); }

  function stash(img) {
    if (!img || img.tagName !== 'IMG') return;
    if (img.hasAttribute('src') && !img.hasAttribute('data-lazy-src')) {
      img.setAttribute('data-lazy-src', img.getAttribute('src'));
      img.removeAttribute('src');
    }
  }

  function ensureNode(node) {
    if (!node) return;
    if (node.tagName === 'IMG') {
      if (node.hasAttribute('src')) {
        // A CMS override or a previous stage already restored the image.
        node.removeAttribute('data-lazy-src');
        return;
      }
      var src = node.getAttribute('data-lazy-src');
      if (src) {
        node.setAttribute('src', src);
        node.removeAttribute('data-lazy-src');
      }
      return;
    }
    var imgs = node.querySelectorAll ? node.querySelectorAll('img') : [];
    for (var i = 0; i < imgs.length; i++) ensureNode(imgs[i]);
  }

  var watches = [];

  function findWatch(el) {
    for (var i = 0; i < watches.length; i++) if (watches[i].el === el) return watches[i];
    return null;
  }

  function getWatch(el) {
    var w = findWatch(el);
    if (w) return w;
    w = { el: el, near: false, cbs: [], seen: false };
    watches.push(w);
    if ('IntersectionObserver' in win) {
      w.el.classList.add('is-media-paused');
      w.io = new IntersectionObserver(function (entries) {
        var entry = entries[0];
        if (!entry) return;
        w.near = !!entry.isIntersecting;
        w.el.classList.toggle('is-media-paused', !w.near);
        if (w.near) {
          w.seen = true;
          for (var c = 0; c < w.cbs.length; c++) { try { w.cbs[c](); } catch (e) {} }
        }
      }, { rootMargin: '220px 0px', threshold: 0.01 });
      w.io.observe(w.el);
    } else {
      w.near = true;
      w.seen = true;
    }
    return w;
  }

  function onNear(el, cb) {
    if (!el || typeof cb !== 'function') return;
    var w = getWatch(el);
    w.cbs.push(cb);
    if (w.near) { try { cb(); } catch (e) {} }
  }

  var revealIO = null;

  function showReveal(img) {
    if (!img || img.classList.contains('is-in')) return;
    var done = function () { img.classList.add('is-in'); };
    if (img.complete && img.naturalWidth) done();
    else {
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      win.setTimeout(done, 1400);
    }
  }

  function setupReveal() {
    if (reduce || !('IntersectionObserver' in win)) return;
    if (!revealIO) {
      revealIO = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (!entries[i].isIntersecting) continue;
          revealIO.unobserve(entries[i].target);
          showReveal(entries[i].target);
        }
      }, { rootMargin: '180px 0px', threshold: 0.01 });
    }
    var vh = win.innerHeight || root.clientHeight;
    var imgs = doc.querySelectorAll('main img[loading="lazy"]');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.classList.contains('cs-lazy-reveal') || img.closest('.film-shots, .six-mosaic, .prp-photo-stage, .holo-stage')) continue;
      var r = img.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (r.top < vh * 0.92) continue;
      img.classList.add('cs-lazy-reveal');
      revealIO.observe(img);
    }
  }

  function init() {
    setupReveal();
    doc.addEventListener('cs:rendered', setupReveal);
    doc.addEventListener('cs:content', setupReveal);
    win.addEventListener('load', setupReveal);
  }

  win.CS = win.CS || {};
  win.CS.lazyMedia = {
    defer: function (list, keep) {
      var imgs = toArray(list);
      for (var i = 0; i < imgs.length; i++) {
        var img = imgs[i];
        if (img && img.tagName !== 'IMG') img = img.querySelector('img');
        if (!img) continue;
        if (keep && keep(img, i)) ensureNode(img);
        else stash(img);
      }
    },
    ensure: ensureNode,
    ensureWhere: function (list, attr, value) {
      var want = String(value);
      var imgs = toArray(list);
      for (var i = 0; i < imgs.length; i++) {
        var img = imgs[i];
        if (img && img.tagName !== 'IMG') img = img.querySelector('img');
        if (img && String(img.getAttribute(attr)) === want) ensureNode(img);
      }
    },
    onNear: onNear,
    refresh: setupReveal
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
