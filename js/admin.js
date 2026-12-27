/* Click Srushti clinic desk. Uses only same-origin JSON APIs and escapes all data before rendering. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var el = {
    login: $('#admLogin'), shell: $('#admShell'), loginForm: $('#loginForm'), loginErr: $('#loginErr'),
    loginOffline: $('#loginOffline'), loginBtn: $('#loginBtn'), staff: $('#staffName'), waBadge: $('#waBadge'),
    scheduleWarn: $('#scheduleWarn'), modal: $('#admModal'), modalCard: $('.adm-modal-card'), modalTitle: $('#admModalTitle'),
    modalBody: $('#admModalBody'), toast: $('#admToast'), sr: $('#admSr')
  };
  var state = { staff: null, wa: null, tab: 'overview', toastTimer: 0, modalReturn: null, busy: false };
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function val(form, name) { var f = form && new FormData(form); return f ? String(f.get(name) || '').trim() : ''; }
  function jsonRequest(method, url, body, opts) {
    opts = opts || {};
    var headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && url !== '/api/admin/login') headers['X-CSRF'] = '1';
    return fetch(url, {
      method: method, headers: headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (_) { data = { message: text || 'Request failed.' }; }
        if (r.status === 401 && url !== '/api/admin/login') showLogin('Your session ended. Please sign in again.');
        if (!r.ok) throw new Error((data && data.message) || 'Request failed (' + r.status + ').');
        return data;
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
    $('#loginUser').focus();
  }
  function showShell(staff, wa) {
    state.staff = staff; state.wa = wa || {};
    el.login.hidden = true; el.shell.hidden = false;
    el.staff.textContent = staff.name || staff.username;
    var cloud = state.wa.cloudConfigured;
    el.waBadge.textContent = cloud ? 'WhatsApp Cloud connected' : 'WhatsApp outbox';
    el.waBadge.classList.toggle('is-cloud', !!cloud);
    el.waBadge.title = cloud ? 'Approved templates may send through WhatsApp Cloud API' : 'Staff send WhatsApp drafts from the outbox';
    var first = (location.hash || '#overview').slice(1);
    selectTab(['overview', 'requests', 'patients', 'outbox', 'chats', 'settings', 'audit'].indexOf(first) >= 0 ? first : 'overview', false);
  }
  function selectTab(name, updateHash) {
    state.tab = name;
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
    try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')); }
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
  function statusText(s) { return ({ new: 'Awaiting reply', confirmed: 'Confirmed', visited: 'Visited', follow_up: 'Follow-up', closed: 'Closed', cancelled: 'Cancelled', no_show: 'No show' })[s] || s || 'Unknown'; }
  function statusChip(s) { return '<span class="adm-status st-' + esc(s || 'new') + '">' + esc(statusText(s)) + '</span>'; }
  function messageLink(number, text) {
    var digits = String(number || '').replace(/\D/g, '');
    if (!digits) return '';
    return 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '');
  }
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
  function appCard(a, compact) {
    var flexible = a.request_type === 'availability';
    var when = flexible ? 'Received ' + fmtStamp(a.created_at) : fmtDate(a.date) + ' · ' + fmtTime(a.time);
    return '<article class="adm-card appt-card">' +
      '<div class="adm-card-top"><div><p class="adm-eyebrow">' + esc(a.ref || 'Appointment') + '</p><h2>' + esc(a.name || 'Patient') + '</h2></div>' + statusChip(a.status) + '</div>' +
      '<div class="adm-card-meta"><span>◷ ' + esc(when) + '</span><span>☎ ' + esc(a.phone || '—') + '</span><span>Concern: ' + esc(a.concern || '—') + '</span></div>' +
      (a.availability ? '<p class="adm-card-note"><strong>Patient availability:</strong> ' + esc(a.availability) + '</p>' : '') +
      '<div class="adm-actions"><button class="btn btn-sm btn-ghost" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Details</button>' +
      (a.status === 'new' && flexible ? '<button class="btn btn-sm btn-primary" type="button" data-action="appointment" data-id="' + esc(a.id) + '">Choose free slot</button>' : '') +
      (a.status === 'new' && !flexible ? '<button class="btn btn-sm btn-primary" type="button" data-action="confirm" data-id="' + esc(a.id) + '">Confirm request</button>' : '') +
      '<button class="btn btn-sm btn-quiet" type="button" data-action="patient" data-id="' + esc(a.patient_id || '') + '">Patient record</button></div>' +
      (!compact && a.notes ? '<p class="adm-card-note">' + esc(a.notes) + '</p>' : '') + '</article>';
  }

  function loadOverview() {
    var target = $('#ovBody'); busy(target, 'Loading the clinic desk…');
    get('/api/admin/overview?date=' + encodeURIComponent($('#ovDate').value || '')).then(function (d) {
      var s = d.stats || {}, schedule = d.schedule || {}, settings = d.settings || {};
      el.scheduleWarn.hidden = settings.schedule_configured === '1';
      var stats = [
        ['Today’s requests', s.todayTotal || 0, (s.todayNew || 0) + ' awaiting reply'],
        ['Confirmed today', s.todayConfirmed || 0, (s.todayVisited || 0) + ' visited'],
        ['Upcoming', s.upcoming || 0, (s.newAll || 0) + ' new requests in total'],
        ['Patient records', s.patients || 0, (s.outboxQueued || 0) + ' WhatsApp drafts queued']
      ];
      var html = '<div class="adm-stat-grid">' + stats.map(function (x) { return '<article class="adm-stat"><span>' + esc(x[0]) + '</span><strong>' + esc(x[1]) + '</strong><small>' + esc(x[2]) + '</small></article>'; }).join('') + '</div>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic diary</p><h2>' + esc(schedule.label || fmtDate(d.date)) + '</h2></div><button class="btn btn-sm btn-ghost" type="button" data-goto="requests">All requests</button></div>';
      if (schedule.closed && schedule.closedReason === 'not_configured') html += '<div class="adm-empty is-warn">Set the clinic’s working days in Settings to switch on live booking.</div>';
      else if (schedule.closed) html += '<div class="adm-empty">The clinic is closed on this date (' + esc(schedule.closedReason || 'closed') + ').</div>';
      else html += '<div class="adm-slot-grid">' + (schedule.slots || []).map(function (slot) {
        var booked = slot.appointment;
        var title = booked ? booked.name + ' · ' + statusText(booked.status) : slot.reason || statusText(slot.state);
        return '<div class="adm-slot is-' + esc(slot.state) + '"><strong>' + esc(slot.label || fmtTime(slot.time)) + '</strong><span>' + esc(title) + '</span>' + (booked ? '<button type="button" class="adm-inline" data-action="appointment" data-id="' + esc(booked.id) + '">Open</button>' : '') + '</div>';
      }).join('') + '</div>';
      html += '</section>';
      html += '<div class="adm-two-col"><section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Latest activity</p><h2>Appointment requests</h2></div></div>' +
        ((d.recent || []).length ? d.recent.map(function (a) { return appCard(a, true); }).join('') : '<div class="adm-empty">No appointment requests yet.</div>') + '</section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Messaging</p><h2>WhatsApp outbox</h2></div><button type="button" class="btn btn-sm btn-ghost" data-goto="outbox">Open outbox</button></div>' +
        ((d.outbox || []).length ? d.outbox.map(function (n) { return '<div class="adm-list-row"><div><strong>' + esc(n.kind) + '</strong><small>' + esc(n.recipient === 'clinic' ? 'Clinic alert' : n.recipient) + ' · ' + esc(fmtStamp(n.created_at)) + '</small></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div>'; }).join('') : '<div class="adm-empty">No queued notifications.</div>') + '</section></div>';
      target.innerHTML = html;
    }).catch(function (e) { errorBox(target, e.message); });
  }

  function loadRequests() {
    var target = $('#rqBody'); busy(target, 'Loading appointment requests…');
    var p = new URLSearchParams();
    if ($('#rqQ').value.trim()) p.set('q', $('#rqQ').value.trim());
    if ($('#rqStatus').value) p.set('status', $('#rqStatus').value);
    if ($('#rqDate').value) p.set('date', $('#rqDate').value);
    get('/api/admin/appointments?' + p.toString()).then(function (d) {
      target.innerHTML = (d.appointments || []).length ? d.appointments.map(function (a) { return appCard(a, false); }).join('') : '<div class="adm-empty">No requests match these filters.</div>';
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
      var holidays = s._holidays || [];
      var html = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Appointment calendar</p><h2>Clinic schedule</h2><p class="adm-note">OPD hours are ' + esc(fmtTime(s.opd_start || '18:00')) + ' to ' + esc(fmtTime(s.opd_end || '22:00')) + '. Choose the confirmed working days to activate public booking.</p></div><span class="adm-status ' + (s.schedule_configured === '1' ? 'st-confirmed' : 'st-new') + '">' + (s.schedule_configured === '1' ? 'Live slots on' : 'Setup required') + '</span></div>' +
        '<form id="admScheduleForm" class="adm-settings-form"><div class="adm-field-row"><label>OPD starts<input name="opd_start" type="time" value="' + esc(s.opd_start || '18:00') + '" required></label><label>OPD ends<input name="opd_end" type="time" value="' + esc(s.opd_end || '22:00') + '" required></label><label>Slot length<select name="slot_minutes"><option value="15"' + (s.slot_minutes === '15' ? ' selected' : '') + '>15 min</option><option value="20"' + (s.slot_minutes === '20' ? ' selected' : '') + '>20 min</option><option value="30"' + (s.slot_minutes === '30' ? ' selected' : '') + '>30 min</option><option value="45"' + (s.slot_minutes === '45' ? ' selected' : '') + '>45 min</option><option value="60"' + (s.slot_minutes === '60' ? ' selected' : '') + '>60 min</option></select></label></div><fieldset class="adm-day-grid"><legend>Working days <span>(select confirmed days)</span></legend>' + days + '</fieldset><div class="adm-field-row"><label>Bookings open up to (days)<input name="max_days_ahead" type="number" min="1" max="90" value="' + esc(s.max_days_ahead || '30') + '"></label><label>Minimum notice (minutes)<input name="lead_minutes" type="number" min="0" max="240" value="' + esc(s.lead_minutes || '30') + '"></label><label>Clinic alert<select name="notify_doctor"><option value="1"' + (s.notify_doctor !== '0' ? ' selected' : '') + '>Add alert to outbox</option><option value="0"' + (s.notify_doctor === '0' ? ' selected' : '') + '>Do not add alert</option></select></label></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save schedule</button><span class="adm-note">Working days must be selected before public booking is enabled.</span></div></form></section>';
      html += '<div class="adm-two-col"><section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Clinic closures</p><h2>Holidays</h2></div></div><form id="admHolidayForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Optional"></label><button class="btn btn-sm btn-primary">Add holiday</button></form><div id="holidayList" class="adm-stack"><div class="adm-empty">Loading holidays…</div></div></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Daily availability</p><h2>Block a slot</h2></div></div><form id="admBlockForm" class="adm-inline-form"><label>Date<input name="date" type="date" required></label><label>Time<input name="time" type="time" required></label><label>Reason<input name="reason" maxlength="120" placeholder="Unavailable"></label><button class="btn btn-sm btn-primary">Block slot</button></form><p class="adm-note">Open the day in Overview after setup to see free and booked times.</p></section></div>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Sign-in security</p><h2>Change password</h2></div></div><form id="admPasswordForm" class="adm-settings-form"><div class="adm-field-row"><label>Current password<input name="current" type="password" autocomplete="current-password" required maxlength="200"></label><label>New password<input name="next" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label></div><p class="adm-note">Use at least 12 characters. Other signed-in sessions will be signed out.</p><button class="btn btn-primary">Update password</button></form></section>';
      html += '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Workflow automation</p><h2>n8n connection</h2><p class="adm-note">Connect a workflow you control. Delivery stays off until you save a webhook and enable it.</p></div><span class="adm-status ' + (s.n8n_enabled === '1' ? 'st-confirmed' : 'st-new') + '">' + (s.n8n_enabled === '1' ? 'Delivery enabled' : (s.n8n_webhook_url ? 'Paused' : 'Not configured')) + '</span></div>' +
        '<form id="admN8nForm" class="adm-settings-form"><label class="adm-full-field">n8n webhook URL<input name="webhookUrl" type="url" maxlength="500" value="' + esc(s.n8n_webhook_url || '') + '" placeholder="http://localhost:5678/webhook/..." autocomplete="url"></label><label class="adm-full-field">Webhook signing secret<input name="webhookSecret" type="password" maxlength="200" minlength="24" autocomplete="new-password" placeholder="' + (s.n8n_secret_set === '1' ? 'Saved — leave blank to keep it' : 'Optional, at least 24 characters') + '"></label><label class="adm-check"><input name="enabled" type="checkbox" value="1"' + (s.n8n_enabled === '1' ? ' checked' : '') + '> Send appointment details to this n8n workflow</label><p class="adm-note">When enabled, appointment name, phone, concern, availability, date, time and status are sent to this URL. Enter only a workflow you control. Use HTTPS; local loopback HTTP is allowed for n8n on this computer. The test sends no patient data.</p><div class="adm-actions"><button class="btn btn-primary" type="submit">Save n8n settings</button><button class="btn btn-ghost" type="button" data-action="n8n-test">Send test event</button></div></form></section>';
      var profileHtml = '<section class="adm-panel"><div class="adm-panel-head"><div><p class="adm-eyebrow">Public website content</p><h2>Doctor profile</h2><p class="adm-note">Update the details shown when a visitor opens the doctor photo. Add only clinic-verified information.</p></div></div>' +
        '<form id="admProfileForm" class="adm-settings-form"><div class="adm-field-row"><label>Doctor name<input name="name" maxlength="100" value="' + esc(profile.name || '') + '" required></label><label>Degree<input name="degree" maxlength="160" value="' + esc(profile.degree || '') + '"></label><label>Specialisation<input name="specialization" maxlength="200" value="' + esc(profile.specialization || '') + '"></label><label>Experience<input name="experience" maxlength="120" value="' + esc(profile.experience || '') + '" placeholder="e.g. 8 years"></label></div>' +
        '<label class="adm-full-field">Qualifications<textarea name="qualifications" rows="3" maxlength="1200" placeholder="One verified qualification per line">' + esc(profile.qualifications || '') + '</textarea></label><label class="adm-full-field">Areas of focus<textarea name="focusAreas" rows="3" maxlength="700" placeholder="Verified clinical focus areas">' + esc(profile.focusAreas || '') + '</textarea></label><label class="adm-full-field">About the doctor<textarea name="bio" rows="4" maxlength="1800" placeholder="Her story, background and introduction">' + esc(profile.bio || '') + '</textarea></label><label class="adm-full-field">Care approach<textarea name="approach" rows="3" maxlength="1400" placeholder="How the doctor approaches patient care">' + esc(profile.approach || '') + '</textarea></label><label class="adm-full-field">Google Business Profile link<input type="url" name="googleProfileUrl" maxlength="500" value="' + esc(profile.googleProfileUrl || '') + '" placeholder="https://g.page/r/... or Google Maps link"><span class="adm-note">Adds a direct Google profile link on the public Contact section. Patients post reviews on Google themselves.</span></label>' +
        '<div class="adm-profile-photo"><img id="profilePhotoPreview" src="' + esc(profile.photo || 'assets/dr-sejal-profile.png') + '" alt="Doctor profile preview"><label>Replace doctor photo<input id="profilePhotoFile" type="file" accept="image/png,image/jpeg,image/webp"></label><span class="adm-note">PNG, JPG or WebP, up to 8 MB. The selected photo updates the public page.</span></div><div class="adm-actions"><button class="btn btn-primary" type="submit">Save doctor profile</button></div></form></section>';
      html = profileHtml + html;
      target.innerHTML = html;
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
      var dateValue = flexible ? a.date : a.date;
      var timeField = flexible
        ? '<select name="time" data-request-time required><option value="">Choose a date to load free slots</option></select>'
        : '<input name="time" type="time" value="' + esc(a.time) + '" required>';
      var availabilityNote = a.availability
        ? '<div class="adm-banner ' + (flexible ? 'is-warn' : 'is-good') + '"><strong>Patient availability:</strong> ' + esc(a.availability) + (flexible ? '<br>Choose an open date and free slot below. Confirming will queue or send the WhatsApp confirmation.' : '') + '</div>'
        : '';
      var html = '<form id="admAppointmentForm" data-id="' + esc(a.id) + '"><div class="adm-patient-summary"><div><small>Patient</small><strong>' + esc(a.name) + '</strong></div><div><small>Mobile</small><a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + '</a></div><div><small>Reference</small><strong>' + esc(a.ref) + '</strong></div></div>' + availabilityNote + '<div class="adm-field-row"><label>Date<input name="date" type="date" value="' + esc(dateValue) + '"' + (flexible ? ' data-request-date' : '') + ' required></label><label>' + (flexible ? 'Free slot' : 'Time') + timeField + '</label><label>Status<select name="status">' + options + '</select></label></div><label class="adm-full-field">Clinic notes<textarea name="notes" rows="4" maxlength="1000">' + esc(a.notes || '') + '</textarea></label><label class="adm-check"><input type="checkbox" name="recordSitting" value="1"> Add a sitting record when marking visited</label><div class="adm-actions"><button class="btn btn-primary" type="submit">' + (flexible ? 'Book and confirm' : 'Save appointment') + '</button><button class="btn btn-quiet" type="button" data-action="patient" data-id="' + esc(a.patient_id) + '">Patient history</button></div></form><h3>Notifications</h3>' + ((d.notifications || []).length ? d.notifications.map(function (n) { return '<div class="adm-list-row"><div><strong>' + esc(n.kind) + '</strong><small>' + esc(fmtStamp(n.created_at)) + '</small></div><span class="adm-status st-' + esc(n.status) + '">' + esc(n.status) + '</span></div>'; }).join('') : '<div class="adm-empty">No notifications yet.</div>');
      openModal('Appointment details', html, opener);
      if (flexible) loadRequestBookingSlots(dateValue);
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
    openModal('New clinic booking', '<form id="admNewBookingForm"><div class="adm-field-row"><label>Patient name<input name="name" required minlength="2" maxlength="80"></label><label>Mobile number<input name="phone" inputmode="tel" required maxlength="20" placeholder="10-digit mobile"></label><label>Concern<select name="concern"><option value="hair">Hair concern</option><option value="prp">PRP enquiry</option><option value="other">Something else</option></select></label></div><div class="adm-field-row"><label>Date<input name="date" data-new-date type="date" value="' + esc(date) + '" required></label><label>Available slot<select name="time" data-new-time required><option value="">Loading slots…</option></select></label><label>Request notes<input name="notes" maxlength="500"></label></div><label class="adm-check"><input type="checkbox" name="consent" value="1" required> Patient agreed to be contacted about this appointment request</label><label class="adm-check"><input type="checkbox" name="confirm" value="1"> Confirm this booking now and queue/send patient notification</label><div class="adm-actions"><button class="btn btn-primary" type="submit">Create booking</button></div></form>', opener);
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

  document.addEventListener('click', function (event) {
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
      patch('/api/admin/appointments/' + encodeURIComponent(id), { status: 'confirmed' }).then(function () { showToast('Appointment confirmed. Check the outbox for its patient message.'); loadTab(state.tab); }).catch(function (e) { showToast(e.message, true); button.disabled = false; });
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
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (form === el.loginForm) {
      event.preventDefault(); el.loginErr.hidden = true; el.loginOffline.hidden = true; el.loginBtn.disabled = true;
      post('/api/admin/login', { username: val(form, 'username'), password: val(form, 'password') }).then(function (d) {
        form.reset(); showShell(d.staff, {}); return get('/api/admin/me').then(function (me) { state.wa = me.wa || {}; el.waBadge.textContent = state.wa.cloudConfigured ? 'WhatsApp Cloud connected' : 'WhatsApp outbox'; });
      }).catch(function (e) { if (e instanceof TypeError || /fetch/i.test(e.message)) el.loginOffline.hidden = false; else { el.loginErr.textContent = e.message; el.loginErr.hidden = false; } }).finally(function () { el.loginBtn.disabled = false; });
      return;
    }
    if (form.id === 'rqFilters') { event.preventDefault(); loadRequests(); return; }
    if (form.id === 'ptFilters') { event.preventDefault(); loadPatients(); return; }
    if (form.id === 'admProfileForm') {
      event.preventDefault();
      var profileBody = { name: val(form, 'name'), degree: val(form, 'degree'), specialization: val(form, 'specialization'), experience: val(form, 'experience'), qualifications: val(form, 'qualifications'), focusAreas: val(form, 'focusAreas'), bio: val(form, 'bio'), approach: val(form, 'approach'), googleProfileUrl: val(form, 'googleProfileUrl') };
      put('/api/admin/profile', profileBody).then(function () { showToast('Doctor profile saved and published.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admScheduleForm') {
      event.preventDefault();
      var days = $$('input[name="workingDays"]:checked', form).map(function (x) { return x.value; }).sort().join(',');
      if (!days) return showToast('Select at least one confirmed working day.', true);
      var body = { opd_start: val(form, 'opd_start'), opd_end: val(form, 'opd_end'), slot_minutes: val(form, 'slot_minutes'), working_days: days, max_days_ahead: val(form, 'max_days_ahead'), lead_minutes: val(form, 'lead_minutes'), notify_doctor: val(form, 'notify_doctor') };
      put('/api/admin/settings', body).then(function () { showToast('Clinic schedule saved. Public live slots are now enabled.'); el.scheduleWarn.hidden = true; loadSettings(); }).catch(function (e) { showToast(e.message, true); });
      return;
    }
    if (form.id === 'admN8nForm') {
      event.preventDefault();
      var n8nBody = { n8n_webhook_url: val(form, 'webhookUrl').trim(), n8n_enabled: $('input[name="enabled"]', form).checked ? '1' : '0' };
      var n8nSecret = val(form, 'webhookSecret');
      if (n8nSecret) n8nBody.n8n_webhook_secret = n8nSecret;
      put('/api/admin/settings', n8nBody).then(function () { showToast(n8nBody.n8n_enabled === '1' ? 'n8n delivery enabled.' : 'n8n settings saved.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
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
      post('/api/admin/password', { current: val(form, 'current'), next: next }).then(function () { form.reset(); showToast('Password updated. Other sessions were signed out.'); }).catch(function (e) { showToast(e.message, true); });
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
      post('/api/admin/appointments', data).then(function () { closeModal(); showToast(data.confirm ? 'Booking created and confirmed.' : 'Booking request created.'); selectTab('requests'); }).catch(function (e) { showToast(e.message, true); });
    }
  });
  document.addEventListener('change', function (event) {
    if (event.target.matches('#profilePhotoFile')) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024 || ['image/png', 'image/jpeg', 'image/webp'].indexOf(file.type) < 0) { event.target.value = ''; return showToast('Choose a PNG, JPG or WebP photo up to 8 MB.', true); }
      fetch('/api/admin/profile/photo', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type, 'X-CSRF': '1' }, body: file }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) { if (!r.ok) throw new Error(data.message || 'Photo upload failed.'); return data; });
      }).then(function (data) { var preview = $('#profilePhotoPreview'); if (preview && data.profile) preview.src = data.profile.photo; showToast('Doctor photo updated on the public page.'); loadSettings(); }).catch(function (e) { showToast(e.message, true); });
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
  $('#logoutBtn').addEventListener('click', function () {
    post('/api/admin/logout').catch(function () {}).finally(function () { showLogin('You are signed out.'); });
  });
  $('#ovRefresh').addEventListener('click', loadOverview);
  $('#ovDate').addEventListener('change', loadOverview);
  $('#rqNew').addEventListener('click', function (e) { openNewBooking(e.currentTarget); });
  $('#rqClear').addEventListener('click', function () { $('#rqQ').value = ''; $('#rqStatus').value = ''; $('#rqDate').value = ''; loadRequests(); });
  $('#ptClear').addEventListener('click', function () { $('#ptQ').value = ''; loadPatients(); });
  $('#obRefresh').addEventListener('click', loadOutbox);
  $('#obStatus').addEventListener('change', loadOutbox);
  $('#chRefresh').addEventListener('click', loadChats);
  $('#auRefresh').addEventListener('click', loadAudit);

  get('/api/admin/me').then(function (d) { showShell(d.staff, d.wa); }).catch(function () { el.login.hidden = false; el.shell.hidden = true; });
})();
