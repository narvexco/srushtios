/* Click Srushti clinic desk — Medicare-style CRM Dashboard. Uses only same-origin JSON APIs and escapes all data before rendering. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var el = {
    login: $('#admLogin'), shell: $('#admShell'), loginForm: $('#loginForm'), loginErr: $('#loginErr'),
    loginOffline: $('#loginOffline'), loginBtn: $('#loginBtn'), staff: $('#staffName'), waBadge: $('#waBadge'),
    scheduleWarn: $('#scheduleWarn'), modal: $('#admModal'), modalCard: $('.adm-modal-card'), modalTitle: $('#admModalTitle'),
    modalBody: $('#admModalBody'), toast: $('#admToast'), sr: $('#admSr'),
    sidebar: $('#mcSidebar'), backdrop: $('#mcBackdrop'), outboxBadge: $('#tabOutboxCount'), bellDot: $('#mcBellDot')
  };
  var state = {
    staff: null, wa: null, tab: 'overview', toastTimer: 0, modalReturn: null, busy: false,
    ovFilter: 'queue', ovDate: '', lastOverview: null, scrollToDiary: false, preview: false
  };
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  /* Preview-mode dataset (used ONLY on static hosting when /api/admin/* is not deployed) */
  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var previewData = (function () {
    var td = todayIso();
    return {
      nextId: 20,
      appointments: [
        { id: 1, ref: '12456', patient_id: 101, name: 'Sophia Deshmukh', phone: '+91 98234 56789', concern: 'hair', request_type: 'appointment', date: td, time: '18:30', status: 'new', availability: 'Weekday evenings after 6 PM', notes: 'Hair thinning consultation', created_at: new Date().toISOString() },
        { id: 2, ref: '15489', patient_id: 102, name: 'Rohan Kulkarni', phone: '+91 97654 32109', concern: 'prp', request_type: 'appointment', date: td, time: '19:00', status: 'new', availability: 'Flexible this week', notes: 'PRP sitting enquiry', created_at: new Date().toISOString() },
        { id: 3, ref: '78596', patient_id: 103, name: 'Emily Nair', phone: '+91 91234 56780', concern: 'other', request_type: 'availability', date: td, time: '19:30', status: 'new', availability: 'Available Thu–Sat 6–9 PM', notes: 'Follow-up hair density check', created_at: new Date().toISOString() },
        { id: 4, ref: '10214', patient_id: 104, name: 'Ananya Joshi', phone: '+91 98111 22334', concern: 'prp', request_type: 'appointment', date: td, time: '18:00', status: 'confirmed', availability: 'Confirmed evening slot', notes: 'Session 2 PRP restoration', created_at: new Date(Date.now() - 86400000).toISOString() },
        { id: 5, ref: '10219', patient_id: 105, name: 'Vikram Patil', phone: '+91 98900 44556', concern: 'hair', request_type: 'appointment', date: td, time: '20:00', status: 'visited', availability: 'Completed consultation', notes: 'Scalp analysis completed', created_at: new Date(Date.now() - 172800000).toISOString() },
        { id: 6, ref: '10225', patient_id: 106, name: 'Neha Verma', phone: '+91 99220 77889', concern: 'other', request_type: 'appointment', date: td, time: '20:30', status: 'follow_up', availability: 'Evening slot preferred', notes: 'Post-care review scheduled', created_at: new Date(Date.now() - 259200000).toISOString() }
      ],
      patients: [
        { id: 101, name: 'Sophia Deshmukh', phone: '+91 98234 56789', visits: 3, created_at: new Date(Date.now() - 2592000000).toISOString(), updated_at: new Date().toISOString() },
        { id: 102, name: 'Rohan Kulkarni', phone: '+91 97654 32109', visits: 1, created_at: new Date(Date.now() - 1296000000).toISOString(), updated_at: new Date().toISOString() },
        { id: 103, name: 'Emily Nair', phone: '+91 91234 56780', visits: 2, created_at: new Date(Date.now() - 1728000000).toISOString(), updated_at: new Date().toISOString() },
        { id: 104, name: 'Ananya Joshi', phone: '+91 98111 22334', visits: 4, created_at: new Date(Date.now() - 5184000000).toISOString(), updated_at: new Date().toISOString() },
        { id: 105, name: 'Vikram Patil', phone: '+91 98900 44556', visits: 5, created_at: new Date(Date.now() - 6048000000).toISOString(), updated_at: new Date().toISOString() },
        { id: 106, name: 'Neha Verma', phone: '+91 99220 77889', visits: 2, created_at: new Date(Date.now() - 864000000).toISOString(), updated_at: new Date().toISOString() }
      ],
      outbox: [
        { id: 1, kind: 'booking_received', recipient: '+91 98234 56789', appt_name: 'Sophia Deshmukh', appt_phone: '+91 98234 56789', status: 'queued', body: 'Hello Sophia, we received your appointment request (#12456) at Srushti Clinic.', wa_link: 'https://wa.me/919823456789', created_at: new Date().toISOString() },
        { id: 2, kind: 'reminder', recipient: '+91 98111 22334', appt_name: 'Ananya Joshi', appt_phone: '+91 98111 22334', status: 'queued', body: 'Reminder: Your PRP session with Dr. Sejal More is confirmed for 6:00 PM today.', wa_link: 'https://wa.me/919811122334', created_at: new Date().toISOString() },
        { id: 3, kind: 'clinic_alert', recipient: 'clinic', status: 'sent', body: 'New appointment request #15489 received from Rohan Kulkarni.', created_at: new Date(Date.now() - 3600000).toISOString() }
      ],
      conversations: [
        { id: 'cs_sess_01', state: JSON.stringify({ channel: 'whatsapp', name: 'Sophia Deshmukh', phone: '+91 98234 56789' }), msg_count: 6, last_body: 'I am available weekday evenings after 6 PM.', updated_at: new Date().toISOString(), messages: [
          { role: 'user', body: 'Hi, I would like to book a hair consultation.', created_at: new Date(Date.now() - 300000).toISOString() },
          { role: 'assistant', body: 'Welcome to Srushti Clinic! OPD hours are 6:00 PM to 10:00 PM. When are you generally available?', created_at: new Date(Date.now() - 280000).toISOString() },
          { role: 'user', body: 'I am available weekday evenings after 6 PM.', created_at: new Date(Date.now() - 240000).toISOString() }
        ] },
        { id: 'cs_sess_02', state: JSON.stringify({ channel: 'web', name: 'Rohan Kulkarni' }), msg_count: 4, last_body: 'Can I know how PRP consultation works?', updated_at: new Date(Date.now() - 7200000).toISOString(), messages: [
          { role: 'user', body: 'Can I know how PRP consultation works?', created_at: new Date(Date.now() - 7200000).toISOString() },
          { role: 'assistant', body: 'Dr. Sejal More evaluates your scalp and discusses a tailored plan during your visit. Would you like to request an evening slot?', created_at: new Date(Date.now() - 7180000).toISOString() }
        ] }
      ],
      audit: [
        { created_at: new Date().toISOString(), actor: 'Dr. Sejal More', action: 'confirm', entity: 'appointment', entity_id: '#10214', detail: 'Confirmed 6:00 PM PRP slot' },
        { created_at: new Date(Date.now() - 3600000).toISOString(), actor: 'Staff Desk', action: 'mark_sent', entity: 'outbox', entity_id: '#3', detail: 'WhatsApp clinic alert sent' },
        { created_at: new Date(Date.now() - 86400000).toISOString(), actor: 'Dr. Sejal More', action: 'update_profile', entity: 'profile', entity_id: 'doctor', detail: 'Updated doctor profile details' }
      ],
      holidays: [{ date: '2026-12-25', reason: 'Clinic Holiday' }],
      settings: { opd_start: '18:00', opd_end: '22:00', slot_minutes: '30', working_days: '1,2,3,4,5,6', max_days_ahead: '30', lead_minutes: '30', notify_doctor: '1', schedule_configured: '1', n8n_enabled: '0', n8n_webhook_url: '' },
      profile: { name: 'Dr. Sejal More', degree: 'BAMS', specialization: 'Hair Restoration & Trichology', experience: '8+ years', qualifications: 'BAMS\nClinical Trichology', focusAreas: 'Hair loss evaluation, PRP consultation, Scalp wellness', bio: 'Founder of Srushti Clinic specializing in personalized hair restoration care.', approach: 'Evidence-informed, compassionate, patient-first consultation.', photo: 'public/images/dr-sejal-profile.webp' }
    };
  })();

  function buildPreviewSchedule(date) {
    var times = ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30'];
    var slots = times.map(function (t) {
      var appt = previewData.appointments.find(function (a) { return a.date === date && a.time === t && a.status !== 'cancelled'; });
      return { time: t, label: fmtTime(t), state: appt ? 'booked' : 'free', reason: appt ? '' : 'Open slot', appointment: appt || null };
    });
    return { label: fmtDate(date) + ' · OPD', closed: false, slots: slots };
  }

  function handlePreviewApi(method, url, body) {
    var u = new URL(url, location.origin);
    var p = u.pathname;
    if (p === '/api/admin/me') return { ok: true, staff: { username: 'dr.sejal', name: 'Dr. Sejal More', role: 'owner' }, wa: { cloudConfigured: false } };
    if (p === '/api/admin/overview') {
      var dt = u.searchParams.get('date') || todayIso();
      var sched = buildPreviewSchedule(dt);
      var newAll = previewData.appointments.filter(function (a) { return a.status === 'new'; }).length;
      var confToday = previewData.appointments.filter(function (a) { return a.status === 'confirmed'; }).length;
      var visToday = previewData.appointments.filter(function (a) { return a.status === 'visited'; }).length;
      var queued = previewData.outbox.filter(function (n) { return n.status === 'queued'; }).length;
      var freeCount = sched.slots.filter(function (s) { return s.state === 'free'; }).length;
      return {
        ok: true, date: dt, schedule: sched, settings: previewData.settings,
        stats: {
          today: dt, todayTotal: previewData.appointments.length, todayNew: newAll, todayConfirmed: confToday,
          todayVisited: visToday, todayFree: freeCount, todayCapacity: sched.slots.length,
          newAll: newAll, upcoming: newAll + confToday, patients: 430 + previewData.patients.length - 6,
          outboxQueued: queued, chatToday: previewData.conversations.length, delivered: 24
        },
        recent: previewData.appointments.slice().sort(function (a, b) { return b.id - a.id; }),
        outbox: previewData.outbox.filter(function (n) { return n.status === 'queued'; })
      };
    }
    if (p === '/api/admin/schedule') return { ok: true, schedule: buildPreviewSchedule(u.searchParams.get('date') || todayIso()) };
    if (p === '/api/admin/appointments' && method === 'GET') {
      var st = u.searchParams.get('status') || '';
      var q = (u.searchParams.get('q') || '').toLowerCase();
      var rows = previewData.appointments.filter(function (a) {
        if (st && a.status !== st) return false;
        if (q && (a.name + ' ' + a.phone + ' ' + a.ref).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      return { ok: true, appointments: rows };
    }
    if (p === '/api/admin/appointments' && method === 'POST') {
      var id = ++previewData.nextId;
      var created = { id: id, ref: String(12500 + id), patient_id: 100 + id, name: body.name, phone: body.phone, concern: body.concern || 'hair', request_type: 'appointment', date: body.date || todayIso(), time: body.time || '19:00', status: body.confirm ? 'confirmed' : 'new', notes: body.notes || '', created_at: new Date().toISOString() };
      previewData.appointments.unshift(created);
      return { ok: true, appointment: created };
    }
    var m;
    if ((m = /^\/api\/admin\/appointments\/(\d+)$/.exec(p))) {
      var a = previewData.appointments.find(function (x) { return String(x.id) === m[1]; });
      if (!a) return Promise.reject(new Error('Appointment not found.'));
      if (method === 'PATCH') {
        Object.assign(a, body);
        return { ok: true, appointment: a };
      }
      return { ok: true, appointment: a, notifications: previewData.outbox.slice(0, 2) };
    }
    if (p === '/api/admin/patients') {
      var pq = (u.searchParams.get('q') || '').toLowerCase();
      return { ok: true, patients: previewData.patients.filter(function (x) { return !pq || (x.name + ' ' + x.phone).toLowerCase().indexOf(pq) >= 0; }) };
    }
    if ((m = /^\/api\/admin\/patients\/(\d+)$/.exec(p))) {
      var pt = previewData.patients.find(function (x) { return String(x.id) === m[1]; }) || previewData.patients[0];
      return { ok: true, patient: pt, appointments: previewData.appointments.filter(function (a) { return a.patient_id === pt.id; }), sittings: [] };
    }
    if (p === '/api/admin/outbox') {
      var obSt = u.searchParams.get('status') || '';
      return { ok: true, wa: { cloudConfigured: false }, items: previewData.outbox.filter(function (n) { return !obSt || n.status === obSt; }) };
    }
    if ((m = /^\/api\/admin\/outbox\/(\d+)\/(sent|send)$/.exec(p))) {
      var item = previewData.outbox.find(function (n) { return String(n.id) === m[1]; });
      if (item) item.status = 'sent';
      return { ok: true };
    }
    if (p === '/api/admin/conversations') return { ok: true, conversations: previewData.conversations };
    if ((m = /^\/api\/admin\/conversations\/([^/]+)$/.exec(p))) {
      var conv = previewData.conversations.find(function (c) { return c.id === m[1]; }) || previewData.conversations[0];
      return { ok: true, sessionId: conv.id, messages: conv.messages || [] };
    }
    if (p === '/api/admin/audit') return { ok: true, entries: previewData.audit };
    if (p === '/api/admin/settings' && method === 'GET') return { ok: true, settings: previewData.settings, profile: previewData.profile };
    if (p === '/api/admin/settings' && method === 'PUT') { Object.assign(previewData.settings, body); return { ok: true }; }
    if (p === '/api/admin/profile' && method === 'PUT') { Object.assign(previewData.profile, body); return { ok: true }; }
    if (p === '/api/admin/holidays' && method === 'GET') return { ok: true, holidays: previewData.holidays };
    if (p === '/api/admin/holidays' && method === 'POST') { previewData.holidays.push(body); return { ok: true, holidays: previewData.holidays }; }
    if ((m = /^\/api\/admin\/holidays\/(.+)$/.exec(p)) && method === 'DELETE') {
      previewData.holidays = previewData.holidays.filter(function (h) { return h.date !== decodeURIComponent(m[1]); });
      return { ok: true, holidays: previewData.holidays };
    }
    return { ok: true };
  }

  /* Icons */
  var ICONS = {
    doctors: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/></svg>',
    appt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>',
    rooms: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 17v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5"/><path d="M2 17v3"/><path d="M22 17v3"/><path d="M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3"/></svg>',
    visitors: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    door: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15"/><path d="M2 20h20"/><path d="M12 11h.01"/></svg>'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function val(form, name) { var f = form && new FormData(form); return f ? String(f.get(name) || '').trim() : ''; }
  function jsonRequest(method, url, body) {
    if (state.preview) return Promise.resolve().then(function () { return handlePreviewApi(method, url, body || {}); });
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
  function get(url) { return jsonRequest('GET', url); }
  function post(url, body) { return jsonRequest('POST', url, body || {}); }
  function put(url, body) { return jsonRequest('PUT', url, body || {}); }
  function patch(url, body) { return jsonRequest('PATCH', url, body || {}); }
  function del(url) { return jsonRequest('DELETE', url); }

  function showToast(message, bad) {
    el.toast.textContent = message;
    el.toast.classList.toggle('is-error', !!bad);
    el.toast.classList.add('is-visible');
    el.sr.textContent = message;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () { el.toast.classList.remove('is-visible'); }, 3600);
  }
  function showLogin(message) {
    state.staff = null;
    el.shell.hidden = true;
    el.login.hidden = false;
    if (message) { el.loginErr.textContent = message; el.loginErr.hidden = false; }
    var u = $('#loginUser'); if (u) u.focus();
  }
  function updateBadges(queued) {
    var count = Number(queued || 0);
    if (el.outboxBadge) {
      el.outboxBadge.textContent = count;
      el.outboxBadge.hidden = count <= 0;
    }
    if (el.bellDot) el.bellDot.hidden = count <= 0;
  }
  function showShell(staff, wa) {
    state.staff = staff; state.wa = wa || {};
    el.login.hidden = true; el.shell.hidden = false;
    if (el.staff) el.staff.textContent = staff.name || staff.username;
    var cloud = state.wa.cloudConfigured;
    if (el.waBadge) {
      el.waBadge.textContent = cloud ? 'WhatsApp Cloud' : 'WhatsApp outbox';
      el.waBadge.classList.toggle('is-cloud', !!cloud);
      el.waBadge.title = cloud ? 'Approved templates may send through WhatsApp Cloud API' : 'Staff send WhatsApp drafts from the outbox';
    }
    var first = (location.hash || '#overview').slice(1);
    selectTab(['overview', 'requests', 'patients', 'outbox', 'chats', 'settings', 'audit'].indexOf(first) >= 0 ? first : 'overview', false);
  }
  function closeMobileSidebar() {
    el.shell.classList.remove('is-mobile-open');
    if (el.backdrop) el.backdrop.hidden = true;
  }
  function selectTab(name, updateHash) {
    state.tab = name;
    closeMobileSidebar();
    $$('[data-view]').forEach(function (x) { x.hidden = x.getAttribute('data-view') !== name; });
    $$('[data-tab]').forEach(function (x) {
      var active = x.getAttribute('data-tab') === name;
      x.classList.toggle('is-active', active);
      if (active) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    });
    if (updateHash !== false && location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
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

  function fmtDate(date) {
    if (!date) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')); }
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
  function fmtShortDate(stamp) {
    if (!stamp) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(stamp)); }
    catch (_) { return String(stamp).slice(0, 10); }
  }
  function initials(name) {
    var parts = String(name || 'P').trim().split(/\s+/);
    return ((parts[0] ? parts[0][0] : '') + (parts[1] ? parts[1][0] : (parts[0] && parts[0][1] ? parts[0][1] : ''))).toUpperCase() || 'P';
  }
  function statusText(s) {
    return ({
      new: 'In Queue', confirmed: 'Confirmed', visited: 'Visited',
      follow_up: 'Follow-up', closed: 'Closed', cancelled: 'Cancelled', no_show: 'No show'
    })[s] || s || 'In Queue';
  }
  function concernLabel(c) {
    return ({ hair: 'Hair Concern', prp: 'PRP Enquiry', other: 'Consultation' })[c] || (c ? String(c) : 'Consultation');
  }
  function statusChip(s) { return '<span class="adm-status st-' + esc(s || 'new') + '">' + esc(statusText(s)) + '</span>'; }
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
  function closeModal() {
    if (el.modal.hidden) return;
    el.modal.hidden = true; el.modalBody.innerHTML = '';
    if (state.modalReturn && document.contains(state.modalReturn)) state.modalReturn.focus();
    state.modalReturn = null;
  }
  function openModal(title, html, opener) {
    state.modalReturn = opener || document.activeElement;
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = html;
    el.modal.hidden = false;
    el.modalCard.focus();
  }

  /* Medicare-style Patient Appointment Card */
  function patientCard(a, index) {
    var flexible = a.request_type === 'availability';
    var regDate = fmtShortDate(a.created_at || a.date);
    var schedTime = flexible ? 'Flexible' : (fmtDate(a.date).replace(/,?\s*\d{4}$/, '') + ', ' + (a.time || ''));
    var avClass = 'is-' + (Math.abs(Number(a.id || index || 0)) % 4);
    var refLabel = a.ref ? (String(a.ref).charAt(0) === '#' ? a.ref : '#' + a.ref) : ('#' + (a.id || '0000'));
    return '<article class="mc-pt-card">' +
      '<div class="mc-pt-head">' +
        '<span class="mc-doc-ic" aria-hidden="true">' + ICONS.doc + '</span>' +
        '<span class="mc-pt-ref">' + esc(refLabel) + '</span>' +
        '<span class="mc-badge st-' + esc(a.status || 'new') + '">' + esc(statusText(a.status)) + '</span>' +
      '</div>' +
      '<div class="mc-pt-grid">' +
        '<div class="mc-pt-person">' +
          '<span class="mc-av ' + avClass + '" aria-hidden="true">' + esc(initials(a.name)) + '</span>' +
          '<div class="mc-pt-field"><small>Patient Name</small><strong>' + esc(a.name || 'Patient') + '</strong></div>' +
        '</div>' +
        '<div class="mc-pt-field"><small>Register Date</small><strong>' + esc(regDate) + '</strong></div>' +
        '<div class="mc-pt-field"><small>Number</small><strong>' + esc(a.phone || '—') + '</strong></div>' +
        '<div class="mc-pt-field"><small>Concern</small><strong>' + esc(concernLabel(a.concern)) + '</strong></div>' +
        '<div class="mc-pt-person">' +
          '<img class="mc-av" src="public/images/dr-sejal-profile.webp" alt="Dr. Sejal More, in the portrait supplied by the clinic owner." loading="lazy" decoding="async">' +
          '<div class="mc-pt-field"><small>Doctor Name</small><strong>Dr. Sejal More</strong></div>' +
        '</div>' +
        '<div class="mc-pt-field"><small>Schedule Time</small><strong>' + esc(schedTime) + '</strong></div>' +
      '</div>' +
      '<div class="mc-pt-foot">' +
        '<button class="btn btn-sm btn-ghost" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Details</button>' +
        (a.status === 'new' && flexible ? '<button class="btn btn-sm btn-primary" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Choose slot</button>' : '') +
        (a.status === 'new' && !flexible ? '<button class="btn btn-sm btn-primary" type="button" data-action="confirm" data-id="' + esc(a.id) + '">Confirm</button>' : '') +
        '<button class="btn btn-sm btn-quiet" type="button" data-action="patient" data-id="' + esc(a.patient_id || '') + '">Record</button>' +
      '</div>' +
    '</article>';
  }

  /* Render Overview (Exact Medicare Dashboard Layout) */
  function renderOverview(d) {
    var target = $('#ovBody');
    if (!target || !d) return;
    state.lastOverview = d;
    var s = d.stats || {}, schedule = d.schedule || {}, settings = d.settings || {};
    var selectedDate = d.date || s.today || '';
    state.ovDate = selectedDate;
    if (el.scheduleWarn) el.scheduleWarn.hidden = settings.schedule_configured === '1';
    updateBadges(s.outboxQueued);

    var bookedToday = (Number(s.todayConfirmed || 0) + Number(s.todayVisited || 0));
    var capacity = Number(s.todayCapacity || 0);
    var freeSlots = Number(s.todayFree || 0);
    var apptPct = capacity > 0 ? Math.min(100, Math.max(12, Math.round((bookedToday / capacity) * 100))) : (s.todayTotal > 0 ? 60 : 28);
    var visitorTotal = Number(s.chatToday || 0) + Number(s.outboxQueued || 0) + Number(s.todayTotal || 0);
    var visitorPct = Math.min(100, Math.max(18, Math.round(((Number(s.delivered || 0) + Number(s.chatToday || 0) + 1) / Math.max(1, visitorTotal + 4)) * 100)));

    /* Mini bar heights scaled from stats */
    var barBase = [
      Math.max(22, Math.min(54, 24 + Number(s.newAll || 0) * 6)),
      Math.max(28, Math.min(58, 34 + Number(s.todayConfirmed || 0) * 8)),
      Math.max(36, Math.min(60, 44 + Number(s.upcoming || 0) * 5)),
      Math.max(20, Math.min(48, 22 + Number(s.outboxQueued || 0) * 6))
    ];

    /* Row 1: 4 KPI Cards */
    var kpiHtml = '<section class="mc-kpi-grid" aria-label="Clinic summary metrics">' +
      /* Card 1: Featured Sky-Blue Stethoscope Hero Card */
      '<article class="mc-kpi-card is-hero">' +
        '<div class="mc-kpi-top">' +
          '<span class="mc-kpi-ic">' + ICONS.doctors + '</span>' +
          '<span class="mc-kpi-title">All Patients</span>' +
          '<button type="button" class="mc-kpi-dots" data-goto="patients" aria-label="Open patients">•••</button>' +
        '</div>' +
        '<div class="mc-kpi-val-row">' +
          '<strong class="mc-kpi-big">' + esc(s.patients || 0) + '+</strong>' +
          '<span class="mc-kpi-delta is-up">' + esc(s.newAll || 0) + ' new ▲</span>' +
        '</div>' +
        '<div class="mc-mini-bars" aria-hidden="true">' +
          barBase.map(function (h) { return '<span class="mc-mini-bar" style="height:' + h + 'px"></span>'; }).join('') +
        '</div>' +
        '<p class="mc-kpi-foot-note">' + esc(s.upcoming || 0) + ' Upcoming Appointments</p>' +
      '</article>' +

      /* Card 2: Appointments */
      '<article class="mc-kpi-card">' +
        '<div class="mc-kpi-top">' +
          '<span class="mc-kpi-ic">' + ICONS.appt + '</span>' +
          '<span class="mc-kpi-title">Appointment</span>' +
          '<button type="button" class="mc-kpi-dots" data-goto="requests" aria-label="Open requests">•••</button>' +
        '</div>' +
        '<div class="mc-kpi-val-row">' +
          '<strong class="mc-kpi-big">' + esc(s.todayTotal || 0) + '</strong>' +
          '<span class="mc-kpi-delta is-up">' + esc(s.todayNew || 0) + ' pending ▲</span>' +
        '</div>' +
        '<p class="mc-kpi-desc">' + esc(s.todayConfirmed || 0) + ' confirmed and ' + esc(s.todayVisited || 0) + ' visited today.</p>' +
        '<div class="mc-progress-track" role="progressbar" aria-valuenow="' + apptPct + '" aria-valuemin="0" aria-valuemax="100">' +
          '<div class="mc-progress-fill" style="width:' + apptPct + '%"></div>' +
        '</div>' +
      '</article>' +

      /* Card 3: Total Slots (mirrors Total Rooms card) */
      '<article class="mc-kpi-card">' +
        '<div class="mc-kpi-top">' +
          '<span class="mc-kpi-ic">' + ICONS.rooms + '</span>' +
          '<span class="mc-kpi-title">Total Slots</span>' +
          '<button type="button" class="mc-kpi-dots" data-goto-diary aria-label="Open diary">•••</button>' +
        '</div>' +
        '<div class="mc-slot-split">' +
          '<div class="mc-split-row"><span class="mc-split-ic is-pink">' + ICONS.door + '</span><span>Booked Slots</span><strong>' + esc(bookedToday) + '</strong></div>' +
          '<div class="mc-split-row"><span class="mc-split-ic is-amber">' + ICONS.door + '</span><span>Free Slots</span><strong>' + esc(freeSlots) + '</strong></div>' +
        '</div>' +
        '<div class="mc-kpi-val-row" style="margin:2px 0 0">' +
          '<strong class="mc-kpi-big">' + esc(capacity) + '+</strong>' +
          '<span class="mc-kpi-delta is-up">' + (capacity > 0 ? 'Active ▲' : 'Setup') + '</span>' +
        '</div>' +
      '</article>' +

      /* Card 4: Visitors & Chats */
      '<article class="mc-kpi-card">' +
        '<div class="mc-kpi-top">' +
          '<span class="mc-kpi-ic">' + ICONS.visitors + '</span>' +
          '<span class="mc-kpi-title">Visitors</span>' +
          '<button type="button" class="mc-kpi-dots" data-goto="chats" aria-label="Open chats">•••</button>' +
        '</div>' +
        '<div class="mc-kpi-val-row">' +
          '<strong class="mc-kpi-big">' + esc(visitorTotal) + '+</strong>' +
          '<span class="mc-kpi-delta is-up">' + esc(s.chatToday || 0) + ' chats ▲</span>' +
        '</div>' +
        '<p class="mc-kpi-desc">' + esc(s.outboxQueued || 0) + ' queued and ' + esc(s.delivered || 0) + ' sent in outbox.</p>' +
        '<div class="mc-progress-track" role="progressbar" aria-valuenow="' + visitorPct + '" aria-valuemin="0" aria-valuemax="100">' +
          '<div class="mc-progress-fill" style="width:' + visitorPct + '%"></div>' +
        '</div>' +
      '</article>' +
    '</section>';

    /* Filter appointments for Accepted vs In Queue tabs */
    var allRecent = d.recent || [];
    var filtered = allRecent.filter(function (a) {
      if (state.ovFilter === 'accepted') return a.status === 'confirmed' || a.status === 'visited' || a.status === 'follow_up';
      if (state.ovFilter === 'all') return true;
      return a.status === 'new';
    });
    /* If current tab is empty, fall back smoothly to show message */
    var cardsHtml = filtered.length
      ? '<div class="mc-cards-grid">' + filtered.slice(0, 6).map(patientCard).join('') + '</div>'
      : '<div class="adm-empty">No ' + (state.ovFilter === 'accepted' ? 'accepted' : (state.ovFilter === 'queue' ? 'queued' : '')) + ' appointments right now.</div>';

    /* Row 2: Patient Overview White Container */
    var ovHtml = '<section class="mc-overview-card">' +
      '<div class="mc-ov-head">' +
        '<h2>Patient Overview</h2>' +
        '<div class="mc-ov-tools">' +
          '<input type="date" id="ovDate" class="mc-date-pill" value="' + esc(selectedDate) + '" aria-label="Diary date">' +
          '<button type="button" class="btn mc-add-btn" id="ovAddNew">Add New ▾</button>' +
        '</div>' +
      '</div>' +

      '<div class="mc-mini-stats">' +
        '<div class="mc-mini-stat"><div class="mc-mini-stat-lbl">In Queue</div><div class="mc-mini-stat-val"><strong>' + esc(s.newAll || 0) + '</strong><span class="mc-mini-pill">New</span><span class="mc-mini-stat-sub">Awaiting reply</span></div></div>' +
        '<div class="mc-mini-stat"><div class="mc-mini-stat-lbl">Confirmed Today</div><div class="mc-mini-stat-val"><strong>' + esc(s.todayConfirmed || 0) + '</strong><span class="mc-mini-pill is-good">Live</span><span class="mc-mini-stat-sub">Booked today</span></div></div>' +
        '<div class="mc-mini-stat"><div class="mc-mini-stat-lbl">Upcoming</div><div class="mc-mini-stat-val"><strong>' + esc(s.upcoming || 0) + '</strong><span class="mc-mini-pill">Active</span><span class="mc-mini-stat-sub">Scheduled</span></div></div>' +
        '<div class="mc-mini-stat"><div class="mc-mini-stat-lbl">Outbox Queued</div><div class="mc-mini-stat-val"><strong>' + esc(s.outboxQueued || 0) + '</strong><span class="mc-mini-pill">Draft</span><span class="mc-mini-stat-sub">WhatsApp</span></div></div>' +
      '</div>' +

      '<div class="mc-seg-tabs" role="tablist" aria-label="Filter appointments">' +
        '<button type="button" class="mc-seg-btn' + (state.ovFilter === 'accepted' ? ' is-active' : '') + '" data-ov-filter="accepted" role="tab" aria-selected="' + (state.ovFilter === 'accepted') + '">Accepted</button>' +
        '<button type="button" class="mc-seg-btn' + (state.ovFilter === 'queue' ? ' is-active' : '') + '" data-ov-filter="queue" role="tab" aria-selected="' + (state.ovFilter === 'queue') + '">In Queue</button>' +
        '<button type="button" class="mc-seg-btn' + (state.ovFilter === 'all' ? ' is-active' : '') + '" data-ov-filter="all" role="tab" aria-selected="' + (state.ovFilter === 'all') + '">All Recent</button>' +
      '</div>' +

      cardsHtml +
    '</section>';

    /* Row 3: Live Clinic Diary + Outbox Preview */
    var diaryHtml = '<div class="adm-two-col">' +
      '<section class="adm-panel" id="mcDiaryPanel">' +
        '<div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic diary</p><h2>' + esc(schedule.label || fmtDate(selectedDate)) + '</h2></div><button class="btn btn-sm btn-ghost" type="button" data-goto="settings">Schedule</button></div>' +
        (schedule.closed && schedule.closedReason === 'not_configured'
          ? '<div class="adm-empty is-warn">Set the clinic&rsquo;s working days in Settings to switch on live booking slots.</div>'
          : (schedule.closed
            ? '<div class="adm-empty">The clinic is closed on this date (' + esc(schedule.closedReason || 'closed') + ').</div>'
            : '<div class="adm-slot-grid">' + (schedule.slots || []).map(function (slot) {
                var booked = slot.appointment;
                var title = booked ? booked.name + ' · ' + statusText(booked.status) : (slot.reason || statusText(slot.state));
                return '<div class="adm-slot is-' + esc(slot.state) + '"><strong>' + esc(slot.label || fmtTime(slot.time)) + '</strong><span>' + esc(title) + '</span>' + (booked ? '<button type="button" class="adm-inline" data-action="appointment" data-id="' + esc(booked.id) + '">Open</button>' : '') + '</div>';
              }).join('') + '</div>')) +
      '</section>' +
      '<section class="adm-panel">' +
        '<div class="adm-panel-head"><div><p class="adm-eyebrow">Messaging</p><h2>WhatsApp Outbox</h2></div><button class="btn btn-sm btn-ghost" type="button" data-goto="outbox">Open outbox</button></div>' +
        ((d.outbox || []).length
          ? d.outbox.slice(0, 6).map(function (n) {
              return '<div class="adm-list-row"><div><strong>' + esc(n.kind) + '</strong><small>' + esc(n.recipient === 'clinic' ? 'Clinic alert' : n.recipient) + ' · ' + esc(fmtStamp(n.created_at)) + '</small></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div>';
            }).join('')
          : '<div class="adm-empty">No queued WhatsApp notifications.</div>') +
      '</section>' +
    '</div>';

    target.innerHTML = kpiHtml + ovHtml + diaryHtml;

    var dateInp = $('#ovDate');
    if (dateInp) dateInp.addEventListener('change', function () { state.ovDate = dateInp.value; loadOverview(); });
    var addBtn = $('#ovAddNew');
    if (addBtn) addBtn.addEventListener('click', function (e) { openNewBooking(e.currentTarget); });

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

  function loadRequests() {
    var target = $('#rqBody'); busy(target, 'Loading appointment requests…');
    var p = new URLSearchParams();
    if ($('#rqQ').value.trim()) p.set('q', $('#rqQ').value.trim());
    if ($('#rqStatus').value) p.set('status', $('#rqStatus').value);
    if ($('#rqDate').value) p.set('date', $('#rqDate').value);
    get('/api/admin/appointments?' + p.toString()).then(function (d) {
      target.innerHTML = (d.appointments || []).length
        ? d.appointments.map(patientCard).join('')
        : '<div class="adm-empty" style="grid-column:1/-1">No requests match these filters.</div>';
    }).catch(function (e) { errorBox(target, e.message); });
  }

  function loadPatients() {
    var target = $('#ptBody'); busy(target, 'Loading patient records…');
    var q = $('#ptQ').value.trim();
    get('/api/admin/patients' + (q ? '?q=' + encodeURIComponent(q) : '')).then(function (d) {
      target.innerHTML = (d.patients || []).length ? '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Patient</th><th>Mobile</th><th>Visits</th><th>Last updated</th><th></th></tr></thead><tbody>' + d.patients.map(function (p) {
        return '<tr><td><strong>' + esc(p.name) + '</strong></td><td>' + esc(p.phone) + '</td><td>' + esc(p.visits || 0) + '</td><td>' + esc(fmtStamp(p.updated_at)) + '</td><td><button class="btn btn-sm btn-ghost" type="button" data-action="patient" data-id="' + esc(p.id) + '">Open</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="adm-empty">No patient records found.</div>';
    }).catch(function (e) { errorBox(target, e.message); });
  }

  function loadOutbox() {
    var target = $('#obBody'); busy(target, 'Loading WhatsApp outbox…');
    get('/api/admin/outbox' + ($('#obStatus').value ? '?status=' + encodeURIComponent($('#obStatus').value) : '')).then(function (d) {
      var cloud = !!(d.wa && d.wa.cloudConfigured);
      $('#obMode').textContent = cloud ? 'WhatsApp Cloud API is configured. Only approved templates can be sent.' : 'Outbox mode: open a WhatsApp draft, send it from the clinic account, then mark it sent.';
      $('#obMode').className = 'adm-banner ' + (cloud ? 'is-good' : 'is-warn');
      target.innerHTML = (d.items || []).length ? d.items.map(function (n) {
        var who = n.recipient === 'clinic' ? 'Clinic alert' : (n.appt_name || 'Patient') + ' · ' + (n.appt_phone || n.recipient);
        var actions = '';
        if (cloud && n.recipient !== 'clinic' && n.status !== 'sent' && n.status !== 'delivered' && n.status !== 'read') actions += '<button class="btn btn-sm btn-primary" type="button" data-action="send-notification" data-id="' + esc(n.id) + '">Send via Cloud</button>';
        if (n.wa_link && n.status === 'queued') actions += linkButton(n.wa_link, 'Open WhatsApp');
        if (n.status === 'queued') actions += '<button class="btn btn-sm btn-quiet" type="button" data-action="mark-sent" data-id="' + esc(n.id) + '">Mark sent</button>';
        actions += '<button class="btn btn-sm btn-quiet" type="button" data-action="copy" data-text="' + esc(n.body || '') + '">Copy text</button>';
        return '<article class="adm-card"><div class="adm-card-top"><div><p class="adm-eyebrow">' + esc(n.kind) + ' · ' + esc(fmtStamp(n.created_at)) + '</p><h2>' + esc(who) + '</h2></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div><p class="adm-message">' + esc(n.body || '') + '</p>' + (n.error ? '<p class="adm-error-text">' + esc(n.error) + '</p>' : '') + '<div class="adm-actions">' + actions + '</div></article>';
      }).join('') : '<div class="adm-empty">No WhatsApp messages in this view.</div>';
    }).catch(function (e) { errorBox(target, e.message); });
  }

  function loadChats() {
    var target = $('#chBody'); busy(target, 'Loading conversations…');
    get('/api/admin/conversations?limit=80').then(function (d) {
      target.innerHTML = (d.conversations || []).length ? d.conversations.map(function (c) {
        var s = {}; try { s = JSON.parse(c.state || '{}'); } catch (_) {}
        var channel = s.channel === 'whatsapp' ? 'WhatsApp' : 'Website chat';
        return '<article class="adm-card"><div class="adm-card-top"><div><p class="adm-eyebrow">' + esc(channel) + ' · ' + esc(fmtStamp(c.updated_at)) + '</p><h2>' + esc(s.name || s.phone || 'Website visitor') + '</h2></div><span class="adm-count">' + esc(c.msg_count || 0) + ' messages</span></div><p class="adm-card-note">' + esc(c.last_body || 'No messages') + '</p><div class="adm-actions"><button class="btn btn-sm btn-ghost" type="button" data-action="conversation" data-id="' + esc(c.id) + '">View transcript</button></div></article>';
      }).join('') : '<div class="adm-empty">No chat conversations yet.</div>';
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

  function loadSettings() {
    var target = $('#stBody'); busy(target, 'Loading clinic settings…');
    get('/api/admin/settings').then(function (d) {
      var s = d.settings || {}, profile = d.profile || {}, selected = s.schedule_configured === '1' ? String(s.working_days || '').split(',') : [];
      var days = DAY_NAMES.map(function (name, index) { return '<label class="adm-day"><input type="checkbox" name="workingDays" value="' + index + '"' + (selected.indexOf(String(index)) >= 0 ? ' checked' : '') + '><span>' + name + '</span></label>'; }).join('');
      var html = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Appointment calendar</p><h2>Clinic schedule</h2><p class="adm-note">OPD hours are ' + esc(fmtTime(s.opd_start || '18:00')) + ' to ' + esc(fmtTime(s.opd_end || '22:00')) + '. Choose the confirmed working days to activate public booking.</p></div><span class="adm-status ' + (s.schedule_configured === '1' ? 'st-confirmed' : 'st-new') + '">' + (s.schedule_configured === '1' ? 'Live slots on' : 'Setup required') + '</span></div>' +
        '<form id="admScheduleForm" class="adm-settings-form"><div class="adm-field-row"><label>OPD starts<input name="opd_start" type="time" value="' + esc(s.opd_start || '18:00') + '" required></label><label>OPD ends<input name="opd_end" type="time" value="' + esc(s.opd_end || '22:00') + '" required></label><label>Slot length<select name="slot_minutes"><option value="15"' + (s.slot_minutes === '15' ? ' selected' : '') + '>15 min</option><option value="20"' + (s.slot_minutes === '20' ? ' selected' : '') + '>20 min</option><option value="30"' + (s.slot_minutes === '30' ? ' selected' : '') + '>30 min</option><option value="45"' + (s.slot_minutes === '45' ? ' selected' : '') + '>45 min</option><option value="60"' + (s.slot_minutes === '60' ? ' selected' : '') + '>60 min</option></select></label></div><fieldset class="adm-day-grid"><legend>Working days <span>(select confirmed days)</span></legend>' + days + '</fieldset><div class="adm-field-row"><label>Bookings open up to (days)<input name="max_days_ahead" type="number" min="1" max="90" value="' + esc(s.max_days_ahead || '30') + '"></label><label>Minimum notice (minutes)<input name="lead_minutes" type="number" min="0" max="240" value="' + esc(s.lead_minutes || '30') + '"></label><label>Clinic alert<select name="notify_doctor"><option value="1"' + (s.notify_doctor !== '0' ? ' selected' : '') + '>Add alert to outbox</option><option value="0"' + (s.notify_doctor === '0' ? ' selected' : '') + '>Do not add alert</option></select></label></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save schedule</button><span class="adm-note">Working days must be selected before public booking is enabled.</span></div></form></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">WhatsApp automation</p><h2>Doctor appointment alerts</h2><p class="adm-note">Patient WhatsApp requests are saved in CRM as pending. After Meta setup, new requests can alert the doctor, who confirms them from the clinic desk.</p></div></div><form id="admDoctorWhatsAppForm" class="adm-settings-form"><div class="adm-field-row"><label>Doctor WhatsApp number<input name="doctor_whatsapp" type="tel" inputmode="tel" maxlength="16" value="' + esc(s.doctor_whatsapp || '') + '" placeholder="+91 84214 41704"></label><label>Meta template approval<select name="doctor_template_approved"><option value="0"' + (s.doctor_template_approved === '1' ? '' : ' selected') + '>Not approved yet</option><option value="1"' + (s.doctor_template_approved === '1' ? ' selected' : '') + '>Approved in Meta</option></select></label></div><p class="adm-note">The number is prefilled from your clinic contact. If it is also the WhatsApp Business sender, replace it with a separate doctor number. Only choose Approved in Meta after WhatsApp Manager approves the exact doctor_new_booking template. Cloud API token, phone number ID, app secret, verify token, public webhook and persistent production storage are still required for live inbound automation.</p><div class="adm-actions"><button class="btn btn-primary" type="submit">Save WhatsApp alert settings</button></div></form></section>';
      html += '<div class="adm-two-col"><section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic closures</p><h2>Holidays</h2></div></div><form id="admHolidayForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Optional"></label><button class="btn btn-sm btn-primary">Add holiday</button></form><div id="holidayList" class="adm-stack"><div class="adm-empty">Loading holidays…</div></div></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Daily availability</p><h2>Block a slot</h2></div></div><form id="admBlockForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Time<input name="time" type="time" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Unavailable"></label><button class="btn btn-sm btn-primary">Block slot</button></form><p class="adm-note">Open the day in Overview after setup to see free and booked times.</p></section></div>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Sign-in security</p><h2>Change password</h2></div></div><form id="admPasswordForm" class="adm-settings-form"><div class="adm-field-row"><label>Current password<input name="current" type="password" autocomplete="current-password" required maxlength="200"></label><label>New password<input name="next" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label></div><p class="adm-note">Use at least 12 characters. Other signed-in sessions will be signed out.</p><div class="adm-actions"><button class="btn btn-primary">Update password</button></div></form></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Workflow automation</p><h2>n8n connection</h2><p class="adm-note">Connect a workflow you control. Delivery stays off until you save a webhook and enable it.</p></div><span class="adm-status ' + (s.n8n_enabled === '1' ? 'st-confirmed' : 'st-new') + '">' + (s.n8n_enabled === '1' ? 'Delivery enabled' : (s.n8n_webhook_url ? 'Paused' : 'Not configured')) + '</span></div>' +
        '<form id="admN8nForm" class="adm-settings-form"><label class="adm-full-field">n8n webhook URL<input name="webhookUrl" type="url" maxlength="500" value="' + esc(s.n8n_webhook_url || '') + '" placeholder="http://localhost:5678/webhook/..." autocomplete="url"></label><label class="adm-full-field">Webhook signing secret<input name="webhookSecret" type="password" maxlength="200" minlength="24" autocomplete="new-password" placeholder="' + (s.n8n_secret_set === '1' ? 'Saved — leave blank to keep it' : 'Optional, at least 24 characters') + '"></label><label class="adm-check"><input name="enabled" type="checkbox" value="1"' + (s.n8n_enabled === '1' ? ' checked' : '') + '> Send appointment details to this n8n workflow</label><div class="adm-actions"><button class="btn btn-primary" type="submit">Save n8n settings</button><button class="btn btn-ghost" type="button" data-action="n8n-test">Send test event</button></div></form></section>';
      var profileHtml = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Public website content</p><h2>Doctor profile</h2><p class="adm-note">Update the details shown when a visitor opens the doctor photo.</p></div></div>' +
        '<form id="admProfileForm" class="adm-settings-form"><div class="adm-field-row"><label>Doctor name<input name="name" maxlength="100" value="' + esc(profile.name || '') + '" required></label><label>Degree<input name="degree" maxlength="160" value="' + esc(profile.degree || '') + '"></label><label>Specialisation<input name="specialization" maxlength="200" value="' + esc(profile.specialization || '') + '"></label><label>Experience<input name="experience" maxlength="120" value="' + esc(profile.experience || '') + '" placeholder="e.g. 8 years"></label></div>' +
        '<label class="adm-full-field">Qualifications<textarea name="qualifications" rows="3" maxlength="1200" placeholder="One verified qualification per line">' + esc(profile.qualifications || '') + '</textarea></label><label class="adm-full-field">Areas of focus<textarea name="focusAreas" rows="3" maxlength="700" placeholder="Verified clinical focus areas">' + esc(profile.focusAreas || '') + '</textarea></label><label class="adm-full-field">About the doctor<textarea name="bio" rows="4" maxlength="1800" placeholder="Her story, background and introduction">' + esc(profile.bio || '') + '</textarea></label><label class="adm-full-field">Care approach<textarea name="approach" rows="3" maxlength="1400" placeholder="How the doctor approaches patient care">' + esc(profile.approach || '') + '</textarea></label><label class="adm-full-field">Google Business Profile link<input type="url" name="googleProfileUrl" maxlength="500" value="' + esc(profile.googleProfileUrl || '') + '" placeholder="https://g.page/r/... or Google Maps link"></label>' +
        '<div class="adm-profile-photo"><img id="profilePhotoPreview" src="' + esc(profile.photo || 'public/images/dr-sejal-profile.webp') + '" alt="Doctor profile preview"><label>Replace doctor photo<input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp"></label><span class="adm-note">PNG, JPG or WebP, up to 8 MB.</span></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save doctor profile</button></div></form></section>';
      target.innerHTML = profileHtml + html;
      get('/api/admin/holidays').then(function (h) { renderHolidays(h.holidays || []); }).catch(function () { renderHolidays([]); });
    }).catch(function (e) { errorBox(target, e.message); });
  }

  function renderHolidays(list) {
    var target = $('#holidayList'); if (!target) return;
    target.innerHTML = list.length ? list.map(function (h) { return '<div class="adm-list-row"><div><strong>' + esc(fmtDate(h.date)) + '</strong><small>' + esc(h.reason || 'Holiday') + '</small></div><button class="btn btn-sm btn-quiet" type="button" data-action="remove-holiday" data-id="' + esc(h.date) + '">Remove</button></div>'; }).join('') : '<div class="adm-empty">No holidays added.</div>';
  }
  function renderTranscript(sessionId, msgs) {
    openModal('Conversation transcript', '<p class="adm-note">Session ' + esc(sessionId) + '</p><div class="adm-transcript">' + (msgs || []).map(function (m) { return '<article class="adm-bubble is-' + esc(m.role) + '"><small>' + esc(m.role === 'user' ? 'Visitor' : 'Assistant') + ' · ' + esc(fmtStamp(m.created_at)) + '</small><p>' + esc(m.body) + '</p></article>'; }).join('') + '</div>');
  }
  function openPatient(id, opener) {
    if (!id) return showToast('No patient record is attached to this request.', true);
    get('/api/admin/patients/' + encodeURIComponent(id)).then(function (d) {
      var p = d.patient || {};
      var history = (d.appointments || []).length ? d.appointments.map(function (a) { return '<div class="adm-list-row"><div><strong>' + esc(a.ref) + ' · ' + esc(fmtDate(a.date) + ' · ' + fmtTime(a.time)) + '</strong><small>' + esc(a.concern) + '</small></div>' + statusChip(a.status) + '</div>'; }).join('') : '<div class="adm-empty">No appointment history.</div>';
      var sittings = (d.sittings || []).length ? d.sittings.map(function (x) { return '<div class="adm-list-row"><div><strong>' + esc(fmtDate(x.sitting_date)) + '</strong><small>' + esc(x.notes || 'Clinic visit') + '</small></div></div>'; }).join('') : '<div class="adm-empty">No sitting records.</div>';
      openModal('Patient record', '<div class="adm-patient-summary"><div><small>Patient</small><strong>' + esc(p.name) + '</strong></div><div><small>Mobile</small><a href="tel:' + esc(p.phone) + '">' + esc(p.phone) + '</a></div><div><small>Visits</small><strong>' + esc(p.visits || 0) + '</strong></div><div><small>Added</small><strong>' + esc(fmtStamp(p.created_at)) + '</strong></div></div><h3>Appointments</h3>' + history + '<h3>Sittings</h3>' + sittings, opener);
    }).catch(function (e) { showToast(e.message, true); });
  }
  function openAppointment(id, opener) {
    get('/api/admin/appointments/' + encodeURIComponent(id)).then(function (d) {
      var a = d.appointment || {};
      var flexible = a.request_type === 'availability';
      var options = ['new', 'confirmed', 'visited', 'follow_up', 'closed', 'cancelled', 'no_show'].map(function (s) {
        var selected = flexible ? s === 'confirmed' : a.status === s;
        return '<option value="' + s + '"' + (selected ? ' selected' : '') + '>' + esc(statusText(s)) + '</option>';
      }).join('');
      var timeField = flexible
        ? '<select name="time" data-request-time required><option value="">Choose a date to load free slots</option></select>'
        : '<input name="time" type="time" value="' + esc(a.time) + '" required>';
      var availabilityNote = a.availability
        ? '<div class="adm-banner ' + (flexible ? 'is-warn' : 'is-good') + '" style="margin:0"><strong>Patient availability:</strong> ' + esc(a.availability) + (flexible ? '<br>Choose an open date and free slot below.' : '') + '</div>'
        : '';
      var html = '<form id="admAppointmentForm" data-id="' + esc(a.id) + '"><div class="adm-patient-summary"><div><small>Patient</small><strong>' + esc(a.name) + '</strong></div><div><small>Mobile</small><a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + '</a></div><div><small>Reference</small><strong>' + esc(a.ref) + '</strong></div><div><small>Concern</small><strong>' + esc(concernLabel(a.concern)) + '</strong></div></div>' + availabilityNote + '<div class="adm-field-row" style="margin-top:10px"><label>Date<input name="date" type="date" value="' + esc(a.date) + '"' + (flexible ? ' data-request-date' : '') + ' required></label><label>' + (flexible ? 'Free slot' : 'Time') + timeField + '</label><label>Status<select name="status">' + options + '</select></label></div><label class="adm-full-field">Clinic notes<textarea name="notes" rows="4" maxlength="1000">' + esc(a.notes || '') + '</textarea></label><label class="adm-check" style="margin-top:8px"><input type="checkbox" name="recordSitting" value="1"> Add a sitting record when marking visited</label><div class="adm-actions"><button class="btn btn-primary" type="submit">' + (flexible ? 'Book and confirm' : 'Save appointment') + '</button><button class="btn btn-ghost" type="button" data-action="patient" data-id="' + esc(a.patient_id) + '">Patient history</button></div></form><h3>Notifications</h3>' + ((d.notifications || []).length ? d.notifications.map(function (n) { return '<div class="adm-list-row"><div><strong>' + esc(n.kind) + '</strong><small>' + esc(fmtStamp(n.created_at)) + '</small></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div>'; }).join('') : '<div class="adm-empty">No notifications yet.</div>');
      openModal('Appointment details', html, opener);
      if (flexible) loadRequestBookingSlots(a.date);
    }).catch(function (e) { showToast(e.message, true); });
  }
  function loadRequestBookingSlots(date) {
    var select = $('[data-request-time]'); if (!select) return;
    select.innerHTML = '<option value="">Loading free slots…</option>';
    get('/api/admin/schedule?date=' + encodeURIComponent(date)).then(function (d) {
      var rows = (d.schedule && d.schedule.slots || []).filter(function (s) { return s.state === 'free'; });
      select.innerHTML = '<option value="">' + (rows.length ? 'Choose a free time' : 'No free slots on this date') + '</option>' + rows.map(function (s) { return '<option value="' + esc(s.time) + '">' + esc(s.label) + '</option>'; }).join('');
    }).catch(function (e) { select.innerHTML = '<option value="">' + esc(e.message) + '</option>'; });
  }
  function openNewBooking(opener) {
    var today = new Date(); var date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    openModal('New clinic booking', '<form id="admNewBookingForm"><div class="adm-field-row"><label>Patient name<input name="name" required minlength="2" maxlength="80"></label><label>Mobile number<input name="phone" inputmode="tel" required maxlength="20" placeholder="10-digit mobile"></label><label>Concern<select name="concern"><option value="hair">Hair concern</option><option value="prp">PRP enquiry</option><option value="other">Something else</option></select></label></div><div class="adm-field-row" style="margin-top:10px"><label>Date<input name="date" data-new-date type="date" value="' + esc(date) + '" required></label><label>Available slot<select name="time" data-new-time required><option value="">Loading slots…</option></select></label><label>Request notes<input name="notes" maxlength="500"></label></div><label class="adm-check" style="margin-top:10px"><input type="checkbox" name="consent" value="1" required> Patient agreed to be contacted about this appointment request</label><label class="adm-check"><input type="checkbox" name="confirm" value="1"> Confirm this booking now and queue/send patient notification</label><div class="adm-actions"><button class="btn btn-primary" type="submit">Create booking</button></div></form>', opener);
    loadNewBookingSlots(date);
  }
  function loadNewBookingSlots(date) {
    var select = $('[data-new-time]'); if (!select) return;
    select.innerHTML = '<option value="">Loading slots…</option>';
    get('/api/admin/schedule?date=' + encodeURIComponent(date)).then(function (d) {
      var rows = (d.schedule && d.schedule.slots || []).filter(function (s) { return s.state === 'free'; });
      select.innerHTML = '<option value="">' + (rows.length ? 'Choose a time' : 'No available slots') + '</option>' + rows.map(function (s) { return '<option value="' + esc(s.time) + '">' + esc(s.label) + '</option>'; }).join('');
    }).catch(function (e) { select.innerHTML = '<option value="">' + esc(e.message) + '</option>'; });
  }

  /* Global Click Delegation */
  document.addEventListener('click', function (event) {
    var diaryJump = event.target.closest('[data-goto-diary]');
    if (diaryJump) {
      event.preventDefault();
      state.scrollToDiary = true;
      if (state.tab === 'overview' && $('#mcDiaryPanel')) {
        state.scrollToDiary = false;
        closeMobileSidebar();
        $('#mcDiaryPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        selectTab('overview');
      }
      return;
    }
    var seg = event.target.closest('[data-ov-filter]');
    if (seg) {
      state.ovFilter = seg.getAttribute('data-ov-filter');
      if (state.lastOverview) renderOverview(state.lastOverview);
      return;
    }
    var tab = event.target.closest('[data-tab], [data-tab-link]');
    if (tab) { event.preventDefault(); selectTab(tab.getAttribute('data-tab') || tab.getAttribute('data-tab-link')); return; }
    var close = event.target.closest('[data-modal-close]'); if (close) { closeModal(); return; }
    var go = event.target.closest('[data-goto]'); if (go) { selectTab(go.getAttribute('data-goto')); return; }
    var button = event.target.closest('[data-action]'); if (!button) return;
    var action = button.getAttribute('data-action'), id = button.getAttribute('data-id');
    if (action === 'appointment') openAppointment(id, button);
    else if (action === 'patient') openPatient(id, button);
    else if (action === 'conversation') get('/api/admin/conversations/' + encodeURIComponent(id)).then(function (d) { renderTranscript(d.sessionId, d.messages); }).catch(function (e) { showToast(e.message, true); });
    else if (action === 'confirm') {
      button.disabled = true;
      patch('/api/admin/appointments/' + encodeURIComponent(id), { status: 'confirmed' }).then(function () { showToast('Appointment confirmed.'); loadTab(state.tab); }).catch(function (e) { showToast(e.message, true); button.disabled = false; });
    } else if (action === 'send-notification' || action === 'mark-sent') {
      button.disabled = true;
      post('/api/admin/outbox/' + encodeURIComponent(id) + '/' + (action === 'send-notification' ? 'send' : 'sent')).then(function () { showToast(action === 'send-notification' ? 'WhatsApp message sent.' : 'Notification marked as sent.'); loadOutbox(); }).catch(function (e) { showToast(e.message, true); button.disabled = false; });
    } else if (action === 'remove-holiday') {
      del('/api/admin/holidays/' + encodeURIComponent(id)).then(function (d) { renderHolidays(d.holidays || []); showToast('Holiday removed.'); }).catch(function (e) { showToast(e.message, true); });
    } else if (action === 'n8n-test') {
      button.disabled = true;
      post('/api/admin/integrations/n8n/test', {}).then(function () { showToast('Test event accepted by n8n.'); }).catch(function (e) { showToast(e.message, true); }).finally(function () { button.disabled = false; });
    } else if (action === 'copy') {
      clipboard(button.getAttribute('data-text') || '').then(function () { showToast('Message copied.'); }).catch(function (e) { showToast(e.message, true); });
    }
  });

  /* Form Submit Delegation */
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (form === el.loginForm) {
      event.preventDefault(); el.loginErr.hidden = true; el.loginOffline.hidden = true; el.loginBtn.disabled = true;
      post('/api/admin/login', { username: val(form, 'username'), password: val(form, 'password') }).then(function (d) {
        form.reset(); showShell(d.staff, {});
        return get('/api/admin/me').then(function (me) {
          state.wa = me.wa || {};
          if (el.waBadge) el.waBadge.textContent = state.wa.cloudConfigured ? 'WhatsApp Cloud' : 'WhatsApp outbox';
        });
      }).catch(function (e) {
        if (e instanceof TypeError || /fetch/i.test(e.message)) el.loginOffline.hidden = false;
        else { el.loginErr.textContent = e.message; el.loginErr.hidden = false; }
      }).finally(function () { el.loginBtn.disabled = false; });
      return;
    }
    if (form.id === 'mcTopSearch') {
      event.preventDefault();
      var q = ($('#mcSearchInput') && $('#mcSearchInput').value.trim()) || '';
      if ($('#rqQ')) $('#rqQ').value = q;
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
      put('/api/admin/settings', body).then(function () { showToast('Clinic schedule saved.'); if (el.scheduleWarn) el.scheduleWarn.hidden = true; loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admDoctorWhatsAppForm') {
      event.preventDefault();
      var doctorWaBody = { doctor_whatsapp: val(form, 'doctor_whatsapp').trim(), doctor_template_approved: val(form, 'doctor_template_approved') };
      put('/api/admin/settings', doctorWaBody).then(function () { showToast('Doctor WhatsApp alert settings saved.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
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
      event.preventDefault(); post('/api/admin/holidays', { date: val(form, 'date'), reason: val(form, 'reason') }).then(function (d) { form.reset(); renderHolidays(d.holidays || []); showToast('Holiday added.'); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admBlockForm') {
      event.preventDefault(); post('/api/admin/slots/block', { date: val(form, 'date'), time: val(form, 'time'), reason: val(form, 'reason') }).then(function () { form.reset(); showToast('Slot blocked.'); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admPasswordForm') {
      event.preventDefault(); var next = val(form, 'next');
      if (next !== val(form, 'confirm')) return showToast('The new passwords do not match.', true);
      post('/api/admin/password', { current: val(form, 'current'), next: next }).then(function () { form.reset(); showToast('Password updated.'); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admAppointmentForm') {
      event.preventDefault(); var id = form.getAttribute('data-id');
      var body = { date: val(form, 'date'), time: val(form, 'time'), status: val(form, 'status'), notes: val(form, 'notes'), recordSitting: !!$('input[name="recordSitting"]', form).checked };
      patch('/api/admin/appointments/' + encodeURIComponent(id), body).then(function () { closeModal(); showToast('Appointment updated.'); loadTab(state.tab); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admNewBookingForm') {
      event.preventDefault(); var data = { name: val(form, 'name'), phone: val(form, 'phone'), concern: val(form, 'concern'), date: val(form, 'date'), time: val(form, 'time'), notes: val(form, 'notes'), consent: !!$('input[name="consent"]', form).checked, confirm: !!$('input[name="confirm"]', form).checked };
      post('/api/admin/appointments', data).then(function () { closeModal(); showToast(data.confirm ? 'Booking created and confirmed.' : 'Booking request created.'); loadTab(state.tab); }).catch(function (e) { showToast(e.message, true); });
    }
  });

  document.addEventListener('change', function (event) {
    if (event.target.matches('#profilePhotoFile')) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024 || ['image/png', 'image/jpeg', 'image/webp'].indexOf(file.type) < 0) { event.target.value = ''; return showToast('Choose a PNG, JPG or WebP photo up to 8 MB.', true); }
      fetch('/api/admin/profile/photo', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type, 'X-CSRF': '1' }, body: file }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) { if (!r.ok) throw new Error(data.message || 'Photo upload failed.'); return data; });
      }).then(function (data) { var preview = $('#profilePhotoPreview'); if (preview && data.profile) preview.src = data.profile.photo; showToast('Doctor photo updated.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (event.target.matches('[data-new-date]')) loadNewBookingSlots(event.target.value);
    else if (event.target.matches('[data-request-date]')) loadRequestBookingSlots(event.target.value);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !el.modal.hidden) { closeModal(); return; }
    if (event.key === 'Tab' && !el.modal.hidden) {
      var focusables = $$('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]', el.modalCard).filter(function (x) { return !x.hidden; });
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  /* Chrome Controls */
  var menuBtn = $('#mcMenuBtn');
  if (menuBtn) menuBtn.addEventListener('click', function () {
    if (window.innerWidth <= 960) {
      var open = el.shell.classList.toggle('is-mobile-open');
      if (el.backdrop) el.backdrop.hidden = !open;
    } else {
      el.shell.classList.toggle('is-collapsed');
    }
  });
  var sideClose = $('#mcSideClose');
  if (sideClose) sideClose.addEventListener('click', closeMobileSidebar);
  if (el.backdrop) el.backdrop.addEventListener('click', closeMobileSidebar);

  var themeBtn = $('#mcThemeBtn');
  if (themeBtn) {
    if (localStorage.getItem('cs-adm-dark') === '1') document.body.classList.add('is-dark');
    themeBtn.addEventListener('click', function () {
      var dark = document.body.classList.toggle('is-dark');
      try { localStorage.setItem('cs-adm-dark', dark ? '1' : '0'); } catch (_) {}
    });
  }
  var fullBtn = $('#mcFullBtn');
  if (fullBtn) fullBtn.addEventListener('click', function () {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {});
    else document.exitFullscreen && document.exitFullscreen().catch(function () {});
  });

  if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', function () {
    post('/api/admin/logout').catch(function () {}).finally(function () { showLogin('You are signed out.'); });
  });
  if ($('#ovRefresh')) $('#ovRefresh').addEventListener('click', loadOverview);
  if ($('#rqNew')) $('#rqNew').addEventListener('click', function (e) { openNewBooking(e.currentTarget); });
  if ($('#rqClear')) $('#rqClear').addEventListener('click', function () { $('#rqQ').value = ''; $('#rqStatus').value = ''; $('#rqDate').value = ''; loadRequests(); });
  if ($('#ptClear')) $('#ptClear').addEventListener('click', function () { $('#ptQ').value = ''; loadPatients(); });
  if ($('#obRefresh')) $('#obRefresh').addEventListener('click', loadOutbox);
  if ($('#obStatus')) $('#obStatus').addEventListener('change', loadOutbox);
  if ($('#chRefresh')) $('#chRefresh').addEventListener('click', loadChats);
  if ($('#auRefresh')) $('#auRefresh').addEventListener('click', loadAudit);

  get('/api/admin/me').then(function (d) { showShell(d.staff, d.wa); }).catch(function (err) {
    if (err && (err.isStatic || err.status === 404 || err.status === 405 || err instanceof TypeError)) {
      state.preview = true;
      showShell({ username: 'dr.sejal', name: 'Dr. Sejal More (Preview)' }, { cloudConfigured: false });
      if (el.waBadge) {
        el.waBadge.textContent = 'Live Preview';
        el.waBadge.classList.add('is-cloud');
        el.waBadge.title = 'Interactive dashboard preview on Vercel (connect a database for live patient records)';
      }
    } else {
      el.login.hidden = false;
      el.shell.hidden = true;
    }
  });
})();
