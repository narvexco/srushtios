/* Click Srushti — photo-led PRP scroll sequence. Photos receive shallow perspective motion;
   the sequence does not imply the supplied still images are a volumetric or 360° recording. */
(function () {
  'use strict';
  var doc = document, win = window;
  var section = doc.getElementById('prp');
  var rail = doc.getElementById('prpSteps');
  var stage = doc.getElementById('prpPhotoStage');
  var pin = doc.getElementById('prpPin');
  if (!section || !rail || !stage || !pin) return;
  var current = 1, pending = false, inside = false;
  var cards = function () { return Array.prototype.slice.call(rail.querySelectorAll('.prp-step')); };
  var layers = Array.prototype.slice.call(stage.querySelectorAll('[data-stage-image]'));
  function lazyMedia() { return window.CS && window.CS.lazyMedia; }
  var layerImgs = [];
  layers.forEach(function (layer) { layerImgs = layerImgs.concat(Array.prototype.slice.call(layer.querySelectorAll('img'))); });
  if (lazyMedia()) {
    lazyMedia().defer(layerImgs, function (img) {
      var layer = img.closest('[data-stage-image]');
      return !!layer && Number(layer.getAttribute('data-stage-image')) === 1;
    });
    lazyMedia().onNear(section, function () {
      if (layers[current - 1]) lazyMedia().ensure(layers[current - 1]);
      if (layers[current]) lazyMedia().ensure(layers[current]);
    });
  }
  function translate(key, vars) {
    return window.CS && CS.i18n ? CS.i18n.t(key, vars) : 'Part ' + vars.n + ' of 3';
  }
  function reflect(n) {
    current = n;
    var lm = lazyMedia();
    if (lm) {
      if (layers[n - 1]) lm.ensure(layers[n - 1]);
      if (layers[n]) lm.ensure(layers[n]);
      if (layers[n - 2]) lm.ensure(layers[n - 2]);
    }
    cards().forEach(function (card, index) {
      var active = index + 1 === n;
      card.classList.toggle('is-active', active);
      if (active) card.setAttribute('aria-current', 'step');
      else card.removeAttribute('aria-current');
      var button = card.querySelector('.prp-jump');
      if (button) button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    layers.forEach(function (layer) { layer.classList.toggle('is-active', Number(layer.getAttribute('data-stage-image')) === n); });
    stage.setAttribute('data-active-stage', String(n));
    var label = doc.getElementById('prpStepLabel');
    var caption = doc.getElementById('prpCaption');
    var item = cards()[n - 1];
    if (label) label.textContent = translate('prp.stepLabel', { n: n, total: cards().length });
    if (caption && item) {
      var p = item.querySelector('p');
      caption.textContent = p ? p.textContent : '';
    }
  }
  function update() {
    pending = false;
    if (!inside) return;
    var list = cards();
    if (!list.length) return;
    var line = win.innerHeight * (win.innerWidth >= 960 ? .49 : .48);
    var best = current, distance = Infinity;
    list.forEach(function (card, index) {
      var rect = card.getBoundingClientRect();
      var d = Math.abs((rect.top + rect.bottom) / 2 - line);
      if (d < distance) { distance = d; best = index + 1; }
    });
    if (section.getBoundingClientRect().top > win.innerHeight * .3) best = 1;
    if (best !== current) reflect(best);
  }
  function schedule() {
    if (!pending) { pending = true; win.requestAnimationFrame(update); }
  }
  function gotoCard(card) {
    var rect = card.getBoundingClientRect();
    var top = rect.top + (win.scrollY || 0) - win.innerHeight * (win.innerWidth >= 960 ? .18 : .12);
    if (window.CS && CS.fx && CS.fx.lenis) CS.fx.lenis.scrollTo(top, { duration: 1.35 });
    else win.scrollTo({ top: top, behavior: window.CS && CS.fx && CS.fx.reduced ? 'auto' : 'smooth' });
  }
  rail.addEventListener('click', function (event) {
    var card = event.target.closest && event.target.closest('.prp-step');
    if (card) gotoCard(card);
  });
  rail.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var card = event.target.closest && event.target.closest('.prp-step');
    if (card && event.target === card) { event.preventDefault(); gotoCard(card); }
  });
  win.addEventListener('scroll', schedule, { passive: true });
  win.addEventListener('resize', schedule);
  if ('IntersectionObserver' in win) {
    new IntersectionObserver(function (entries) { inside = !!entries[0].isIntersecting; if (inside) schedule(); }).observe(section);
  } else inside = true;
  pin.addEventListener('pointermove', function (event) {
    if (event.pointerType === 'touch') return;
    var rect = pin.getBoundingClientRect();
    var x = ((event.clientX - rect.left) / rect.width - .5) * 7;
    var y = ((event.clientY - rect.top) / rect.height - .5) * 8;
    stage.style.setProperty('--photo-px', (-y).toFixed(2) + 'deg');
    stage.style.setProperty('--photo-py', x.toFixed(2) + 'deg');
    stage.style.setProperty('--photo-drift-x', (x * 1.7).toFixed(1) + 'px');
    stage.style.setProperty('--photo-drift-y', (y * 1.7).toFixed(1) + 'px');
  }, { passive: true });
  pin.addEventListener('pointerleave', function () {
    stage.style.setProperty('--photo-px', '0deg');
    stage.style.setProperty('--photo-py', '0deg');
    stage.style.setProperty('--photo-drift-x', '0px');
    stage.style.setProperty('--photo-drift-y', '0px');
  });
  reflect(1);
})();
