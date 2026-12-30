/* Click Srushti — Srushti Assistant chat (Phase 4: live slots + booking flow via POST /api/chat).
   Approved topics only; medical / price questions are refused and forwarded to the clinic by the server.
   Offline (file:// or server down) it answers timings/location locally and offers WhatsApp / call. */
(function () {
  'use strict';
  var cfg = window.CS_CONFIG || {}, doc = document;
  var panel = doc.getElementById('chatPanel'), fab = doc.getElementById('chatFab');
  var log = doc.getElementById('chatLog'), chips = doc.getElementById('chatChips');
  var form = doc.getElementById('chatForm'), input = doc.getElementById('chatInput'), closeBtn = doc.getElementById('chatClose');
  var voiceBtn = doc.getElementById('chatVoice');
  if (!panel || !fab) return;

  var started = false, busy = false, greetedEl = null, badge = null, badgeTimer = 0;
  var voiceRecognition = null, listening = false;
  var SESSION_KEY = 'cs-chat-session';
  var sessionId = loadSessionId();
  var staffCursor = 0, checkingStaff = false;
  window.setInterval(function () {
    var cfg = window.CS_SUPABASE_CONFIG || {}, local = {};
    try { local = JSON.parse(localStorage.getItem('cs-supabase-config') || '{}'); } catch (_) {}
    var url = cfg.url || local.url, key = cfg.anonKey || local.anonKey;
    if (!started || document.hidden || checkingStaff || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url || '') || !key || !/^cs-[a-f0-9]{32}$/.test(sessionId)) return;
    checkingStaff = true;
    fetch(url + '/rest/v1/rpc/read_clinic_replies', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_session: sessionId, p_after: staffCursor }) })
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
        if (!started) return;
        (rows || []).forEach(function (m) { bubble('bot', m.body); staffCursor = Math.max(staffCursor, Number(m.id)); });
      }).catch(function () {}).finally(function () { checkingStaff = false; });
  }, 15000);

  function t(k, v) { return window.CS.i18n.t(k, v); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function play(n) { if (window.CS.fx && window.CS.fx.play) window.CS.fx.play(n); }
  function lang() { return window.CS.i18n && window.CS.i18n.getLang ? window.CS.i18n.getLang() : 'en'; }
  function locale() { var l = lang(); return l === 'hi' ? 'hi-IN' : l === 'mr' ? 'mr-IN' : 'en-IN'; }
  function reflectVoice() {
    if (!voiceBtn) return;
    voiceBtn.disabled = busy;
    voiceBtn.classList.toggle('is-listening', listening);
    voiceBtn.setAttribute('aria-pressed', listening ? 'true' : 'false');
    voiceBtn.setAttribute('aria-label', t(listening ? 'chat.voiceStop' : 'chat.voiceStart'));
    voiceBtn.title = t(listening ? 'chat.voiceStop' : 'chat.voiceStart');
  }
  function speakText(text) {
    var Speech = window.SpeechSynthesisUtterance;
    if (!window.speechSynthesis || !Speech || !String(text || '').trim()) return;
    window.speechSynthesis.cancel();
    var utterance = new Speech(String(text).replace(/\s+/g, ' ').trim());
    utterance.lang = locale();
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  }
  function prettyDate(str) {
    if (!str) return '';
    var p = String(str).split('-');
    try {
      return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(+p[0], +p[1] - 1, +p[2]));
    } catch (e) { return str; }
  }
  function waDigits() { var n = String((cfg.clinic && cfg.clinic.whatsapp) || '').replace(/\D/g, ''); return n.length >= 10 ? n : ''; }
  function waBase() { var n = waDigits(); return n ? 'https://wa.me/' + n : ''; }
  function telHref() { return cfg.clinic && cfg.clinic.phone ? 'tel:' + String(cfg.clinic.phone).replace(/[^\d+]/g, '') : ''; }
  function newSessionId() {
    var s = 'cs-';
    try { var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a); for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2); }
    catch (e) { s += Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    return s;
  }
  function loadSessionId() {
    var id = '';
    try { id = sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) {}
    if (!/^cs-[a-f0-9]{32}$/.test(id)) { id = newSessionId(); try { sessionStorage.setItem(SESSION_KEY, id); } catch (e2) {} }
    return id;
  }

  /* ---------------- bubbles ---------------- */
  function scrollLog() { log.scrollTop = log.scrollHeight; }
  function bubble(role, text, actionsHtml) {
    var d = doc.createElement('div');
    d.className = 'chat-msg ' + (role === 'user' ? 'is-user' : 'is-bot');
    var p = doc.createElement('p');
    p.textContent = text;
    d.appendChild(p);
    if (actionsHtml) {
      var wrap = doc.createElement('div');
      wrap.innerHTML = actionsHtml;
      while (wrap.firstChild) d.appendChild(wrap.firstChild);
    }
    log.appendChild(d);
    scrollLog();
    return d;
  }
  function actionHtml(list) {
    if (!list || !list.length) return '';
    return list.map(function (a) {
      if (a.href) return '<a class="chip-btn" href="' + esc(a.href) + '"' + (a.ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(a.label) + (a.ext ? ' <span aria-hidden="true">↗</span>' : '') + '</a>';
      return '<button type="button" class="chip-btn" data-chat-act="' + esc(a.act) + '">' + esc(a.label) + '</button>';
    }).join('');
  }
  function waAction(url) {
    var href = url || waBase();
    return href ? { label: t('chat.actWhatsapp'), href: href, ext: true } : null;
  }
  function callAction() {
    var href = telHref();
    return href ? { label: t('chat.actCall'), href: href } : null;
  }
  function contactActions() {
    var list = [waAction(), callAction(), { label: t('chat.actBook'), act: 'book' }].filter(Boolean);
    return actionHtml(list);
  }

  /* map server action tokens → chips */
  function chipsFor(tokens, waUrl) {
    var out = [], seen = {};
    (tokens || []).forEach(function (tk) {
      if (seen[tk]) return; seen[tk] = true;
      if (tk === 'book') out.push({ label: t('chat.actBook'), act: 'book' });
      else if (tk === 'slots') out.push({ label: t('chat.actSlots'), act: 'slots' });
      else if (tk === 'timings') out.push({ label: t('chat.actTimings'), act: 'timings' });
      else if (tk === 'human') out.push({ label: t('chat.actHuman'), act: 'human' });
      else if (tk === 'whatsapp') { var w = waAction(waUrl); if (w) out.push(w); }
      else if (tk === 'call') { var c = callAction(); if (c) out.push(c); }
      else if (tk === 'contact') out.push({ label: t('chat.actContact'), act: 'contact' });
      else if (tk === 'location') out.push({ label: t('chat.actLocation'), act: 'location' });
      else if (tk === 'form') out.push({ label: t('chat.actForm'), act: 'book' });
    });
    return actionHtml(out);
  }

  function typingBubble() {
    var d = doc.createElement('div');
    d.className = 'chat-msg is-bot is-pending';
    d.setAttribute('data-typing', '1');
    d.innerHTML = '<span class="chat-typing" aria-hidden="true"><i></i><i></i><i></i></span><span class="sr-only">' + esc(t('chat.typing')) + '</span>';
    log.appendChild(d); scrollLog();
    return d;
  }

  /* ---------------- greeting + quick chips ---------------- */
  function renderQuickChips() {
    var list = [
      { act: 'book', label: t('chat.qBook') },
      { act: 'timings', label: t('chat.qTimings') },
      { act: 'location', label: t('chat.qLocation') },
      { act: 'human', label: t('chat.qHuman') }
    ];
    chips.innerHTML = list.map(function (c) {
      return '<button type="button" class="chip-btn" data-chat-act="' + c.act + '">' + esc(c.label) + '</button>';
    }).join('');
  }
  function greet() {
    if (started) return; started = true;
    greetedEl = bubble('bot', t('chat.intro'));
  }

  /* ---------------- badge ---------------- */
  function showBadge() {
    if (badge || !panel.hidden) return;
    badge = doc.createElement('span'); badge.className = 'chat-badge'; badge.setAttribute('aria-hidden', 'true');
    fab.appendChild(badge); fab.classList.remove('is-seen');
  }
  function clearBadge() {
    fab.classList.add('is-seen');
    if (badge && badge.parentNode) badge.parentNode.removeChild(badge);
    badge = null;
    if (badgeTimer) { window.clearTimeout(badgeTimer); badgeTimer = 0; }
  }
  function armBadge() {
    if (badgeTimer || !panel.hidden) return;
    badgeTimer = window.setTimeout(function () { badgeTimer = 0; if (panel.hidden && !fab.classList.contains('is-seen')) showBadge(); }, 5200);
  }

  /* ---------------- transport ---------------- */
  function fallbackReply(canonical) {
    /* offline: answer timings / location from config, otherwise explain + WhatsApp */
    if (canonical === 'timings') {
      var tim = (cfg.clinic && cfg.clinic.timings) || '[[TIMINGS]]';
      var txt = window.CS.i18n.t('chat.timingsReply', { value: tim });
      bubble('bot', txt, contactActions());
      return;
    }
    if (canonical === 'location') {
      var addr = (cfg.clinic && cfg.clinic.address) || '[[ADDRESS]]';
      bubble('bot', window.CS.i18n.t('chat.locReply', { value: addr }), contactActions());
      return;
    }
    bubble('bot', t('chat.offline'), contactActions());
  }

  function sendMessage(canonical, shown, speakReply) {
    if (busy) return;
    busy = true;
    reflectVoice();
    bubble('user', shown || canonical);
    var typ = typingBubble();
    var t0 = Date.now();
    var payload = { message: canonical, lang: lang(), sessionId: sessionId };
    window.CS.api.post('/api/chat', payload).then(function (res) {
      var wait = Math.max(0, 380 - (Date.now() - t0));
      window.setTimeout(function () {
        if (typ.parentNode) typ.parentNode.removeChild(typ);
        busy = false;
        reflectVoice();
        if (!res || res.status === 0) {
          fallbackReply(canonical);
          if (speakReply) {
            var fallback = log.querySelector('.chat-msg.is-bot:last-of-type p');
            if (fallback) speakText(fallback.textContent);
          }
          return;
        }
        var d = res.data;
        if (res.ok && d && d.ok) {
          if (d.sessionId) { sessionId = d.sessionId; try { sessionStorage.setItem(SESSION_KEY, sessionId); } catch (e) {} }
          var waUrl = (d.whatsapp && d.whatsapp.url) || waBase();
          var replies = d.replies || [];
          var spoken = [];
          replies.forEach(function (r) {
            bubble('bot', r.text || '', chipsFor(r.actions, waUrl));
            if (r.text) spoken.push(r.text);
          });
          if (d.appointment && d.appointment.ref) {
            var a = d.appointment;
            var note = t('msg.ref') + ': ' + a.ref + '\n' + t('msg.slot') + ': ' + (prettyDate(a.date) ? prettyDate(a.date) + ' · ' : '') + (a.label || a.time) + '\n' + t('pass.status');
            var acts = actionHtml([waAction(waUrl), { label: t('chat.actBook'), act: 'book' }].filter(Boolean));
            bubble('bot', note, acts);
            spoken.push(note.replace(/\n/g, '. '));
          }
          if (speakReply && spoken.length) speakText(spoken.join(' '));
        } else if (res.status === 429) {
          var rateMessage = (d && d.message) || t('chat.error');
          bubble('bot', rateMessage, contactActions());
          if (speakReply) speakText(rateMessage);
        } else {
          var errorMessage = t('chat.error');
          bubble('bot', errorMessage, contactActions());
          if (speakReply) speakText(errorMessage);
        }
        if (panel.hidden) showBadge();
      }, wait);
    });
  }

  /* ---------------- actions ---------------- */
  function act(name) {
    if (name === 'book') { close(); if (window.CS.booking) window.CS.booking.open(null, fab); return; }
    if (name === 'timings') { sendMessage('timings', t('chat.qTimings')); return; }
    if (name === 'location') { sendMessage('location', t('chat.qLocation')); return; }
    if (name === 'slots') { sendMessage('free slots', t('chat.actSlots')); return; }
    if (name === 'human') { sendMessage('talk to clinic', t('chat.qHuman')); return; }
    if (name === 'contact') {
      close();
      var c = doc.getElementById('contact');
      if (c) { if (window.CS.fx && window.CS.fx.scrollTo) window.CS.fx.scrollTo(c, { offset: -84 }); else c.scrollIntoView({ behavior: window.CS.fx && window.CS.fx.reduced ? 'auto' : 'smooth' }); }
    }
  }

  /* ---------------- open / close ---------------- */
  function open() {
    panel.hidden = false; fab.setAttribute('aria-expanded', 'true'); fab.classList.add('is-open');
    clearBadge();
    greet();
    play('open');
    scrollLog();
    window.setTimeout(function () { if (!panel.hidden) input.focus(); }, 50);
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true; fab.setAttribute('aria-expanded', 'false'); fab.classList.remove('is-open');
    fab.focus();
  }

  fab.addEventListener('click', function () { if (panel.hidden) open(); else close(); });
  closeBtn.addEventListener('click', close);
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden && !(window.CS.booking && window.CS.booking.isOpen && window.CS.booking.isOpen())) close(); });
  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-chat-act]');
    if (b) { e.preventDefault(); if (b.closest('#chat')) act(b.getAttribute('data-chat-act')); return; }
    if (!panel.hidden && !e.target.closest('#chat') && !(e.target.closest && e.target.closest('#bookingDialog'))) close();
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    sendMessage(text, text);
  });
  function startVoice() {
    if (!voiceBtn || busy) return;
    if (listening && voiceRecognition) { voiceRecognition.stop(); return; }
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { bubble('bot', t('chat.voiceUnavailable')); return; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    var recognition = new Recognition();
    voiceRecognition = recognition;
    recognition.lang = locale();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = function () { listening = true; reflectVoice(); };
    recognition.onresult = function (event) {
      var result = event.results && event.results[0] && event.results[0][0];
      var text = result && String(result.transcript || '').trim();
      if (!text) return;
      sendMessage(text, text, true);
    };
    recognition.onerror = function (event) {
      if (event && event.error !== 'no-speech' && event.error !== 'aborted') bubble('bot', t('chat.error'), contactActions());
    };
    recognition.onend = function () {
      listening = false;
      if (voiceRecognition === recognition) voiceRecognition = null;
      reflectVoice();
    };
    try { recognition.start(); }
    catch (error) { voiceRecognition = null; listening = false; reflectVoice(); bubble('bot', t('chat.error'), contactActions()); }
  }
  if (voiceBtn) voiceBtn.addEventListener('click', startVoice);

  function rebuild() {
    renderQuickChips();
    if (started && log.children.length === 1 && greetedEl && greetedEl.parentNode) {
      /* only the greeting is showing: translate it in place */
      var p = greetedEl.querySelector('p');
      if (p) p.textContent = t('chat.intro');
    }
    /* refresh labels of action chips already rendered */
    var btns = log.querySelectorAll('[data-chat-act]');
    for (var i = 0; i < btns.length; i++) {
      var a = btns[i].getAttribute('data-chat-act');
      var map = { book: 'chat.actBook', slots: 'chat.actSlots', timings: 'chat.actTimings', human: 'chat.actHuman', contact: 'chat.actContact', location: 'chat.actLocation' };
      if (map[a]) btns[i].textContent = t(map[a]);
    }
    var links = log.querySelectorAll('a.chip-btn[target="_blank"]');
    for (var j = 0; j < links.length; j++) links[j].innerHTML = esc(t('chat.actWhatsapp')) + ' <span aria-hidden="true">↗</span>';
    var calls = log.querySelectorAll('a.chip-btn[href^="tel:"]');
    for (var k = 0; k < calls.length; k++) calls[k].textContent = t('chat.actCall');
    reflectVoice();
  }
  doc.addEventListener('cs:lang', rebuild);
  doc.addEventListener('cs:intro-done', armBadge, { once: true });
  window.addEventListener('load', function () { if (document.documentElement.classList.contains('intro-done') || document.documentElement.classList.contains('intro-seen')) armBadge(); });
  renderQuickChips();
  reflectVoice();
  armBadge();
  if (document.documentElement.classList.contains('intro-done') || document.documentElement.classList.contains('intro-seen')) armBadge();

  window.CS = window.CS || {};
  window.CS.chat = { open: open, close: close, send: sendMessage, sessionId: function () { return sessionId; } };
})();
