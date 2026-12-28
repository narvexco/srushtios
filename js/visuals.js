/* Scroll reveals and modest photo parallax for the editorial image cards. */
(function () {
  'use strict';
  var doc = document, win = window, CS = win.CS || {};
  var reduce = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = win.matchMedia && win.matchMedia('(pointer: coarse)').matches;
  if (reduce || !CS.gl || !CS.gl.gsap) return;

  var triggers = [];
  function clearTriggers() {
    triggers.forEach(function (trigger) { if (trigger && trigger.kill) trigger.kill(); });
    triggers = [];
  }
  function addReveal(gsap, ScrollTrigger, node, index) {
    var tween = gsap.fromTo(node,
      { autoAlpha: 0, y: coarse ? 16 : 27, rotateX: coarse ? 0 : (index % 2 ? 4 : -4), scale: .975 },
      { autoAlpha: 1, y: 0, rotateX: 0, scale: 1, duration: coarse ? .58 : .82, ease: 'power3.out',
        scrollTrigger: { trigger: node, start: 'top 89%', once: true }
      });
    if (tween && tween.scrollTrigger) triggers.push(tween.scrollTrigger);
  }
  function init() {
    CS.gl.gsap().then(function (libs) {
      if (!libs || !libs.gsap || !libs.ScrollTrigger || reduce) return;
      var gsap = libs.gsap, ScrollTrigger = libs.ScrollTrigger;
      clearTriggers();
      var cards = doc.querySelectorAll('.svc-media, .clinic-gallery-wrap .gal-tile');
      Array.prototype.forEach.call(cards, function (node, index) { addReveal(gsap, ScrollTrigger, node, index); });
      var science = doc.querySelector('#hair-science .hs-banner');
      var image = doc.querySelector('#hair-science .hs-bg-img');
      if (science && image) {
        var parallax = gsap.to(image, {
          yPercent: coarse ? 3 : 8,
          ease: 'none',
          scrollTrigger: { trigger: science, start: 'top bottom', end: 'bottom top', scrub: coarse ? .5 : .8 }
        });
        if (parallax && parallax.scrollTrigger) triggers.push(parallax.scrollTrigger);
      }
      if (!coarse) {
        Array.prototype.forEach.call(doc.querySelectorAll('.svc-media'), function (frame) {
          var imageNode = frame.querySelector('img');
          if (!imageNode) return;
          frame.addEventListener('pointermove', function (event) {
            if (event.pointerType === 'touch') return;
            var rect = frame.getBoundingClientRect();
            var dx = ((event.clientX - rect.left) / rect.width - .5) * 7;
            var dy = ((event.clientY - rect.top) / rect.height - .5) * 7;
            frame.style.setProperty('--pan-x', dx.toFixed(1) + 'px');
            frame.style.setProperty('--pan-y', dy.toFixed(1) + 'px');
          }, { passive: true });
          frame.addEventListener('pointerleave', function () {
            frame.style.removeProperty('--pan-x');
            frame.style.removeProperty('--pan-y');
          });
        });
      }
      ScrollTrigger.refresh();
    }).catch(function () { /* The CSS card treatment remains as the no-CDN fallback. */ });
  }
  init();
  win.addEventListener('cs:rendered', init);
  doc.addEventListener('cs:rendered', init);
})();
