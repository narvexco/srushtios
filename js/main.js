/* Click Srushti — page bootstrap (runs last).
   Applies the saved language, draws the live 7-day OPD strip from /api/slots, sets capability hooks. */
(function () {
  'use strict';
  var doc = document, CS = window.CS = window.CS || {};

  /* 1. Apply language (dispatches cs:lang → content, labels, chat chips re-render) */
  if (CS.i18n) CS.i18n.apply();
  if (CS.theme) CS.theme.reflect();

  /* 2. WebGL capability class (the 3D layers use CS.gl.can3d, this is a CSS/debug hook) */
  try {
    var ok = CS.gl ? CS.gl.webgl() : false;
    doc.documentElement.classList.add(ok ? 'has-webgl' : 'no-webgl');
  } catch (e) { doc.documentElement.classList.add('no-webgl'); }

  /* 3. Live 7-day OPD availability strip in the booking section */
  var calTitle = doc.getElementById('calTitle');
  var calGrid = doc.getElementById('calGrid');
  var calMode = doc.getElementById('calMode');
  var calNote = doc.getElementById('calNote');
  var days = [];            /* [{date, data|null}] */
  var mode = 'idle';        /* idle | loading | ready | offline */
  var reqSeq = 0;

  function t(k, v) { return CS.i18n ? CS.i18n.t(k, v) : k; }
  function esc(s) { return CS.content ? CS.content.esc(s) : String(s == null ? '' : s); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function locale() { var l = CS.i18n && CS.i18n.getLang ? CS.i18n.getLang() : 'en'; return l === 'hi' ? 'hi-IN' : l === 'mr' ? 'mr-IN' : 'en-IN'; }

  function setHead() {
    if (calTitle) calTitle.textContent = t('booking.nextDays');
    if (calMode) calMode.textContent = mode === 'offline' ? t('f.fallbackChip') : t('booking.panelChip');
    if (calNote) calNote.textContent = mode === 'offline' ? t('booking.offline') : t('booking.panelNote');
  }

  function skeletons() {
    if (!calGrid) return;
    var now = new Date(), html = '';
    for (var i = 0; i < 7; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      var wd = '', dn = d.getDate();
      try { wd = new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(d); } catch (e) { wd = ''; }
      html += '<div class="cal-cell" role="listitem"><div class="cal-day is-off' + (i === 0 ? ' is-today' : '') + '" aria-disabled="true">' +
        '<span class="cd-wd">' + esc(wd) + '</span><span class="cd-d">' + dn + '</span><span class="cd-n">…</span></div></div>';
    }
    calGrid.innerHTML = html;
  }

  function renderStrip() {
    if (!calGrid) return;
    setHead();
    if (mode === 'idle') { skeletons(); return; }
    if (!days.length) { skeletons(); return; }
    var today = iso(new Date());
    var html = days.map(function (d) {
      var p = d.date.split('-');
      var dt = new Date(+p[0], +p[1] - 1, +p[2]);
      var wd = '';
      try { wd = new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(dt); } catch (e) { wd = ''; }
      var isToday = d.date === today;
      var cls = 'cal-day', note = '—';
      if (mode === 'offline' || !d.data) {
        cls += ' is-off';
      } else if (d.data.closed && d.data.closedReason === 'not_configured') {
        cls += ' is-off'; note = t('booking.checkClinic');
      } else if (d.data.closed) {
        cls += ' is-closed'; note = t('booking.closed');
      } else if (!d.data.freeCount) {
        cls += ' is-full'; note = t('booking.full');
      } else {
        note = t('booking.free', { n: d.data.freeCount });
      }
      if (isToday) cls += ' is-today';
      var label = (wd ? wd + ' ' : '') + dt.getDate() + ' · ' + note;
      return '<div class="cal-cell" role="listitem"><div class="' + cls + '" role="group" aria-label="' + esc(label) + '">' +
        '<span class="cd-wd">' + esc(wd) + '</span><span class="cd-d">' + dt.getDate() + '</span><span class="cd-n">' + esc(note) + '</span></div></div>';
    }).join('');
    calGrid.innerHTML = html;
  }

  function refresh() {
    var seq = ++reqSeq;
    if (!window.CS.api || CS.api.file) {
      /* opened from file:// — live slots are not reachable */
      mode = 'offline'; days = [];
      if (!calGrid) return Promise.resolve();
      var now0 = new Date(), list0 = [];
      for (var i0 = 0; i0 < 7; i0++) list0.push({ date: iso(new Date(now0.getFullYear(), now0.getMonth(), now0.getDate() + i0)), data: null });
      days = list0; renderStrip();
      return Promise.resolve();
    }
    if (!calGrid) return Promise.resolve();
    if (!days.length) { mode = 'loading'; skeletons(); }
    var now = new Date(), dates = [];
    for (var i = 0; i < 7; i++) dates.push(iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));
    return Promise.all(dates.map(function (dt) {
      return CS.api.get('/api/slots?date=' + encodeURIComponent(dt)).then(function (res) {
        if (res && res.ok && res.data && res.data.ok) return { date: dt, data: res.data };
        return { date: dt, data: null, failed: res && res.status === 0 };
      });
    })).then(function (list) {
      if (seq !== reqSeq) return;
      var offline = list.every(function (x) { return !x.data; });
      mode = offline ? 'offline' : 'ready';
      days = list.map(function (x) { return { date: x.date, data: x.data }; });
      renderStrip();
    });
  }

  if (calGrid) {
    skeletons();
    refresh();
    doc.addEventListener('cs:lang', renderStrip);
  }
  CS.calendar = { refresh: refresh, days: function () { return days; }, mode: function () { return mode; } };

  /* 4. Booking: make sure the header CTA etc. reflect translations after the language switches */
  doc.addEventListener('cs:lang', function () { if (CS.theme) CS.theme.reflect(); });
})();
