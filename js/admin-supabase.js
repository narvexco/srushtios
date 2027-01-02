/* Srushti Clinic — Supabase CRM adapter for static hosting (Vercel).
   Staff sign in with email + one-time code (Supabase Auth). Every table call
   uses the signed-in user's JWT and is restricted by row-level security; the
   public anon key alone cannot read patient data. No sample/demo records exist
   here: an empty project shows empty states. */
(function () {
  'use strict';
  var CFG_KEY = 'cs-supabase-config';
  var SESSION_KEY = 'cs-supabase-session';
  var recoveryToken = window.__clinicRecoveryToken || '';
  delete window.__clinicRecoveryToken;
  var IST_OFFSET = 330 * 60000;
  var LOGIN_LIMIT_KEY = 'cs-login-attempts';
  function checkLoginLimit() {
    try {
      var d = JSON.parse(sessionStorage.getItem(LOGIN_LIMIT_KEY) || '{}');
      if (d.until && d.until > Date.now()) {
        var wait = Math.max(1, Math.ceil((d.until - Date.now()) / 1000));
        throw new Error('Too many failed sign-in attempts. Please wait ' + wait + ' seconds and try again.');
      }
    } catch (e) { if (e && /Too many failed/.test(e.message)) throw e; }
  }
  function noteLoginFailure() {
    try {
      var d = JSON.parse(sessionStorage.getItem(LOGIN_LIMIT_KEY) || '{}');
      var count = (d.until && d.until <= Date.now() ? 0 : Number(d.count || 0)) + 1;
      sessionStorage.setItem(LOGIN_LIMIT_KEY, JSON.stringify({ count: count, until: count >= 5 ? Date.now() + 60000 : 0 }));
    } catch (_) {}
  }
  function clearLoginFailures() {
    try { sessionStorage.removeItem(LOGIN_LIMIT_KEY); } catch (_) {}
  }
  function safeSearch(v) {
    return String(v || '').replace(/[(),*%.\\"'`;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  function baseCfg() { return window.CS_SUPABASE_CONFIG || {}; }
  function cleanUrl(v) { return String(v || '').trim().replace(/\/+$/, ''); }
  function loadLocalCfg() {
    try { var o = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function cfg() {
    var b = baseCfg(), l = loadLocalCfg();
    var url = cleanUrl(b.url || l.url), key = String(b.anonKey || b.anon_key || l.anonKey || l.anon_key || '').trim();
    return { url: url, anonKey: key };
  }
  function configured() { var c = cfg(); return !!(/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(c.url) && c.anonKey.length > 20); }
  function saveConfig(url, key) {
    url = cleanUrl(url); key = String(key || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw new Error('Enter the Supabase project URL, for example https://your-project.supabase.co');
    var role = '';
    try { if (key.split('.').length === 3) role = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (_) {}
    if (key.length < 20 || /^sb_secret_/i.test(key) || role === 'service_role' || /service_role/i.test(key)) throw new Error('Paste the public anon key (never the service_role key).');
    var c = { url: url, anonKey: key };
    try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) {}
    return c;
  }
  function resetConfig() { try { localStorage.removeItem(CFG_KEY); } catch (e) {} }

  /* ---------- session ---------- */
  // Keep staff tokens in this page only. Closing or reloading the page locks it.
  var pageSession = null;
  var sessionGeneration = 0;
  var refreshInFlight = null;
  var stopInbox = function () {};
  try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
  function loadSession() {
    return pageSession;
  }
  function storeSession(s) {
    if (!s || !s.access_token) { clearSession(); return null; }
    var out = { access_token: s.access_token, refresh_token: s.refresh_token || (loadSession() || {}).refresh_token || '', expires_at: Date.now() + (Number(s.expires_in || 3600) * 1000), user: s.user || null };
    pageSession = out;
    return out;
  }
  function clearSession() { stopInbox(); pageSession = null; sessionGeneration++; try { localStorage.removeItem(SESSION_KEY); } catch (e) {} }
  var state = { staff: null };

  function authHeaders(token) {
    var c = cfg();
    return { apikey: c.anonKey, Authorization: 'Bearer ' + (token || c.anonKey), 'Content-Type': 'application/json' };
  }
  function parse(text) { try { return text ? JSON.parse(text) : null; } catch (e) { return null; } }
  function errText(r, data, fallback) {
    if (data && (data.msg || data.message || data.error_description || data.error)) return String(data.msg || data.message || data.error_description || data.error);
    if (r && r.status === 429) return 'Too many requests. Please wait a moment and try again.';
    return fallback || ('Request failed (' + (r ? r.status : 'network') + ').');
  }
  function authFetch(path, opts) {
    var c = cfg();
    if (!configured()) return Promise.reject(new Error('Supabase is not configured yet.'));
    opts = opts || {};
    var headers = Object.assign({ apikey: c.anonKey, 'Content-Type': 'application/json' }, opts.headers || {});
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    return fetch(c.url + '/auth/v1' + path, { method: opts.method || 'POST', headers: headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }).then(function (r) {
      return r.text().then(function (text) {
        var data = parse(text);
        if (!r.ok) { var e = new Error(errText(r, data, 'Sign-in service did not accept the request.')); e.status = r.status; throw e; }
        return data || {};
      });
    });
  }
  function refreshSession() {
    if (refreshInFlight) return refreshInFlight;
    var s = loadSession(); if (!s || !s.refresh_token) return Promise.reject(Object.assign(new Error('Your session ended. Sign in again.'), { status: 401 }));
    var generation = sessionGeneration;
    if (!configured()) return Promise.reject(Object.assign(new Error('Supabase is not configured.'), { status: 401 }));
    refreshInFlight = authFetch('/token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } }).then(function (d) {
      if (generation !== sessionGeneration || !loadSession()) throw httpErr(401, 'Your session ended. Sign in again.');
      d.refresh_token = d.refresh_token || s.refresh_token;
      return storeSession(d);
    }).catch(function (e) { if (generation === sessionGeneration) clearSession(); throw e; })
      .finally(function () { refreshInFlight = null; });
    return refreshInFlight;
  }
  function validSession() {
    var s = loadSession();
    if (!s) return Promise.reject(Object.assign(new Error('Please sign in.'), { status: 401 }));
    if (s.expires_at && s.expires_at > Date.now() + 20000) return Promise.resolve(s);
    return refreshSession();
  }

  function rest(path, opts) {
    opts = opts || {};
    return validSession().then(function (s) {
      var c = cfg();
      var headers = Object.assign({ apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, Accept: 'application/json' }, opts.headers || {});
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      if (opts.prefer) headers.Prefer = opts.prefer;
      return fetch(c.url + '/rest/v1/' + path, { method: opts.method || 'GET', headers: headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }).then(function (r) {
        return r.text().then(function (text) {
          var data = parse(text);
          if (r.status === 401) { return refreshSession().then(function () { return rest(path, opts); }); }
          if (!r.ok) { var e = new Error(errText(r, data, 'Database request failed.')); e.status = r.status; e.details = data; throw e; }
          return data;
        });
      });
    });
  }
  function qs(params) {
    return Object.keys(params || {}).filter(function (k) { return params[k] !== undefined && params[k] !== null && params[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  }
  function select(table, params) { var q = qs(params); return rest(table + (q ? '?' + q : '')).then(function (d) { return Array.isArray(d) ? d : []; }); }
  function insert(table, row, single) {
    return rest(table + (single ? '?select=*' : ''), { method: 'POST', body: Array.isArray(row) ? row : [row], prefer: 'return=representation' }).then(function (d) { return single ? (Array.isArray(d) ? d[0] : d) : d; });
  }
  function patchRows(table, filter, row) {
    return rest(table + '?' + filter, { method: 'PATCH', body: row, prefer: 'return=representation' }).then(function (d) { return Array.isArray(d) ? d : []; });
  }
  function removeRows(table, filter) { return rest(table + '?' + filter, { method: 'DELETE', prefer: 'return=minimal' }); }
  function upsert(table, rows, onConflict) {
    return rest(table + (onConflict ? '?on_conflict=' + encodeURIComponent(onConflict) : ''), { method: 'POST', body: Array.isArray(rows) ? rows : [rows], prefer: 'resolution=merge-duplicates,return=representation' });
  }

  /* ---------- helpers ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function istNow() {
    var d = new Date(Date.now() + IST_OFFSET);
    return { date: d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), clock: pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) };
  }
  function nowIso() {
    var d = new Date(Date.now() + IST_OFFSET);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + 'T' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + '+05:30';
  }
  function isDateStr(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function parseHM(s) { var m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? (parseInt(m[1], 10) % 24) * 60 + parseInt(m[2], 10) : 0; }
  function hm(m) { return pad2(Math.floor(m / 60) % 24) + ':' + pad2(m % 60); }
  function fmt12(m) { var h = Math.floor(m / 60) % 24, mm = m % 60, ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad2(mm) + ' ' + ap; }
  function weekdayOf(s) { var p = s.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); }
  function addDays(s, n) { var p = s.split('-').map(Number); var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function diffDays(a, b) { var pa = a.split('-').map(Number), pb = b.split('-').map(Number); return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000); }
  function prettyDate(s) { var p = s.split('-').map(Number); try { return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(p[0], p[1] - 1, p[2]))); } catch (e) { return s; } }
  function cleanPhone(raw) { var d = String(raw || '').replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1); return d; }
  function cleanConcern(raw) { var c = String(raw || '').trim().toLowerCase(); if (/\bprp\b/.test(c)) return 'prp'; if (/hair|baal|बाल|केस/.test(c)) return 'hair'; return 'other'; }
  function actor() { return 'staff:' + ((state.staff && (state.staff.username || state.staff.email)) || 'admin'); }
  function audit(action, entity, entityId, detail) {
    return insert('audit_log', { actor: actor(), action: action, entity: entity || '', entity_id: String(entityId || ''), detail: String(detail || '').slice(0, 400), ip: 'browser', created_at: nowIso() }).catch(function () {});
  }
  function settingsMap() {
    return select('settings', { select: 'key,value' }).then(function (rows) { var m = {}; (rows || []).forEach(function (r) { m[r.key] = r.value; }); return m; });
  }
  function inactiveWa() {
    return Object.assign({ mode: 'outbox', cloudConfigured: false, webhookConfigured: false, autoConfirmReady: false, tokenMasked: '', tokenSource: 'none', phoneNumberId: '', phoneIdSource: 'none', wabaId: '', wabaIdSource: 'none', appSecretSource: 'none', verifyTokenSource: 'none', langSource: 'none', templateLang: 'en', doctorRecipientConfigured: false, doctorTemplateApproved: false, doctorWhatsapp: '', notifyDoctor: false, autoConfirm: false, remindersEnabled: false, businessNumber: '', graphVersion: 'v23.0', webhookUrl: '/api/whatsapp/webhook', cronSecretConfigured: false, staticHost: true }, waConfig || {});
  }
  var waConnected = false;
  var waConfig = null;
  function whatsappRequest(path, body) {
    return validSession().then(function (s) {
      return fetch('/api/whatsapp/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw httpErr(r.status, d.error || 'WhatsApp service is unavailable.');
        return d;
      });
    });
  }
  function waStatus() {
    return whatsappRequest('status').then(function (d) {
      waConnected = d.cloudConfigured === true;
      waConfig = { cloudConfigured: waConnected, webhookConfigured: d.webhookConfigured === true,
        mode: waConnected ? 'cloud' : 'outbox', fields: d.fields || {}, statusAvailable: true };
    }, function () {
      waConnected = false; waConfig = { statusAvailable: false };
    }).then(inactiveWa);
  }
  function refFor(date) {
    var compact = String(date || istNow().date).replace(/-/g, '').slice(2), chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', tail = '';
    for (var i = 0; i < 4; i++) tail += chars[Math.floor(Math.random() * chars.length)];
    return 'CS-' + compact + '-' + tail;
  }
  function dayPolicy(settings) {
    var s = settings || {};
    return { configured: s.schedule_configured === '1', start: s.opd_start || '18:00', end: s.opd_end || '22:00', step: Math.max(10, parseInt(s.slot_minutes || '30', 10) || 30), workingDays: String(s.working_days || '').split(',').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return n >= 0 && n <= 6; }), maxDaysAhead: Math.min(90, Math.max(1, parseInt(s.max_days_ahead || '30', 10) || 30)), leadMinutes: Math.max(0, parseInt(s.lead_minutes || '30', 10) || 0) };
  }
  function dayInfo(date, settings, holiday, booked, blocks) {
    var p = dayPolicy(settings), now = istNow(), out = { date: date, weekday: weekdayOf(date), today: now.date, closed: false, closedReason: '', slots: [], freeCount: 0, label: prettyDate(date), policy: { configured: p.configured } };
    var delta = diffDays(now.date, date);
    if (!p.configured) { out.closed = true; out.closedReason = 'not_configured'; }
    else if (delta < 0) { out.closed = true; out.closedReason = 'past'; }
    else if (delta > p.maxDaysAhead) { out.closed = true; out.closedReason = 'far'; }
    else if (p.workingDays.indexOf(out.weekday) === -1) { out.closed = true; out.closedReason = 'weekly_off'; }
    else if (holiday) { out.closed = true; out.closedReason = 'holiday'; out.holidayReason = holiday.reason || ''; }
    var startMin = parseHM(p.start), endMin = parseHM(p.end);
    if (!out.closed) {
      for (var m = startMin; m < endMin; m += p.step) {
        var t = hm(m), status = 'free';
        if (delta === 0 && m < now.minutes + p.leadMinutes) status = 'past';
        else if (booked && booked[t]) status = 'booked';
        else if (blocks && blocks[t]) status = 'blocked';
        var slot = { time: t, end: hm(m + p.step), label: fmt12(m), status: status, available: status === 'free' };
        out.slots.push(slot); if (slot.available) out.freeCount++;
      }
    }
    return out;
  }
  function scheduleFor(date) {
    var now = istNow(); date = isDateStr(date) ? date : now.date;
    return Promise.all([
      settingsMap(),
      select('holidays', { select: '*', date: 'eq.' + date }),
      select('appointments', { select: '*', date: 'eq.' + date }),
      select('slot_blocks', { select: '*', date: 'eq.' + date })
    ]).then(function (r) {
      var settings = r[0], holiday = (r[1] || [])[0] || null, appts = r[2] || [], blocksArr = r[3] || [];
      var booked = {}, blocked = {};
      appts.forEach(function (a) { if (a.request_type === 'appointment' && ['new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'no_show'].indexOf(a.status) >= 0) booked[a.time] = a; });
      blocksArr.forEach(function (b) { blocked[b.time] = b; });
      var info = dayInfo(date, settings, holiday, booked, blocked);
      var rows = info.slots.map(function (s) {
        var a = booked[s.time] || null;
        if (a) return { time: s.time, label: s.label, state: 'booked', appointment: { id: a.id, ref: a.ref, name: a.name, phone: a.phone, status: a.status, concern: a.concern } };
        if (blocked[s.time]) return { time: s.time, label: s.label, state: 'blocked', reason: blocked[s.time].reason || 'Blocked' };
        return { time: s.time, label: s.label, state: s.status === 'past' ? 'past' : 'free' };
      });
      return { date: date, label: prettyDate(date), weekday: info.weekday, today: now.date, closed: info.closed, closedReason: info.closedReason, holidayReason: info.holidayReason || '', slots: rows, freeCount: rows.filter(function (x) { return x.state === 'free'; }).length, total: rows.length };
    });
  }
  function listAppts(params) {
    params = params || {};
    var per = { select: '*', order: 'date.desc,time.desc', limit: 200 };
    if (params.status) per.status = 'eq.' + params.status;
    if (params.date) per.date = 'eq.' + params.date;
    if (params.q) { var q = safeSearch(params.q); if (q) per.or = '(name.ilike.*' + q + '*,phone.ilike.*' + q + '*,ref.ilike.*' + q + '*,availability.ilike.*' + q + '*)'; }
    if (params.all) delete per.limit;
    return select('appointments', per).then(function (rows) {
      if (!rows.length) return rows;
      var ids = Array.from(new Set(rows.map(function (r) { return r.patient_id; }).filter(Boolean)));
      return select('patients', { select: 'id,visits', id: 'in.(' + ids.join(',') + ')' }).then(function (pts) {
        var map = {}; pts.forEach(function (p) { map[p.id] = p.visits || 0; });
        rows.forEach(function (r) { r.patient_visits = map[r.patient_id] || 0; });
        return rows;
      }).catch(function () { return rows; });
    });
  }
  function formatNotificationBody(appt, kind, params, body) {
    if (body) return body;
    var name = (appt && appt.name) || (params && params[0]) || 'Patient';
    var ref = (appt && appt.ref) || '';
    if (kind === 'appointment_received') {
      return 'Hello ' + name + ', we received your appointment request at Srushti Clinic' + (params && params[2] ? ' for ' + params[2] : '') + (ref ? ' (Ref: ' + ref + ')' : '') + '. We will confirm shortly.';
    }
    if (kind === 'appointment_confirmed') {
      return 'Hello ' + name + ', your appointment at Srushti Clinic is confirmed for ' + ((params && params[1]) || '') + (params && params[2] ? ' at ' + params[2] : '') + (ref ? ' (Ref: ' + ref + ')' : '') + '.';
    }
    if (kind === 'appointment_cancelled') {
      return 'Hello ' + name + ', your Srushti Clinic appointment' + (ref ? ' (' + ref + ')' : '') + (params && params[2] ? ' on ' + params[2] : '') + (params && params[3] ? ' at ' + params[3] : '') + ' has been cancelled.';
    }
    if (kind === 'appointment_rescheduled') {
      return 'Hello ' + name + ', your Srushti Clinic appointment' + (ref ? ' (' + ref + ')' : '') + ' has been rescheduled to ' + ((params && params[2]) || '') + (params && params[3] ? ' at ' + params[3] : '') + '.';
    }
    if (kind === 'feedback_request') {
      var reviewUrl = params && params[1] ? String(params[1]).trim() : '';
      return 'Hello ' + name + ', thank you for visiting Srushti Clinic today. We would truly appreciate your feedback!' + (reviewUrl ? ' Please share your experience on Google: ' + reviewUrl : ' Simply reply here with your feedback.');
    }
    if (kind === 'doctor_new_booking') {
      return 'Srushti Clinic Alert: Appointment ' + ((params && params[0]) || ref) + ' for ' + ((params && params[1]) || name) + ' (+91 ' + ((params && params[2]) || '') + '). Concern: ' + ((params && params[3]) || 'consultation') + '. Time: ' + ((params && params[4]) || '') + '. Source: ' + ((params && params[5]) || 'CRM') + '.';
    }
    return 'Hello ' + name + ', this is Srushti Clinic.' + (ref ? ' Reference ' + ref + '.' : '');
  }
  function queueNotification(appt, kind, recipient, params, body) {
    var tmpl = formatNotificationBody(appt, kind, params, body);
    return insert('notifications', { appointment_id: appt.id || null, kind: kind, template_params: JSON.stringify(params || []), recipient: recipient || appt.phone || 'clinic', body: tmpl, status: 'queued', wa_link: recipient && recipient !== 'clinic' ? 'https://wa.me/91' + cleanPhone(recipient) + '?text=' + encodeURIComponent(tmpl) : '', created_at: nowIso() }, true).catch(function () { return null; });
  }
  function autoQueueReviewRequest(appt) {
    return settingsMap().then(function (s) {
      var reviewUrl = String((s && s.google_review_url) || '').trim();
      var params = reviewUrl ? [appt.name, reviewUrl] : [appt.name];
      return queueNotification(appt, 'feedback_request', appt.phone, params).then(function (row) {
        if (row && row.id && waConnected && reviewUrl) {
          return whatsappRequest('send', { notificationId: row.id }).catch(function () {});
        }
      });
    }).catch(function () {});
  }
  function autoQueueDoctorAlert(appt, nd, nt) {
    return settingsMap().then(function (s) {
      if (s && s.notify_doctor === '0') return;
      var docPhone = cleanPhone((s && s.doctor_whatsapp) || '');
      if (!/^[6-9]\d{9}$/.test(docPhone)) return;
      var params = [appt.ref || '', appt.name || '', cleanPhone(appt.phone), appt.concern || 'consultation', prettyDate(nd) + ' at ' + fmt12(parseHM(nt)), 'confirmed'];
      return queueNotification(appt, 'doctor_new_booking', docPhone, params).then(function (row) {
        if (row && row.id && waConnected && s && s.doctor_template_approved === '1') {
          return whatsappRequest('send', { notificationId: row.id }).catch(function () {});
        }
      });
    }).catch(function () {});
  }
  function statsFrom(all, settings) {
    var today = istNow().date, ago = addDays(today, -30), p = dayPolicy(settings || {});
    var todays = all.filter(function (a) { return a.date === today; }), recent = all.filter(function (a) { return a.date >= ago && a.date <= today && a.request_type === 'appointment'; });
    var slotCount = 0; if (p.configured) { var info = dayInfo(today, settings || {}); slotCount = info.closed ? 0 : info.slots.length; }
    function count(list, fn) { return list.filter(fn).length; }
    return {
      today: today,
      todayTotal: count(todays, function (a) { return a.status !== 'cancelled'; }),
      todayNew: count(todays, function (a) { return a.status === 'new'; }),
      todayConfirmed: count(todays, function (a) { return a.request_type === 'appointment' && a.status === 'confirmed'; }),
      todayVisited: count(todays, function (a) { return a.request_type === 'appointment' && a.status === 'visited'; }),
      todayInConsult: count(todays, function (a) { return a.request_type === 'appointment' && a.status === 'in_consult'; }),
      todayWaiting: count(todays, function (a) { return a.request_type === 'appointment' && (a.status === 'confirmed' || a.status === 'in_consult'); }),
      noShow30: count(recent, function (a) { return a.status === 'no_show'; }),
      total30: count(recent, function (a) { return a.status !== 'cancelled'; }),
      todayFollowUp: count(todays, function (a) { return a.request_type === 'appointment' && a.status === 'follow_up'; }),
      todayFree: 0, todayCapacity: slotCount,
      newAll: count(all, function (a) { return a.status === 'new'; }),
      upcoming: count(all, function (a) { return a.date >= today && a.request_type === 'appointment' && (a.status === 'new' || a.status === 'confirmed'); }),
      outboxQueued: 0, chatToday: 0, delivered: 0
    };
  }
  function listConversations(limit, offset) {
    limit = Math.min(200, Math.max(1, parseInt(limit, 10) || 60));
    return select('staff_chat_summary', { select: '*', order: 'updated_at.desc,id.desc', limit: limit, offset: Math.max(0, parseInt(offset, 10) || 0) });
  }
  function staffFromRow(row) { return { username: row.username || row.email || 'staff', name: row.display_name || row.name || 'Clinic staff', role: row.role || 'doctor', email: row.email || '' }; }
  function loadStaff(email) {
    return select('staff', { select: '*', email: 'eq.' + String(email || '').toLowerCase() }).then(function (rows) {
      if (!rows || !rows.length) return null;
      state.staff = staffFromRow(rows[0]);
      return state.staff;
    });
  }
  function doctorProfile(settings) {
    function g(k, d) { return (settings && settings[k] != null && settings[k] !== '') ? settings[k] : d; }
    return { name: g('doctor_profile_name', 'Dr. Sejal More'), degree: g('doctor_profile_degree', ''), specialization: g('doctor_profile_specialization', ''), experience: g('doctor_profile_experience', ''), qualifications: g('doctor_profile_qualifications', ''), focusAreas: g('doctor_profile_focus_areas', ''), bio: g('doctor_profile_bio', ''), approach: g('doctor_profile_approach', ''), googleProfileUrl: g('google_profile_url', ''), photo: g('doctor_profile_photo', 'public/images/dr-sejal-profile.webp') };
  }
  function safeSettings(s) { return Object.assign({}, s || {}); }

  /* ---------- endpoint router ---------- */
  function route(method, fullUrl, body) {
    var u = new URL(fullUrl, location.origin), p = u.pathname, q = u.searchParams, m;
    try { p = decodeURIComponent(p); } catch (_) {}
    if (p === '/api/admin/me' && method === 'GET') {
      return validSession().then(loadSessionStaff).then(function (staff) {
        return waStatus().then(function (wa) { return { ok: true, staff: staff, wa: wa }; });
      });
    }
    if (p === '/api/admin/overview' && method === 'GET') {
      var date = isDateStr(q.get('date')) ? q.get('date') : istNow().date;
      return Promise.all([settingsMap(), scheduleFor(date), listAppts({ date: date }), listAppts({ limit: 12 }),
        rest('rpc/clinic_dashboard_counts', { method: 'POST', body: {} }), listConversations(8),
        select('notifications', { select: '*', status: 'eq.queued', order: 'id.desc', limit: 12 }),
        select('appointments', { select: 'date,request_type,status', date: 'eq.' + istNow().date }),
        waStatus()
      ]).then(function (r) {
        var settings = r[0], schedule = r[1], today = r[2], recent = r[3], all = r[4], convs = r[5], outbox = r[6];
        var stats = Object.assign(statsFrom(r[7], settings), all || {});
        stats.outboxQueued = outbox.length;
        stats.chatToday = convs.filter(function (c) { return String(c.updated_at || '').slice(0, 10) >= stats.today; }).length;
        return { ok: true, stats: stats, date: date, schedule: schedule, today: today, recent: recent, outbox: outbox, conversations: convs, whatsapp: r[8], settings: safeSettings(settings) };
      });
    }
    if (p === '/api/admin/schedule' && method === 'GET') {
      return scheduleFor(q.get('date')).then(function (sch) { return { ok: true, schedule: sch }; });
    }
    if (p === '/api/admin/appointments' && method === 'GET') {
      return listAppts({ status: q.get('status'), date: q.get('date'), q: q.get('q') }).then(function (rows) { return { ok: true, appointments: rows }; });
    }
    if (p === '/api/admin/appointments' && method === 'POST') {
      return createAppointment(body || {});
    }
    if ((m = /^\/api\/admin\/appointments\/(\d+)$/.exec(p))) {
      var aid = Number(m[1]);
      if (method === 'GET') {
        return Promise.all([select('appointments', { select: '*', id: 'eq.' + aid }), select('notifications', { select: '*', appointment_id: 'eq.' + aid, order: 'id.desc' }), select('sittings', { select: '*', appointment_id: 'eq.' + aid, order: 'sitting_date.desc' })]).then(function (r) {
          if (!r[0].length) throw httpErr(404, 'Appointment not found.');
          return { ok: true, appointment: r[0][0], notifications: r[1] || [], sittings: r[2] || [] };
        });
      }
      if (method === 'PATCH') return updateAppointment(aid, body || {});
    }
    if (p === '/api/admin/patients' && method === 'GET') {
      var per = { select: '*', order: 'updated_at.desc', limit: 100 };
      var qq = safeSearch(q.get('q'));
      if (qq) per.or = '(name.ilike.*' + qq + '*,phone.ilike.*' + qq + '*)';
      return select('patients', per).then(function (rows) { return { ok: true, patients: rows }; });
    }
    if ((m = /^\/api\/admin\/patients\/(\d+)$/.exec(p)) && method === 'GET') {
      var pid = Number(m[1]);
      return Promise.all([select('patients', { select: '*', id: 'eq.' + pid }), select('appointments', { select: '*', patient_id: 'eq.' + pid, order: 'date.desc,time.desc', limit: 50 }), select('sittings', { select: '*', patient_id: 'eq.' + pid, order: 'sitting_date.desc', limit: 50 })]).then(function (r) {
        if (!r[0].length) throw httpErr(404, 'Patient not found.');
        return { ok: true, patient: r[0][0], appointments: r[1] || [], sittings: r[2] || [] };
      });
    }
    if (p === '/api/admin/sittings' && method === 'POST') {
      var sp = { patient_id: Number(body.patientId), appointment_id: body.appointmentId || null, sitting_date: String(body.date || nowIso().slice(0, 10)), notes: String(body.notes || '').slice(0, 300), created_at: nowIso() };
      if (!isDateStr(sp.sitting_date)) return Promise.reject(httpErr(400, 'Use YYYY-MM-DD'));
      return insert('sittings', sp, true).then(function (row) { return audit('sitting.create', 'patient', sp.patient_id, sp.sitting_date).then(function () { return { ok: true, sitting: row }; }); });
    }
    if (p === '/api/admin/settings' && method === 'GET') {
      return settingsMap().then(function (s) {
        return { ok: true, settings: safeSettings(s), integrations: { whatsapp: inactiveWa() }, profile: doctorProfile(s), staff: state.staff ? { username: state.staff.username, name: state.staff.name } : null };
      });
    }
    if (p === '/api/admin/settings' && method === 'PUT') return saveSettings(body || {});
    if (p === '/api/admin/site-content' && method === 'GET') {
      return select('site_content', { select: 'key,value' }).then(function (rows) { var o = {}; rows.forEach(function (r) { o[r.key] = r.value; }); return { ok: true, content: o }; });
    }
    if (p === '/api/admin/site-content' && method === 'PUT') {
      var changes = body && body.changes; if (!changes || typeof changes !== 'object') return Promise.reject(httpErr(422, 'No changes to save.'));
      var keys = Object.keys(changes); if (!keys.length) return Promise.reject(httpErr(422, 'No changes to save.'));
      var now = nowIso(), put = [], delKeys = [];
      keys.forEach(function (k) {
        var v = changes[k];
        if (v === null || v === undefined || v === '') { delKeys.push(k); return; }
        var s = String(v); if (s.length > 12000) throw httpErr(422, 'Text for ' + k + ' is too long.'); put.push({ key: k, value: s, updated_at: now });
      });
      var chain = Promise.resolve();
      if (delKeys.length) chain = chain.then(function () { return removeRows('site_content', 'key=in.(' + delKeys.map(encodeURIComponent).join(',') + ')'); });
      if (put.length) chain = chain.then(function () { return upsert('site_content', put, 'key'); });
      return chain.then(function () { return audit('site_content.update', 'site_content', '', keys.join(', ')); }).then(function () { return { ok: true, changed: keys.length }; });
    }
    if (p === '/api/admin/site-content/upload' && method === 'POST') return Promise.reject(httpErr(501, 'Use the image field with a Supabase Storage public URL, or upload from the Node clinic server.'));
    if (p === '/api/admin/library' && method === 'GET') return libraryGet();
    if (p === '/api/admin/library/cases' && method === 'POST') return libraryCreateCase(body || {});
    if ((m = /^\/api\/admin\/library\/cases\/(\d+)$/.exec(p))) {
      var cid = Number(m[1]);
      if (method === 'PATCH') return libraryPatchCase(cid, body || {});
      if (method === 'DELETE') return libraryDeleteCase(cid);
    }
    if ((m = /^\/api\/admin\/library\/reviews\/(\d+)$/.exec(p))) {
      var rid = Number(m[1]);
      if (method === 'PATCH') return libraryPatchReview(rid, body || {});
      if (method === 'DELETE') return removeRows('reviews', 'id=eq.' + rid).then(function () { return audit('review.delete', 'review', String(rid), 'removed'); }).then(function () { return { ok: true }; });
    }
    if (p === '/api/admin/library/google-review' && method === 'PUT') {
      var url = String(body && body.url || '').trim();
      if (url && !/^https:\/\/(?:g\.page|maps\.app\.goo\.gl|search\.google\.com|www\.google\.com|google\.com|maps\.google\.com)\/[^\s]+$/i.test(url)) return Promise.reject(httpErr(422, 'Use the official Google review link.'));
      return upsert('settings', { key: 'google_review_url', value: url }, 'key').then(function () { return audit('review.google_link', 'settings', '', url ? '[configured]' : '[cleared]'); }).then(function () { return { ok: true, googleReviewUrl: url }; });
    }
    if (p === '/api/admin/library/reviews' && method === 'POST') {
      var rev = body || {};
      if (!rev.permissionOnFile) return Promise.reject(httpErr(422, 'Confirm written patient permission is on file.'));
      if (!rev.permissionRef || String(rev.author || '').length < 2 || String(rev.body || '').length < 2) return Promise.reject(httpErr(422, 'Add patient label, review text and permission reference.'));
      var now2 = nowIso();
      return insert('reviews', { author: String(rev.author).slice(0, 80), rating: Math.max(1, Math.min(5, parseInt(rev.rating, 10) || 5)), body: String(rev.body).slice(0, 1200), source: String(rev.source || 'Patient feedback').slice(0, 60), reviewed_on: rev.reviewedOn || '', permission_on_file: 1, permission_ref: String(rev.permissionRef).slice(0, 160), visibility: ['pending', 'published', 'hidden'].indexOf(rev.visibility) >= 0 ? rev.visibility : 'pending', created_at: now2, updated_at: now2 }, true).then(function (row) { return audit('review.create', 'review', row.id, 'permission ref recorded').then(function () { return { ok: true, review: mapReview(row) }; }); });
    }
    if (p === '/api/admin/whatsapp' && method === 'GET') {
      return Promise.all([select('templates', { select: '*', order: 'id.asc' }), waStatus()]).then(function (result) { return { ok: true, status: result[1], templates: (result[0] || []).map(function (t) { return { name: t.name, category: String(t.category || 'UTILITY').toUpperCase(), body: t.body, approved: t.approved ? 1 : 0, edited: t.edited ? 1 : 0, meta_status: t.meta_status || '' }; }) }; });
    }
    if (p === '/api/admin/whatsapp/verify-live' && method === 'POST') return whatsappRequest('verify', {});
    if (p === '/api/admin/whatsapp' || p.indexOf('/api/admin/whatsapp/') === 0) {
      return Promise.reject(httpErr(501, 'WhatsApp Cloud API credentials and cron jobs need the Node clinic server. On this static host CRM data is live, but Meta sending remains switched off.'));
    }
    if (p === '/api/admin/templates/' || p.indexOf('/api/admin/templates/') === 0) return Promise.reject(httpErr(501, 'Template wording is read-only on the static host. Run the Node clinic server to edit templates.'));
    if (p === '/api/admin/profile' && method === 'PUT') {
      var fields = { name: 'doctor_profile_name', degree: 'doctor_profile_degree', specialization: 'doctor_profile_specialization', experience: 'doctor_profile_experience', qualifications: 'doctor_profile_qualifications', focusAreas: 'doctor_profile_focus_areas', bio: 'doctor_profile_bio', approach: 'doctor_profile_approach', googleProfileUrl: 'google_profile_url' };
      var rows = []; Object.keys(fields).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(body || {}, k)) return;
        var val = String(body[k] || '').slice(0, 1800);
        if (k === 'googleProfileUrl' && val && !/^https:\/\//i.test(val.trim())) throw httpErr(422, 'Google Business Profile link must start with https://');
        rows.push({ key: fields[k], value: val });
      });
      if (!rows.length) return Promise.reject(httpErr(422, 'Nothing to update.'));
      return upsert('settings', rows, 'key').then(function () { return audit('profile.update', 'doctor_profile', '', rows.map(function (r) { return r.key; }).join(', ')); }).then(settingsMap).then(function (s) { return { ok: true, profile: doctorProfile(s) }; });
    }
    if (p === '/api/admin/profile/photo' && method === 'POST') return Promise.reject(httpErr(501, 'Doctor photo uploads need the Node clinic server or a Supabase Storage public URL.'));
    if (p === '/api/admin/holidays' && method === 'GET') return select('holidays', { select: '*', order: 'date.asc' }).then(function (rows) { return { ok: true, holidays: rows || [] }; });
    if (p === '/api/admin/holidays' && method === 'POST') {
      if (!isDateStr(body && body.date)) return Promise.reject(httpErr(400, 'Use YYYY-MM-DD'));
      return upsert('holidays', { date: body.date, reason: String(body.reason || '').slice(0, 120), created_at: nowIso() }, 'date').then(function () { return audit('holiday.add', 'holiday', body.date, body.reason || ''); }).then(function () { return select('holidays', { select: '*', order: 'date.asc' }); }).then(function (rows) { return { ok: true, holidays: rows || [] }; });
    }
    if ((m = /^\/api\/admin\/holidays\/(\d{4}-\d{2}-\d{2})$/.exec(p)) && method === 'DELETE') {
      return removeRows('holidays', 'date=eq.' + m[1]).then(function () { return audit('holiday.remove', 'holiday', m[1], ''); }).then(function () { return select('holidays', { select: '*', order: 'date.asc' }); }).then(function (rows) { return { ok: true, holidays: rows || [] }; });
    }
    if (p === '/api/admin/slots/block' && method === 'POST') {
      if (!isDateStr(body && body.date) || !/^\d{2}:\d{2}$/.test(body && body.time || '')) return Promise.reject(httpErr(400, 'date + time required'));
      return upsert('slot_blocks', { date: body.date, time: body.time, reason: String(body.reason || 'Blocked').slice(0, 120), created_at: nowIso() }, 'date,time').then(function () { return audit('slot.block', 'slot', body.date + ' ' + body.time, body.reason || ''); }).then(function () { return scheduleFor(body.date); }).then(function (sch) { return { ok: true, schedule: sch }; });
    }
    if (p === '/api/admin/slots/block' && method === 'DELETE') {
      var bd = q.get('date'), bt = q.get('time'); if (!isDateStr(bd) || !/^\d{2}:\d{2}$/.test(bt || '')) return Promise.reject(httpErr(400, 'date + time required'));
      return removeRows('slot_blocks', 'date=eq.' + encodeURIComponent(bd) + '&time=eq.' + encodeURIComponent(bt)).then(function () { return audit('slot.unblock', 'slot', bd + ' ' + bt, ''); }).then(function () { return scheduleFor(bd); }).then(function (sch) { return { ok: true, schedule: sch }; });
    }
    if (p === '/api/admin/outbox' && method === 'GET') {
      var st = q.get('status') || '', per2 = { select: '*', order: 'id.desc', limit: 200 }; if (st) per2.status = 'eq.' + st;
      return Promise.all([select('notifications', per2), select('appointments', { select: 'id,ref,phone,name' }), waStatus()]).then(function (r) {
        var map = {}; r[1].forEach(function (a) { map[a.id] = a; });
        var items = r[0].map(function (n) { var a = map[n.appointment_id] || {}; return Object.assign({}, n, { ref: a.ref || '', appt_phone: a.phone || '', appt_name: a.name || '' }); });
        return { ok: true, items: items, wa: r[2] };
      });
    }
    if ((m = /^\/api\/admin\/outbox\/(\d+)\/(sent|send)$/.exec(p)) && method === 'POST') {
      var nid = Number(m[1]); if (m[2] === 'send') return whatsappRequest('send', { notificationId: nid });
      return patchRows('notifications', 'id=eq.' + nid, { status: 'sent', sent_at: nowIso(), error: '' }).then(function (rows) { return audit('outbox.mark_sent', 'notification', String(nid), '').then(function () { return { ok: true, item: rows[0] || null }; }); });
    }
    if (p === '/api/admin/conversations/by-phone' && method === 'GET') {
      var digits = String(q.get('phone') || '').replace(/\D/g, '').slice(-10);
      if (!/^[6-9]\d{9}$/.test(digits)) return Promise.reject(httpErr(422, 'Invalid phone number.'));
      return select('staff_chat_summary', { select: '*', state: 'ilike.*' + digits + '*', order: 'updated_at.desc', limit: 1 })
        .then(function (rows) { return { ok: true, conversation: rows[0] || null }; });
    }
    if (p === '/api/admin/conversations' && method === 'GET') return listConversations(q.get('limit'), q.get('offset')).then(function (rows) { return { ok: true, conversations: rows }; });
    if ((m = /^\/api\/admin\/conversations\/([a-z0-9\-_:]{4,80})$/i.exec(p)) && method === 'GET') {
      var before = q.get('before');
      return select('messages', { select: 'id,role,body,appointment_id,source_key,created_at', session_id: 'eq.' + m[1],
        id: /^\d+$/.test(before || '') ? 'lt.' + before : undefined, order: 'id.desc', limit: 60
      }).then(function (rows) { return { ok: true, sessionId: m[1], messages: (rows || []).reverse(), hasOlder: rows.length === 60 }; });
    }
    if ((m = /^\/api\/admin\/conversations\/([a-z0-9\-_:]{4,80})\/messages$/i.exec(p)) && method === 'POST') {
      var sid = m[1], text = String(body && body.body || '').trim().slice(0, 2000); if (!text) return Promise.reject(httpErr(400, 'Write a message first.'));
      if (waConnected && sid.indexOf('phone:') === 0 && body && body.whatsapp) {
        return whatsappRequest('send', { sessionId: sid, body: text }).then(function () {
          return { ok: true, message: { role: 'assistant', body: text, created_at: nowIso() } };
        });
      }
      var now3 = nowIso();
      return insert('messages', { session_id: sid, role: 'assistant', body: text, staff_reply: true, created_at: now3 }, true).then(function (row) {
        return patchRows('chat_sessions', 'id=eq.' + sid, { updated_at: now3 }).catch(function () {}).then(function () { return audit('conversation.reply', 'session', sid, 'staff reply saved'); }).then(function () { return { ok: true, message: row }; });
      });
    }
    if (p === '/api/admin/audit' && method === 'GET') return select('audit_log', { select: '*', order: 'id.desc', limit: 120 }).then(function (rows) { return { ok: true, entries: rows || [] }; });
    if (p === '/api/admin/password' && method === 'POST') {
      return changePassword(body && body.current, body && body.next).then(function () { return { ok: true }; });
    }
    if (p === '/api/admin/export' && q.get('type') === 'appointments') {
      return listAppts({ all: true }).then(function (rows) {
        var head = ['ref', 'name', 'phone', 'concern', 'request_type', 'availability', 'date', 'time', 'status', 'source', 'notes', 'created_at'];
        function cell(v) { var s = String(v == null ? '' : v).replace(/[\r\n]+/g, ' '); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
        var csv = [head.map(cell).join(',')].concat(rows.map(function (r) { return head.map(function (h) { return cell(r[h]); }).join(','); })).join('\r\n');
        return { __raw: '\ufeff' + csv, __contentType: 'text/csv;charset=utf-8' };
      });
    }
    return Promise.reject(httpErr(404, 'Unknown CRM endpoint.'));
  }
  function validSessionSyncToken() { var s = loadSession(); return s ? s.access_token : ''; }
  function httpErr(status, message) { var e = new Error(message); e.status = status; return e; }
  function loadSessionStaff() {
    var s = loadSession(); var email = (s && s.user && s.user.email) || '';
    return loadStaff(email).then(function (st) { if (st) return st; clearSession(); throw httpErr(403, 'This email is not on the clinic staff allow-list. Ask the clinic owner to add it in Supabase (staff table) and try again.'); });
  }

  /* ---------- appointment mutations ---------- */
  function createAppointment(b) {
    var name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), phone = cleanPhone(b.phone), concern = cleanConcern(b.concern), date = isDateStr(b.date) ? b.date : istNow().date, time = /^\d{2}:\d{2}$/.test(b.time || '') ? b.time : '00:00', notes = String(b.notes || '').slice(0, 500);
    if (name.length < 2) return Promise.reject(httpErr(422, 'Enter the patient name.'));
    if (!/^[6-9]\d{9}$/.test(phone)) return Promise.reject(httpErr(422, 'Enter a valid 10-digit mobile number.'));
    if (b.consent !== true) return Promise.reject(httpErr(422, 'Record the patient’s consent before saving this booking.'));
    return scheduleFor(date).then(function (sch) {
      if (!sch.closed) { var slot = sch.slots.filter(function (s) { return s.time === time; })[0]; if (!slot || slot.state !== 'free') throw httpErr(409, 'That slot is not available. Choose another time.'); }
      return select('patients', { select: '*', phone: 'eq.' + phone }).then(function (pts) {
        var pt = pts[0], now = nowIso();
        return (pt ? Promise.resolve(pt) : insert('patients', { name: name, phone: phone, opt_in: 1, stopped: 0, visits: 0, created_at: now, updated_at: now }, true)).then(function (patient) {
          if (pt && pt.name !== name) return patchRows('patients', 'id=eq.' + pt.id, { name: name, updated_at: now }).then(function () { return patient; });
          return patient;
        }).then(function (patient) {
          var ref = refFor(date);
          return insert('appointments', { ref: ref, patient_id: patient.id, name: name, phone: phone, concern: concern, date: date, time: time, request_type: 'appointment', availability: '', status: 'new', source: 'admin', notes: notes, created_at: now, updated_at: now }, true).catch(function (e) { if (e.status === 409 || /duplicate|unique/i.test(e.message)) throw httpErr(409, 'That slot is already taken.'); throw e; }).then(function (appt) {
            return insert('consents', { patient_id: patient.id, appointment_id: appt.id, version: 'v1', text: 'Patient agreed to be contacted about this request and accepted the privacy policy.', ip: 'browser', created_at: now }).catch(function () {}).then(function () {
              return queueNotification(appt, 'appointment_received', phone, [name, ref, prettyDate(date) + ' at ' + fmt12(parseHM(time))]);
            }).then(function () {
              return b.confirm ? patchRows('appointments', 'id=eq.' + appt.id, { status: 'confirmed', updated_at: nowIso() }).then(function () { return Promise.all([queueNotification(appt, 'appointment_confirmed', phone, [name, prettyDate(date), fmt12(parseHM(time)), ref]), autoQueueDoctorAlert(appt, date, time)]); }).then(function () { return { ok: true, appointment: Object.assign({}, appt, { status: 'confirmed' }), notifications: [] }; }) : { ok: true, appointment: appt, notifications: [] };
            });
          });
        });
      });
    });
  }
  function updateAppointment(id, b) {
    return select('appointments', { select: '*', id: 'eq.' + id }).then(function (rows) {
      if (!rows.length) throw httpErr(404, 'Appointment not found.'); var cur = rows[0];
      var status = b.status != null ? String(b.status) : cur.status;
      var statuses = ['new', 'confirmed', 'in_consult', 'visited', 'follow_up', 'closed', 'cancelled', 'no_show']; if (statuses.indexOf(status) < 0) throw httpErr(422, 'Unknown status.');
      var nd = b.date != null ? String(b.date) : cur.date, nt = b.time != null ? String(b.time) : cur.time;
      var moved = nd !== cur.date || nt !== cur.time, statusChanged = status !== cur.status, convert = cur.request_type === 'availability' && status === 'confirmed';
      var note = b.notes == null ? cur.notes : String(b.notes).slice(0, 1000), now = nowIso();
      var check = Promise.resolve();
      if (moved || convert) check = scheduleFor(nd).then(function (sch) { var sl = sch.slots.filter(function (x) { return x.time === nt; })[0]; if (sch.closed || !sl || (sl.state !== 'free' && !(sl.state === 'booked' && sl.appointment.id === id))) throw httpErr(409, 'That new slot is not available.'); });
      return check.then(function () {
        var upd = { updated_at: now }; if (moved || convert) { upd.date = nd; upd.time = nt; upd.request_type = 'appointment'; } if (statusChanged) upd.status = status; if (note !== cur.notes) upd.notes = note;
        return patchRows('appointments', 'id=eq.' + id, upd).catch(function (e) { if (e.status === 409 || /duplicate|unique/i.test(e.message)) throw httpErr(409, 'That new slot is already taken.'); throw e; });
      }).then(function () {
        var jobs = [];
        if (moved || convert) jobs.push(audit('appointment.reschedule', 'appointment', cur.ref, JSON.stringify({ from: cur.date + ' ' + cur.time, to: nd + ' ' + nt })));
        if (statusChanged) {
          jobs.push(audit('appointment.status', 'appointment', cur.ref, cur.status + ' -> ' + status));
          if (status === 'visited') {
            jobs.push(select('patients', { select: 'visits', id: 'eq.' + cur.patient_id }).then(function (r) { var v = r.length ? Number(r[0].visits || 0) : 0; return patchRows('patients', 'id=eq.' + cur.patient_id, { visits: v + 1, updated_at: now }); }));
            if (b.recordSitting) jobs.push(insert('sittings', { patient_id: cur.patient_id, appointment_id: cur.id, sitting_date: nd, notes: String(b.sittingNotes || '').slice(0, 300), created_at: now }).catch(function () {}));
          }
        }
        if (note !== cur.notes) jobs.push(audit('appointment.notes', 'appointment', cur.ref, ''));
        if (statusChanged && status === 'confirmed') {
          jobs.push(queueNotification(cur, 'appointment_confirmed', cur.phone, [cur.name, prettyDate(nd), fmt12(parseHM(nt)), cur.ref]));
          jobs.push(autoQueueDoctorAlert(cur, nd, nt));
        }
        if (statusChanged && status === 'cancelled') jobs.push(queueNotification(cur, 'appointment_cancelled', cur.phone, [cur.name, cur.ref, prettyDate(nd), fmt12(parseHM(nt))]));
        if (statusChanged && status === 'visited') jobs.push(autoQueueReviewRequest(cur));
        if (moved && cur.request_type !== 'availability') jobs.push(queueNotification(cur, 'appointment_rescheduled', cur.phone, [cur.name, cur.ref, prettyDate(nd), fmt12(parseHM(nt))]));
        return Promise.all(jobs);
      }).then(function () { return select('appointments', { select: '*', id: 'eq.' + id }); }).then(function (rows) { return { ok: true, appointment: rows[0], notifications: [] }; });
    });
  }
  function saveSettings(body) {
    var keys = Object.keys(body || {}), allowed = ['opd_start', 'opd_end', 'slot_minutes', 'working_days', 'max_days_ahead', 'lead_minutes', 'notify_doctor', 'doctor_whatsapp', 'doctor_template_approved'];
    var updates = []; keys.forEach(function (k) { if (allowed.indexOf(k) >= 0) updates.push({ key: k, value: String(body[k]) }); });
    if (!updates.length) return Promise.reject(httpErr(422, 'Nothing to update.'));
    return settingsMap().then(function (cur) {
      var merged = Object.assign({}, cur); updates.forEach(function (u) { merged[u.key] = u.value; });
      var scheduleTouched = updates.some(function (u) { return ['opd_start', 'opd_end', 'slot_minutes', 'working_days'].indexOf(u.key) >= 0; });
      if (scheduleTouched && !merged.working_days) throw httpErr(422, 'Choose at least one working day.');
      if (scheduleTouched && parseHM(merged.opd_start || '18:00') >= parseHM(merged.opd_end || '22:00')) throw httpErr(422, 'OPD start must be before OPD end.');
      if (scheduleTouched) updates.push({ key: 'schedule_configured', value: '1' });
      return upsert('settings', updates, 'key').then(function () { return audit('settings.update', 'settings', '', updates.map(function (u) { return u.key; }).join(', ')); }).then(settingsMap).then(function (s) { return { ok: true, settings: safeSettings(s), integrations: { whatsapp: inactiveWa() } }; });
    });
  }

  /* ---------- library (private storage in case-photos bucket) ---------- */
  function bucketPath(name) { return String(name || '').replace(/^case-photos\//, ''); }
  function storageSignedUrl(path) {
    if (!path) return Promise.resolve('');
    return validSession().then(function (s) {
      var c = cfg();
      return fetch(c.url + '/storage/v1/object/sign/case-photos/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 }) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return r.ok && d.signedURL ? c.url + '/storage/v1' + d.signedURL : ''; }); });
    });
  }
  function mapCase(r) {
    return { id: r.id, title: r.title, procedure: r.procedure || '', patientLabel: r.patient_label || 'Anonymous', notes: r.notes || '', consentDocumented: Number(r.consent_documented) === 1, consentRef: r.consent_ref || '', consentDate: r.consent_date || '', consentScope: r.consent_scope || 'record', identifiable: Number(r.identifiable) === 1, identifiableAck: Number(r.identifiable_ack) === 1, visibility: r.visibility || 'private', publiclyVisible: r.publicly_visible === true || (r.visibility === 'published' && Number(r.consent_documented) === 1 && r.consent_scope === 'public' && !!r.consent_ref && isDateStr(r.consent_date) && (Number(r.identifiable) !== 1 || Number(r.identifiable_ack) === 1) && !!(r.before_file || r.after_file)), hasBefore: !!r.before_file, hasAfter: !!r.after_file, createdAt: r.created_at, updatedAt: r.updated_at, _before: r.before_file || '', _after: r.after_file || '' };
  }
  function mapReview(r) { return { id: r.id, author: r.author, rating: r.rating, body: r.body, source: r.source || '', reviewedOn: r.reviewed_on || '', permissionOnFile: Number(r.permission_on_file) === 1, permissionRef: r.permission_ref || '', visibility: r.visibility || 'pending', createdAt: r.created_at, updatedAt: r.updated_at }; }
  function libraryGet() {
    return Promise.all([select('case_photos', { select: '*', order: 'id.desc' }), select('reviews', { select: '*', order: 'id.desc' }), settingsMap()]).then(function (r) {
      var cases = (r[0] || []).map(mapCase), reviews = (r[1] || []).map(mapReview), gurl = (r[2] || {}).google_review_url || '';
      return Promise.all(cases.map(function (c) {
        c.imageUrls = {};
        return Promise.all(['before', 'after'].map(function (k) { var p = c['_' + k]; if (!p) return null; return storageSignedUrl(p).then(function (u) { if (u) c.imageUrls[k] = u + '&v=' + encodeURIComponent(c.updatedAt || ''); }).catch(function () {}); }));
      })).then(function () { return { ok: true, cases: cases, reviews: reviews, googleReviewUrl: gurl }; });
    });
  }
  function libraryCreateCase(b) {
    if (!b.consentDocumented) return Promise.reject(httpErr(422, 'Confirm written patient consent is documented.'));
    if (!String(b.title || '').trim() || !String(b.consentRef || '').trim() || !isDateStr(b.consentDate)) return Promise.reject(httpErr(422, 'Add a case title, consent reference and consent date.'));
    var now = nowIso();
    return insert('case_photos', { title: String(b.title).slice(0, 120), procedure: String(b.procedure || '').slice(0, 120), patient_label: String(b.patientLabel || 'Anonymous').slice(0, 60), notes: String(b.notes || '').slice(0, 600), consent_documented: 1, consent_ref: String(b.consentRef).slice(0, 160), consent_date: b.consentDate, consent_scope: b.consentScope === 'public' ? 'public' : 'record', identifiable: b.identifiable === false ? 0 : 1, identifiable_ack: 0, visibility: 'private', before_file: '', after_file: '', created_at: now, updated_at: now }, true).then(function (row) { return audit('case.create', 'case_photo', row.id, 'consent ref recorded').then(function () { return { ok: true, case: mapCase(row) }; }); });
  }
  function libraryPatchCase(id, b) {
    return select('case_photos', { select: '*', id: 'eq.' + id }).then(function (rows) {
      if (!rows.length) throw httpErr(404, 'Case photo record not found.'); var cur = rows[0];
      var row = { title: b.title != null ? String(b.title).slice(0, 120) : cur.title, procedure: b.procedure != null ? String(b.procedure).slice(0, 120) : cur.procedure, patient_label: b.patientLabel != null ? String(b.patientLabel).slice(0, 60) : cur.patient_label, notes: b.notes != null ? String(b.notes).slice(0, 600) : cur.notes, consent_ref: b.consentRef != null ? String(b.consentRef).slice(0, 160) : cur.consent_ref, consent_date: b.consentDate != null ? b.consentDate : cur.consent_date, consent_scope: b.consentScope != null ? (b.consentScope === 'public' ? 'public' : 'record') : cur.consent_scope, identifiable: b.identifiable != null ? (b.identifiable ? 1 : 0) : cur.identifiable, visibility: b.visibility != null ? String(b.visibility) : cur.visibility, updated_at: nowIso() };
      if (row.visibility === 'published') {
        if (!(cur.before_file || cur.after_file)) throw httpErr(422, 'Upload at least one before/after photo before publishing.');
        if (row.consent_scope !== 'public') throw httpErr(422, 'Written consent must explicitly cover website publication before this case can be published.');
        if (Number(row.identifiable) === 1) { if (!(cur.visibility === 'published' && Number(cur.identifiable_ack) === 1) && !b.confirmIdentifiable) throw httpErr(422, 'Confirm the written consent covers public website use of identifiable photos before publishing.'); row.identifiable_ack = 1; } else row.identifiable_ack = 0;
      } else if (row.visibility !== 'private') throw httpErr(422, 'Visibility must be private or published.');
      return patchRows('case_photos', 'id=eq.' + id, row).then(function () { return audit(row.visibility === 'published' && cur.visibility !== 'published' ? 'case.publish' : 'case.update', 'case_photo', String(id), 'visibility=' + row.visibility); }).then(libraryGet);
    });
  }
  function libraryDeleteCase(id) {
    return select('case_photos', { select: '*', id: 'eq.' + id }).then(function (rows) {
      if (!rows.length) throw httpErr(404, 'Case photo record not found.'); var cur = rows[0], paths = [cur.before_file, cur.after_file].filter(Boolean);
      return removeRows('case_photos', 'id=eq.' + id).then(function () { if (!paths.length) return null; var s = loadSession(); if (!s) return null; var c = cfg(); return fetch(c.url + '/storage/v1/object/case-photos', { method: 'DELETE', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }).catch(function () {}); }).then(function () { return audit('case.delete', 'case_photo', String(id), 'record removed'); }).then(function () { return { ok: true }; });
    });
  }
  function libraryPatchReview(id, b) {
    return select('reviews', { select: '*', id: 'eq.' + id }).then(function (rows) {
      if (!rows.length) throw httpErr(404, 'Review not found.'); var cur = rows[0];
      var vis = b.visibility != null ? String(b.visibility) : cur.visibility; if (['pending', 'published', 'hidden'].indexOf(vis) < 0) throw httpErr(422, 'Visibility must be pending, published or hidden.');
      return patchRows('reviews', 'id=eq.' + id, { visibility: vis, updated_at: nowIso() }).then(function () { return audit('review.update', 'review', String(id), 'visibility=' + vis); }).then(libraryGet);
    });
  }
  async function upload(fullUrl, file) {
    var m = /^\/api\/admin\/library\/cases\/(\d+)\/image\/(before|after)(?:\?|$)/.exec(String(fullUrl));
    var s = await validSession(), c = cfg();
    if (m) {
      var id = Number(m[1]), kind = m[2], extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }, ext = extMap[file.type];
      if (!ext) throw httpErr(415, 'Choose a PNG, JPG or WebP image.'); if (file.size > 8 * 1024 * 1024) throw httpErr(413, 'Image must be 8 MB or smaller.');
      var rows = await select('case_photos', { select: '*', id: 'eq.' + id }); if (!rows.length) throw httpErr(404, 'Case photo record not found.');
      var path = id + '/' + kind + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      var up = await fetch(c.url + '/storage/v1/object/case-photos/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': file.type, 'x-upsert': 'true' }, body: file });
      if (!up.ok) { var d = await up.json().catch(function () { return {}; }); throw httpErr(up.status, d.message || d.error || 'Photo upload failed. Check the private case-photos storage bucket migration.'); }
      var col = kind + '_file', patch = { updated_at: nowIso() }; patch[col] = path;
      await patchRows('case_photos', 'id=eq.' + id, patch);
      await audit('case.photo', 'case_photo', String(id), kind + ' photo saved to private storage');
      return { ok: true };
    }
    if (String(fullUrl).indexOf('/upload') >= 0) {
      var ext2 = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[file.type]; if (!ext2) throw httpErr(415, 'Choose a PNG, JPG or WebP image.');
      var p2 = 'cms-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext2;
      var up2 = await fetch(c.url + '/storage/v1/object/site-assets/' + p2, { method: 'POST', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': file.type, 'x-upsert': 'true' }, body: file });
      if (!up2.ok) { var d2 = await up2.json().catch(function () { return {}; }); throw httpErr(up2.status, d2.message || d2.error || 'Image upload failed. Run the storage bucket migration first.'); }
      return { ok: true, url: c.url + '/storage/v1/object/public/site-assets/' + p2 };
    }
    if (/\/api\/admin\/profile\/photo(?:\?|$)/.test(String(fullUrl))) {
      var ext3 = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[file.type]; if (!ext3) throw httpErr(415, 'Choose a PNG, JPG or WebP image.'); if (file.size > 8 * 1024 * 1024) throw httpErr(413, 'Image must be 8 MB or smaller.');
      var p3 = 'doctor-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext3;
      var up3 = await fetch(c.url + '/storage/v1/object/site-assets/' + p3, { method: 'POST', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': file.type, 'x-upsert': 'true' }, body: file });
      if (!up3.ok) { var d3 = await up3.json().catch(function () { return {}; }); throw httpErr(up3.status, d3.message || d3.error || 'Doctor photo upload failed. Check the site-assets storage bucket migration.'); }
      var url3 = c.url + '/storage/v1/object/public/site-assets/' + p3;
      await upsert('settings', { key: 'doctor_profile_photo', value: url3 }, 'key');
      await audit('profile.photo', 'doctor_profile', '', 'photo updated in CMS storage');
      return { ok: true, profile: doctorProfile(await settingsMap()) };
    }
    throw httpErr(501, 'Uploads are not available for this field on the static host. Use the Node clinic server.');
  }

  /* ---------- auth API ---------- */
  function requestPasswordReset(email) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error('Enter a valid staff email address.'));
    var redirect = location.origin + '/admin';
    return authFetch('/recover?redirect_to=' + encodeURIComponent(redirect), { method: 'POST', body: { email: email } });
  }
  function resetRecoveredPassword(password) {
    password = String(password || '');
    if (!recoveryToken) return Promise.reject(new Error('This reset link is invalid or expired. Request a new link.'));
    if (password.length < 8 || password.length > 200) return Promise.reject(new Error('Use a password between 8 and 200 characters.'));
    return authFetch('/user', { method: 'PUT', token: recoveryToken, body: { password: password } }).then(function () {
      recoveryToken = ''; clearSession(); state.staff = null;
      return { ok: true };
    });
  }
  function signInPassword(email, password) {
    try { checkLoginLimit(); } catch (e) { return Promise.reject(e); }
    email = String(email || '').trim().toLowerCase();
    password = String(password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) return Promise.reject(new Error('Enter your staff email and password.'));
    var generation = sessionGeneration;
    return authFetch('/token?grant_type=password', { method: 'POST', body: { email: email, password: password } }).then(function (d) {
      if (generation !== sessionGeneration || document.hidden) throw httpErr(401, 'Session locked. Sign in again.');
      var s = storeSession(d);
      if (!s || !s.user || !s.user.email) { clearSession(); throw new Error('Sign-in failed.'); }
      return loadStaff(s.user.email).then(function (st) {
        if (st) { clearLoginFailures(); return waStatus().then(function (wa) { return { ok: true, staff: st, wa: wa }; }); }
        return logout().then(function () { throw httpErr(403, 'This email is not on the clinic staff allow-list.'); });
      }).catch(function (e) { clearSession(); state.staff = null; throw e; });
    }).catch(function (e) { noteLoginFailure(); throw e; });
  }
  function sendOtp(email) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error('Enter a valid email address.'));
    return authFetch('/otp', { method: 'POST', body: { email: email, create_user: false } }).then(function () { return { ok: true, email: email }; }).catch(function (e) {
      if (e.status === 422 || /not found|signups/i.test(e.message)) throw new Error('No staff account exists for this email. Use the email invited to Supabase Auth, or ask the clinic owner to add it.');
      throw e;
    });
  }
  function verifyOtp(email, token) {
    try { checkLoginLimit(); } catch (e) { return Promise.reject(e); }
    email = String(email || '').trim().toLowerCase(); token = String(token || '').replace(/\D/g, '');
    if (token.length < 6) return Promise.reject(new Error('Enter the 6-digit code from your email.'));
    var generation = sessionGeneration;
    return authFetch('/verify', { method: 'POST', body: { type: 'email', email: email, token: token } }).then(function (d) {
      if (generation !== sessionGeneration || document.hidden) throw httpErr(401, 'Session locked. Sign in again.');
      var s = storeSession(d); if (!s) throw new Error('Sign-in failed. Request a new code.');
      var mail = (s.user && s.user.email) || email;
      return loadStaff(mail).then(function (st) { if (st) { clearLoginFailures(); return waStatus().then(function (wa) { return { ok: true, staff: st, wa: wa }; }); } clearSession(); return authFetch('/logout', { method: 'POST', token: s.access_token }).catch(function () {}).then(function () { throw httpErr(403, 'This email is not on the clinic staff allow-list. Add the email to the Supabase staff table first.'); }); });
    }).catch(function (e) { noteLoginFailure(); throw e; });
  }
  function logout() {
    var s = loadSession(); state.staff = null; waConnected = false; waConfig = null; clearSession();
    if (!s) return Promise.resolve({ ok: true });
    var c = cfg();
    return fetch(c.url + '/auth/v1/logout?scope=local', {
      method: 'POST', headers: { apikey: c.anonKey, Authorization: 'Bearer ' + s.access_token }, keepalive: true
    }).catch(function () {}).then(function () { return { ok: true }; });
  }
  async function changePassword(current, next) {
    next = String(next || ''); if (next.length < 8) throw httpErr(422, 'Use a new password of at least 8 characters.');
    var s = await validSession();
    if (current) {
      var email = (s.user && s.user.email) || (state.staff && state.staff.email) || '';
      await authFetch('/token?grant_type=password', { method: 'POST', body: { email: email, password: current } }).catch(function () { throw httpErr(401, 'Current password is incorrect.'); });
    }
    await authFetch('/user', { method: 'PUT', token: s.access_token, body: { password: next } });
    await audit('password.change', 'staff', state.staff ? state.staff.username : '', 'changed via Supabase Auth');
    return { ok: true };
  }
  async function init() {
    if (!configured()) return { mode: 'unconfigured' };
    if (!loadSession()) return { mode: 'supabase', staff: null };
    try { var staff = await loadSessionStaff(); return { mode: 'supabase', staff: staff }; } catch (e) { if (e.status === 401) { clearSession(); return { mode: 'supabase', staff: null }; } return { mode: 'supabase', staff: null, error: e && e.message }; }
  }

  function subscribeInbox(onChange) {
    stopInbox();
    if (!window.WebSocket || !loadSession()) return;
    var socket, heartbeat, retry, stopped = false, attempts = 0, ref = 0;
    var topic = 'realtime:clinic-inbox';
    function send(event, payload, target) {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ topic: target || topic, event: event, payload: payload, ref: String(++ref) }));
      }
    }
    function connect() {
      var session = loadSession(), c = cfg();
      if (stopped || !session || document.hidden) return;
      try { socket = new WebSocket(c.url.replace(/^https:/, 'wss:') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(c.anonKey) + '&vsn=1.0.0'); }
      catch (_) { schedule(); return; }
      socket.onopen = function () {
        send('phx_join', { config: { broadcast: { self: false }, presence: { key: '' },
          postgres_changes: [{ event: '*', schema: 'public', table: 'messages' }], private: false },
          access_token: session.access_token });
        heartbeat = window.setInterval(function () {
          validSession().then(function (s) { send('access_token', { access_token: s.access_token }); }).catch(function () { if (socket) socket.close(); });
          send('heartbeat', {}, 'phoenix');
        }, 25000);
      };
      socket.onmessage = function (event) {
        var data = parse(event.data);
        if (!data) return;
        if (data.event === 'phx_reply' && data.payload && data.payload.status === 'ok') attempts = 0;
        if (data.event === 'postgres_changes') onChange(data.payload?.data?.record?.session_id || '');
        if (data.event === 'phx_error' || data.event === 'phx_close' ||
          (data.event === 'phx_reply' && data.payload && data.payload.status === 'error')) socket.close();
      };
      socket.onclose = function () { window.clearInterval(heartbeat); if (!stopped) schedule(); };
      socket.onerror = function () { if (socket) socket.close(); };
    }
    function schedule() {
      if (stopped || document.hidden) return;
      window.clearTimeout(retry);
      retry = window.setTimeout(connect, Math.min(60000, 3000 * Math.pow(2, attempts++)));
    }
    stopInbox = function () {
      stopped = true; window.clearInterval(heartbeat); window.clearTimeout(retry);
      if (socket) { socket.onclose = null; socket.close(); }
    };
    connect();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) logout(); });
  window.addEventListener('pagehide', logout);
  window.CSAdminAPI = {
    mode: 'supabase', configured: configured, saveConfig: saveConfig, resetConfig: resetConfig, cfg: cfg,
    init: init, hasRecovery: function () { return !!recoveryToken; }, requestPasswordReset: requestPasswordReset,
    resetRecoveredPassword: resetRecoveredPassword, signInPassword: signInPassword, sendOtp: sendOtp, verifyOtp: verifyOtp, logout: logout, changePassword: changePassword,
    request: function (method, url, body) { return Promise.resolve().then(function () { return route(method, url, body); }); },
    upload: upload, subscribeInbox: subscribeInbox
  };
})();
