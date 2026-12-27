/* Click Srushti — consultation request dialog.
   Visitors share general availability; the clinic checks its diary and chooses an open appointment slot. */
(function () {
  'use strict';
  var cfg = window.CS_CONFIG || {}, doc = document, root = doc.documentElement;
  var dialog = doc.getElementById('bookingDialog');
  if (!dialog) return;
  var form = doc.getElementById('bkForm');
  var pass = doc.getElementById('bkPass');
  var stepEls = dialog.querySelectorAll('.bk-step');
  var progEls = dialog.querySelectorAll('.bk-progress span');
  var stepOf = doc.getElementById('bkStepOf');
  var backBtn = doc.getElementById('bkBack');
  var nextBtn = doc.getElementById('bkNext');
  var submitBtn = doc.getElementById('bkSubmit');
  var closeBtn = doc.getElementById('bkClose');
  var availabilityInput = form.querySelector('[name="availability"]');
  var MAX = 4, step = 1, lastFocus = null, lastMsg = '';
  var lastPass = null;          /* { kind:'online'|'offline', data } for re-render on language change */
  var submitting = false;

  function t(k, v) { return window.CS.i18n.t(k, v); }
  function esc(s) { return window.CS.content ? window.CS.content.esc(s) : String(s == null ? '' : s); }
  function play(n) { if (window.CS.fx && window.CS.fx.play) window.CS.fx.play(n); }
  function errEl(n) { return doc.getElementById('bkErr' + n); }
  function lang() { return window.CS.i18n && window.CS.i18n.getLang ? window.CS.i18n.getLang() : 'en'; }

  function clearErrors() {
    for (var i = 1; i <= MAX; i++) { var e = errEl(i); if (e) { e.hidden = true; e.textContent = ''; } }
  }
  function showError(n, key) {
    var e = errEl(n); if (!e) return;
    e.textContent = t(key); e.hidden = false;
  }
  function showText(n, text) {
    var e = errEl(n); if (!e) return;
    e.textContent = text; e.hidden = false;
  }

  function val(name) {
    var el = form.querySelector('[name="' + name + '"]:checked');
    return el ? el.value : '';
  }
  function textVal(name) {
    var el = form.querySelector('[name="' + name + '"]');
    return el ? el.value.trim() : '';
  }
  function cleanPhone(raw) {
    var d = String(raw).replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    return d;
  }
  function validPhone(raw) { return /^[6-9]\d{9}$/.test(cleanPhone(raw)); }

  /* ---------------- validation ---------------- */
  function validate(n) {
    var e = errEl(n); if (e) { e.hidden = true; e.textContent = ''; }
    if (n === 1) {
      if (!val('concern')) { showError(1, 'f.errConcern'); return false; }
      return true;
    }
    if (n === 2) {
      if (textVal('availability').length < 8) { showError(2, 'f.errAvailability'); return false; }
      return true;
    }
    if (n === 3) {
      if (textVal('name').length < 2) { showError(3, 'f.errName'); return false; }
      if (!validPhone(textVal('phone'))) { showError(3, 'f.errPhone'); return false; }
      return true;
    }
    if (n === 4) {
      if (!form.querySelector('input[name="consent"]').checked) { showError(4, 'f.errConsent'); return false; }
      return true;
    }
    return true;
  }

  function concernLabel(v) { return v === 'hair' ? t('f.concernHair') : v === 'prp' ? t('f.concernPrp') : t('f.concernOther'); }

  function renderSummary() {
    var el = doc.getElementById('bkSummary'); if (!el) return;
    var rows = [
      [t('msg.name'), textVal('name')],
      [t('msg.phone'), cleanPhone(textVal('phone')) ? '+91 ' + cleanPhone(textVal('phone')) : ''],
      [t('msg.concern'), concernLabel(val('concern'))],
      [t('msg.availability'), textVal('availability')]
    ];
    el.innerHTML = rows.map(function (r) {
      return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('');
  }

  function render() {
    for (var i = 0; i < stepEls.length; i++) stepEls[i].hidden = (parseInt(stepEls[i].getAttribute('data-step'), 10) !== step);
    for (var j = 0; j < progEls.length; j++) {
      progEls[j].classList.toggle('is-on', j < step);
      progEls[j].classList.toggle('is-now', j === step - 1);
    }
    if (stepOf) stepOf.textContent = t('f.stepOf', { n: step });
    backBtn.hidden = step === 1;
    nextBtn.hidden = step === MAX;
    submitBtn.hidden = step !== MAX;
    submitBtn.disabled = submitting;
    if (step === MAX) renderSummary();
  }

  function focusStep() {
    var cur = dialog.querySelector('.bk-step[data-step="' + step + '"]');
    if (!cur) return;
    var target = cur.querySelector('input:checked:not([disabled])') ||
      cur.querySelector('input[type="radio"]:not([disabled]), input[type="text"], input[type="tel"], textarea') ||
      cur.querySelector('input:not([type="hidden"]):not([tabindex="-1"])');
    if (target) target.focus({ preventScroll: false });
  }

  function resetForm() {
    form.reset();
    clearErrors();
    step = 1; lastMsg = ''; lastPass = null; submitting = false;
    form.hidden = false; pass.hidden = true; pass.innerHTML = '';
    if (availabilityInput) availabilityInput.value = '';
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = t('f.prepare'); }
    render();
  }

  function open(preset, opener, opts) {
    lastFocus = opener || doc.activeElement;
    resetForm();
    var map = { 'hair-consultation': 'hair', 'prp-consultation': 'prp', 'hair': 'hair', 'prp': 'prp', 'other': 'other' };
    if (preset && map[preset]) {
      var r = form.querySelector('input[name="concern"][value="' + map[preset] + '"]');
      if (r) r.checked = true;
    }
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
    }
    root.classList.add('dialog-open');
    render();
    play('open');
    window.setTimeout(function () {
      if (!dialog.open) return;
      var target = form.querySelector('.bk-step:not([hidden]) input:checked') || form.querySelector('.bk-step:not([hidden]) input:not([type="hidden"]):not([tabindex="-1"]), .bk-step:not([hidden]) textarea');
      if (target) target.focus();
    }, 60);
  }

  function close() { if (dialog.open) { if (dialog.close) dialog.close(); else { dialog.removeAttribute('open'); onClosed(); } } }

  /* ---------------- messages ---------------- */
  function waDigits() {
    var n = String((cfg.clinic && cfg.clinic.whatsapp) || '').replace(/\D/g, '');
    return n.length >= 10 ? n : '';
  }

  function buildMessage(ref) {
    var lines = [
      t('msg.header'), ''
    ];
    if (ref) lines.push(t('pass.ref') + ': ' + ref);
    lines.push(
      t('msg.name') + ': ' + textVal('name'),
      t('msg.phone') + ': +91 ' + cleanPhone(textVal('phone')),
      t('msg.concern') + ': ' + concernLabel(val('concern')),
      t('msg.availability') + ': ' + textVal('availability'),
      t('msg.consent') + ': ' + t('msg.consentVal'), '',
      t('msg.foot')
    );
    return lines.join('\n');
  }

  function toast(text) {
    var el = doc.createElement('div');
    el.className = 'cs-toast'; el.setAttribute('role', 'status'); el.textContent = text;
    doc.body.appendChild(el);
    window.requestAnimationFrame(function () { el.classList.add('is-on'); });
    window.setTimeout(function () { el.classList.remove('is-on'); window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, 2100);
  }

  function copyText(text, btn, doneKey) {
    function done() {
      if (!btn) { toast(t(doneKey)); return; }
      var old = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', old);
      btn.textContent = t(doneKey);
      toast(t(doneKey));
      window.setTimeout(function () { if (btn) btn.textContent = old; }, 2200);
    }
    function fallback() {
      var ta = doc.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; doc.body.appendChild(ta); ta.select();
      try { doc.execCommand('copy'); done(); } catch (e) {}
      doc.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  /* ---------------- pass ---------------- */
  function renderPass() {
    if (!lastPass) return;
    var escF = esc;
    var kind = lastPass.kind, data = lastPass.data;
    var online = kind === 'online';
    var wa = waDigits();
    var name = textVal('name'), phone = cleanPhone(textVal('phone')), concern = concernLabel(val('concern'));
    var ref = online && data && data.ref ? data.ref : '';
    var availability = (online && data && data.appointment && data.appointment.availability) || textVal('availability');

    lastMsg = buildMessage(ref || '');
    var waUrl = (online && data && data.whatsapp && data.whatsapp.url) ? data.whatsapp.url : (wa ? 'https://wa.me/' + wa + '?text=' + encodeURIComponent(lastMsg) : '');

    var rows = [
      [t('msg.name'), name],
      [t('msg.phone'), '+91 ' + phone],
      [t('msg.concern'), concern],
      [t('msg.availability'), availability]
    ];

    pass.innerHTML =
      '<div class="pass-top">' +
        '<span class="pass-status"><span class="pulse" aria-hidden="true"></span>' + escF(t(online ? 'pass.status' : 'pass.statusOffline')) + '</span>' +
        '<span class="pass-brand">Srushti <em>Clinic</em></span>' +
      '</div>' +
      '<h3 class="pass-title" tabindex="-1" id="passTitle">' + escF(t(online ? 'pass.title' : 'pass.titleOffline')) + '</h3>' +
      (ref ? '<dl class="pass-refbox"><div><dt>' + escF(t('pass.ref')) + '</dt><dd id="passRefVal">' + escF(ref) + '</dd></div>' +
        '<button type="button" class="chip-btn" id="bkCopyRef">' + escF(t('pass.copyRef')) + '</button></dl>' : '') +
      '<div class="pass-cut" aria-hidden="true"></div>' +
      '<dl class="pass-rows">' + rows.map(function (r) {
        return '<div><dt>' + escF(r[0]) + '</dt><dd>' + escF(r[1]) + '</dd></div>';
      }).join('') + '</dl>' +
      '<p class="pass-notified' + (online ? '' : ' is-offline') + '"><span class="pulse" aria-hidden="true"></span><span>' + escF(t(online ? 'pass.notified' : 'pass.notifiedOffline')) + '</span></p>' +
      '<div class="pass-msg-wrap"><p class="pass-msg-label">' + escF(t('cta.copy')) + '</p>' +
      '<pre class="pass-msg" id="bkMsg" tabindex="0" aria-label="' + escF(t('cta.copy')) + '">' + escF(lastMsg) + '</pre></div>' +
      '<p class="pass-note">' + escF(t('pass.note')) + '</p>' +
      '<div class="pass-actions">' +
        (waUrl ? '<a class="btn btn-primary" id="bkWa" href="' + escF(waUrl) + '" target="_blank" rel="noopener noreferrer">' + escF(t('cta.whatsapp')) + ' <span aria-hidden="true">↗</span></a>' : '') +
        '<button type="button" class="btn btn-ghost" id="bkCopy">' + escF(t('cta.copy')) + '</button>' +
        '<button type="button" class="btn btn-quiet" id="bkAgain">' + escF(t('pass.again')) + '</button>' +
      '</div>';

    var copyBtn = doc.getElementById('bkCopy');
    if (copyBtn) copyBtn.addEventListener('click', function () { copyText(lastMsg, null, 'cta.copied'); });
    var copyRef = doc.getElementById('bkCopyRef');
    if (copyRef && ref) copyRef.addEventListener('click', function () { copyText(ref, copyRef, 'cta.copied'); });
    var again = doc.getElementById('bkAgain');
    if (again) again.addEventListener('click', function () { resetForm(); focusStep(); if (window.CS.fx && window.CS.fx.refresh) window.CS.fx.refresh(); });
  }

  function showPass(kind, data) {
    lastPass = { kind: kind, data: data || null };
    renderPass();
    form.hidden = true;
    pass.hidden = false;
    var title = doc.getElementById('passTitle'); if (title) title.focus();
    play('done');
    /* keep the dialog scrolled to the top of the pass */
    var shell = dialog.querySelector('.bk-shell'); if (shell) shell.scrollTop = 0;
  }

  /* ---------------- submit ---------------- */
  function onSubmit() {
    if (submitting) return;
    if (textVal('company')) { close(); return; } /* honeypot: drop bots silently */
    for (var s = 1; s <= MAX; s++) {
      if (!validate(s)) {
        step = s; render(); showError(s, s === 1 ? 'f.errConcern' : s === 2 ? 'f.errAvailability' : s === 3 ? (textVal('name').length < 2 ? 'f.errName' : 'f.errPhone') : 'f.errConsent');
        focusStep(); return;
      }
    }
    var payload = {
      name: textVal('name'), phone: cleanPhone(textVal('phone')), concern: val('concern') || 'other',
      availability: textVal('availability'), consent: true, lang: lang(), company: textVal('company')
    };
    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = t('f.sending');
    window.CS.api.post('/api/appointments', payload).then(function (res) {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = t('f.prepare');
      if (res && res.status === 0) { showPass('offline', null); return; }
      var d = res && res.data;
      if (res && res.ok && d && d.ok) { showPass('online', d); return; }
      if (res && res.status === 409) {
        step = 2; clearErrors(); render();
        showError(2, 'f.errGeneric');
        focusStep();
        return;
      }
      if (res && res.status === 429) { showError(4, 'f.errRate'); return; }
      if (res && res.status === 422 && d && d.code) {
        if (d.code === 'availability') {
          step = 2; clearErrors(); render();
          showError(2, 'f.errAvailability');
          focusStep(); return;
        }
        showText(4, d.message || t('f.errGeneric')); return;
      }
      /* explicit validation / server error with a message */
      if (res && d && d.message && res.status === 400) { showText(4, t('f.errGeneric')); return; }
      showPass('offline', null); /* unknown failure → let the visitor reach the clinic on WhatsApp */
    });
  }

  /* ---- events ---- */
  doc.addEventListener('click', function (e) {
    var opener = e.target.closest && e.target.closest('[data-book]');
    if (opener) { e.preventDefault(); open(opener.getAttribute('data-concern'), opener); return; }
    if (e.target.closest && e.target.closest('[data-book-close]')) close();
  });

  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', function (e) { if (e.target === dialog) close(); });
  dialog.addEventListener('close', function () { onClosed(); });
  function onClosed() {
    root.classList.remove('dialog-open');
    play('tick');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }

  if (availabilityInput) {
    availabilityInput.addEventListener('input', function () {
      var er = errEl(2); if (er) { er.hidden = true; er.textContent = ''; }
    });
  }

  backBtn.addEventListener('click', function () { if (step > 1) { step--; clearErrors(); render(); focusStep(); } });
  nextBtn.addEventListener('click', function () {
    if (!validate(step)) { focusStep(); return; }
    if (step < MAX) { step++; clearErrors(); render(); focusStep(); }
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); onSubmit(); });
  form.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && step < MAX && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') {
      e.preventDefault(); nextBtn.click();
    }
  });

  /* explicit focus loop so Tab never slips out to the page behind (native <dialog> alone can drop focus to <body>) */
  dialog.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var sel = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var list = Array.prototype.slice.call(dialog.querySelectorAll(sel)).filter(function (el) {
      return !el.hidden && el.getClientRects().length > 0 && window.getComputedStyle(el).visibility !== 'hidden';
    });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1], active = doc.activeElement;
    if (!dialog.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
    if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  });

  doc.addEventListener('cs:lang', function () {
    if (submitBtn && !submitting) submitBtn.textContent = t('f.prepare');
    render();
    if (!pass.hidden && lastPass) renderPass();
  });

  window.CS = window.CS || {};
  window.CS.booking = {
    open: open, close: close,
    isOpen: function () { return !!dialog.open; },
    refreshSlots: function () { return Promise.resolve(); }
  };
  render();
})();
