/* Click Srushti — day / evening theme */
(function () {
  'use strict';
  var root = document.documentElement;
  var KEY = 'cs-theme';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function read() {
    try { var v = localStorage.getItem(KEY); if (v === 'day' || v === 'evening') return v; } catch (e) {}
    return mq && mq.matches ? 'evening' : 'day';
  }

  function reflect() {
    var evening = root.getAttribute('data-theme') === 'evening';
    var labelKey = evening ? 'theme.toDay' : 'theme.toEvening';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', evening ? '#0b1f31' : '#f7f2e9');
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', evening ? 'true' : 'false');
      btns[i].setAttribute('aria-label', window.CS && window.CS.i18n ? window.CS.i18n.t(labelKey) : labelKey);
    }
  }

  function setTheme(next) {
    root.setAttribute('data-theme', next === 'evening' ? 'evening' : 'day');
    try { localStorage.setItem(KEY, next); } catch (e) {}
    reflect();
  }

  root.setAttribute('data-theme', read());

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-theme-toggle]')) {
      setTheme(root.getAttribute('data-theme') === 'evening' ? 'day' : 'evening');
    }
  });
  document.addEventListener('cs:lang', reflect);

  window.CS = window.CS || {};
  window.CS.theme = { set: setTheme, get: function () { return root.getAttribute('data-theme'); }, reflect: reflect };
  if (document.readyState !== 'loading') reflect();
  else document.addEventListener('DOMContentLoaded', reflect);
})();
