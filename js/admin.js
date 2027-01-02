/* Srushti Clinic — mint clinic CRM (admin desk).
   Local Node server mode uses same-origin /api/admin JSON APIs.
   Static hosting mode uses Supabase (email OTP + staff RLS) through js/admin-supabase.js.
   Every view escapes data before rendering; no sample or preview records are built in. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var el = {
    login: $('#admLogin'), shell: $('#admShell'), loginForm: $('#loginForm'), loginErr: $('#loginErr'),
    loginOffline: $('#loginOffline'), loginBtn: $('#loginBtn'), staff: $('#staffName'), waBadge: $('#waBadge'),
    scheduleWarn: $('#scheduleWarn'), modal: $('#admModal'), modalCard: $('.adm-modal-card'), modalTitle: $('#admModalTitle'),
    modalBody: $('#admModalBody'), toast: $('#admToast'), sr: $('#admSr'),
    sidebar: $('#mcSidebar'), backdrop: $('#mcBackdrop'), outboxBadge: $('#tabOutboxCount'), inboxBadge: $('#inboxBadge'),
    bellDot: $('#mcBellDot')
  };

  var state = {
    staff: null, wa: null, tab: 'overview', toastTimer: 0, modalReturn: null, busy: false,
    mode: '', ovDate: '', ovDateTouched: false, lastOverview: null, scrollToDiary: false,
    confirmFn: null, clockTimer: 0, loginEmail: '', resendTimer: 0, resendUntil: 0,
    inbox: { conversations: [], selected: null, pendingOpen: null, openedFrom: 'chats', pushed: false, filter: 'all', search: '', msgs: {}, loadingId: null, renderLimit: {} },
    sch: { appts: [], settings: null, weekStart: null, view: 'week', selectedDate: null, showCancelled: false },
    campaign: { items: [], tab: 'broadcasts', wa: null }
  };

  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var TABS = ['overview', 'chats', 'patients', 'requests', 'outbox', 'audit', 'settings'];

  /* ---------- Date helpers ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function localIso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayIso() { return localIso(new Date()); }
  function parseIso(s) { var p = String(s || '').split('-'); return new Date(Number(p[0]) || 1970, (Number(p[1]) || 1) - 1, Number(p[2]) || 1, 12, 0, 0); }
  function addDaysIso(iso, n) { var d = parseIso(iso); d.setDate(d.getDate() + n); return localIso(d); }
  function startOfWeekIso(iso) { var d = parseIso(iso); var dow = d.getDay(); d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow)); return localIso(d); }
  function isoDayDiff(a, b) { return Math.round((parseIso(a) - parseIso(b)) / 86400000); }
  function waLink(phone, text) {
    var digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) digits = '91' + digits;
    else if (digits.length === 12 && digits.indexOf('91') === 0) { /* ok */ }
    else if (digits.length > 12) digits = digits.slice(-12);
    if (digits.length < 10) return '';
    return 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '');
  }

  function byTimeAsc(a, b) { return String(a.time || '').localeCompare(String(b.time || '')) || a.id - b.id; }
  function byNewest(a, b) { return new Date(b.created_at || 0) - new Date(a.created_at || 0) || (b.id || 0) - (a.id || 0); }

  /* ---------- Icons ---------- */
  var ICON_PATHS = {
    calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    activity: '<path d="M2 12h4l2.5-6 4 12 2.5-6H22"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    megaphone: '<path d="M3 11v2a2 2 0 0 0 2 2h2l4 4V5L7 9H5a2 2 0 0 0-2 2z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.7a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.1 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.3 9c.26.62.86 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15z"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    arrowUpRight: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    checks: '<polyline points="1.5 12.5 5.5 16.5 13.5 7.5"/><polyline points="10 12.5 14 16.5 22 7.5"/>',
    door: '<path d="M5 20V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15"/><path d="M2 20h20"/><path d="M12 11h.01"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    paperclip: '<path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    wa: '<path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.4-4.3A8.5 8.5 0 1 1 20.5 11.7z"/><path d="M8.8 8.6c.2 2.7 2.2 4.8 4.9 5.2l1.1-1.2-1.6-1-.8.6c-.8-.4-1.4-1-1.8-1.8l.6-.8-1-1.6-1.4.6z" fill="currentColor" stroke="none"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/><path d="M8 12h2l1.5-3 2 6 1.5-3h2"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>'
  };
  function icon(name, cls) {
    var p = ICON_PATHS[name] || '';
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  var CURSOR_SVG = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 3l14 8.5-6.2 1.4L9.6 19 5 3z" fill="#fff" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function val(form, name) { var f = form && new FormData(form); return f ? String(f.get(name) || '').trim() : ''; }

  function jsonRequest(method, url, body) {
    if (state.mode === 'supabase' && window.CSAdminAPI) {
      return window.CSAdminAPI.request(method, url, body === undefined ? {} : body).then(function (data) {
        return data || { ok: true };
      }, function (err) {
        var e = err instanceof Error ? err : new Error(String((err && err.message) || 'Request failed.'));
        if (e.status === 401 && url !== '/api/admin/me') showLogin('Your session ended. Please sign in again.');
        throw e;
      });
    }
    var headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && url !== '/api/admin/login') headers['X-CSRF'] = '1';
    return fetch(url, {
      method: method, headers: headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (_) { data = null; }
        if (r.status === 401 && url !== '/api/admin/login') showLogin('Your session ended. Please sign in again.');
        if (!r.ok) {
          var err = new Error((data && data.message) || 'Request failed (' + r.status + ').');
          err.status = r.status;
          err.isStatic = !data || r.status === 404 || r.status === 405;
          throw err;
        }
        return data || { ok: true };
      });
    });
  }
  function uploadFile(url, file) {
    if (state.mode === 'supabase' && window.CSAdminAPI && window.CSAdminAPI.upload) return window.CSAdminAPI.upload(url, file);
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type, 'X-CSRF': '1' }, body: file }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error((data && data.message) || 'Upload failed.');
        return data;
      });
    });
  }
  function exportCsv() {
    showToast('Preparing CSV export…');
    get('/api/admin/export?type=appointments').then(function (d) {
      var raw = (d && d.__raw) || '';
      var blob = new Blob([raw], { type: (d && d.__contentType) || 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'srushti-clinic-appointments.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
      showToast('Appointments exported.');
    }).catch(function (e) { showToast(e.message || 'Export failed.', true); });
  }
  function get(url) { return jsonRequest('GET', url); }
  function post(url, body) { return jsonRequest('POST', url, body || {}); }
  function put(url, body) { return jsonRequest('PUT', url, body || {}); }
  function patch(url, body) { return jsonRequest('PATCH', url, body || {}); }
  function del(url) { return jsonRequest('DELETE', url); }

  function showToast(message, bad) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.toggle('is-error', !!bad);
    el.toast.classList.add('is-visible');
    if (el.sr) el.sr.textContent = message;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () { el.toast.classList.remove('is-visible'); }, 3800);
  }
  function resetClientState() {
    state.staff = null; state.wa = null;
    state.ovDate = ''; state.ovDateTouched = false; state.lastOverview = null; state.scrollToDiary = false;
    state.confirmFn = null;
    state.inbox = { conversations: [], selected: null, pendingOpen: null, openedFrom: 'chats', pushed: false, filter: 'all', search: '', msgs: {}, loadingId: null, renderLimit: {} };
    state.sch = { appts: [], settings: null, weekStart: null, view: 'week', selectedDate: null, showCancelled: false, holidays: [], holidaysLoaded: false };
    state.campaign = { items: [], tab: 'broadcasts', wa: null };
    hideChatOverlay();
    if (el.modal && !el.modal.hidden) closeModal();
    updateBadges(0, 0);
  }
  function showLoginError(message) {
    if (!el.loginErr) return;
    el.loginErr.hidden = !message;
    if (message) el.loginErr.textContent = message;
  }
  function stopResendTimer() {
    if (state.resendTimer) { window.clearInterval(state.resendTimer); state.resendTimer = 0; }
  }
  function setLoginView(view) {
    if (!el.login) return;
    $$('[data-login-view]', el.login).forEach(function (b) {
      b.hidden = b.getAttribute('data-login-view') !== view;
    });
  }
  function updateResendButton() {
    var btn = $('#loginResendBtn'); if (!btn) return;
    var left = Math.ceil((state.resendUntil - Date.now()) / 1000);
    if (left > 0) { btn.disabled = true; btn.textContent = 'Resend code in ' + left + 's'; }
    else { btn.disabled = false; btn.textContent = 'Resend code'; if (state.resendTimer) { window.clearInterval(state.resendTimer); state.resendTimer = 0; } }
  }
  function startResendCooldown(seconds) {
    stopResendTimer();
    state.resendUntil = Date.now() + (seconds || 30) * 1000;
    updateResendButton();
    state.resendTimer = window.setInterval(updateResendButton, 1000);
  }
  function populateSetupForm() {
    var cfg = (window.CSAdminAPI && window.CSAdminAPI.cfg) ? window.CSAdminAPI.cfg() : { url: '', anonKey: '' };
    var u = $('#supabaseUrlInput'); if (u) u.value = cfg.url || '';
    var k = $('#supabaseKeyInput'); if (k) k.value = '';
    var reset = $('#supabaseResetBtn'); if (reset) reset.hidden = !cfg.url;
    var back = $('#setupBackBtn'); if (back) back.hidden = !(state.mode === 'supabase' && window.CSAdminAPI && window.CSAdminAPI.configured && window.CSAdminAPI.configured());
  }
  function resetOtpUi() {
    var emailStep = $('[data-otp-step="email"]'), codeStep = $('[data-otp-step="code"]');
    if (emailStep) emailStep.hidden = false;
    if (codeStep) codeStep.hidden = true;
    var passwordPanel = $('#passwordLoginPanel'), codePanel = $('#emailCodePanel');
    if (passwordPanel) passwordPanel.hidden = false;
    if (codePanel) codePanel.hidden = true;
    $('#forgotPasswordPanel').hidden = true;
    $('#resetPasswordPanel').hidden = true;
    $('#forgotNotice').hidden = true;
    $('#otpShowSetupBtn').hidden = false;
    var code = $('#loginOtpCode'); if (code) code.value = '';
    stopResendTimer();
    var resend = $('#loginResendBtn'); if (resend) { resend.disabled = false; resend.textContent = 'Resend code'; }
  }
  function showRecoveryPanel(reset) {
    $('[data-otp-step="email"]').hidden = true;
    $('[data-otp-step="code"]').hidden = true;
    $('#forgotPasswordPanel').hidden = !!reset;
    $('#resetPasswordPanel').hidden = !reset;
    $('#otpShowSetupBtn').hidden = true;
    showLoginError('');
    (reset ? $('#resetNewPassword') : $('#forgotEmail')).focus();
  }
  function showOtpCodeStep(email) {
    var emailStep = $('[data-otp-step="email"]'), codeStep = $('[data-otp-step="code"]');
    if (emailStep) emailStep.hidden = true;
    if (codeStep) codeStep.hidden = false;
    var to = $('#otpSentTo'); if (to) to.textContent = email || state.loginEmail;
    var code = $('#loginOtpCode'); if (code) { code.value = ''; try { code.focus(); } catch (_) {} }
    var resend = $('#loginResendBtn'); if (resend) { resend.disabled = false; resend.textContent = 'Resend code'; }
    startResendCooldown(30);
  }
  function showLogin(message, view) {
    resetClientState();
    ['#ovBody', '#inboxStats', '#chBody', '#ptBody', '#rqBody', '#obBody', '#auBody', '#stBody', '#admModalBody'].forEach(function (sel) {
      var node = $(sel); if (node) node.textContent = '';
    });
    stopResendTimer();
    if (el.shell) el.shell.hidden = true;
    if (el.login) el.login.hidden = false;
    var mode = view || (state.mode === 'local' ? 'local' : (state.mode === 'supabase' ? 'otp' : 'setup'));
    if (mode === 'otp') resetOtpUi();
    if (mode === 'setup') populateSetupForm();
    setLoginView(mode);
    document.body.setAttribute('data-login-view', mode);
    showLoginError(message || '');
    var focusEl = mode === 'otp' ? $('#passwordLoginEmail') : mode === 'local' ? $('#loginUser') : ($('#supabaseUrlInput').value ? $('#supabaseKeyInput') : $('#supabaseUrlInput'));
    if (focusEl) { try { focusEl.focus(); } catch (_) {} }
  }
  function updateBadges(queued, unread) {
    if (queued != null) {
      var count = Number(queued || 0);
      if (el.outboxBadge) { el.outboxBadge.textContent = count; el.outboxBadge.hidden = count <= 0; }
      if (el.bellDot) el.bellDot.hidden = count <= 0;
    }
    if (unread != null && el.inboxBadge) {
      var u = Number(unread || 0);
      el.inboxBadge.textContent = u;
      el.inboxBadge.hidden = u <= 0;
    }
  }
  function showShell(staff, wa) {
    if (document.hidden) {
      if (window.CSAdminAPI) window.CSAdminAPI.logout();
      showLogin('Session locked. Sign in to continue.', 'otp'); return;
    }
    state.staff = staff; state.wa = wa || {};
    resetIdle();
    if (state.mode === 'supabase' && window.CSAdminAPI && window.CSAdminAPI.subscribeInbox) {
      window.CSAdminAPI.subscribeInbox(function (sessionId) {
        if (!state.staff || document.hidden) return;
        if (state.tab !== 'chats') { updateBadges(null, 1); return; }
        if (sessionId && sessionId === state.inbox.selected) inboxForceRefresh = true;
        window.clearTimeout(inboxRefreshTimer);
        inboxRefreshTimer = window.setTimeout(refreshInbox, 700);
      });
    }
    el.login.hidden = true; el.shell.hidden = false;
    document.body.setAttribute('data-crm-mode', state.mode || '');
    document.body.removeAttribute('data-login-view');
    if (el.staff) el.staff.textContent = staff.name || staff.username;
    var cloud = state.wa.cloudConfigured;
    if (el.waBadge) {
      el.waBadge.textContent = cloud ? 'WhatsApp Cloud' : (state.mode === 'supabase' ? 'WhatsApp · not connected' : 'WhatsApp outbox');
      el.waBadge.classList.toggle('is-cloud', !!cloud);
      el.waBadge.title = cloud ? 'Approved templates may send through WhatsApp Cloud API'
        : (state.mode === 'supabase' ? 'CRM data is live in Supabase. WhatsApp Cloud API sending, template sync and n8n are not connected on this static host.' : 'Staff send WhatsApp drafts from the outbox');
    }
    if (state.mode === 'supabase') { var banner = $('#cloudWarn'); if (banner) { banner.hidden = true; banner.innerHTML = ''; } }
    var first = (location.hash || '#overview').slice(1);
    selectTab(TABS.indexOf(first) >= 0 ? first : 'overview', false);
    startClock();
  }
  function closeMobileSidebar() {
    if (el.shell) el.shell.classList.remove('is-mobile-open');
    if (el.backdrop) el.backdrop.hidden = true;
  }
  function selectTab(name, updateHash) {
    if (TABS.indexOf(name) < 0) name = 'overview';
    var changed = state.tab !== name;
    state.tab = name;
    if (changed && name !== 'chats' && state.inbox && state.inbox.selected) {
      state.inbox.selected = null; state.inbox.ai = null; state.inbox.openedFrom = 'chats';
      hideChatOverlay();
      if (history.state && history.state.csChat) { try { history.replaceState(null, ''); } catch (_) {} }
    }
    closeMobileSidebar();
    $$('[data-view]').forEach(function (x) { x.hidden = x.getAttribute('data-view') !== name; });
    $$('[data-tab], [data-tab-link]').forEach(function (x) {
      var active = (x.getAttribute('data-tab') || x.getAttribute('data-tab-link')) === name;
      x.classList.toggle('is-active', active);
      if (active) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    });
    if (updateHash !== false && location.hash !== '#' + name) {
      try { history.replaceState(null, '', '#' + name); } catch (_) { location.hash = name; }
    }
    if (changed) window.scrollTo(0, 0);
    loadTab(name);
  }
  function loadTab(name) {
    if (name === 'overview') loadOverview();
    else if (name === 'requests') loadRequests();
    else if (name === 'patients') loadPatients();
    else if (name === 'outbox') loadOutbox();
    else if (name === 'chats') loadChats();
    else if (name === 'settings') loadSettings();
    else if (name === 'audit') loadAudit();
  }
  function busy(target, message) { if (target) target.innerHTML = '<div class="adm-empty"><span class="adm-spinner" aria-hidden="true"></span>' + esc(message || 'Loading…') + '</div>'; }
  function errorBox(target, message) { if (target) target.innerHTML = '<div class="adm-empty is-error">' + esc(message || 'Could not load this section.') + '</div>'; }

  /* ---------- Formatting ---------- */
  function fmtDate(date) {
    if (!date) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')); }
    catch (_) { return date; }
  }
  function fmtDateLong(date) {
    if (!date) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')); }
    catch (_) { return date; }
  }
  function fmtDateShort(date) {
    if (!date) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')); }
    catch (_) { return date; }
  }
  function fmtTime(time) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
    if (!m) return time || '—';
    var h = Number(m[1]), minute = m[2], period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return h + ':' + minute + ' ' + period;
  }
  function fmtStamp(stamp) {
    if (!stamp) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(stamp)); }
    catch (_) { return stamp; }
  }
  function fmtClock(stamp) {
    if (!stamp) return '';
    try { return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date(stamp)); }
    catch (_) { return ''; }
  }
  function fmtShortDate(stamp) {
    if (!stamp) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(stamp)); }
    catch (_) { return String(stamp).slice(0, 10); }
  }
  function stampIsoLocal(stamp) {
    var d = new Date(stamp);
    return isNaN(d.getTime()) ? todayIso() : localIso(d);
  }
  function dayLabelFor(stamp) {
    var iso = stampIsoLocal(stamp);
    var td = todayIso();
    if (iso === td) return 'Today';
    if (iso === addDaysIso(td, -1)) return 'Yesterday';
    try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z')); }
    catch (_) { return iso; }
  }
  function fmtConvTime(stamp) {
    if (!stamp) return '';
    var iso = stampIsoLocal(stamp);
    var td = todayIso();
    if (iso === td) return fmtClock(stamp);
    if (iso === addDaysIso(td, -1)) return 'Yesterday';
    try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z')); }
    catch (_) { return iso; }
  }
  function initials(name) {
    var parts = String(name || 'P').trim().split(/\s+/);
    return ((parts[0] ? parts[0][0] : '') + (parts[1] ? parts[1][0] : (parts[0] && parts[0][1] ? parts[0][1] : ''))).toUpperCase() || 'P';
  }
  function avatarClass(key) {
    var n = 0, s = String(key || '');
    for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 9973;
    return 'is-' + (n % 7);
  }
  function statusText(s) {
    return ({
      new: 'New request', confirmed: 'Confirmed', in_consult: 'In consult', visited: 'Visited',
      follow_up: 'Follow-up', closed: 'Closed', cancelled: 'Cancelled', no_show: 'No show',
      queued: 'Queued', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed'
    })[s] || s || 'New request';
  }
  function shortStatus(s) {
    return ({ new: 'New', confirmed: 'Confirmed', in_consult: 'In consult', visited: 'Seen', follow_up: 'Follow-up', cancelled: 'Cancelled', no_show: 'No show', closed: 'Closed' })[s] || statusText(s);
  }
  function concernLabel(c) {
    return ({ hair: 'Hair concern', prp: 'PRP enquiry', other: 'General consultation' })[c] || (c ? String(c) : 'Consultation');
  }
  function statusChip(s) { return '<span class="adm-status st-' + esc(s || 'new') + '">' + esc(statusText(s)) + '</span>'; }
  function kindTitle(kind) {
    return ({
      reminder: 'Appointment reminders', booking_received: 'Booking request received',
      appointment_confirmed: 'Appointment confirmed', clinic_alert: 'Clinic alerts',
      next_sitting_reminder: 'Next sitting reminders', aftercare_general: 'Aftercare advice',
      appointment_rescheduled: 'Appointment rescheduled', appointment_cancelled: 'Appointment cancelled',
      feedback_request: 'Feedback requests', doctor_new_booking: 'Doctor new booking alerts',
      appointment_reminder_24h: '24-hour reminders', appointment_reminder_2h: '2-hour reminders'
    })[kind] || String(kind || 'Message').replace(/[_-]+/g, ' ').replace(/\b\w/g, function (m) { return m.toUpperCase(); });
  }
  function greetingText() {
    var h = new Date().getHours();
    return h < 12 ? 'Good morning' : (h < 17 ? 'Good afternoon' : 'Good evening');
  }
  function greetName(staff) {
    var name = String((staff && (staff.name || staff.username)) || 'there').trim();
    var m = /^(Dr\.?|Prof\.?|Mr\.?|Ms\.?)\s+(\S+)/i.exec(name);
    if (m) return m[1].replace(/\.?$/, '.') + ' ' + m[2];
    return name.split(/\s+/)[0] || name;
  }
  function firstName(name) { return String(name || 'there').trim().split(/\s+/)[0] || 'there'; }
  function clipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var node = document.createElement('textarea'); node.value = text; node.style.position = 'fixed'; node.style.opacity = '0';
    document.body.appendChild(node); node.select(); var ok = document.execCommand('copy'); node.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error('Copy is unavailable in this browser.'));
  }
  function linkButton(url, label, cls) {
    if (!url || !/^https:\/\/wa\.me\//i.test(url)) return '';
    return '<a class="btn btn-sm ' + (cls || 'btn-ghost') + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' ↗</a>';
  }

  /* ---------- Modal ---------- */
  function closeModal() {
    if (!el.modal || el.modal.hidden) return;
    el.modal.hidden = true; el.modalBody.innerHTML = ''; state.confirmFn = null;
    if (el.modalCard) el.modalCard.classList.remove('is-confirm');
    if (state.modalReturn && document.contains(state.modalReturn)) state.modalReturn.focus();
    state.modalReturn = null;
  }
  function openModal(title, html, opener) {
    state.modalReturn = opener || document.activeElement;
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = html;
    if (el.modalCard) el.modalCard.classList.remove('is-confirm');
    el.modal.hidden = false;
    el.modalCard.focus();
  }
  function openConfirm(title, html, okLabel, fn) {
    state.confirmFn = fn;
    openModal(title, '<p class="mc-confirm-text">' + html + '</p><div class="mc-modal-actions"><button type="button" class="mc-btn-ghost-pill" data-modal-close>Cancel</button><button type="button" class="mc-btn-dark-pill" data-action="confirm-ok">' + esc(okLabel) + '</button></div>', document.activeElement);
    if (el.modalCard) el.modalCard.classList.add('is-confirm');
  }

  /* ---------- Button / cursor gesture ---------- */
  function playGesture(event) {
    if (!el.shell || el.shell.hidden) return;
    try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
    var target = event.target && event.target.closest ? event.target.closest('button, a, [role="button"], .mc-chip') : null;
    if (!target || target.disabled) return;
    var x = event.clientX, y = event.clientY;
    if (!x && !y) { var r = target.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    var halo = document.createElement('span'); halo.className = 'mc-gesture mc-gesture-halo';
    var ring = document.createElement('span'); ring.className = 'mc-gesture mc-gesture-ring';
    var cur = document.createElement('span'); cur.className = 'mc-gesture mc-gesture-cursor'; cur.innerHTML = CURSOR_SVG;
    [halo, ring, cur].forEach(function (n) { n.style.left = x + 'px'; n.style.top = y + 'px'; document.body.appendChild(n); });
    window.setTimeout(function () {
      [halo, ring, cur].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    }, 720);
    if (target.tagName === 'BUTTON' || target.tagName === 'A') {
      target.classList.add('is-tapped');
      window.setTimeout(function () { target.classList.remove('is-tapped'); }, 320);
    }
  }
  function startClock() {
    function tick() {
      var txt = '';
      try { txt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date()); } catch (_) {}
      var c = $('#mcClock'); if (c && txt) c.textContent = txt;
    }
    tick(); window.clearInterval(state.clockTimer); state.clockTimer = window.setInterval(tick, 20000);
    var sub = $('.mc-clock-sub');
    if (sub) sub.textContent = 'IST · Clinic time';
  }

  /* ---------- Dashboard ---------- */
  function statCard(ic, tone, label, value, badge, badgeTone) {
    return '<article class="mc-stat">' +
      '<div class="mc-stat-head"><span class="mc-stat-ic ' + (tone || '') + '">' + icon(ic) + '</span><span class="mc-stat-label">' + esc(label) + '</span></div>' +
      '<div class="mc-stat-val"><strong>' + esc(value) + '</strong>' + (badge ? '<span class="mc-stat-badge ' + (badgeTone || '') + '">' + esc(badge) + '</span>' : '') + '</div>' +
    '</article>';
  }
  function flowItem(a, kind) {
    var flexible = a.request_type === 'availability';
    var av = '<span class="mc-av ' + avatarClass(a.name || a.id) + '" aria-hidden="true">' + esc(initials(a.name)) + '</span>';
    var top = '<div class="mc-flow-top">' + av +
      '<div class="mc-flow-info"><div class="mc-flow-name">' + esc(a.name || 'Patient') + '</div>' +
      '<div class="mc-flow-sub">' + esc(kind === 'expected' ? (flexible ? 'Flexible timing' : fmtTime(a.time)) : (fmtTime(a.time) + ' · Dr. Sejal')) + '</div></div></div>';
    var statusRow, action = '', extraCls = '';
    if (kind === 'expected') {
      var label = flexible ? (a.availability || 'Flexible timing') : 'Unconfirmed';
      statusRow = '<div class="mc-flow-status"><span class="mc-st-ic">' + icon('clock') + '</span><span>' + esc(label) + '</span>';
      if (flexible) action = '<button class="mc-flow-action is-checkin" type="button" data-action="appointment" data-id="' + esc(a.id) + '">' + icon('calendar') + ' Choose slot</button>';
      else action = '<button class="mc-flow-action is-checkin" type="button" data-action="flow" data-next="confirmed" data-id="' + esc(a.id) + '">' + icon('door') + ' Check in</button>';
      statusRow += action + '</div>';
    } else if (kind === 'waiting') {
      statusRow = '<div class="mc-flow-status is-waiting"><span class="mc-st-ic">' + icon('clock') + '</span><span>Confirmed</span>' +
        '<button class="mc-flow-action is-callin" type="button" data-action="flow" data-next="in_consult" data-id="' + esc(a.id) + '">' + icon('phone') + ' Call in</button></div>';
    } else if (kind === 'consult') {
      statusRow = '<div class="mc-flow-status is-consult"><span class="mc-st-ic">' + icon('activity') + '</span><span>' + esc(concernLabel(a.concern)) + '</span>' +
        '<button class="mc-flow-action is-finish" type="button" data-action="flow" data-next="visited" data-id="' + esc(a.id) + '">' + icon('check') + ' Finish</button></div>';
    } else {
      extraCls = ' is-seen';
      var seenLabel = a.status === 'follow_up' ? 'Follow-up' : 'Seen · ' + concernLabel(a.concern);
      statusRow = '<div class="mc-flow-status is-seen"><span class="mc-st-ic">' + icon('check') + '</span><span>' + esc(seenLabel) + '</span></div>';
    }
    return '<article class="mc-flow-item' + extraCls + '" role="button" tabindex="0" data-action="appointment" data-id="' + esc(a.id) + '" aria-label="Open appointment for ' + esc(a.name || 'patient') + '">' + top + statusRow + '</article>';
  }
  function flowColumn(title, dotCls, items, kind, footer) {
    var shown = items.slice(0, 4);
    var more = items.length - shown.length;
    var body = shown.length ? shown.map(function (a) { return flowItem(a, kind); }).join('') : '<div class="mc-flow-empty">Nothing here right now.</div>';
    if (more > 0) {
      var word = kind === 'seen' ? 'seen' : (kind === 'expected' ? 'requests' : (kind === 'waiting' ? 'waiting' : 'in consult'));
      body += '<div class="mc-flow-foot">+' + more + ' more ' + word + '</div>';
    }
    return '<div class="mc-flow-col">' +
      '<div class="mc-flow-col-head"><span class="mc-col-dot ' + (dotCls || '') + '"></span><h3>' + esc(title) + '</h3><span class="mc-flow-count">' + items.length + '</span></div>' +
      body + (footer || '') + '</div>';
  }
  function countStatus(list, sts) {
    return list.filter(function (a) { return sts.indexOf(a.status) >= 0; }).length;
  }

  function renderOverview(d) {
    var target = $('#ovBody');
    if (!target || !d) return;
    state.lastOverview = d;
    var s = d.stats || {}, schedule = d.schedule || {}, settings = d.settings || {};
    var td = d.date || todayIso();
    if (!state.ovDateTouched) state.ovDate = td;
    if (el.scheduleWarn) el.scheduleWarn.hidden = settings.schedule_configured === '1';
    updateBadges(s.outboxQueued);

    var today = d.today || (d.recent || []).filter(function (a) { return a.date === td; });
    var expected = today.filter(function (a) { return a.status === 'new'; }).sort(byTimeAsc);
    var waiting = today.filter(function (a) { return a.status === 'confirmed'; }).sort(byTimeAsc);
    var consult = today.filter(function (a) { return a.status === 'in_consult'; }).sort(byTimeAsc);
    var seen = today.filter(function (a) { return a.status === 'visited' || a.status === 'follow_up'; }).sort(byTimeAsc);
    var noShow = countStatus(today, ['no_show']);
    var cancelled = countStatus(today, ['cancelled']);

    var h = $('#hOverview');
    if (h) h.textContent = greetingText() + ', ' + greetName(state.staff);
    var eye = $('#ovEyebrow');
    if (eye) eye.textContent = fmtDateLong(td) + ' · Srushti Clinic';

    var remindBtn = $('#ovRemindBtn');
    if (remindBtn) {
      remindBtn.innerHTML = icon('wa') + ' Remind today <span class="mc-pill-dot">·</span> <span id="ovRemindCount">' + waiting.length + '</span>';
      remindBtn.title = 'Open WhatsApp campaigns to send appointment reminders';
    }

    var seenCount = seen.length;
    var noShowRate = Number(s.total30 || 0) > 0 ? Math.round((Number(s.noShow30 || 0) / Number(s.total30)) * 1000) / 10 : 0;
    var statHtml = '<section class="mc-stat-grid" aria-label="Clinic summary">' +
      statCard('calendar', '', 'Appointments today', today.length || Number(s.todayTotal || 0), seenCount + ' seen', '') +
      statCard('door', 'is-amber', 'In the waiting room', waiting.length, consult.length + ' in consult', 'is-amber') +
      statCard('chat', 'is-sky', 'Chats today', Number(s.chatToday || 0), 'WhatsApp & web', 'is-sky') +
      statCard('activity', 'is-rose', 'No-shows, last 30 days', noShowRate.toFixed(1) + '%', Number(s.total30 || 0) > 0 ? (Number(s.noShow30 || 0) + ' of ' + Number(s.total30) + ' visits') : 'No visits yet', 'is-rose') +
    '</section>';

    var flowFooter = noShow > 0
      ? '<div class="mc-flow-foot is-danger">' + icon('flag') + ' ' + noShow + ' no-show today</div>'
      : (cancelled > 0 ? '<div class="mc-flow-foot">' + cancelled + ' cancelled today</div>' : '');
    var flowHtml = '<section class="mc-flow-card" aria-label="Patient flow">' +
      '<div class="mc-flow-head">' +
        '<div class="mc-flow-title"><span class="mc-flow-ic">' + icon('activity') + '</span><h2>Patient flow</h2></div>' +
        '<span class="mc-flow-meta">' + waiting.length + ' waiting · ' + consult.length + ' in consult · ' + seenCount + ' seen</span>' +
        '<button type="button" class="mc-flow-arrow" data-goto="requests" aria-label="Open clinic schedule" title="Open schedule">' + icon('arrowUpRight') + '</button>' +
      '</div>' +
      '<div class="mc-flow-grid">' +
        flowColumn('Expected', '', expected, 'expected') +
        flowColumn('Waiting room', 'is-waiting', waiting, 'waiting') +
        flowColumn('In consult', 'is-consult', consult, 'consult') +
        flowColumn('Seen', 'is-seen', seen, 'seen', flowFooter) +
      '</div>' +
    '</section>';

    /* Lower row: today's diary + queued WhatsApp drafts */
    var slots = schedule.slots || [];
    var diaryInner;
    if (schedule.closed && schedule.closedReason === 'not_configured') {
      diaryInner = '<div class="adm-empty is-warn">Set the clinic&rsquo;s working days in <a href="#settings" data-goto="settings">Settings</a> to switch on live booking slots.</div>';
    } else if (schedule.closed) {
      diaryInner = '<div class="adm-empty">The clinic is closed on this date (' + esc(schedule.closedReason || 'closed') + ').</div>';
    } else {
      diaryInner = '<div class="mc-diary-slots">' + slots.map(function (slot) {
        var booked = slot.appointment;
        if (!booked) return '<div class="mc-diary-slot"><strong>' + esc(slot.label || fmtTime(slot.time)) + '</strong><span>' + esc(slot.reason || 'Open slot') + '</span></div>';
        return '<div class="mc-diary-slot is-booked"><strong>' + esc(slot.label || fmtTime(slot.time)) + '</strong><span>' + esc(booked.name + ' · ' + shortStatus(booked.status)) + '</span><button type="button" data-action="appointment" data-id="' + esc(booked.id) + '">Open</button></div>';
      }).join('') + '</div>';
    }
    var outboxList = d.outbox || [];
    var recentConvs = (d.conversations || []).map(parseConv);
    var lowerHtml = '<div class="mc-lower-grid">' +
      '<section class="adm-panel" id="mcDiaryPanel">' +
        '<div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic diary</p><h2>' + esc(schedule.label || fmtDate(td)) + '</h2></div>' +
        '<div class="mc-cal-tools"><input type="date" id="ovDate" class="mc-date-pill" value="' + esc(td) + '" aria-label="Diary date"><button class="btn btn-sm btn-ghost" type="button" data-goto="requests">Schedule</button></div></div>' +
        diaryInner +
      '</section>' +
      '<section class="adm-panel">' +
        '<div class="adm-panel-head"><div><p class="adm-eyebrow">Messaging</p><h2>WhatsApp outbox</h2></div><button class="btn btn-sm btn-ghost" type="button" data-goto="outbox">Open outbox</button></div>' +
        (outboxList.length
          ? outboxList.slice(0, 6).map(function (n) {
              return '<div class="mc-out-row"><div><strong>' + esc(kindTitle(n.kind)) + '</strong><small>' + esc((n.appt_name || (n.recipient === 'clinic' ? 'Clinic alert' : n.recipient)) + ' · ' + fmtStamp(n.created_at)) + '</small></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div>';
            }).join('')
          : '<div class="adm-empty">No queued WhatsApp messages right now.</div>') +
      '</section>' +
      '<section class="adm-panel">' +
        '<div class="adm-panel-head"><div><p class="adm-eyebrow">Inbox</p><h2>Recent chats</h2></div><button class="btn btn-sm btn-ghost" type="button" data-goto="chats">Open inbox</button></div>' +
        (recentConvs.length
          ? recentConvs.slice(0, 4).map(function (c) {
              return '<button type="button" class="mc-out-row mc-chat-shortcut" data-action="open-chat" data-id="' + esc(c.id) + '">' +
                '<span class="mc-av ' + avatarClass(c.name || c.id) + '" aria-hidden="true">' + esc(initials(c.name)) + '</span>' +
                '<div><strong>' + esc(c.name) + '</strong><small>' + esc((c.last_role === 'assistant' ? 'You: ' : '') + (c.last_body || 'No messages yet')) + '</small></div>' +
                '<span class="mc-conv-time">' + esc(fmtConvTime(c.updated_at)) + '</span>' +
              '</button>';
            }).join('')
          : '<div class="adm-empty">No chats yet. Website and WhatsApp conversations will appear here.</div>') +
      '</section>' +
    '</div>';

    target.innerHTML = '<div class="mc-dashboard">' + statHtml + flowHtml + lowerHtml + '</div>';

    var dateInp = $('#ovDate');
    if (dateInp) dateInp.addEventListener('change', function () {
      state.ovDate = dateInp.value; state.ovDateTouched = true; loadOverview();
    });
    if (state.scrollToDiary) {
      state.scrollToDiary = false;
      var dp = $('#mcDiaryPanel');
      if (dp) dp.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  function loadOverview() {
    var target = $('#ovBody');
    busy(target, 'Loading clinic dashboard…');
    get('/api/admin/overview?date=' + encodeURIComponent(state.ovDate || '')).then(renderOverview).catch(function (e) { errorBox(target, e.message); });
  }

  /* ---------- Inbox ---------- */
  function parseConv(c) {
    var s = {}; try { s = JSON.parse(c.state || '{}'); } catch (_) {}
    return {
      id: c.id, raw: c,
      channel: s.channel === 'whatsapp' ? 'whatsapp' : (s.channel || 'web'),
      name: s.name || s.phone || 'Website visitor', phone: s.phone || '',
      msg_count: Number(c.msg_count || 0), last_body: c.last_body || '',
      last_role: c.last_role || '', updated_at: c.updated_at || '',
      unread: Number(c.unread || 0), tags: Array.isArray(c.tags) ? c.tags : [],
      assignee: c.assignee || '', messages: c.messages || null
    };
  }
  function staffInitials() {
    var nm = (state.staff && (state.staff.name || state.staff.username)) || '';
    var parts = String(nm).trim().split(/\s+/).filter(function (w) { return !/^(dr|prof|mr|ms)\.?$/i.test(w); });
    var a = parts[0] || 'S', b = parts[1] || parts[0] || 'M';
    return ((a[0] || '') + (b[1] || b[0] || '')).toUpperCase();
  }
  function inboxUnread() {
    return state.inbox.conversations.reduce(function (n, c) { return n + Number(c.unread || 0); }, 0);
  }
  function selectedConv() {
    return state.inbox.conversations.filter(function (c) { return c.id === state.inbox.selected; })[0] || null;
  }
  function convMessages(conv) {
    if (!conv) return null;
    if (state.inbox.msgs[conv.id]) return state.inbox.msgs[conv.id];
    if (conv.messages) { state.inbox.msgs[conv.id] = conv.messages; return conv.messages; }
    return null;
  }
  function ensureConversation(conv, cb) {
    if (convMessages(conv)) return cb();
    get('/api/admin/conversations/' + encodeURIComponent(conv.id)).then(function (d) {
      state.inbox.msgs[conv.id] = d.messages || [];
      state.inbox.older = state.inbox.older || {};
      state.inbox.older[conv.id] = !!d.hasOlder;
      cb();
    }).catch(function (e) {
      state.inbox.loadingId = null;
      showToast(e.message || 'Could not load the conversation.', true);
      if (state.inbox.selected === conv.id) renderChatPanel();
    });
  }
  function tagClass(t) {
    var k = String(t || '').toLowerCase();
    if (k === 'booking') return 'is-booking';
    if (k === 'urgent') return 'is-urgent';
    if (k === 'results') return 'is-results';
    if (k === 'question') return 'is-question';
    if (k === 'reschedule') return 'is-reschedule';
    return '';
  }
  function inboxCounts() {
    var convs = state.inbox.conversations;
    var mine = staffInitials();
    return {
      all: convs.length,
      whatsapp: convs.filter(function (c) { return c.channel === 'whatsapp' || c.channel === 'clinic' || String(c.id || '').indexOf('phone:') === 0; }).length,
      unread: convs.filter(function (c) { return c.unread > 0; }).length,
      unreadMsgs: inboxUnread(),
      mine: convs.filter(function (c) { return c.assignee && c.assignee.toUpperCase() === mine; }).length,
      waiting: convs.filter(function (c) { return c.last_role === 'user' || c.unread > 0; }).length,
      messages: convs.reduce(function (n, c) { return n + Number(c.msg_count || 0); }, 0)
    };
  }
  function loadChats() {
    var target = $('#chBody'); busy(target, 'Loading conversations…');
    var stats = $('#inboxStats'); if (stats) stats.innerHTML = '';
    state.inbox.msgs = {};
    get('/api/admin/conversations?limit=80').then(function (d) {
      state.inbox.conversations = (d.conversations || []).map(parseConv);
      state.inbox.moreConversations = state.inbox.conversations.length === 80;
      if (state.inbox.pendingConversation && !state.inbox.conversations.some(function (c) { return c.id === state.inbox.pendingConversation.id; })) state.inbox.conversations.unshift(parseConv(state.inbox.pendingConversation));
      state.inbox.pendingConversation = null;
      if (state.inbox.selected && !state.inbox.conversations.some(function (c) { return c.id === state.inbox.selected; })) state.inbox.selected = null;
      renderInboxShell();
      renderInboxStats();
      renderConvList();
      var pending = state.inbox.pendingOpen; state.inbox.pendingOpen = null;
      if (pending && state.inbox.conversations.some(function (c) { return c.id === pending; })) {
        openConversation(pending, state.inbox.openedFrom || 'chats');
      } else if (state.inbox.selected) {
        var conv = selectedConv();
        if (conv) {
          state.inbox.loadingId = conv.id; renderChatPanel();
          ensureConversation(conv, function () {
            if (state.inbox.loadingId === conv.id) state.inbox.loadingId = null;
            if (state.inbox.selected === conv.id) renderChatPanel();
          });
        } else renderChatPanel();
      } else renderChatPanel();
      updateBadges(null, inboxUnread());
    }).catch(function (e) { errorBox(target, e.message); });
  }
  function renderInboxStats() {
    var box = $('#inboxStats'); if (!box) return;
    var n = inboxCounts();
    box.innerHTML =
      statCard('chat', 'is-sky', 'Unread', n.unreadMsgs, n.unread ? n.unread + ' chat' + (n.unread > 1 ? 's' : '') : 'all caught up', 'is-sky') +
      statCard('clock', 'is-amber', 'Waiting on us', n.waiting, 'reply pending', 'is-amber') +
      statCard('message', '', 'Messages', n.messages, 'in transcripts', '') +
      statCard('door', 'is-lilac', 'Open chats', n.all, 'conversations', 'is-plain');
  }
  function renderInboxShell() {
    var target = $('#chBody'); if (!target) return;
    var n = inboxCounts();
    function tabBtn(key, label, count) {
      var active = state.inbox.filter === key;
      return '<button type="button" class="mc-conv-tab' + (active ? ' is-active' : '') + '" role="tab" aria-selected="' + active + '" data-ch-filter="' + key + '">' + label + ' <span>' + count + '</span></button>';
    }
    target.innerHTML =
      '<div class="mc-conv-panel">' +
        '<div class="mc-conv-search">' + icon('search') + '<input type="search" data-ch-search placeholder="Search name, phone, message" aria-label="Search conversations" value="' + esc(state.inbox.search) + '"></div>' +
        '<div class="mc-conv-tabs" role="tablist" aria-label="Filter conversations">' +
          tabBtn('all', 'All', n.all) + tabBtn('whatsapp', 'WhatsApp', n.whatsapp) + tabBtn('unread', 'Unread', n.unread) + tabBtn('mine', 'Mine', n.mine) +
        '</div>' +
        '<div class="mc-conv-list" id="mcConvList"></div>' +
      '</div>' +
      '<div class="mc-chat-panel" id="mcChatPanel"></div>';
    target.classList.toggle('is-chat-open', !!(state.inbox.selected && selectedConv()));
  }
  function renderConvList() {
    var box = $('#mcConvList'); if (!box) return;
    var q = state.inbox.search.trim().toLowerCase();
    var mine = staffInitials();
    var list = state.inbox.conversations.filter(function (c) {
      if (state.inbox.filter === 'whatsapp' && !(c.channel === 'whatsapp' || c.channel === 'clinic' || String(c.id || '').indexOf('phone:') === 0)) return false;
      if (state.inbox.filter === 'unread' && !(c.unread > 0)) return false;
      if (state.inbox.filter === 'mine' && c.assignee.toUpperCase() !== mine) return false;
      if (q) {
        var msgs = convMessages(c) || [];
        var hay = (c.name + ' ' + c.phone + ' ' + c.last_body + ' ' + c.tags.join(' ') + ' ' + msgs.map(function (m) { return m.body; }).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (!list.length) {
      box.innerHTML = '<div class="adm-empty">' + (q ? 'No loaded conversations match your search.' : 'No conversations in this view.') + '</div>' + moreConversationsButton();
      return;
    }
    box.innerHTML = list.map(function (c) {
      var active = c.id === state.inbox.selected;
      var tags = c.tags.map(function (t) { return '<span class="mc-tag ' + tagClass(t) + '">' + esc(t) + '</span>'; }).join('');
      var snip = (c.last_role === 'assistant' ? 'You: ' : '') + (c.last_body || 'No messages yet');
      return '<button type="button" class="mc-conv-item' + (active ? ' is-active' : '') + '" data-action="conversation-open" data-id="' + esc(c.id) + '"' + (active ? ' aria-current="true"' : '') + '>' +
        '<span class="mc-av ' + avatarClass(c.name || c.id) + '" aria-hidden="true">' + esc(initials(c.name)) + '</span>' +
        '<span class="mc-conv-main">' +
          '<span class="mc-conv-top"><span class="mc-conv-name">' + esc(c.name) + '</span></span>' +
          '<span class="mc-conv-snip">' + esc(snip) + '</span>' +
          (tags ? '<span class="mc-conv-tags">' + tags + '</span>' : '') +
        '</span>' +
        '<span class="mc-conv-side">' +
          '<span class="mc-conv-time">' + esc(fmtConvTime(c.updated_at)) + '</span>' +
          (c.unread > 0 ? '<span class="mc-conv-badge">' + esc(c.unread) + '</span>' : '') +
          (c.assignee ? '<span class="mc-assignee" title="Assigned to ' + esc(c.assignee) + '">' + esc(c.assignee) + '</span>' : '') +
        '</span>' +
      '</button>';
    }).join('') + moreConversationsButton();
  }
  function moreConversationsButton() {
    return state.inbox.moreConversations ? '<button type="button" class="mc-chat-earlier" data-action="conversations-more">Load older conversations</button>' : '';
  }
  function loadMoreConversations(button) {
    if (button) button.disabled = true;
    var offset = state.inbox.conversations.length;
    get('/api/admin/conversations?limit=80&offset=' + offset).then(function (d) {
      var rows = (d.conversations || []).map(parseConv), ids = {};
      state.inbox.conversations.forEach(function (c) { ids[c.id] = true; });
      rows.forEach(function (c) { if (!ids[c.id]) { state.inbox.conversations.push(c); ids[c.id] = true; } });
      state.inbox.moreConversations = rows.length === 80;
      renderConvList();
    }).catch(function (e) { showToast(e.message, true); if (button) button.disabled = false; });
  }
  function composerHtml(conv) {
    var chips = [
      ['Clinic hours', 'Our evening OPD runs 6–10 PM, Monday to Saturday. Which evening would suit you?'],
      ['Parking', 'There is free patient parking behind the clinic — the entrance is on the side next to the pharmacy.'],
      ['What to bring', 'Please bring any previous prescriptions, reports and a list of medicines you currently take.'],
      ['Reschedule', 'No problem — which evening this week works for you instead?']
    ];
    return '<div class="mc-ai-box" id="mcAiBox" hidden></div>' +
      '<div class="mc-composer">' +
      '<div class="mc-composer-tools">' +
        '<button type="button" class="mc-ai-btn" data-action="chat-ai">' + icon('spark') + ' <span>Analyse &amp; draft reply</span></button>' +
        '<span class="mc-ai-hint">On-device analysis · you confirm before sending</span>' +
      '</div>' +
      '<div class="mc-chips">' + chips.map(function (c) { return '<button type="button" class="mc-chip" data-chip="' + esc(c[1]) + '">' + icon('spark') + esc(c[0]) + '</button>'; }).join('') + '</div>' +
      '<div class="mc-compose-row">' +
        '<button type="button" class="mc-compose-icon" data-action="chat-attach" aria-label="Attachment options" title="Attachments are shared from WhatsApp">' + icon('paperclip') + '</button>' +
        '<input type="text" class="mc-compose-input" data-ch-input placeholder="Message ' + esc(firstName(conv.name)) + '…" aria-label="Message ' + esc(conv.name) + '" autocomplete="off">' +
        '<button type="button" class="mc-send-btn" data-action="chat-send" aria-label="Send message" title="Send">' + icon('send') + '</button>' +
      '</div>' +
    '</div>';
  }
  function isMobileChat() {
    try { return window.matchMedia('(max-width: 960px)').matches; } catch (_) { return window.innerWidth <= 960; }
  }
  function pinChatToLatest(body) {
    if (!body || !document.contains(body)) return;
    var token = body.__pinToken = (body.__pinToken || 0) + 1;
    body.scrollTop = body.scrollHeight;
    var applied = body.__pinApplied = body.scrollTop, frames = 0;
    function settle() {
      var b = $('#mcChatBody');
      if (!b || b !== body || b.__pinToken !== token || !document.contains(b)) return;
      var gap = b.scrollHeight - b.scrollTop - b.clientHeight;
      // A far-away change with room left to scroll means the user scrolled up; stop pinning.
      if (Math.abs(b.scrollTop - applied) > 4 && gap > 40) return;
      if (frames >= 6) return;
      frames++;
      b.scrollTop = b.scrollHeight;
      applied = b.__pinApplied = b.scrollTop;
      window.requestAnimationFrame(settle);
    }
    window.requestAnimationFrame(settle);
  }
  function scrollChatToBottom(behavior) {
    var body = $('#mcChatBody'); if (!body) return;
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
    window.requestAnimationFrame(function () {
      if (!body || !document.contains(body)) return;
      if (behavior === 'smooth' && !reduce && body.scrollTo) body.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
      else { body.scrollTop = body.scrollHeight; window.requestAnimationFrame(function () { var b = $('#mcChatBody'); if (b && document.contains(b)) b.scrollTop = b.scrollHeight; }); }
    });
  }
  function renderAiBox() {
    var box = $('#mcAiBox'); if (!box) return;
    var conv = selectedConv();
    var ai = state.inbox.ai;
    if (!conv || !ai || ai.convId !== conv.id || !ai.result) { box.hidden = true; box.innerHTML = ''; return; }
    var r = ai.result;
    var points = (r.points || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    box.hidden = false;
    box.innerHTML = '<div class="mc-ai-head"><span class="mc-ai-title">' + icon('spark') + ' Message analysis</span>' +
      '<button type="button" class="mc-flow-arrow" data-action="chat-ai-close" aria-label="Dismiss analysis" title="Dismiss">' + icon('x') + '</button></div>' +
      '<div class="mc-ai-tags">' +
        '<span class="mc-ai-tag is-intent">' + esc(r.intentLabel || r.intent) + '</span>' +
        '<span class="mc-ai-tag">' + esc(r.languageLabel || r.language) + '</span>' +
        '<span class="mc-ai-tag is-' + esc(r.urgency || 'low') + '">Urgency: ' + esc(r.urgency || 'low') + '</span>' +
        '<span class="mc-ai-tag">Tone: ' + esc(r.sentimentLabel || r.sentiment || 'neutral') + '</span>' +
        '<span class="mc-ai-tag is-source">' + esc(r.source === 'on-device' ? 'on-device AI' : (r.source || 'AI')) + '</span>' +
      '</div>' +
      '<p class="mc-ai-summary">' + esc(r.summary || '') + '</p>' +
      (points ? '<ul class="mc-ai-points">' + points + '</ul>' : '') +
      '<p class="mc-ai-note">Suggested reply inserted into the box below. Edit it if needed — nothing is sent until you confirm.</p>';
  }
  var olderObserver = null;
  function renderChatPanel(keepScroll) {
    if (olderObserver) { olderObserver.disconnect(); olderObserver = null; }
    var panel = $('#mcChatPanel'); if (!panel) return;
    var conv = selectedConv();
    if (!conv) {
      panel.innerHTML = '<div class="mc-chat-body"><div class="mc-chat-empty">' +
        '<span class="mc-chat-empty-ic" aria-hidden="true">' + icon('chat') + '</span>' +
        '<strong>Pick a conversation</strong><span>Choose a chat on the left to read messages and reply from the clinic desk.</span>' +
      '</div></div>';
      return;
    }
    var previousBody = $('#mcChatBody');
    var prevHeight = previousBody ? previousBody.scrollHeight : 0;
    var prevTop = previousBody ? previousBody.scrollTop : 0;
    var anchorIdx = null, anchorOffset = 0;
    if (keepScroll && previousBody) {
      var pbRect = previousBody.getBoundingClientRect();
      var pbs = previousBody.querySelectorAll('.mc-bubble[data-mi]');
      for (var ai = 0; ai < pbs.length; ai++) {
        var ar = pbs[ai].getBoundingClientRect();
        if (ar.bottom > pbRect.top + 1) {
          anchorIdx = pbs[ai].getAttribute('data-mi');
          anchorOffset = ar.top - pbRect.top;
          break;
        }
      }
    }
    var wa = conv.phone ? waLink(conv.phone) : '';
    var head = '<div class="mc-chat-head">' +
      '<button type="button" class="mc-flow-arrow mc-chat-back" data-action="conversation-back" aria-label="Back to chats" title="Back to chats">' + icon('chevronLeft') + '</button>' +
      '<span class="mc-av ' + avatarClass(conv.name || conv.id) + '" aria-hidden="true">' + esc(initials(conv.name)) + '</span>' +
      '<div class="mc-chat-title"><strong>' + esc(conv.name) + '</strong><small>' + esc((conv.phone ? conv.phone + ' · ' : '') + (conv.channel === 'whatsapp' ? 'WhatsApp' : conv.channel === 'clinic' ? 'Clinic inbox' : 'Website chat') + ' · ' + conv.msg_count + ' messages') + '</small></div>' +
      (wa ? '<a class="mc-flow-arrow" href="' + esc(wa) + '" target="_blank" rel="noopener noreferrer" title="Open WhatsApp" aria-label="Open WhatsApp chat with ' + esc(conv.name) + '">' + icon('wa') + '</a>' : '') +
      '<button type="button" class="mc-flow-arrow" data-action="conversation" data-id="' + esc(conv.id) + '" title="Open transcript" aria-label="Open full transcript">' + icon('file') + '</button>' +
      '<button type="button" class="mc-flow-arrow mc-chat-close-desktop" data-action="conversation-close" title="Close conversation" aria-label="Close conversation">' + icon('x') + '</button>' +
    '</div>';

    var bodyInner = '';
    var msgs = convMessages(conv);
    if (state.inbox.loadingId === conv.id) {
      bodyInner = '<div class="mc-chat-empty"><span class="adm-spinner" aria-hidden="true"></span>Loading messages…</div>';
    } else if (!msgs) {
      bodyInner = '<div class="mc-chat-empty"><strong>No messages loaded</strong><span>Reconnect to load this conversation.</span></div>';
    } else if (!msgs.length) {
      bodyInner = '<div class="mc-chat-empty"><strong>No messages yet</strong><span>Use the box below to start the conversation.</span></div>';
    } else {
      var limit = Number(state.inbox.renderLimit[conv.id] || 60);
      var start = Math.max(0, msgs.length - limit);
      var visible = msgs.slice(start);
      var html = '';
      if (start > 0 || (state.inbox.older && state.inbox.older[conv.id])) {
        var step = Math.min(start, 60);
        html += '<button type="button" class="mc-chat-earlier" data-action="chat-older">' + (step ? 'Load ' + step + ' earlier message' + (step === 1 ? '' : 's') : 'Load earlier messages') + '</button>';
      }
      var lastDay = '';
      var unreadN = Number(conv.unread || 0) || visible.filter(function (m) { return m.unread; }).length;
      var dividerDone = false;
      visible.forEach(function (m, vi) {
        var dl = dayLabelFor(m.created_at);
        if (dl !== lastDay) { html += '<div class="mc-chat-day">' + esc(dl) + '</div>'; lastDay = dl; }
        if (m.unread && !dividerDone) {
          html += '<div class="mc-chat-unread"><span>' + esc(unreadN) + ' unread message' + (unreadN > 1 ? 's' : '') + '</span></div>';
          dividerDone = true;
        }
        if (m.role === 'system') {
          var bodyText = String(m.body || '');
          var isWaNotif = /^WhatsApp \[([a-z_]+)\]/i.exec(bodyText) || (m.source_key && String(m.source_key).indexOf('notification:') === 0);
          var waStat = isWaNotif && typeof isWaNotif === 'object' ? isWaNotif[1].toLowerCase() : '';
          var evCls = 'mc-bubble is-system' + (waStat === 'failed' ? ' is-wa-failed' : (waStat === 'sent' || waStat === 'delivered' || waStat === 'read') ? ' is-wa-sent' : waStat === 'queued' ? ' is-wa-queued' : '');
          var evLabel = isWaNotif ? ('WhatsApp update' + (waStat ? ' · ' + waStat : '')) : 'Appointment update';
          html += '<div class="' + evCls + '" data-mi="' + (start + vi) + '"><small class="mc-sys-label">' + esc(evLabel) + '</small><p>' + esc(bodyText.replace(/^WhatsApp \[[a-z_]+\]\s*/i, '')) + '</p>' +
            '<div class="mc-bubble-time">' + esc(fmtClock(m.created_at)) + '</div></div>';
          return;
        }
        var out = m.role !== 'user';
        html += '<div class="mc-bubble ' + (out ? 'is-out' : 'is-in') + '" data-mi="' + (start + vi) + '"><p>' + esc(m.body) + '</p>' +
          '<div class="mc-bubble-time">' + esc(fmtClock(m.created_at)) + (out ? icon('checks') : '') + '</div></div>';
      });
      visible.forEach(function (m) { if (m.unread) delete m.unread; });
      bodyInner = html;
    }
    panel.innerHTML = head + '<div class="mc-chat-body" id="mcChatBody">' + bodyInner + '</div>' + composerHtml(conv);
    var earlier = $('.mc-chat-earlier'), chatBody = $('#mcChatBody');
    function restoreAnchor(body) {
      if (!body || anchorIdx == null || !document.contains(body)) return;
      var el = body.querySelector('.mc-bubble[data-mi="' + anchorIdx + '"]');
      if (!el) return;
      var br = body.getBoundingClientRect(), er = el.getBoundingClientRect();
      var delta = (er.top - br.top) - anchorOffset;
      if (Math.abs(delta) > 0.5) body.scrollTop = Math.max(0, body.scrollTop + delta);
    }
    // Position the transcript before observing the "earlier" button so a fresh
    // chat opens at the latest message and never auto-loads history from the top.
    if (chatBody && msgs && msgs.length) {
      if (keepScroll && previousBody) {
        if (anchorIdx != null) { chatBody.scrollTop = prevTop; restoreAnchor(chatBody); }
        else chatBody.scrollTop = Math.max(0, chatBody.scrollHeight - prevHeight + prevTop);
      } else pinChatToLatest(chatBody);
    }
    function observeEarlier() {
      var body = $('#mcChatBody'), btn = $('.mc-chat-earlier');
      if (!body || !btn || !document.contains(body) || !('IntersectionObserver' in window)) return;
      olderObserver = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; }) && state.inbox.selected === conv.id) {
          if (olderObserver) olderObserver.disconnect();
          loadEarlierMessages();
        }
      }, { root: body, rootMargin: '0px' });
      olderObserver.observe(btn);
    }
    if (keepScroll && previousBody) {
      // content-visibility:auto changes estimated heights between passes, so keep
      // the scrolled-to bubble anchored instead of using a scrollHeight delta.
      window.requestAnimationFrame(function () {
        var nb = $('#mcChatBody'); if (!nb || !document.contains(nb)) return;
        restoreAnchor(nb);
        window.requestAnimationFrame(function () {
          var nb2 = $('#mcChatBody'); if (!nb2 || !document.contains(nb2)) return;
          restoreAnchor(nb2);
          observeEarlier();
        });
      });
    } else observeEarlier();
    renderAiBox();
    var aiInput = $('[data-ch-input]');
    if (aiInput && state.inbox.ai && state.inbox.ai.convId === conv.id && state.inbox.ai.draft && !aiInput.value) aiInput.value = state.inbox.ai.draft;
    if (aiInput) refreshSendState();
  }
  function loadEarlierMessages() {
    var conv = selectedConv(); if (!conv || state.inbox.loadingOlder) return;
    var msgs = state.inbox.msgs[conv.id] || [], limit = Number(state.inbox.renderLimit[conv.id] || 60);
    if (msgs.length > limit) {
      state.inbox.renderLimit[conv.id] = limit + 60; renderChatPanel(true); return;
    }
    if (!msgs.length || !state.inbox.older || !state.inbox.older[conv.id]) return;
    state.inbox.loadingOlder = true;
    get('/api/admin/conversations/' + encodeURIComponent(conv.id) + '?before=' + encodeURIComponent(msgs[0].id)).then(function (d) {
      if (!state.staff || state.inbox.selected !== conv.id) return;
      state.inbox.msgs[conv.id] = (d.messages || []).concat(state.inbox.msgs[conv.id] || []);
      state.inbox.older[conv.id] = !!d.hasOlder;
      state.inbox.renderLimit[conv.id] = limit + 60;
      renderChatPanel(true);
    }).catch(function (e) { showToast(e.message, true); }).finally(function () { state.inbox.loadingOlder = false; });
  }
  function hideChatOverlay() {
    var box = $('#chBody'); if (box) box.classList.remove('is-chat-open');
    document.body.classList.remove('mc-chat-lock');
    state.inbox.pushed = false;
  }
  function openConversation(id, fromTab) {
    var conv = state.inbox.conversations.filter(function (c) { return c.id === id; })[0];
    if (!conv) return;
    var wasClosed = !state.inbox.selected;
    if (state.inbox.selected !== id) state.inbox.ai = null;
    if (fromTab) state.inbox.openedFrom = fromTab;
    else if (wasClosed) state.inbox.openedFrom = 'chats';
    state.inbox.selected = id;
    if (conv.unread > 0) conv.unread = 0;
    var box = $('#chBody');
    if (box && !box.classList.contains('is-chat-open')) {
      box.classList.add('is-chat-open');
      document.body.classList.add('mc-chat-lock');
      if (!state.inbox.pushed) {
        try { history.pushState({ csChat: id }, ''); state.inbox.pushed = true; } catch (_) {}
      }
    }
    renderInboxStats();
    renderConvList();
    if (convMessages(conv)) {
      state.inbox.loadingId = null;
      renderChatPanel();
    } else {
      state.inbox.loadingId = id;
      renderChatPanel();
      ensureConversation(conv, function () {
        if (state.inbox.loadingId === id) state.inbox.loadingId = null;
        if (state.inbox.selected === id) renderChatPanel();
      });
    }
    updateBadges(null, inboxUnread());
  }
  function closeConversationNow() {
    var returnTo = state.inbox.openedFrom && state.inbox.openedFrom !== 'chats' ? state.inbox.openedFrom : '';
    state.inbox.selected = null;
    state.inbox.ai = null;
    state.inbox.loadingId = null;
    state.inbox.openedFrom = 'chats';
    state.inbox.pushed = false;
    hideChatOverlay();
    renderConvList();
    renderChatPanel();
    updateBadges(null, inboxUnread());
    if (returnTo) selectTab(returnTo);
  }
  function closeConversation() {
    if (state.inbox.pushed) {
      try { history.back(); return; } catch (_) {}
    }
    closeConversationNow();
  }
  function runChatAI(btn) {
    var conv = selectedConv(); if (!conv) return;
    var msgs = convMessages(conv) || [];
    if (!msgs.length) { showToast('No patient messages to analyse yet.', true); return; }
    if (!window.CSCrmAI || !window.CSCrmAI.analyze) { showToast('AI drafting is not available in this browser.', true); return; }
    if (btn) { btn.disabled = true; btn.classList.add('is-working'); }
    window.setTimeout(function () {
      try {
        var res = window.CSCrmAI.analyze({ messages: msgs, patientName: conv.name, clinic: { phone: '+91 84214 41704' } });
        state.inbox.ai = { convId: conv.id, result: res, draft: res.suggestedReply || '' };
        var input = $('[data-ch-input]');
        if (input) { input.value = res.suggestedReply || ''; input.classList.add('is-ready'); input.focus(); }
        renderAiBox();
        var send = $('.mc-send-btn'); if (send) send.classList.add('is-ready');
        var aiBtn = $('[data-action="chat-ai"]'); if (aiBtn) { aiBtn.disabled = false; aiBtn.classList.remove('is-working'); }

        showToast('Draft reply ready — review and edit it before sending.');
      } catch (e) {
        if (btn) { btn.disabled = false; btn.classList.remove('is-working'); }
        showToast('Could not analyse the conversation.', true);
      }
    }, 30);
  }
  function confirmSendChat() {
    var conv = selectedConv(); if (!conv) return;
    var input = $('[data-ch-input]'); if (!input) return;
    var text = input.value.trim();
    if (!text) { showToast('Type a message first.', true); input.focus(); return; }
    var cloudReply = state.mode === 'supabase' && state.wa && state.wa.cloudConfigured && (conv.channel === 'whatsapp' || conv.channel === 'clinic') && conv.id.indexOf('phone:') === 0;
    var note = cloudReply ? 'This sends the message through WhatsApp Cloud API. WhatsApp may require an approved template outside the messaging window.' : state.mode === 'supabase' && conv.channel === 'web'
      ? 'This sends the reply to the visitor’s website chat.'
      : conv.phone
      ? 'This saves the reply in the clinic transcript and opens WhatsApp with the text ready — press send there to deliver it to the patient.'
      : (state.mode === 'supabase' ? 'This saves the reply in the clinic conversation transcript.' : 'This saves the reply in the clinic transcript. No phone number is attached, so the reply is also copied to your clipboard.');
    openConfirm('Send reply to ' + esc(conv.name) + '?',
      '<div class="mc-confirm-msg">' + esc(text) + '</div><p class="mc-confirm-note">' + note + '</p>',
      'Confirm &amp; send', function () { return deliverChat(conv, text); });
  }
  function deliverChat(conv, text) {
    var sendBtn = $('.mc-send-btn'); if (sendBtn) sendBtn.classList.add('is-sending');
    var cloudReply = state.mode === 'supabase' && state.wa && state.wa.cloudConfigured && (conv.channel === 'whatsapp' || conv.channel === 'clinic') && conv.id.indexOf('phone:') === 0;
    var link = !cloudReply && conv.phone && !(state.mode === 'supabase' && conv.channel === 'web') ? waLink(conv.phone, text) : '';
    var win = link ? window.open(link, '_blank', 'noopener') : null;
    var save = post('/api/admin/conversations/' + encodeURIComponent(conv.id) + '/messages', { body: text, whatsapp: !!cloudReply });
    return save.then(function (d) {
      var msg = (d && d.message) || { role: 'assistant', body: text, created_at: new Date().toISOString() };
      var list = convMessages(conv) || [];
      list.push(msg);
      state.inbox.msgs[conv.id] = list;
      conv.msg_count = Number(conv.msg_count || 0) + 1;
      conv.last_body = text; conv.last_role = 'assistant'; conv.updated_at = msg.created_at || new Date().toISOString();
      if (conv.raw) {
        conv.raw.msg_count = conv.msg_count; conv.raw.last_body = text; conv.raw.last_role = 'assistant'; conv.raw.updated_at = conv.updated_at;
      }
      state.inbox.ai = null;
      var input = $('[data-ch-input]');
      if (input) { input.value = ''; input.classList.remove('is-ready'); }
      closeModal();
      renderInboxStats();
      renderConvList();
      renderChatPanel();
      if (link) {
        if (win) showToast('Reply saved to the transcript. WhatsApp opened — press send there to deliver it.');
        else showToast('Reply saved. Allow pop-ups or use the WhatsApp button in the chat header to deliver it.', true);
      } else if (state.mode === 'supabase') {
        showToast(cloudReply ? 'WhatsApp accepted the message.' : 'Reply saved to the conversation transcript.');
      } else {
        clipboard(text).then(function () { showToast('Reply saved and copied — paste it into your WhatsApp chat.'); }).catch(function () { showToast('Reply saved to the transcript.', true); });
      }
    }).catch(function (e) {
      if (sendBtn) sendBtn.classList.remove('is-sending');
      showToast(e.message || 'Could not save the reply.', true);
      throw e;
    });
  }
  function renderTranscript(sessionId, msgs) {
    openModal('Conversation transcript', '<p class="adm-note">Session ' + esc(sessionId) + '</p><div class="adm-transcript">' + (msgs || []).map(function (m) {
      return '<article class="adm-bubble is-' + esc(m.role) + '"><small>' + esc(m.role === 'user' ? 'Visitor' : m.role === 'system' ? 'Appointment / WhatsApp' : 'Assistant') + ' · ' + esc(fmtStamp(m.created_at)) + '</small><p>' + esc(m.body) + '</p></article>';
    }).join('') + '</div>');
  }

  /* ---------- Schedule ---------- */
  function parseHM(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  }
  function hhmm(min) { return pad2(Math.floor(min / 60) % 24) + ':' + pad2(min % 60); }
  function hourLabel(min) {
    var h = Math.floor(min / 60), m = min % 60;
    var period = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + (m ? ':' + pad2(m) : '') + ' ' + period;
  }
  function opdTimes() {
    var s = state.sch.settings || {};
    var startMin = parseHM(s.opd_start || '18:00');
    var endMin = parseHM(s.opd_end || '22:00');
    if (endMin <= startMin) endMin = startMin + 240;
    var slot = Number(s.slot_minutes || 30);
    if (!(slot > 0)) slot = 30;
    return { startMin: startMin, endMin: endMin, slot: slot };
  }
  function ensureSchState() {
    var td = todayIso();
    if (!state.sch.weekStart) state.sch.weekStart = startOfWeekIso(td);
    if (!state.sch.selectedDate) state.sch.selectedDate = td;
    if (!state.sch.view) state.sch.view = 'week';
  }
  function isHoliday(iso) {
    return (state.sch.holidays || []).filter(function (h) { return h.date === iso; })[0] || null;
  }
  function renderSchedule() {
    var root = $('#schRoot'); if (!root) return;
    ensureSchState();
    var HOUR_H = 68;
    var opts = opdTimes();
    var viewStartMin = Math.max(0, opts.startMin - 240);
    var viewEndMin = opts.endMin;
    var totalMin = Math.max(60, viewEndMin - viewStartMin);
    var totalPx = Math.round(totalMin / 60 * HOUR_H);
    var prePx = Math.round((opts.startMin - viewStartMin) / 60 * HOUR_H);
    var td = todayIso();
    var appts = (state.sch.appts || []).filter(function (a) { return a.request_type === 'appointment' || a.status !== 'new'; });
    var scheduled = appts.filter(function (a) { return a.status !== 'new'; });
    var weekStart = state.sch.weekStart;
    var weekDates = [];
    for (var i = 0; i < 6; i++) weekDates.push(addDaysIso(weekStart, i));
    var weekEnd = weekDates[5];
    var weekAppts = scheduled.filter(function (a) { return a.date >= weekStart && a.date <= weekEnd; });
    var activeWeek = weekAppts.filter(function (a) { return a.status !== 'cancelled' && a.status !== 'no_show'; });
    var confirmedWeek = activeWeek.filter(function (a) { return a.status === 'confirmed' || a.status === 'in_consult'; });
    var completedWeek = activeWeek.filter(function (a) { return a.status === 'visited' || a.status === 'follow_up'; });
    var pendingAll = (state.sch.appts || []).filter(function (a) { return a.status === 'new'; });
    var todayActive = activeWeek.filter(function (a) { return a.date === td; }).length;
    var confPct = activeWeek.length ? Math.round((confirmedWeek.length / activeWeek.length) * 100) : 0;
    var capacityPerDay = Math.max(1, Math.floor((opts.endMin - opts.startMin) / opts.slot));

    var statsHtml = '<div class="mc-stat-grid">' +
      statCard('calendar', '', 'Booked this week', activeWeek.length, todayActive + ' today', '') +
      statCard('check', 'is-sky', 'Confirmed', confPct + '%', confirmedWeek.length + ' upcoming', 'is-sky') +
      statCard('activity', 'is-amber', 'Completed', completedWeek.length, 'seen this week', 'is-amber') +
      statCard('message', 'is-lilac', 'New requests', pendingAll.length, 'awaiting reply', 'is-plain') +
    '</div>';

    var barHtml = '<div class="mc-doc-row">' +
      '<div class="mc-doc-pills">' +
        '<span class="mc-doc-pill is-active"><i></i> Dr. Sejal More</span>' +
        '<span class="mc-doc-pill">' + icon('clock') + ' OPD ' + esc(fmtTime(hhmm(opts.startMin))) + ' – ' + esc(fmtTime(hhmm(opts.endMin))) + '</span>' +
      '</div>' +
      '<label class="mc-switch"><input type="checkbox" data-sch-cancelled' + (state.sch.showCancelled ? ' checked' : '') + '><span class="mc-switch-track" aria-hidden="true"></span><span>Show cancelled</span></label>' +
    '</div>';

    var cols = state.sch.view === 'day'
      ? [{ iso: state.sch.selectedDate, dow: DAY_SHORT[parseIso(state.sch.selectedDate).getDay()], num: parseIso(state.sch.selectedDate).getDate() }]
      : weekDates.map(function (iso) { var d = parseIso(iso); return { iso: iso, dow: DAY_SHORT[d.getDay()], num: d.getDate() }; });
    var rangeLabel = state.sch.view === 'day'
      ? fmtDateLong(state.sch.selectedDate)
      : ('Week of ' + fmtDateShort(weekDates[0]) + ' – ' + fmtDateShort(weekDates[5]));

    var headCells = cols.map(function (c) {
      var hol = isHoliday(c.iso);
      var count = hol ? 0 : activeWeek.filter(function (a) { return a.date === c.iso; }).length;
      var pct = Math.min(100, Math.round((count / capacityPerDay) * 100));
      var cls = 'mc-cal-dayhead' + (c.iso === state.sch.selectedDate ? ' is-selected' : '') + (c.iso === td ? ' is-today' : '');
      return '<button type="button" class="' + cls + '" data-cal-day="' + esc(c.iso) + '" title="Open ' + esc(fmtDate(c.iso)) + '">' +
        '<div class="mc-cal-dow">' + esc(c.dow) + (c.iso === td ? ' · Today' : '') + '</div>' +
        '<div class="mc-cal-date">' + esc(c.num) + '</div>' +
        '<div class="mc-cal-daymeta">' + (hol ? 'Closed' : (count + ' booked')) + '</div>' +
        '<div class="mc-cal-daybar"><i style="width:' + pct + '%"></i></div>' +
      '</button>';
    }).join('');

    var timesHtml = '<div class="mc-cal-times" style="height:' + totalPx + 'px" aria-hidden="true">';
    for (var m = viewStartMin; m <= viewEndMin; m += 60) {
      timesHtml += '<span class="mc-cal-time" style="top:' + Math.round((m - viewStartMin) / 60 * HOUR_H) + 'px">' + esc(hourLabel(m)) + '</span>';
    }
    timesHtml += '</div>';

    var colHtml = cols.map(function (c) {
      var hol = isHoliday(c.iso);
      var inner = '';
      if (hol) {
        inner += '<div class="mc-cal-band is-full" style="top:0;height:' + totalPx + 'px"><span>CLOSED · ' + esc(hol.reason || 'Clinic holiday') + '</span></div>';
      } else {
        if (prePx > 0) inner += '<div class="mc-cal-band" style="top:0;height:' + prePx + 'px"><span>Opens ' + esc(fmtTime(hhmm(opts.startMin))) + '</span></div>';
        scheduled.forEach(function (a) {
          if (a.date !== c.iso) return;
          if (!state.sch.showCancelled && (a.status === 'cancelled' || a.status === 'no_show')) return;
          if (a.status === 'new') return;
          var sMin = parseHM(a.time);
          if (!sMin && a.time !== '00:00') return;
          var eMin = sMin + opts.slot;
          if (eMin <= viewStartMin || sMin >= viewEndMin) return;
          var top = Math.round((Math.max(sMin, viewStartMin) - viewStartMin) / 60 * HOUR_H);
          var h = Math.max(22, Math.round((Math.min(eMin, viewEndMin) - Math.max(sMin, viewStartMin)) / 60 * HOUR_H) - 3);
          var label = a.name || 'Patient';
          var sub = fmtTime(a.time) + ' · ' + shortStatus(a.status);
          inner += '<button type="button" class="mc-cal-event st-' + esc(a.status) + '" style="top:' + top + 'px;height:' + h + 'px" data-action="appointment" data-id="' + esc(a.id) + '" title="' + esc(label + ' · ' + sub + ' · ' + concernLabel(a.concern)) + '">' +
            '<strong>' + esc(label) + '</strong>' + (h >= 40 ? '<span>' + esc(sub) + '</span>' : '') + '</button>';
        });
      }
      return '<div class="mc-cal-col' + (c.iso === td ? ' is-today' : '') + '" style="height:' + totalPx + 'px">' + inner + '</div>';
    }).join('');

    var legend = '<div class="mc-cal-legend">' +
      '<span class="mc-legend-item"><i class="mc-legend-dot is-confirmed"></i> Confirmed</span>' +
      '<span class="mc-legend-item"><i class="mc-legend-dot is-in_consult"></i> In consult</span>' +
      '<span class="mc-legend-item"><i class="mc-legend-dot is-visited"></i> Seen / follow-up</span>' +
      '<span class="mc-legend-item"><i class="mc-legend-dot is-cancelled"></i> Cancelled / no-show</span>' +
      '<span class="mc-legend-note">' + esc(fmtTime(hhmm(opts.startMin)) + ' – ' + fmtTime(hhmm(opts.endMin)) + ' · ' + opts.slot + ' min slots') + '</span>' +
    '</div>';

    var calHtml = '<section class="mc-cal-card" aria-label="Clinic calendar">' +
      '<div class="mc-cal-head">' +
        '<div><div class="mc-cal-title-row"><h2>' + esc(rangeLabel) + '</h2><span class="mc-cal-pill">Evening OPD</span></div>' +
        '<p class="mc-cal-sub">Dr. Sejal More · live clinic diary</p></div>' +
        '<div class="mc-cal-tools">' +
          '<button type="button" class="mc-cal-navbtn" data-cal-nav="-1" aria-label="Previous ' + (state.sch.view === 'day' ? 'day' : 'week') + '">' + icon('chevronLeft') + '</button>' +
          '<button type="button" class="mc-cal-today-btn" data-cal-today>Today</button>' +
          '<button type="button" class="mc-cal-navbtn" data-cal-nav="1" aria-label="Next ' + (state.sch.view === 'day' ? 'day' : 'week') + '">' + icon('chevronRight') + '</button>' +
          '<div class="mc-cal-seg" role="tablist" aria-label="Calendar view">' +
            '<button type="button" class="mc-cal-segbtn' + (state.sch.view === 'day' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.sch.view === 'day') + '" data-cal-view="day">Day</button>' +
            '<button type="button" class="mc-cal-segbtn' + (state.sch.view === 'week' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.sch.view === 'week') + '" data-cal-view="week">Week</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="mc-cal-scroll"><div class="mc-cal' + (state.sch.view === 'day' ? ' is-day' : '') + '" style="--hour-h:' + HOUR_H + 'px">' +
        '<div class="mc-cal-corner"></div>' + headCells + timesHtml + colHtml +
      '</div></div>' + legend +
    '</section>';

    root.innerHTML = statsHtml + barHtml + calHtml;
  }
  function renderRequests(d) {
    var target = $('#rqBody'); if (!target) return;
    var rows = (d && d.appointments) || [];
    if (!rows.length) {
      target.innerHTML = '<div class="adm-empty" style="grid-column:1/-1">No requests match these filters.</div>';
      return;
    }
    target.innerHTML = rows.map(function (a) {
      var flexible = a.request_type === 'availability';
      var st = a.status || 'new';
      var actions = '<button class="btn btn-sm btn-ghost" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Details</button>';
      if (st === 'new') {
        if (flexible) actions += '<button class="btn btn-sm btn-primary" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Choose slot</button>';
        else actions += '<button class="btn btn-sm btn-primary" type="button" data-action="confirm" data-id="' + esc(a.id) + '">Confirm</button>';
      }
      actions += '<button class="btn btn-sm btn-quiet" type="button" data-action="patient" data-id="' + esc(a.patient_id || '') + '">Record</button>';
      return '<article class="mc-req-card">' +
        '<div class="mc-req-top"><span class="mc-av ' + avatarClass(a.name || a.id) + '" aria-hidden="true">' + esc(initials(a.name)) + '</span>' +
          '<div class="mc-req-name"><strong>' + esc(a.name || 'Patient') + '</strong><small>#' + esc(a.ref || a.id) + ' · ' + esc(concernLabel(a.concern)) + '</small></div>' +
          '<span class="adm-status st-' + esc(st) + '">' + esc(shortStatus(st)) + '</span></div>' +
        '<div class="mc-req-meta">' +
          '<span>Date<strong>' + esc(fmtDate(a.date)) + '</strong></span>' +
          '<span>Time<strong>' + esc(flexible ? 'Flexible' : fmtTime(a.time)) + '</strong></span>' +
          '<span>Mobile<strong>' + esc(a.phone || '—') + '</strong></span>' +
          '<span>Received<strong>' + esc(fmtShortDate(a.created_at)) + '</strong></span>' +
        '</div>' +
        (a.availability ? '<div class="mc-camp-note">' + icon('clock') + '<span>' + esc(a.availability) + '</span></div>' : '') +
        '<div class="mc-req-foot">' + actions + '</div>' +
      '</article>';
    }).join('');
  }
  function loadRequests() {
    var target = $('#rqBody'); busy(target, 'Loading appointment requests…');
    ensureSchState();
    var p = new URLSearchParams();
    if ($('#rqQ') && $('#rqQ').value.trim()) p.set('q', $('#rqQ').value.trim());
    if ($('#rqStatus') && $('#rqStatus').value) p.set('status', $('#rqStatus').value);
    if ($('#rqDate') && $('#rqDate').value) p.set('date', $('#rqDate').value);
    var jobs = [get('/api/admin/appointments?' + p.toString()), get('/api/admin/appointments?limit=500')];
    jobs.push(state.sch.settings ? Promise.resolve(null) : get('/api/admin/settings').catch(function () { return null; }));
    jobs.push(state.sch.holidaysLoaded ? Promise.resolve(null) : get('/api/admin/holidays').catch(function () { return null; }));
    Promise.all(jobs).then(function (res) {
      renderRequests(res[0]);
      state.sch.appts = (res[1] && res[1].appointments) || [];
      if (res[2] && res[2].settings) state.sch.settings = res[2].settings;
      if (res[3] && res[3].holidays) { state.sch.holidays = res[3].holidays; state.sch.holidaysLoaded = true; }
      if (el.scheduleWarn) el.scheduleWarn.hidden = !state.sch.settings || state.sch.settings.schedule_configured === '1';
      renderSchedule();
    }).catch(function (e) { errorBox(target, e.message); });
  }

  /* ---------- Campaigns ---------- */
  var TEMPLATE_KINDS = [
    { name: 'appointment_received', category: 'utility', title: 'Appointment request received', body: 'Hello {{1}}, your appointment request {{2}} for {{3}} at Srushti Clinic is received. Your slot is NOT confirmed until the clinic replies here.' },
    { name: 'consultation_request_received', category: 'utility', title: 'Consultation request received', body: 'Hello {{1}}, we received consultation request {{2}}. Your availability: {{3}}. The clinic will contact you with an appointment time.' },
    { name: 'appointment_confirmed', category: 'utility', title: 'Appointment confirmed', body: 'Hello {{1}}, your appointment at Srushti Clinic is CONFIRMED for {{2}} at {{3}}. Ref {{4}}. Reply RESCHEDULE or CANCEL if needed.' },
    { name: 'appointment_reminder_24h', category: 'utility', title: 'Appointment reminder · 24 hours', body: 'Reminder: your appointment at Srushti Clinic is tomorrow, {{1}} at {{2}}. Ref {{3}}.' },
    { name: 'appointment_reminder_2h', category: 'utility', title: 'Appointment reminder · 2 hours', body: 'Reminder: your appointment at Srushti Clinic is in about 2 hours ({{1}}, {{2}}). Ref {{3}}.' },
    { name: 'appointment_rescheduled', category: 'utility', title: 'Appointment rescheduled', body: 'Hello {{1}}, your appointment {{2}} has been moved to {{3}} at {{4}} (subject to clinic confirmation).' },
    { name: 'appointment_cancelled', category: 'utility', title: 'Appointment cancelled', body: 'Hello {{1}}, your appointment {{2}} for {{3}} at {{4}} has been cancelled. Message us to book a new slot.' },
    { name: 'aftercare_general', category: 'utility', title: 'Aftercare advice', body: 'Hello {{1}}, gentle aftercare advice for today: keep the area clean and avoid touching it. Contact the clinic on WhatsApp if you notice anything unusual.' },
    { name: 'next_sitting_reminder', category: 'utility', title: 'Next sitting reminder', body: 'Hello {{1}}, it is time to plan your next sitting ({{2}}). Reply BOOK to choose a slot.' },
    { name: 'feedback_request', category: 'utility', title: 'Google review & feedback request', body: 'Hello {{1}}, thank you for visiting Srushti Clinic today. We would truly appreciate your feedback! Please share your experience on Google: {{2}}' },
    { name: 'doctor_new_booking', category: 'utility', title: 'Doctor new-booking alert', body: 'New appointment request {{1}} from {{2}} (+91 {{3}}). Concern: {{4}}. Requested availability or time: {{5}}. Source: {{6}}. Please review and confirm in the clinic desk.' }
  ];
  function groupCampaigns(items) {
    var map = {}, order = [];
    (items || []).forEach(function (n) {
      var k = n.kind || 'note';
      if (!map[k]) { map[k] = { kind: k, items: [] }; order.push(k); }
      map[k].items.push(n);
    });
    order.sort(function (a, b) { return new Date(map[b].items[0].created_at || 0) - new Date(map[a].items[0].created_at || 0); });
    return order.map(function (k) { return map[k]; });
  }
  function loadOutbox() {
    var target = $('#obBody'); busy(target, 'Loading WhatsApp outbox…');
    get('/api/admin/outbox').then(function (d) {
      state.campaign.items = d.items || [];
      state.campaign.wa = d.wa || {};
      if (d.wa) { state.wa = d.wa; setWaBadge(); }
      var cloud = !!(d.wa && d.wa.cloudConfigured);
      var mode = $('#obMode');
      if (mode) {
        mode.textContent = cloud ? 'WhatsApp Cloud API is connected — approved templates can be sent directly from here.' : 'Outbox mode — open each WhatsApp draft from the clinic account, send it, then mark it as sent.';
        mode.className = 'adm-banner ' + (cloud ? 'is-good' : 'is-warn');
      }
      renderOutboxTabs();
      renderOutboxBody();
      updateBadges(state.campaign.items.filter(function (n) { return n.status === 'queued'; }).length);
    }).catch(function (e) { errorBox(target, e.message); });
  }
  function renderOutboxTabs() {
    var tabs = $('#obTabs'); if (!tabs) return;
    var groups = groupCampaigns(state.campaign.items);
    var tab = state.campaign.tab;
    tabs.innerHTML =
      '<button type="button" class="mc-camp-tab' + (tab === 'broadcasts' ? ' is-active' : '') + '" role="tab" aria-selected="' + (tab === 'broadcasts') + '" data-ob-tab="broadcasts">Broadcasts <span>' + groups.length + '</span></button>' +
      '<button type="button" class="mc-camp-tab' + (tab === 'templates' ? ' is-active' : '') + '" role="tab" aria-selected="' + (tab === 'templates') + '" data-ob-tab="templates">Templates <span>' + TEMPLATE_KINDS.length + '</span></button>';
  }
  function campaignTone(kind) {
    if (/reminder/.test(kind)) return { ic: 'clock', cls: 'is-amber' };
    if (/aftercare|feedback/.test(kind)) return { ic: 'heart', cls: 'is-rose' };
    if (/received|confirmed|booking|rescheduled/.test(kind)) return { ic: 'calendar', cls: 'is-mint' };
    return { ic: 'megaphone', cls: '' };
  }
  function campaignCard(g) {
    var queued = g.items.filter(function (n) { return n.status === 'queued'; });
    var sent = g.items.length - queued.length;
    var latest = g.items.slice().sort(byNewest)[0] || {};
    var title = kindTitle(g.kind);
    var tone = campaignTone(g.kind);
    var recipients = {};
    g.items.forEach(function (n) { if (n.recipient && n.recipient !== 'clinic') recipients[n.recipient] = 1; });
    var recCount = Object.keys(recipients).length;
    var statusLabel = queued.length ? (sent ? 'Partially sent' : 'Queued') : 'Sent';
    var badgeCls = queued.length ? 'st-queued' : 'st-sent';
    var foot = '';
    if (queued.length) foot += '<button type="button" class="mc-camp-send" data-action="campaign-send" data-kind="' + esc(g.kind) + '">' + icon('send') + ' Send now</button>';
    else foot += '<span class="adm-status st-sent">All sent</span>';
    foot += '<button type="button" class="btn btn-sm btn-ghost" data-action="copy" data-text="' + esc(latest.body || '') + '">' + icon('copy') + ' Copy text</button>';
    foot += '<button type="button" class="mc-flow-arrow" data-action="campaign-drafts" data-kind="' + esc(g.kind) + '" style="margin-left:auto" title="View messages" aria-label="View messages for ' + esc(title) + '">' + icon('more') + '</button>';
    return '<article class="mc-camp-card">' +
      '<div class="mc-camp-head">' +
        '<span class="mc-camp-ic ' + tone.cls + '">' + icon(tone.ic) + '</span>' +
        '<div class="mc-camp-title"><h2>' + esc(title) + '</h2><span class="mc-camp-slug">' + esc(g.kind) + '</span></div>' +
        '<span class="adm-status ' + badgeCls + '">' + esc(statusLabel) + '</span>' +
      '</div>' +
      '<div class="mc-camp-meta">' +
        '<span>' + icon('users') + '<strong>' + g.items.length + '</strong> message' + (g.items.length === 1 ? '' : 's') + '</span>' +
        '<span>' + icon('send') + '<strong>' + sent + '</strong> sent</span>' +
        '<span>' + icon('clock') + '<strong>' + queued.length + '</strong> queued</span>' +
        (recCount ? '<span>' + icon('phone') + '<strong>' + recCount + '</strong> patient' + (recCount === 1 ? '' : 's') + '</span>' : '') +
        '<span>' + icon('calendar') + 'Latest ' + esc(fmtStamp(latest.created_at)) + '</span>' +
      '</div>' +
      '<div class="mc-camp-note">' + icon('lock') + '<span>' + (queued.length
        ? 'Only patients who agreed to WhatsApp updates are messaged. ' + queued.length + ' draft' + (queued.length === 1 ? '' : 's') + ' waiting in the outbox.'
        : 'Only patients who agreed to WhatsApp updates are messaged. Nothing waiting to send.') + '</span></div>' +
      '<div class="mc-camp-preview"><div class="mc-camp-msg"><div class="mc-camp-msg-title">' + esc(title) + '</div><div class="mc-camp-msg-body">' + esc(latest.body || '') + '</div></div></div>' +
      '<div class="mc-camp-foot">' + foot + '</div>' +
    '</article>';
  }
  function renderOutboxBody() {
    var target = $('#obBody'); if (!target) return;
    if (state.campaign.tab === 'templates') {
      target.innerHTML = TEMPLATE_KINDS.map(function (t) {
        return '<article class="mc-camp-card">' +
          '<div class="mc-camp-head">' +
            '<span class="mc-camp-ic is-mint">' + icon('file') + '</span>' +
            '<div class="mc-camp-title"><h2>' + esc(t.title) + '</h2><span class="mc-camp-slug">' + esc(t.name) + '</span></div>' +
            '<span class="adm-status st-closed">' + esc(t.category) + '</span>' +
          '</div>' +
          '<div class="mc-camp-preview"><div class="mc-camp-msg"><div class="mc-camp-msg-title">' + esc(t.title) + '</div><div class="mc-camp-msg-body">' + esc(t.body) + '</div></div></div>' +
          '<div class="mc-camp-foot"><span class="mc-camp-foot-note">' + icon('lock') + ' Draft wording stored on the server — placeholders like {{1}} are filled per patient when a message is queued.</span>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="copy" data-text="' + esc(t.body) + '">' + icon('copy') + ' Copy</button></div>' +
        '</article>';
      }).join('');
      return;
    }
    var items = state.campaign.items || [];
    var groups = groupCampaigns(items);
    var queued = items.filter(function (n) { return n.status === 'queued'; }).length;
    var sent = items.length - queued;
    var recs = {};
    items.forEach(function (n) { if (n.recipient && n.recipient !== 'clinic') recs[n.recipient] = 1; });
    var statsHtml = '<div class="mc-stat-grid">' +
      statCard('send', '', 'Messages sent', sent, 'from the outbox', '') +
      statCard('clock', 'is-amber', 'Queued drafts', queued, queued ? 'awaiting send' : 'all clear', 'is-amber') +
      statCard('users', 'is-sky', 'Patients reached', Object.keys(recs).length, 'unique numbers', 'is-sky') +
      statCard('megaphone', 'is-lilac', 'Campaign types', groups.length, 'message kinds', 'is-plain') +
    '</div>';
    target.innerHTML = statsHtml + (groups.length
      ? groups.map(campaignCard).join('')
      : '<div class="adm-empty">No WhatsApp messages in the outbox yet. Confirm, reschedule or cancel an appointment to queue one.</div>');
  }
  function findCampaign(kind) {
    return groupCampaigns(state.campaign.items).filter(function (g) { return g.kind === kind; })[0] || null;
  }
  function openCampaignSend(kind) {
    var g = findCampaign(kind); if (!g) return;
    var queued = g.items.filter(function (n) { return n.status === 'queued'; });
    if (!queued.length) return showToast('Nothing queued for this campaign.', true);
    var sent = g.items.length - queued.length;
    var cloud = !!(state.campaign.wa && state.campaign.wa.cloudConfigured);
    var text = '<strong>' + queued.length + ' patient' + (queued.length === 1 ? '' : 's') + '</strong> will get <code>' + esc(kind) + '</code> on WhatsApp. ' +
      (cloud ? 'Approved template messages are sent through the WhatsApp Cloud API.' : 'Outbox mode: this marks the queued drafts as sent — open each WhatsApp draft from the clinic account so patients actually receive the message.') +
      (sent ? ' ' + sent + ' already-sent message' + (sent === 1 ? '' : 's') + ' will not be sent again.' : '');
    openConfirm('Send \u201C' + kindTitle(kind) + '\u201D now?', text, 'Send to ' + queued.length, function () { return sendCampaign(kind); });
  }
  function sendCampaign(kind) {
    var g = findCampaign(kind); if (!g) return Promise.resolve();
    var cloud = !!(state.campaign.wa && state.campaign.wa.cloudConfigured);
    var queued = g.items.filter(function (n) { return n.status === 'queued'; });
    var done = 0, failed = 0;
    return queued.reduce(function (chain, n) {
      return chain.then(function () {
        var useCloud = cloud && n.recipient !== 'clinic' && n.wa_link;
        return post('/api/admin/outbox/' + encodeURIComponent(n.id) + '/' + (useCloud ? 'send' : 'sent'), {}).then(function () {
          done++;
        }, function () { failed++; });
      });
    }, Promise.resolve()).then(function () {
      closeModal();
      var msg;
      if (failed) msg = done + ' updated, ' + failed + ' failed. Please try again.';
      else if (cloud) msg = done + ' WhatsApp message' + (done === 1 ? '' : 's') + ' sent.';
      else msg = done + ' queued draft' + (done === 1 ? '' : 's') + ' marked as sent. Open WhatsApp to deliver them.';
      showToast(msg, failed > 0);
      loadOutbox();
    });
  }
  function openCampaignDrafts(kind) {
    var g = findCampaign(kind);
    if (!g) return showToast('No messages found for this campaign.', true);
    var title = kindTitle(kind);
    var rows = g.items.slice().sort(byNewest).map(function (n) {
      var who = n.recipient === 'clinic' ? 'Clinic alert' : (n.appt_name || 'Patient') + ' · ' + (n.appt_phone || n.recipient || '');
      var actions = '';
      var cloudDraft = !!(state.campaign.wa && state.campaign.wa.cloudConfigured);
      if (n.status === 'queued') {
        if (!cloudDraft) actions += linkButton(n.wa_link, 'Open WhatsApp', 'btn-ghost');
        actions += '<button class="btn btn-sm btn-primary" type="button" data-action="mark-sent" data-id="' + esc(n.id) + '">' + (cloudDraft ? 'Send via WhatsApp' : 'Mark sent') + '</button>';
      }
      return '<div class="adm-list-row"><div><strong>' + esc(who) + '</strong><small>' + esc(fmtStamp(n.created_at)) + '</small></div>' + statusChip(n.status) + actions + '</div>';
    }).join('');
    openModal(title + ' · messages', '<p class="adm-note">' + esc(kind) + ' · ' + g.items.length + ' message' + (g.items.length === 1 ? '' : 's') + '. ' + (state.campaign.wa && state.campaign.wa.cloudConfigured ? 'Cloud API sending is on for approved templates.' : 'Open each WhatsApp draft from the clinic account, then mark it sent.') + '</p><div class="adm-transcript">' + rows + '</div>', document.activeElement);
    el.modal.setAttribute('data-drafts-kind', kind);
  }

  /* ---------- Patients / audit ---------- */
  function loadPatients() {
    var target = $('#ptBody'); busy(target, 'Loading patient records…');
    var q = $('#ptQ').value.trim();
    get('/api/admin/patients' + (q ? '?q=' + encodeURIComponent(q) : '')).then(function (d) {
      var list = d.patients || [];
      target.innerHTML = list.length ? '<div class="mc-people-card">' + list.map(function (p) {
        return '<div class="mc-people-row">' +
          '<span class="mc-av ' + avatarClass(p.name || p.id) + '" aria-hidden="true">' + esc(initials(p.name)) + '</span>' +
          '<div class="mc-people-main"><div class="mc-people-name">' + esc(p.name) + '</div><div class="mc-people-sub">' + esc(p.phone || '—') + '</div></div>' +
          '<div class="mc-people-meta"><span class="mc-people-visits">' + esc(p.visits || 0) + ' visit' + (Number(p.visits || 0) === 1 ? '' : 's') + '</span><span>Updated ' + esc(fmtStamp(p.updated_at)) + '</span></div>' +
          '<button class="btn btn-sm btn-ghost" type="button" data-action="patient" data-id="' + esc(p.id) + '">Open record</button>' +
        '</div>';
      }).join('') + '</div>' : '<div class="adm-empty">No patient records found.</div>';
    }).catch(function (e) { errorBox(target, e.message); });
  }
  function loadAudit() {
    var target = $('#auBody'); busy(target, 'Loading audit log…');
    get('/api/admin/audit').then(function (d) {
      target.innerHTML = (d.entries || []).length ? '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>When</th><th>Staff</th><th>Action</th><th>Record</th><th>Details</th></tr></thead><tbody>' + d.entries.map(function (x) {
        return '<tr><td>' + esc(fmtStamp(x.created_at)) + '</td><td>' + esc(x.actor) + '</td><td><strong>' + esc(x.action) + '</strong></td><td>' + esc(x.entity + (x.entity_id ? ' · ' + x.entity_id : '')) + '</td><td>' + esc(x.detail) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="adm-empty">No staff actions logged yet.</div>';
    }).catch(function (e) { errorBox(target, e.message); });
  }

  /* ---------- Settings ---------- */
  function renderHolidays(list) {
    var target = $('#holidayList'); if (!target) return;
    target.innerHTML = list.length ? list.map(function (h) {
      return '<div class="adm-list-row"><div><strong>' + esc(fmtDate(h.date)) + '</strong><small>' + esc(h.reason || 'Holiday') + '</small></div><button class="btn btn-sm btn-quiet" type="button" data-action="remove-holiday" data-id="' + esc(h.date) + '">Remove</button></div>';
    }).join('') : '<div class="adm-empty">No holidays added.</div>';
  }
  function loadSettings() {
    var target = $('#stBody'); busy(target, 'Loading clinic settings…');
    get('/api/admin/settings').then(function (d) {
      var s = d.settings || {}, profile = d.profile || {}, selected = s.schedule_configured === '1' ? String(s.working_days || '').split(',') : [];
      var days = DAY_NAMES.map(function (name, index) {
        return '<label class="adm-day"><input type="checkbox" name="workingDays" value="' + index + '"' + (selected.indexOf(String(index)) >= 0 ? ' checked' : '') + '><span>' + name + '</span></label>';
      }).join('');
      var html = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Appointment calendar</p><h2>Clinic schedule</h2><p class="adm-note">OPD hours are ' + esc(fmtTime(s.opd_start || '18:00')) + ' to ' + esc(fmtTime(s.opd_end || '22:00')) + '. Choose the confirmed working days to activate public booking.</p></div><span class="adm-status ' + (s.schedule_configured === '1' ? 'st-confirmed' : 'st-new') + '">' + (s.schedule_configured === '1' ? 'Live slots on' : 'Setup required') + '</span></div>' +
        '<form id="admScheduleForm" class="adm-settings-form"><div class="adm-field-row"><label>OPD starts<input name="opd_start" type="time" value="' + esc(s.opd_start || '18:00') + '" required></label><label>OPD ends<input name="opd_end" type="time" value="' + esc(s.opd_end || '22:00') + '" required></label><label>Slot length<select name="slot_minutes"><option value="15"' + (s.slot_minutes === '15' ? ' selected' : '') + '>15 min</option><option value="20"' + (s.slot_minutes === '20' ? ' selected' : '') + '>20 min</option><option value="30"' + (s.slot_minutes === '30' ? ' selected' : '') + '>30 min</option><option value="45"' + (s.slot_minutes === '45' ? ' selected' : '') + '>45 min</option><option value="60"' + (s.slot_minutes === '60' ? ' selected' : '') + '>60 min</option></select></label></div><fieldset class="adm-day-grid"><legend>Working days <span>(select confirmed days)</span></legend>' + days + '</fieldset><div class="adm-field-row"><label>Bookings open up to (days)<input name="max_days_ahead" type="number" min="1" max="90" value="' + esc(s.max_days_ahead || '30') + '"></label><label>Minimum notice (minutes)<input name="lead_minutes" type="number" min="0" max="240" value="' + esc(s.lead_minutes || '30') + '"></label><label>Clinic alert<select name="notify_doctor"><option value="1"' + (s.notify_doctor !== '0' ? ' selected' : '') + '>Add alert to outbox</option><option value="0"' + (s.notify_doctor === '0' ? ' selected' : '') + '>Do not add alert</option></select></label></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save schedule</button><span class="adm-note">Working days must be selected before public booking is enabled.</span></div></form></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">WhatsApp automation</p><h2>Doctor appointment alerts</h2><p class="adm-note">Patient WhatsApp requests are saved in CRM as pending. After Meta setup, new requests can alert the doctor, who confirms them from the clinic desk.</p></div></div><form id="admDoctorWhatsAppForm" class="adm-settings-form"><div class="adm-field-row"><label>Doctor WhatsApp number<input name="doctor_whatsapp" type="tel" inputmode="tel" maxlength="16" value="' + esc(s.doctor_whatsapp || '') + '" placeholder="+91 84214 41704"></label><label>Meta template approval<select name="doctor_template_approved"><option value="0"' + (s.doctor_template_approved === '1' ? '' : ' selected') + '>Not approved yet</option><option value="1"' + (s.doctor_template_approved === '1' ? ' selected' : '') + '>Approved in Meta</option></select></label></div><p class="adm-note">The number is prefilled from your clinic contact. If it is also the WhatsApp Business sender, replace it with a separate doctor number. Only choose Approved in Meta after WhatsApp Manager approves the exact doctor_new_booking template. Cloud API token, phone number ID, app secret, verify token, public webhook and persistent production storage are still required for live inbound automation.</p><div class="adm-actions"><button class="btn btn-primary" type="submit">Save WhatsApp alert settings</button></div></form></section>';
      html += '<div class="adm-two-col"><section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic closures</p><h2>Holidays</h2></div></div><form id="admHolidayForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Optional"></label><button class="btn btn-sm btn-primary">Add holiday</button></form><div id="holidayList" class="adm-stack"><div class="adm-empty">Loading holidays…</div></div></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Daily availability</p><h2>Block a slot</h2></div></div><form id="admBlockForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Time<input name="time" type="time" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Unavailable"></label><button class="btn btn-sm btn-primary">Block slot</button></form><p class="adm-note">Open the day in Schedule after setup to see free and booked times.</p></section></div>';
      var isSupa = state.mode === 'supabase';
      var pwdMin = isSupa ? 8 : 12;
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Sign-in security</p><h2>' + (isSupa ? 'Set or change password' : 'Change password') + '</h2></div></div><form id="admPasswordForm" class="adm-settings-form"><div class="adm-field-row"><label>Current password' + (isSupa ? ' (blank if none set)' : '') + '<input name="current" type="password" autocomplete="current-password"' + (isSupa ? '' : ' required') + ' maxlength="200"></label><label>New password<input name="next" type="password" autocomplete="new-password" required minlength="' + pwdMin + '" maxlength="200"></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" required minlength="' + pwdMin + '" maxlength="200"></label></div><p class="adm-note">' + (isSupa ? 'Sign in with your staff email and password. Use at least 8 characters for your password.' : 'Use at least 12 characters. Other signed-in sessions will be signed out.') + '</p><div class="adm-actions"><button class="btn btn-primary">' + (isSupa ? 'Save password' : 'Update password') + '</button></div></form></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Workflow automation</p><h2>n8n connection</h2><p class="adm-note">' + (isSupa ? 'n8n delivery runs only on the clinic Node server. On this static host a webhook URL can be saved for reference, but delivery stays off.' : 'Connect a workflow you control. Delivery stays off until you save a webhook and enable it.') + '</p></div><span class="adm-status ' + (s.n8n_enabled === '1' ? 'st-confirmed' : 'st-new') + '">' + (isSupa ? 'Unavailable on static host' : (s.n8n_enabled === '1' ? 'Delivery enabled' : (s.n8n_webhook_url ? 'Paused' : 'Not configured'))) + '</span></div>' +
        '<form id="admN8nForm" class="adm-settings-form"><label class="adm-full-field">n8n webhook URL<input name="webhookUrl" type="url" maxlength="500" value="' + esc(s.n8n_webhook_url || '') + '" placeholder="http://localhost:5678/webhook/..." autocomplete="url"></label><label class="adm-full-field">Webhook signing secret<input name="webhookSecret" type="password" maxlength="200" minlength="24" autocomplete="new-password" placeholder="' + (s.n8n_secret_set === '1' ? 'Saved — leave blank to keep it' : (isSupa ? 'Set on the clinic Node server' : 'Optional, at least 24 characters')) + '"' + (isSupa ? ' disabled' : '') + '></label><label class="adm-check"><input name="enabled" type="checkbox" value="1"' + (s.n8n_enabled === '1' && !isSupa ? ' checked' : '') + (isSupa ? ' disabled' : '') + '> Send appointment details to this n8n workflow</label><div class="adm-actions"><button class="btn btn-primary" type="submit">Save n8n settings</button><button class="btn btn-ghost" type="button" data-action="n8n-test"' + (isSupa ? ' disabled title="n8n delivery needs the clinic Node server"' : '') + '>Send test event</button></div></form></section>';
      var profileHtml = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Public website content</p><h2>Doctor profile</h2><p class="adm-note">Update the details shown when a visitor opens the doctor photo.</p></div></div>' +
        '<form id="admProfileForm" class="adm-settings-form"><div class="adm-field-row"><label>Doctor name<input name="name" maxlength="100" value="' + esc(profile.name || '') + '" required></label><label>Degree<input name="degree" maxlength="160" value="' + esc(profile.degree || '') + '"></label><label>Specialisation<input name="specialization" maxlength="200" value="' + esc(profile.specialization || '') + '"></label><label>Experience<input name="experience" maxlength="120" value="' + esc(profile.experience || '') + '" placeholder="e.g. 8 years"></label></div>' +
        '<label class="adm-full-field">Qualifications<textarea name="qualifications" rows="3" maxlength="1200" placeholder="One verified qualification per line">' + esc(profile.qualifications || '') + '</textarea></label><label class="adm-full-field">Areas of focus<textarea name="focusAreas" rows="3" maxlength="700" placeholder="Verified clinical focus areas">' + esc(profile.focusAreas || '') + '</textarea></label><label class="adm-full-field">About the doctor<textarea name="bio" rows="4" maxlength="1800" placeholder="Her story, background and introduction">' + esc(profile.bio || '') + '</textarea></label><label class="adm-full-field">Care approach<textarea name="approach" rows="3" maxlength="1400" placeholder="How the doctor approaches patient care">' + esc(profile.approach || '') + '</textarea></label><label class="adm-full-field">Google Business Profile link<input type="url" name="googleProfileUrl" maxlength="500" value="' + esc(profile.googleProfileUrl || '') + '" placeholder="https://g.page/r/... or Google Maps link"></label>' +
        '<div class="adm-profile-photo"><img id="profilePhotoPreview" src="' + esc(profile.photo || 'public/images/dr-sejal-profile.webp') + '" alt="Doctor profile preview"><label>Replace doctor photo<input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp"></label><span class="adm-note">PNG, JPG or WebP, up to 8 MB.</span></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save doctor profile</button></div></form></section>';
      target.innerHTML = profileHtml + html;
      if (window.CSAdminWA) { try { window.CSAdminWA.mount(target, d); } catch (e) { console.error(e); } }
      if (window.CSAdminContent) { try { window.CSAdminContent.mount(target, d); } catch (e) { console.error(e); } }
      if (window.CSAdminLibrary) { try { window.CSAdminLibrary.mount(target, d); } catch (e) { console.error(e); } }
      get('/api/admin/holidays').then(function (h) { renderHolidays(h.holidays || []); }).catch(function () { renderHolidays([]); });
    }).catch(function (e) { errorBox(target, e.message); });
  }

  /* ---------- Patient / appointment modals ---------- */
  function openPatient(id, opener) {
    if (!id) return showToast('No patient record is attached to this request.', true);
    get('/api/admin/patients/' + encodeURIComponent(id)).then(function (d) {
      var p = d.patient || {};
      var history = (d.appointments || []).length ? d.appointments.map(function (a) {
        return '<div class="adm-list-row"><div><strong>#' + esc(a.ref || a.id) + ' · ' + esc(fmtDate(a.date) + ' · ' + fmtTime(a.time)) + '</strong><small>' + esc(concernLabel(a.concern)) + '</small></div>' + statusChip(a.status) + '</div>';
      }).join('') : '<div class="adm-empty">No appointment history.</div>';
      var sittings = (d.sittings || []).length ? d.sittings.map(function (x) {
        return '<div class="adm-list-row"><div><strong>' + esc(fmtDate(x.sitting_date)) + '</strong><small>' + esc(x.notes || 'Clinic visit') + '</small></div></div>';
      }).join('') : '<div class="adm-empty">No sitting records.</div>';
      openModal('Patient record', '<div class="adm-patient-summary"><div><small>Patient</small><strong>' + esc(p.name) + '</strong></div><div><small>Mobile</small><button type="button" class="btn btn-ghost" data-action="patient-chat" data-phone="' + esc(p.phone) + '">' + esc(p.phone) + '</button></div><div><small>Visits</small><strong>' + esc(p.visits || 0) + '</strong></div><div><small>Added</small><strong>' + esc(fmtStamp(p.created_at)) + '</strong></div></div><h3>Appointments</h3>' + history + '<h3>Sittings</h3>' + sittings, opener);
    }).catch(function (e) { showToast(e.message, true); });
  }
  function openAppointment(id, opener) {
    get('/api/admin/appointments/' + encodeURIComponent(id)).then(function (d) {
      var a = d.appointment || {};
      var flexible = a.request_type === 'availability';
      var options = ['new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'closed', 'cancelled', 'no_show'].map(function (s) {
        var selected = flexible ? s === 'confirmed' : a.status === s;
        return '<option value="' + s + '"' + (selected ? ' selected' : '') + '>' + esc(statusText(s)) + '</option>';
      }).join('');
      var timeField = flexible
        ? '<select name="time" data-request-time required><option value="">Choose a date to load free slots</option></select>'
        : '<input name="time" type="time" value="' + esc(a.time) + '" required>';
      var availabilityNote = a.availability
        ? '<div class="adm-banner ' + (flexible ? 'is-warn' : 'is-good') + '" style="margin:0"><strong>Patient availability:</strong> ' + esc(a.availability) + (flexible ? '<br>Choose an open date and free slot below.' : '') + '</div>'
        : '';
      var html = '<form id="admAppointmentForm" data-id="' + esc(a.id) + '"><div class="adm-patient-summary"><div><small>Patient</small><strong>' + esc(a.name) + '</strong></div><div><small>Mobile</small><a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + '</a></div><div><small>Reference</small><strong>#' + esc(a.ref) + '</strong></div><div><small>Concern</small><strong>' + esc(concernLabel(a.concern)) + '</strong></div></div>' + availabilityNote +
        '<div class="adm-field-row" style="margin-top:10px"><label>Date<input name="date" type="date" value="' + esc(a.date) + '"' + (flexible ? ' data-request-date' : '') + ' required></label><label>' + (flexible ? 'Free slot' : 'Time') + timeField + '</label><label>Status<select name="status">' + options + '</select></label></div><label class="adm-full-field">Clinic notes<textarea name="notes" rows="4" maxlength="1000">' + esc(a.notes || '') + '</textarea></label><label class="adm-check" style="margin-top:8px"><input type="checkbox" name="recordSitting" value="1"> Add a sitting record when marking visited</label><div class="adm-actions"><button class="btn btn-primary" type="submit">' + (flexible ? 'Book and confirm' : 'Save appointment') + '</button><button class="btn btn-ghost" type="button" data-action="patient" data-id="' + esc(a.patient_id) + '">Patient history</button></div></form>' +
        '<h3>Notifications</h3>' + ((d.notifications || []).length ? d.notifications.map(function (n) {
          return '<div class="adm-list-row"><div><strong>' + esc(kindTitle(n.kind || n.template)) + '</strong><small>' + esc(fmtStamp(n.created_at)) + '</small></div>' + statusChip(n.status) + '</div>';
        }).join('') : '<div class="adm-empty">No notifications yet.</div>');
      openModal('Appointment details', html, opener);
      if (flexible) loadRequestBookingSlots(a.date);
    }).catch(function (e) { showToast(e.message, true); });
  }
  function loadRequestBookingSlots(date) {
    var select = $('[data-request-time]'); if (!select) return;
    select.innerHTML = '<option value="">Loading free slots…</option>';
    get('/api/admin/schedule?date=' + encodeURIComponent(date)).then(function (d) {
      var rows = ((d.schedule && d.schedule.slots) || []).filter(function (s) { return s.state === 'free'; });
      select.innerHTML = '<option value="">' + (rows.length ? 'Choose a free time' : 'No free slots on this date') + '</option>' + rows.map(function (s) {
        return '<option value="' + esc(s.time) + '">' + esc(s.label) + '</option>';
      }).join('');
    }).catch(function (e) { select.innerHTML = '<option value="">' + esc(e.message) + '</option>'; });
  }
  function openNewBooking(opener) {
    var date = todayIso();
    openModal('New clinic booking', '<form id="admNewBookingForm"><div class="adm-field-row"><label>Patient name<input name="name" required minlength="2" maxlength="80"></label><label>Mobile number<input name="phone" inputmode="tel" required maxlength="20" placeholder="10-digit mobile"></label><label>Concern<select name="concern"><option value="hair">Hair concern</option><option value="prp">PRP enquiry</option><option value="other">Something else</option></select></label></div><div class="adm-field-row" style="margin-top:10px"><label>Date<input name="date" data-new-date type="date" value="' + esc(date) + '" required></label><label>Available slot<select name="time" data-new-time required><option value="">Loading slots…</option></select></label><label>Request notes<input name="notes" maxlength="500"></label></div><label class="adm-check" style="margin-top:10px"><input type="checkbox" name="consent" value="1" required> Patient agreed to be contacted about this appointment request</label><label class="adm-check"><input type="checkbox" name="confirm" value="1"> Confirm this booking now and queue/send patient notification</label><div class="adm-actions"><button class="btn btn-primary" type="submit">Create booking</button></div></form>', opener);
    loadNewBookingSlots(date);
  }
  function loadNewBookingSlots(date) {
    var select = $('[data-new-time]'); if (!select) return;
    select.innerHTML = '<option value="">Loading slots…</option>';
    get('/api/admin/schedule?date=' + encodeURIComponent(date)).then(function (d) {
      var rows = ((d.schedule && d.schedule.slots) || []).filter(function (s) { return s.state === 'free'; });
      select.innerHTML = '<option value="">' + (rows.length ? 'Choose a time' : 'No available slots') + '</option>' + rows.map(function (s) {
        return '<option value="' + esc(s.time) + '">' + esc(s.label) + '</option>';
      }).join('');
    }).catch(function (e) { select.innerHTML = '<option value="">' + esc(e.message) + '</option>'; });
  }

  /* ---------- Actions (click delegation) ---------- */
  function setFlow(next, id, button) {
    if (button) button.disabled = true;
    patch('/api/admin/appointments/' + encodeURIComponent(id), { status: next }).then(function () {
      var msg = next === 'confirmed' ? 'Checked in — patient moved to the waiting room.'
        : next === 'in_consult' ? 'Patient called in — now in consult.'
        : next === 'visited' ? (state.wa && state.wa.cloudConfigured ? 'Visit finished — Google review request sent on WhatsApp.' : 'Visit finished — Google review request queued in Inbox & Campaigns.') : 'Appointment updated.';
      showToast(msg);
      if (state.tab === 'overview') loadOverview(); else loadTab(state.tab);
    }).catch(function (e) { showToast(e.message, true); if (button) button.disabled = false; });
  }
  function markSent(id, button) {
    if (button) button.disabled = true;
    var cloud = !!(state.campaign.wa && state.campaign.wa.cloudConfigured);
    post('/api/admin/outbox/' + encodeURIComponent(id) + (cloud ? '/send' : '/sent'), {}).then(function () {
      showToast(cloud ? 'WhatsApp message sent.' : 'Notification marked as sent.');
      var kind = el.modal.getAttribute('data-drafts-kind');
      loadOutbox();
      if (kind && !el.modal.hidden) {
        var g = findCampaign(kind);
        if (g) openCampaignDrafts(kind); else closeModal();
      }
    }).catch(function (e) { showToast(e.message, true); if (button) button.disabled = false; });
  }
  function toggleFilterTab(key) {
    state.inbox.filter = key;
    $$('.mc-conv-tab').forEach(function (b) {
      var on = b.getAttribute('data-ch-filter') === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    renderConvList();
  }
  function applyChip(chip) {
    var input = $('[data-ch-input]'); if (!input) return;
    input.value = chip.getAttribute('data-chip') || '';
    input.classList.add('is-ready');
    var send = $('.mc-send-btn'); if (send) send.classList.add('is-ready');
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) {}
  }
  function refreshSendState() {
    var input = $('[data-ch-input]'); if (!input) return;
    var send = $('.mc-send-btn'); if (!send) return;
    var ready = !!input.value.trim();
    send.classList.toggle('is-ready', ready);
    input.classList.toggle('is-ready', ready);
  }

  document.addEventListener('click', function (event) {
    var t = event.target;
    playGesture(event);

    var diaryJump = t.closest('[data-goto-diary]');
    if (diaryJump) {
      event.preventDefault();
      state.scrollToDiary = true;
      if (state.tab === 'overview' && $('#mcDiaryPanel')) {
        state.scrollToDiary = false;
        closeMobileSidebar();
        $('#mcDiaryPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else selectTab('overview');
      return;
    }
    var close = t.closest('[data-modal-close]');
    if (close) { closeModal(); return; }
    var tabEl = t.closest('[data-tab], [data-tab-link]');
    if (tabEl) { event.preventDefault(); selectTab(tabEl.getAttribute('data-tab') || tabEl.getAttribute('data-tab-link')); return; }
    var goto = t.closest('[data-goto]');
    if (goto) { event.preventDefault(); selectTab(goto.getAttribute('data-goto')); return; }
    var exportLink = t.closest('a[href^="/api/admin/export"]');
    if (exportLink && state.mode === 'supabase') { event.preventDefault(); exportCsv(); return; }

    var chFilter = t.closest('[data-ch-filter]');
    if (chFilter) { toggleFilterTab(chFilter.getAttribute('data-ch-filter')); return; }
    var chip = t.closest('[data-chip]');
    if (chip) { applyChip(chip); return; }

    var obTab = t.closest('[data-ob-tab]');
    if (obTab) {
      state.campaign.tab = obTab.getAttribute('data-ob-tab') === 'templates' ? 'templates' : 'broadcasts';
      renderOutboxTabs();
      renderOutboxBody();
      return;
    }
    var calNav = t.closest('[data-cal-nav]');
    if (calNav) {
      ensureSchState();
      var dir = Number(calNav.getAttribute('data-cal-nav')) || 0;
      if (state.sch.view === 'day') {
        state.sch.selectedDate = addDaysIso(state.sch.selectedDate, dir);
        state.sch.weekStart = startOfWeekIso(state.sch.selectedDate);
      } else {
        state.sch.weekStart = addDaysIso(state.sch.weekStart, dir * 7);
        state.sch.selectedDate = state.sch.weekStart;
      }
      renderSchedule();
      return;
    }
    var calToday = t.closest('[data-cal-today]');
    if (calToday) {
      state.sch.selectedDate = todayIso();
      state.sch.weekStart = startOfWeekIso(todayIso());
      renderSchedule();
      return;
    }
    var calView = t.closest('[data-cal-view]');
    if (calView) {
      ensureSchState();
      var v = calView.getAttribute('data-cal-view') === 'day' ? 'day' : 'week';
      if (v === 'day') state.sch.selectedDate = state.sch.weekStart <= todayIso() && todayIso() <= addDaysIso(state.sch.weekStart, 5) ? todayIso() : state.sch.selectedDate;
      state.sch.view = v;
      renderSchedule();
      return;
    }
    var calDay = t.closest('[data-cal-day]');
    if (calDay) {
      state.sch.selectedDate = calDay.getAttribute('data-cal-day');
      state.sch.view = 'day';
      renderSchedule();
      return;
    }

    var btn = t.closest('[data-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    var id = btn.getAttribute('data-id');
    if (action === 'appointment') { openAppointment(id, btn); }
    else if (action === 'patient') { openPatient(id, btn); }
    else if (action === 'flow') { setFlow(btn.getAttribute('data-next') || 'confirmed', id, btn); }
    else if (action === 'patient-chat') {
      get('/api/admin/conversations/by-phone?phone=' + encodeURIComponent(btn.getAttribute('data-phone') || '')).then(function (d) {
        if (!d.conversation) { showToast('No conversation is linked to this phone number yet.', true); return; }
        closeModal();
        state.inbox.pendingConversation = d.conversation;
        state.inbox.pendingOpen = d.conversation.id;
        state.inbox.openedFrom = state.tab;
        selectTab('chats');
      }).catch(function (e) { showToast(e.message, true); });
    }
    else if (action === 'conversation-open') { openConversation(id); }
    else if (action === 'open-chat') {
      state.inbox.pendingOpen = id;
      state.inbox.openedFrom = state.tab === 'overview' ? 'overview' : 'chats';
      selectTab('chats');
    }
    else if (action === 'conversation-back' || action === 'conversation-close') { closeConversation(); }
    else if (action === 'conversation') {
      get('/api/admin/conversations/' + encodeURIComponent(id)).then(function (d) { renderTranscript(d.sessionId || id, d.messages || []); }).catch(function (e) { showToast(e.message, true); });
    }
    else if (action === 'chat-send') {
      if (btn.classList.contains('is-sending')) return;
      confirmSendChat();
    }
    else if (action === 'chat-ai') { runChatAI(btn); }
    else if (action === 'chat-ai-close') { state.inbox.ai = null; renderAiBox(); }
    else if (action === 'chat-older') { loadEarlierMessages(); }
    else if (action === 'conversations-more') { loadMoreConversations(btn); }
    else if (action === 'chat-attach') { showToast('Attachments are shared from the clinic WhatsApp account.'); }
    else if (action === 'confirm') {
      btn.disabled = true;
      patch('/api/admin/appointments/' + encodeURIComponent(id), { status: 'confirmed' }).then(function () {
        showToast('Appointment confirmed.'); loadTab(state.tab);
      }).catch(function (e) { showToast(e.message, true); btn.disabled = false; });
    }
    else if (action === 'campaign-send') { openCampaignSend(btn.getAttribute('data-kind')); }
    else if (action === 'campaign-drafts') { openCampaignDrafts(btn.getAttribute('data-kind')); }
    else if (action === 'mark-sent' || action === 'send-notification') { markSent(id, btn); }
    else if (action === 'confirm-ok') {
      if (typeof state.confirmFn === 'function' && !btn.disabled) {
        btn.disabled = true;
        var orig = btn.textContent;
        btn.textContent = 'Working…';
        Promise.resolve().then(state.confirmFn).catch(function (e) {
          showToast((e && e.message) || 'Something went wrong.', true);
          btn.disabled = false; btn.textContent = orig;
        });
      }
    }
    else if (action === 'copy') {
      clipboard(btn.getAttribute('data-text') || '').then(function () { showToast('Message copied.'); }).catch(function (e) { showToast(e.message, true); });
    }
    else if (action === 'remove-holiday') {
      del('/api/admin/holidays/' + encodeURIComponent(id)).then(function (d) {
        state.sch.holidays = d.holidays || []; state.sch.holidaysLoaded = true;
        renderHolidays(state.sch.holidays); showToast('Holiday removed.');
      }).catch(function (e) { showToast(e.message, true); });
    }
    else if (action === 'n8n-test') {
      btn.disabled = true;
      post('/api/admin/integrations/n8n/test', {}).then(function () { showToast('Test event accepted by n8n.'); }).catch(function (e) { showToast(e.message, true); }).then(function () { btn.disabled = false; });
    }
  });

  /* ---------- Form submissions ---------- */
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (form.id === 'forgotPasswordForm') {
      event.preventDefault();
      var resetRequestBtn = $('#forgotSubmitBtn'), notice = $('#forgotNotice');
      showLoginError(''); notice.hidden = true; resetRequestBtn.disabled = true;
      window.CSAdminAPI.requestPasswordReset(val(form, 'email')).then(function () {
        notice.textContent = 'If this account exists, a reset link has been requested. Check your inbox and spam folder.';
        notice.hidden = false;
      }).catch(function (e) { showLoginError(e.message || 'Could not request a reset link.'); }).then(function () { resetRequestBtn.disabled = false; });
      return;
    }
    if (form.id === 'resetPasswordForm') {
      event.preventDefault();
      var newPassword = $('#resetNewPassword').value, resetBtn = $('#resetSubmitBtn');
      if (newPassword !== $('#resetConfirmPassword').value) { showLoginError('The new passwords do not match.'); return; }
      showLoginError(''); resetBtn.disabled = true;
      window.CSAdminAPI.resetRecoveredPassword(newPassword).then(function () {
        form.reset(); showLogin('', 'otp'); showToast('Password updated. Sign in with your new password.');
      }).catch(function (e) { showLoginError(e.message || 'Could not reset the password.'); }).then(function () { resetBtn.disabled = false; });
      return;
    }
    if (form.id === 'supabasePasswordForm') {
      event.preventDefault();
      if (!window.CSAdminAPI || !window.CSAdminAPI.signInPassword) { showLoginError('Sign-in service is not available. Reload the page.'); return; }
      var passwordBtn = $('#passwordLoginBtn');
      showLoginError('');
      if (passwordBtn) { passwordBtn.disabled = true; passwordBtn.textContent = 'Signing in…'; }
      window.CSAdminAPI.signInPassword(val(form, 'email'), $('#passwordLoginPassword').value).then(function (res) {
        form.reset();
        showShell(res.staff, res.wa || {});
      }).catch(function (e) { showLoginError(e.message || 'Could not sign in.'); }).then(function () {
        if (passwordBtn) { passwordBtn.disabled = false; passwordBtn.textContent = 'Sign in'; }
      });
      return;
    }
    if (form === el.loginForm) {
      event.preventDefault();
      showLoginError(''); if (el.loginOffline) el.loginOffline.hidden = true;
      el.loginBtn.disabled = true;
      post('/api/admin/login', { username: val(form, 'username'), password: val(form, 'password') }).then(function (d) {
        form.reset();
        return get('/api/admin/me').then(function (me) { showShell((me && me.staff) || d.staff, (me && me.wa) || {}); });
      }).catch(function (e) {
        if (e instanceof TypeError || /fetch/i.test(e.message)) { if (el.loginOffline) el.loginOffline.hidden = false; }
        else showLoginError(e.message);
      }).then(function () { el.loginBtn.disabled = false; });
      return;
    }
    if (form.id === 'supabaseSetupForm') {
      event.preventDefault();
      if (!window.CSAdminAPI || !window.CSAdminAPI.saveConfig) { showLoginError('The Supabase adapter did not load. Reload the page.'); return; }
      var setupBtn = $('#supabaseSaveBtn'); if (setupBtn) setupBtn.disabled = true;
      try {
        window.CSAdminAPI.saveConfig(val(form, 'url'), val(form, 'anonKey'));
        state.mode = 'supabase';
        form.reset();
        populateSetupForm();
        showLogin('', 'otp');
        document.body.setAttribute('data-login-view', 'otp');
        showToast('Connection saved. Send a sign-in code to your staff email.');
      } catch (e) {
        showLoginError(e.message || 'Could not save the connection.');
      }
      if (setupBtn) setupBtn.disabled = false;
      return;
    }
    if (form.id === 'otpEmailForm') {
      event.preventDefault();
      if (!window.CSAdminAPI || !window.CSAdminAPI.sendOtp) { showLoginError('Sign-in service is not available. Reload the page.'); return; }
      var email = val(form, 'email').toLowerCase();
      var sendBtn = $('#otpSendBtn'); showLoginError('');
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Sending…'; }
      window.CSAdminAPI.sendOtp(email).then(function () {
        state.loginEmail = email;
        if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Send sign-in code'; }
        showOtpCodeStep(email);
      }).catch(function (e) {
        if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Send sign-in code'; }
        showLoginError(e.message || 'Could not send the sign-in code.');
      });
      return;
    }
    if (form.id === 'otpCodeForm') {
      event.preventDefault();
      if (!window.CSAdminAPI || !window.CSAdminAPI.verifyOtp) { showLoginError('Sign-in service is not available. Reload the page.'); return; }
      var code = String(val(form, 'code') || '').replace(/\D/g, '');
      if (code.length !== 6) { showLoginError('Enter the 6-digit code from your email.'); return; }
      var verifyBtn = $('#otpVerifyBtn'); showLoginError('');
      if (verifyBtn) { verifyBtn.disabled = true; verifyBtn.textContent = 'Verifying…'; }
      window.CSAdminAPI.verifyOtp(state.loginEmail, code).then(function (res) {
        if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = 'Verify & sign in'; }
        form.reset();
        stopResendTimer();
        showShell(res.staff, res.wa || {});
      }).catch(function (e) {
        if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = 'Verify & sign in'; }
        var msg = (e && e.message) || 'Could not verify the code.';
        if (/expired|invalid|token|otp/i.test(msg) && !/rate|seconds|only request|too many/i.test(msg)) msg = 'That code is incorrect or has expired. Request a new code if needed.';
        showLoginError(msg);
        var ci = $('#loginOtpCode'); if (ci) { try { ci.focus(); ci.select(); } catch (_) {} }
      });
      return;
    }
    if (form.id === 'mcTopSearch') {
      event.preventDefault();
      var q = ($('#mcSearchInput') && $('#mcSearchInput').value.trim()) || '';
      if ($('#rqQ')) $('#rqQ').value = q;
      if ($('#rqStatus')) $('#rqStatus').value = '';
      if ($('#rqDate')) $('#rqDate').value = '';
      selectTab('requests');
      return;
    }
    if (form.id === 'rqFilters') { event.preventDefault(); loadRequests(); return; }
    if (form.id === 'ptFilters') { event.preventDefault(); loadPatients(); return; }
    if (form.id === 'admProfileForm') {
      event.preventDefault();
      var profileBody = { name: val(form, 'name'), degree: val(form, 'degree'), specialization: val(form, 'specialization'), experience: val(form, 'experience'), qualifications: val(form, 'qualifications'), focusAreas: val(form, 'focusAreas'), bio: val(form, 'bio'), approach: val(form, 'approach'), googleProfileUrl: val(form, 'googleProfileUrl') };
      put('/api/admin/profile', profileBody).then(function () { showToast('Doctor profile saved.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admScheduleForm') {
      event.preventDefault();
      var days = $$('input[name="workingDays"]:checked', form).map(function (x) { return x.value; }).sort().join(',');
      if (!days) return showToast('Select at least one confirmed working day.', true);
      var body = { opd_start: val(form, 'opd_start'), opd_end: val(form, 'opd_end'), slot_minutes: val(form, 'slot_minutes'), working_days: days, max_days_ahead: val(form, 'max_days_ahead'), lead_minutes: val(form, 'lead_minutes'), notify_doctor: val(form, 'notify_doctor') };
      put('/api/admin/settings', body).then(function () {
        showToast('Clinic schedule saved.'); state.sch.settings = null;
        if (el.scheduleWarn) el.scheduleWarn.hidden = true;
        loadSettings();
      }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admDoctorWhatsAppForm') {
      event.preventDefault();
      put('/api/admin/settings', { doctor_whatsapp: val(form, 'doctor_whatsapp').trim(), doctor_template_approved: val(form, 'doctor_template_approved') }).then(function () { showToast('Doctor WhatsApp alert settings saved.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admN8nForm') {
      event.preventDefault();
      var n8nBody = { n8n_webhook_url: val(form, 'webhookUrl').trim(), n8n_enabled: $('input[name="enabled"]', form).checked ? '1' : '0' };
      var n8nSecret = val(form, 'webhookSecret');
      if (n8nSecret) n8nBody.n8n_webhook_secret = n8nSecret;
      put('/api/admin/settings', n8nBody).then(function () { showToast('n8n settings saved.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admHolidayForm') {
      event.preventDefault();
      post('/api/admin/holidays', { date: val(form, 'date'), reason: val(form, 'reason') }).then(function (d) {
        form.reset(); state.sch.holidays = d.holidays || []; state.sch.holidaysLoaded = true;
        renderHolidays(state.sch.holidays); showToast('Holiday added.');
      }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admBlockForm') {
      event.preventDefault();
      post('/api/admin/slots/block', { date: val(form, 'date'), time: val(form, 'time'), reason: val(form, 'reason') }).then(function () { form.reset(); showToast('Slot blocked.'); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admPasswordForm') {
      event.preventDefault();
      var next = val(form, 'next');
      if (next !== val(form, 'confirm')) return showToast('The new passwords do not match.', true);
      var minLen = state.mode === 'supabase' ? 8 : 12;
      if (next.length < minLen) return showToast('Use a new password of at least ' + minLen + ' characters.', true);
      post('/api/admin/password', { current: val(form, 'current'), next: next }).then(function () { form.reset(); showToast(state.mode === 'supabase' ? 'Password saved for this account.' : 'Password updated.'); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admAppointmentForm') {
      event.preventDefault();
      var aid = form.getAttribute('data-id');
      var abody = { date: val(form, 'date'), time: val(form, 'time'), status: val(form, 'status'), notes: val(form, 'notes'), recordSitting: !!$('input[name="recordSitting"]', form) && $('input[name="recordSitting"]', form).checked };
      if (abody.status === 'confirmed' && form.querySelector('[data-request-time]')) abody.status = 'confirmed';
      patch('/api/admin/appointments/' + encodeURIComponent(aid), abody).then(function () {
        closeModal(); showToast('Appointment updated.'); loadTab(state.tab);
      }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admNewBookingForm') {
      event.preventDefault();
      var data = { name: val(form, 'name'), phone: val(form, 'phone'), concern: val(form, 'concern'), date: val(form, 'date'), time: val(form, 'time'), notes: val(form, 'notes'), consent: !!$('input[name="consent"]', form) && $('input[name="consent"]', form).checked, confirm: !!$('input[name="confirm"]', form) && $('input[name="confirm"]', form).checked };
      post('/api/admin/appointments', data).then(function () {
        closeModal(); showToast(data.confirm ? 'Booking created and confirmed.' : 'Booking request created.');
        loadTab(state.tab);
      }).catch(function (e) { showToast(e.message, true); });
    }
  });

  /* ---------- Change / input / keydown ---------- */
  document.addEventListener('change', function (event) {
    var t = event.target;
    if (t.matches('#profilePhotoFile')) {
      var file = t.files && t.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024 || ['image/png', 'image/jpeg', 'image/webp'].indexOf(file.type) < 0) { t.value = ''; return showToast('Choose a PNG, JPG or WebP photo up to 8 MB.', true); }
      uploadFile('/api/admin/profile/photo', file).then(function (data) {
        var preview = $('#profilePhotoPreview'); if (preview && data && data.profile) preview.src = data.profile.photo;
        showToast('Doctor photo updated.'); loadSettings();
      }).catch(function (e) { showToast(e.message || 'Photo upload failed.', true); });
      return;
    }
    if (t.matches('[data-new-date]')) loadNewBookingSlots(t.value);
    else if (t.matches('[data-request-date]')) loadRequestBookingSlots(t.value);
    else if (t.matches('[data-sch-cancelled]')) { state.sch.showCancelled = t.checked; renderSchedule(); }
  });
  document.addEventListener('input', function (event) {
    var t = event.target;
    if (t.matches('[data-ch-input]')) { refreshSendState(); return; }
    if (t.matches('[data-ch-search]')) { state.inbox.search = t.value; renderConvList(); return; }
  });
  document.addEventListener('keydown', function (event) {
    var t = event.target;
    if (event.key === 'Escape') {
      if (el.modal && !el.modal.hidden) { closeModal(); return; }
      var chatBox = $('#chBody');
      if (chatBox && chatBox.classList.contains('is-chat-open')) { closeConversation(); return; }
      if (el.shell && el.shell.classList.contains('is-mobile-open')) { closeMobileSidebar(); return; }
    }
    if (event.key === 'Tab' && el.modal && !el.modal.hidden) {
      var focusables = $$('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]', el.modalCard).filter(function (x) { return !x.hidden && x.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    if ((event.key === 'Enter' || event.key === ' ') && t.matches && t.matches('.mc-flow-item')) {
      event.preventDefault(); t.click(); return;
    }
    if (event.key === 'Enter' && t.matches && t.matches('[data-ch-input]')) {
      event.preventDefault();
      var send = $('.mc-send-btn'); if (send) send.click();
    }
  });

  // Lock as soon as the page leaves the foreground, including phone screen lock.
  var idleTimer = 0, lastActivity = 0;
  function lockDesk() {
    if (!state.staff) return;
    window.clearTimeout(idleTimer); idleTimer = 0;
    if (state.mode === 'supabase' && window.CSAdminAPI) window.CSAdminAPI.logout();
    else if (state.mode === 'local') fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'X-CSRF': '1' } }).catch(function () {});
    showLogin('Session locked. Sign in to continue.', state.mode === 'local' ? 'local' : 'otp');
  }
  function resetIdle() {
    if (!state.staff) return;
    if (idleTimer && Date.now() - lastActivity < 5000) return;
    lastActivity = Date.now();
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(lockDesk, 5 * 60 * 1000);
  }
  ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach(function (eventName) {
    document.addEventListener(eventName, resetIdle, { passive: true, capture: true });
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) lockDesk(); });
  window.addEventListener('pagehide', lockDesk);
  window.addEventListener('pageshow', function (event) { if (event.persisted) lockDesk(); });

  // Refresh staff-visible conversations while the desk is open.
  var inboxRefreshBusy = false, inboxRefreshTimer = 0, inboxForceRefresh = false;
  function refreshInbox() {
    if (document.hidden || state.mode !== 'supabase' || !state.staff || state.tab !== 'chats' || inboxRefreshBusy) return;
    inboxRefreshBusy = true;
    var force = inboxForceRefresh; inboxForceRefresh = false;
    var selected = state.inbox.selected;
    get('/api/admin/conversations?limit=80').then(function (d) {
      if (!state.staff || document.hidden) return;
      var incoming = (d.conversations || []).map(parseConv);
      var previous = selected ? state.inbox.conversations.filter(function (c) { return c.id === selected; })[0] : null;
      var changed = force || !previous || incoming.some(function (c) {
        return c.id === selected && (c.updated_at !== previous.updated_at || c.msg_count !== previous.msg_count || c.last_body !== previous.last_body);
      });
      var seen = {}; incoming.forEach(function (c) { seen[c.id] = true; });
      state.inbox.conversations = incoming.concat(state.inbox.conversations.filter(function (c) { return !seen[c.id]; }));
      if (!selected || state.inbox.selected !== selected) {
        renderConvList(); renderInboxStats(); return;
      }
      if (!changed) return;
      return get('/api/admin/conversations/' + encodeURIComponent(selected)).then(function (detail) {
        if (state.inbox.selected !== selected) return;
        var old = state.inbox.msgs[selected] || [], next = detail.messages || [];
        var first = next.length ? Number(next[0].id) : 0;
        if (first) next = old.filter(function (m) { return Number(m.id) < first; }).concat(next);
        if (old.length === next.length && JSON.stringify(old.slice(-60)) === JSON.stringify(next.slice(-60))) return;
        var input = $('[data-ch-input]'), draft = input ? input.value : '';
        var focused = input && document.activeElement === input;
        state.inbox.msgs[selected] = next;
        renderChatPanel(true);
        var replacement = $('[data-ch-input]');
        if (replacement) { replacement.value = draft; if (focused) replacement.focus(); refreshSendState(); }
      });
    }).catch(function () {}).finally(function () { inboxRefreshBusy = false; });
  }
  window.setInterval(refreshInbox, 60000);

  /* ---------- Chrome controls & boot ---------- */
  var menuBtn = $('#mcMenuBtn');
  if (menuBtn) menuBtn.addEventListener('click', function () {
    if (window.innerWidth <= 960) {
      var open = el.shell.classList.toggle('is-mobile-open');
      if (el.backdrop) el.backdrop.hidden = !open;
    } else {
      el.shell.classList.toggle('is-collapsed');
    }
  });
  if (el.backdrop) el.backdrop.addEventListener('click', closeMobileSidebar);

  var themeBtn = $('#mcThemeBtn');
  try { if (localStorage.getItem('cs-adm-dark') === '1') document.body.classList.add('is-dark'); } catch (_) {}
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var dark = document.body.classList.toggle('is-dark');
    try { localStorage.setItem('cs-adm-dark', dark ? '1' : '0'); } catch (_) {}
    showToast(dark ? 'Dark contrast theme on.' : 'Light theme on.');
  });

  if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', function () {
    if (state.mode === 'supabase' && window.CSAdminAPI) {
      window.CSAdminAPI.logout().catch(function () {}).then(function () { showLogin('You are signed out.', 'otp'); });
    } else {
      post('/api/admin/logout').catch(function () {}).then(function () { showLogin('You are signed out.', 'local'); });
    }
  });
  var resendBtn = $('#loginResendBtn');
  if (resendBtn) resendBtn.addEventListener('click', function () {
    if (resendBtn.disabled || !state.loginEmail || !window.CSAdminAPI) return;
    showLoginError('');
    resendBtn.disabled = true; resendBtn.textContent = 'Sending…';
    window.CSAdminAPI.sendOtp(state.loginEmail).then(function () {
      startResendCooldown(30);
      showToast('A new sign-in code was sent.');
    }).catch(function (e) {
      resendBtn.disabled = false; resendBtn.textContent = 'Resend code';
      showLoginError(e.message || 'Could not resend the code.');
    });
  });
  var changeEmailBtn = $('#otpChangeEmailBtn');
  if (changeEmailBtn) changeEmailBtn.addEventListener('click', function () {
    showLoginError(''); resetOtpUi();
    var e = $('#loginEmail'); if (e) { try { e.focus(); e.select(); } catch (_) {} }
  });
  var useEmailCodeBtn = $('#useEmailCodeBtn'), usePasswordBtn = $('#usePasswordBtn');
  $('#forgotPasswordBtn').addEventListener('click', function () {
    $('#forgotEmail').value = $('#passwordLoginEmail').value;
    $('#passwordLoginPassword').value = '';
    showRecoveryPanel(false);
  });
  $('#forgotBackBtn').addEventListener('click', function () { showLogin('', 'otp'); });
  function switchSignInMethod(useCode) {
    $('#passwordLoginPanel').hidden = useCode;
    $('#emailCodePanel').hidden = !useCode;
    showLoginError('');
    var source = useCode ? $('#passwordLoginEmail') : $('#loginEmail');
    var target = useCode ? $('#loginEmail') : $('#passwordLoginEmail');
    if (source && target && source.value) target.value = source.value;
    if ($('#passwordLoginPassword')) $('#passwordLoginPassword').value = '';
    if (target) target.focus();
  }
  if (usePasswordBtn) usePasswordBtn.addEventListener('click', function () { switchSignInMethod(false); });
  var otpSetupBtn = $('#otpShowSetupBtn');
  if (otpSetupBtn) otpSetupBtn.addEventListener('click', function () { showLogin('', 'setup'); });
  var setupBackBtn = $('#setupBackBtn');
  if (setupBackBtn) setupBackBtn.addEventListener('click', function () { showLogin('', 'otp'); });
  var supabaseResetBtn = $('#supabaseResetBtn');
  if (supabaseResetBtn) supabaseResetBtn.addEventListener('click', function () {
    if (!window.CSAdminAPI) return;
    if (window.CSAdminAPI.logout) window.CSAdminAPI.logout().catch(function () {});
    window.CSAdminAPI.resetConfig();
    state.mode = 'unconfigured';
    showLogin('Saved connection cleared from this browser.', 'setup');
  });
  window.addEventListener('resize', function () {
    var box = $('#chBody');
    if (box && box.classList.contains('is-chat-open')) document.body.classList.add('mc-chat-lock');
  });
  if ($('#ovRefresh')) $('#ovRefresh').addEventListener('click', loadOverview);
  function wireNew(sel) { var b = $(sel); if (b) b.addEventListener('click', function (e) { openNewBooking(e.currentTarget); }); }
  wireNew('#ovNewAppt'); wireNew('#mcTopNew'); wireNew('#schNewBtn'); wireNew('#rqNew');
  function wireOutbox(sel) { var b = $(sel); if (b) b.addEventListener('click', function () { selectTab('outbox'); }); }
  wireOutbox('#ovRemindBtn'); wireOutbox('#schRemindBtn');
  if ($('#rqClear')) $('#rqClear').addEventListener('click', function () { $('#rqQ').value = ''; $('#rqStatus').value = ''; $('#rqDate').value = ''; loadRequests(); });
  if ($('#ptClear')) $('#ptClear').addEventListener('click', function () { $('#ptQ').value = ''; loadPatients(); });
  if ($('#obRefresh')) $('#obRefresh').addEventListener('click', loadOutbox);
  if ($('#auRefresh')) $('#auRefresh').addEventListener('click', loadAudit);

  window.addEventListener('hashchange', function () {
    if (!state.staff) return;
    var want = (location.hash || '#overview').slice(1);
    if (TABS.indexOf(want) >= 0 && want !== state.tab) selectTab(want, false);
  });
  window.addEventListener('popstate', function () {
    var box = $('#chBody');
    if (box && (box.classList.contains('is-chat-open') || state.inbox.selected)) closeConversationNow();
  });

  /* Shared hooks for the settings helper modules (website content editor, WhatsApp connect panel). */
  window.CSAdmin = {
    state: state, el: el, get: get, post: post, put: put, patch: patch, del: del, esc: esc, val: val,
    upload: uploadFile, showToast: showToast, fmtDate: fmtDate, fmtTime: fmtTime, fmtStamp: fmtStamp,
    openModal: openModal, closeModal: closeModal, icon: icon, reloadSettings: loadSettings
  };

  /* Boot: use the local Node backend when /api/admin/me answers JSON on this origin.
     On a static host fall through to Supabase (email OTP + staff RLS). No sample data. */
  function bootSupabase() {
    if (!window.CSAdminAPI) {
      state.mode = 'unconfigured';
      showLogin('The CRM storage adapter did not load. Reload the page.', 'setup');
      return;
    }
    if (!window.CSAdminAPI.configured()) {
      state.mode = 'unconfigured';
      showLogin('', 'setup');
      return;
    }
    state.mode = 'supabase';
    showLogin('', 'otp');
    if (window.CSAdminAPI.hasRecovery()) { showRecoveryPanel(true); return; }
    window.CSAdminAPI.init().then(function (info) {
      if (info && info.mode === 'supabase' && info.staff) {
        showShell(info.staff, info.wa || { cloudConfigured: false });
      } else if (info && info.error) {
        showLogin(info.error, 'otp');
      }
    }).catch(function (e) {
      showLogin((e && e.message) || 'Could not check your Supabase session.', 'otp');
    });
  }
  function bootCrm() {
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = window.setTimeout(function () { if (ctrl) ctrl.abort(); }, 6000);
    fetch('/api/admin/me', { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (r.status === 404 || r.status === 405) return { local: false };
        var ct = String(r.headers.get('content-type') || '');
        if (!/json/i.test(ct)) return { local: false };
        return r.text().then(function (text) {
          var data = null; try { data = JSON.parse(text); } catch (_) {}
          if (!data || typeof data !== 'object') return { local: false };
          return { local: true, status: r.status, data: data };
        });
      }, function () { return { local: false }; })
      .then(function (res) {
        window.clearTimeout(timer);
        if (!res.local) return bootSupabase();
        state.mode = 'local';
        if (res.status === 401) { showLogin('', 'local'); return; }
        if (res.data && res.data.staff) { showShell(res.data.staff, res.data.wa || {}); return; }
        if (res.status >= 500) { showLogin('The clinic server returned an error. Try again shortly.', 'local'); return; }
        return bootSupabase();
      })
      .catch(function () { window.clearTimeout(timer); bootSupabase(); });
  }
  bootSupabase();
})();
