/* Srushti Clinic — CRM Settings: WhatsApp Cloud API connection, auto-confirm and templates.
   Mounted by js/admin.js inside Settings (#stBody). Uses window.CSAdmin helpers.
   No sample credentials or templates are bundled: data comes only from the API.
   On static hosting (Supabase CRM mode) Meta sending/edit actions are honestly disabled. */
(function () {
  'use strict';
  function A() { return window.CSAdmin || {}; }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var state = { status: null, templates: [], revealed: '' };

  var EMPTY_STATUS = {
    mode: 'outbox', cloudConfigured: false, webhookConfigured: false, autoConfirmReady: false,
    tokenMasked: '', tokenSource: 'none', phoneNumberId: '', phoneIdSource: 'none', wabaId: '', wabaIdSource: 'none',
    appSecretSource: 'none', verifyTokenSource: 'none', langSource: 'none', templateLang: 'en',
    doctorRecipientConfigured: false, doctorTemplateApproved: false, doctorWhatsapp: '', notifyDoctor: false,
    autoConfirm: false, remindersEnabled: false, businessNumber: '', graphVersion: 'v21.0',
    webhookUrl: '/api/whatsapp/webhook', cronSecretConfigured: false
  };

  function readOnly() {
    var a = A();
    return !!(a.state && a.state.mode === 'supabase');
  }
  function toast(msg, bad) { var a = A(); if (a.showToast) a.showToast(msg, bad); }
  function icon(name) { var a = A(); return a.icon ? a.icon(name) : ''; }
  function sourceLabel(src) { return src === 'env' ? 'Set on server (env)' : src === 'db' ? 'Saved in CRM' : 'Not set'; }
  function varCount(body) {
    var seen = {};
    String(body || '').replace(/\{\{(\d+)\}\}/g, function (m, n) { seen[n] = 1; return m; });
    return Object.keys(seen).length;
  }

  function pill(label, ok, warn) {
    return '<span class="wa-pill ' + (ok ? 'is-ok' : warn ? 'is-warn' : 'is-off') + '">' + esc(label) + '</span>';
  }

  function templatesHtml(ro) {
    if (!state.templates.length) return '<p class="adm-note">No templates found in the database yet.</p>';
    return state.templates.map(function (t) {
      var count = t.params != null ? Number(t.params) : varCount(t.body);
      return '<article class="wa-tpl" data-tpl="' + esc(t.name) + '">' +
        '<header class="wa-tpl-head"><div><code class="wa-tpl-name">' + esc(t.name) + '</code>' +
        '<span class="wa-tpl-meta">' + esc(t.category || 'UTILITY') + ' · ' + count + ' variable' + (count === 1 ? '' : 's') +
        (t.meta_status ? ' · Meta: ' + esc(t.meta_status) : '') + (t.edited ? ' · edited in CRM' : '') + '</span></div>' +
        '<label class="wa-toggle"><input type="checkbox" data-tpl-approved' + (t.approved ? ' checked' : '') + (ro ? ' disabled' : '') + '><span>Approved in Meta</span></label></header>' +
        '<textarea class="wa-tpl-body" rows="3" maxlength="1100" data-tpl-body aria-label="Template wording for ' + esc(t.name) + '"' + (ro ? ' readonly' : '') + '>' + esc(t.body || '') + '</textarea>' +
        '<div class="wa-tpl-foot"><span class="adm-note">Meta only sends messages whose wording and variables match an approved template.</span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-tpl-save' + (ro ? ' disabled' : '') + '>Save template</button></div></article>';
    }).join('');
  }

  function renderHosted(section, s, webhookUrl) {
    var fields = s.fields || {};
    var checks = [
      ['Supabase server key', 'SUPABASE_SERVICE_ROLE_KEY', 'database'],
      ['Meta phone number ID', 'WHATSAPP_PHONE_NUMBER_ID', 'phoneId'],
      ['Meta access token', 'WHATSAPP_ACCESS_TOKEN', 'accessToken'],
      ['Meta app secret', 'WHATSAPP_APP_SECRET', 'appSecret'],
      ['Webhook verify token', 'WHATSAPP_VERIFY_TOKEN', 'verifyToken']
    ];
    section.innerHTML = '<div class="wa-banner"><strong>' + icon('chat') + ' WhatsApp Cloud API</strong>' +
      '<span>' + (s.statusAvailable ? 'Server configuration is shown below. Meta delivery requires a successful webhook subscription and a live test.' : 'The server configuration status could not be loaded. Check the deployment and sign in again.') + '</span></div>' +
      '<div class="wa-status-grid"><div class="wa-status-card"><span>Sending configuration</span><strong>' + (s.cloudConfigured ? 'Present' : 'Incomplete') + '</strong>' + pill(s.cloudConfigured ? 'Configured' : 'Setup needed', !!s.cloudConfigured, !s.cloudConfigured) + '</div>' +
      '<div class="wa-status-card"><span>Webhook configuration</span><strong>' + (s.webhookConfigured ? 'Present' : 'Incomplete') + '</strong>' + pill(s.webhookConfigured ? 'Configured' : 'Setup needed', !!s.webhookConfigured, !s.webhookConfigured) + '</div></div>' +
      '<div class="wa-grid"><div class="wa-card"><h3>Server variables</h3><p class="adm-note">Add these privately in Vercel → Project → Settings → Environment Variables → Production, then redeploy.</p><ul class="wa-steps">' +
      checks.map(function (c) { return '<li><strong>' + esc(c[0]) + '</strong> · <code>' + esc(c[1]) + '</code> ' + pill(!s.statusAvailable ? 'Unknown' : fields[c[2]] ? 'Set' : 'Missing', !!(s.statusAvailable && fields[c[2]]), !!(s.statusAvailable && !fields[c[2]])) + '</li>'; }).join('') +
      '</ul><button type="button" class="btn btn-ghost btn-sm" data-wa-refresh>Refresh status</button></div>' +
      '<div class="wa-card"><h3>Meta webhook</h3><p class="adm-note">Set the callback and matching verify token in Meta. Subscribe the business account to <code>messages</code> and, for eligible WhatsApp Business app coexistence, <code>smb_message_echoes</code>.</p>' +
      '<div class="wa-copy"><code>' + esc(webhookUrl) + '</code><button type="button" class="btn btn-ghost btn-sm" data-wa-copy>Copy URL</button></div>' +
      '<p class="adm-note">Phone-app sync requires Meta coexistence onboarding. Test with a consenting staff number after setup. Earlier chat history is not imported.</p></div></div>' +
      '<div class="wa-card"><h3>Live Meta verification</h3><p class="adm-note">Check the configured phone, business account and app subscription with Meta. A real phone-app message is still needed to confirm echo delivery.</p>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-wa-live-verify>Verify live connection</button>' +
      (state.liveCheck ? '<ul class="wa-steps">' + [
        ['Phone number', state.liveCheck.phone], ['Business account', state.liveCheck.businessAccount],
        ['App subscription', state.liveCheck.appSubscription], ['Webhook credentials', state.liveCheck.webhookCredentials],
        ['Phone-app delivery', state.liveCheck.phoneAppDelivery]
      ].map(function (row) { return '<li><strong>' + esc(row[0]) + '</strong> · ' + esc(String(row[1] || 'unknown').replace(/_/g, ' ')) + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
      '<div class="wa-card wa-templates"><div class="wa-tpl-head-wrap"><h3>Appointment message templates</h3><span class="adm-note">Templates stored in Supabase for WhatsApp appointment automation (read-only here).</span></div>' +
      '<div class="wa-tpl-list">' + templatesHtml(true) + '</div></div>';
  }

  function render(section) {
    var s = state.status || EMPTY_STATUS;
    var ro = readOnly();
    var webhookUrl = (location.origin || '') + (s.webhookUrl || '/api/whatsapp/webhook');
    if (ro) { renderHosted(section, s, webhookUrl); return; }
    var phone = s.phoneNumberId || '';
    var envManaged = function (src) { return src === 'env'; };
    var offAttr = ro ? ' disabled' : '';
    var bannerText = ro
      ? 'This CRM runs on static hosting with live Supabase data, but the WhatsApp Cloud API connection is not available here. Meta credentials, automatic booking confirmations, template sync and test sends require the clinic Node server. Templates below are read-only.'
      : 'Connect the clinic WhatsApp number through Meta WhatsApp Cloud API so bookings auto-confirm and reminders send automatically.';
    var html = '<div class="wa-banner' + (ro ? ' is-static' : '') + '"><strong>' + icon('chat') + ' WhatsApp automation' + (ro ? ' · not connected on this host' : '') + '</strong>' +
      '<span>' + esc(bannerText) + '</span></div>' +
      '<div class="wa-status-grid">' +
        '<div class="wa-status-card"><span>Delivery mode</span><strong>' + (s.cloudConfigured ? 'Cloud API' : (ro ? 'Not available on static host' : 'Outbox (wa.me drafts)')) + '</strong>' + pill(s.cloudConfigured ? 'Live sending' : (ro ? 'Disconnected' : 'No credentials yet'), !!s.cloudConfigured, !s.cloudConfigured) + '</div>' +
        '<div class="wa-status-card"><span>Webhook signature</span><strong>' + (s.webhookConfigured ? 'Secured' : 'Not configured') + '</strong>' + pill(s.webhookConfigured ? 'App secret + verify token set' : 'Add app secret + verify token', !!s.webhookConfigured, false) + '</div>' +
        '<div class="wa-status-card"><span>Auto-confirm bookings</span><strong>' + (s.autoConfirmReady ? 'On' : s.autoConfirm ? 'Waiting for approval' : 'Off') + '</strong>' + pill(s.autoConfirmReady ? 'Confirmed automatically' : 'Manual confirmation', !!s.autoConfirmReady, !!s.autoConfirm) + '</div>' +
        '<div class="wa-status-card"><span>Doctor alerts</span><strong>' + (s.doctorTemplateApproved ? 'Template approved' : 'Not approved yet') + '</strong>' + pill(s.doctorRecipientConfigured ? 'Recipient: ' + esc(s.doctorWhatsapp || 'set') : 'Set doctor number', !!s.doctorRecipientConfigured, false) + '</div>' +
      '</div>' +

      '<div class="wa-grid">' +
        '<div class="wa-card"><h3>Webhook for Meta</h3><p class="adm-note">' + (ro ? 'Webhook delivery needs the clinic Node server; this URL is not active on static hosting.' : 'In Meta → WhatsApp → Configuration → Webhook, set the Callback URL and Verify token, then subscribe to <code>messages</code>.') + '</p>' +
          '<div class="wa-copy"><code id="waWebhookUrl">' + esc(webhookUrl) + '</code><button type="button" class="btn btn-ghost btn-sm" data-wa-copy>Copy URL</button></div>' +
          '<div class="wa-copy"><code id="waVerifyToken">' + esc(state.revealed || (s.verifyTokenSource === 'none' ? '(not set — generate one on the clinic server)' : '•••••••• (hidden)')) + '</code>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-wa-gen-token' + offAttr + '>Generate new token</button></div>' +
          '<p class="adm-note">Verify token: ' + esc(sourceLabel(s.verifyTokenSource)) + '. It is shown once after generating — copy it into Meta right away.</p></div>' +
        '<div class="wa-card"><h3>How it works</h3><ol class="wa-steps">' +
          '<li><strong>Connect:</strong> paste the Meta access token and phone number ID below, then press Verify with Meta.</li>' +
          '<li><strong>Approve templates:</strong> create each named template in WhatsApp Manager (Utility category) and press Sync from Meta.</li>' +
          '<li><strong>Auto-confirm:</strong> turn on auto-confirm — new website bookings are instantly marked confirmed and the patient gets <code>appointment_confirmed</code>. The doctor still gets <code>doctor_new_booking</code>.</li>' +
          '<li><strong>Reminders:</strong> the server checks 24 h and 2 h reminders every minute. For serverless hosting schedule a daily POST to <code>/api/internal/reminders</code> with the <code>x-cron-secret</code> header' + (s.cronSecretConfigured ? ' (CRON_SECRET is set).' : ' (set CRON_SECRET on the server).') + '</li>' +
          '</ol></div>' +
      '</div>' +

      '<details class="wa-card wa-connect"' + (ro ? '' : ' open') + '><summary><h3>Connection credentials</h3><span class="adm-note">' + (ro ? 'Not editable on this host.' : 'Environment variables override values saved here.') + '</span></summary>' +
        '<form id="waConnectForm" class="adm-settings-form" autocomplete="off">' +
          '<div class="adm-field-row">' +
            '<label>Meta access token<input type="password" name="token" autocomplete="new-password" placeholder="' + (envManaged(s.tokenSource) ? 'Managed in server environment' : s.tokenMasked ? esc(s.tokenMasked) + ' — leave blank to keep' : 'Paste permanent system-user token') + '"' + (envManaged(s.tokenSource) || ro ? ' disabled' : '') + '></label>' +
            '<label>Phone number ID<input name="phoneNumberId" inputmode="numeric" value="' + esc(s.phoneIdSource === 'env' || ro ? '' : phone) + '" placeholder="' + (s.phoneIdSource === 'env' ? 'Managed in server environment' : 'Digits from Meta API Setup') + '"' + (s.phoneIdSource === 'env' || ro ? ' disabled' : '') + '></label>' +
            '<label>WhatsApp Business Account ID<input name="wabaId" inputmode="numeric" value="' + esc(s.wabaIdSource === 'env' || ro ? '' : (s.wabaId || '')) + '" placeholder="' + (s.wabaIdSource === 'env' ? 'Managed in server environment' : 'For template sync') + '"' + (s.wabaIdSource === 'env' || ro ? ' disabled' : '') + '></label>' +
          '</div>' +
          '<div class="adm-field-row">' +
            '<label>App secret<input type="password" name="appSecret" autocomplete="new-password" placeholder="' + (envManaged(s.appSecretSource) ? 'Managed in server environment' : s.appSecretSource === 'db' ? 'Saved — leave blank to keep' : 'Meta app → Settings → Basic') + '"' + (envManaged(s.appSecretSource) || ro ? ' disabled' : '') + '></label>' +
            '<label>Verify token<input type="password" name="verifyToken" autocomplete="new-password" placeholder="' + (envManaged(s.verifyTokenSource) ? 'Managed in server environment' : s.verifyTokenSource === 'db' ? 'Saved — leave blank to keep' : 'Or press Generate new token') + '"' + (envManaged(s.verifyTokenSource) || ro ? ' disabled' : '') + '></label>' +
            '<label>Template language<input name="templateLang" value="' + esc(s.templateLang || 'en') + '" placeholder="en"' + (envManaged(s.langSource) || ro ? ' disabled' : '') + '></label>' +
          '</div>' +
          '<div class="adm-field-row">' +
            '<label>Clinic WhatsApp business number<input name="businessNumber" inputmode="tel" value="' + esc(s.businessNumber || '') + '" placeholder="+91 ..."' + offAttr + '></label>' +
            '<label>Doctor alert number<input name="doctorWhatsapp" inputmode="tel" value="' + esc(s.doctorWhatsapp || '') + '" placeholder="+91 ..."' + offAttr + '></label>' +
          '</div>' +
          '<div class="wa-checks">' +
            '<label class="adm-check"><input type="checkbox" name="autoConfirm" value="1"' + (s.autoConfirm ? ' checked' : '') + offAttr + '> Auto-confirm new website bookings and send the confirmation template</label>' +
            '<label class="adm-check"><input type="checkbox" name="notifyDoctor" value="1"' + (s.notifyDoctor !== false ? ' checked' : '') + offAttr + '> Send the doctor a new-booking alert</label>' +
            '<label class="adm-check"><input type="checkbox" name="remindersEnabled" value="1"' + (s.remindersEnabled !== false ? ' checked' : '') + offAttr + '> Send 24 h and 2 h appointment reminders</label>' +
          '</div>' +
          '<div class="adm-actions"><button class="btn btn-primary" type="submit"' + offAttr + '>Save WhatsApp settings</button>' +
            '<button class="btn btn-ghost" type="button" data-wa-verify' + offAttr + '>Verify with Meta</button>' +
            '<button class="btn btn-ghost" type="button" data-wa-sync' + offAttr + '>Sync templates from Meta</button></div>' +
        '</form>' +
        '<div class="wa-test-row"><label>Send a real test confirmation to<input name="waTestTo" inputmode="tel" placeholder="10-digit staff mobile" aria-label="Test number"' + offAttr + '></label><button type="button" class="btn btn-ghost btn-sm" data-wa-test' + offAttr + '>Send test</button><span class="adm-note">' + (ro ? 'Live test sends need the clinic Node server with Meta credentials.' : 'Sends the <code>appointment_confirmed</code> template with sample values. Requires live Cloud API + approved template.') + '</span></div>' +
      '</details>' +

      '<div class="wa-card wa-templates"><div class="wa-tpl-head-wrap"><h3>Message templates</h3><span class="adm-note">' + (ro ? 'Read-only template wording from Supabase. Approval and editing need the clinic Node server.' : 'Edit wording shown in outbox drafts and CRM previews. Approval must happen in Meta; use Sync to refresh statuses.') + '</span></div>' +
        '<div class="wa-tpl-list">' + templatesHtml(ro) + '</div></div>';
    section.innerHTML = html;
  }

  function bind(section) {
    function renderBody() { var b = section.querySelector('.wa-body') || section; render(b); }
    section.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-wa-copy],[data-wa-refresh],[data-wa-live-verify],[data-wa-gen-token],[data-wa-verify],[data-wa-sync],[data-wa-test],[data-tpl-save]');
      if (!btn || btn.disabled) return;
      if (btn.hasAttribute('data-wa-live-verify')) {
        btn.disabled = true; btn.textContent = 'Checking Meta…';
        A().post('/api/admin/whatsapp/verify-live', {}).then(function (d) { state.liveCheck = d; renderBody(); })
          .catch(function (e) { btn.disabled = false; btn.textContent = 'Verify live connection'; toast(e.message || 'Verification failed.', true); });
        return;
      }
      if (btn.hasAttribute('data-wa-refresh')) {
        btn.disabled = true;
        A().get('/api/admin/whatsapp').then(function (d) { state.status = d.status || EMPTY_STATUS; renderBody(); })
          .catch(function (e) { btn.disabled = false; toast(e.message || 'Could not refresh status.', true); });
        return;
      }
      if (btn.hasAttribute('data-wa-copy')) {
        var url = (location.origin || '') + ((state.status && state.status.webhookUrl) || '/api/whatsapp/webhook');
        var done = function () { toast('Webhook URL copied.'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { toast('Copy failed — select the URL manually.', true); });
        else toast('Copy failed — select the URL manually.', true);
        return;
      }
      if (readOnly()) { toast('This action needs the clinic Node server (not available on static hosting).', true); return; }
      if (btn.hasAttribute('data-wa-gen-token')) {
        if (!window.confirm('Generate a new verify token? The old one stops working in Meta immediately.')) return;
        A().post('/api/admin/whatsapp/verify-token').then(function (d) {
          state.revealed = d.token || ''; if (d.status) state.status = d.status; renderBody();
          toast('New verify token generated — copy it into Meta now.');
        }).catch(function (e) { toast(e.message, true); });
        return;
      }
      if (btn.hasAttribute('data-wa-verify')) {
        btn.disabled = true; btn.textContent = 'Checking…';
        A().post('/api/admin/whatsapp/verify').then(function (d) {
          if (d.status) state.status = d.status;
          var p = d.phone || {};
          renderBody();
          toast('Connected to ' + (p.displayPhoneNumber || 'Meta') + (p.verifiedName ? ' · ' + p.verifiedName : '') + '.');
        }).catch(function (e) { btn.disabled = false; btn.textContent = 'Verify with Meta'; toast(e.message, true); });
        return;
      }
      if (btn.hasAttribute('data-wa-sync')) {
        btn.disabled = true; btn.textContent = 'Syncing…';
        A().post('/api/admin/whatsapp/sync-templates').then(function (d) {
          if (d.status) state.status = d.status; if (d.templates) state.templates = d.templates;
          renderBody();
          toast('Templates synced — ' + (d.updated || 0) + ' updated (' + (d.metaCount || 0) + ' on Meta).');
        }).catch(function (e) { btn.disabled = false; btn.textContent = 'Sync templates from Meta'; toast(e.message, true); });
        return;
      }
      if (btn.hasAttribute('data-wa-test')) {
        var input = section.querySelector('[name="waTestTo"]');
        var to = input ? input.value.trim() : '';
        if (!to) { toast('Enter a mobile number for the test message.', true); return; }
        btn.disabled = true; btn.textContent = 'Sending…';
        A().post('/api/admin/whatsapp/test', { to: to }).then(function (d) {
          btn.disabled = false; btn.textContent = 'Send test';
          toast('Test confirmation sent via Meta' + (d.id ? ' (' + d.id + ')' : '') + '.');
        }).catch(function (e) { btn.disabled = false; btn.textContent = 'Send test'; toast(e.message, true); });
        return;
      }
      if (btn.hasAttribute('data-tpl-save')) {
        var row = btn.closest('[data-tpl]'); if (!row) return;
        var name = row.getAttribute('data-tpl');
        var bodyEl = row.querySelector('[data-tpl-body]');
        var apprEl = row.querySelector('[data-tpl-approved]');
        btn.disabled = true; btn.textContent = 'Saving…';
        A().put('/api/admin/templates/' + encodeURIComponent(name), { body: bodyEl ? bodyEl.value : '', approved: !!(apprEl && apprEl.checked) }).then(function (d) {
          if (d.templates) state.templates = d.templates; if (d.status) state.status = d.status;
          renderBody();
          toast('Saved ' + name + '.');
        }).catch(function (e) { btn.disabled = false; btn.textContent = 'Save template'; toast(e.message, true); });
      }
    });

    section.addEventListener('submit', function (ev) {
      var form = ev.target;
      if (!form || form.id !== 'waConnectForm') return;
      ev.preventDefault();
      if (readOnly()) { toast('WhatsApp credentials cannot be saved on static hosting. Use the clinic Node server.', true); return; }
      var body = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (!el.name || el.disabled) return;
        if (el.type === 'checkbox') body[el.name] = el.checked ? '1' : '0';
        else if (el.value !== '' || ['token', 'appSecret', 'verifyToken'].indexOf(el.name) === -1) body[el.name] = el.value;
      });
      var submit = form.querySelector('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = 'Saving…'; }
      A().put('/api/admin/whatsapp', body).then(function (d) {
        state.status = d.status || state.status; state.templates = d.templates || state.templates; state.revealed = '';
        renderBody();
        toast('WhatsApp settings saved.');
      }).catch(function (e) {
        if (submit) { submit.disabled = false; submit.textContent = 'Save WhatsApp settings'; }
        toast(e.message, true);
      });
    });
  }

  function mount(target) {
    if (!target) return;
    var section = document.createElement('section');
    section.className = 'adm-panel wa-panel';
    section.id = 'admWaPanel';
    section.innerHTML = '<div class="adm-panel-head"><div><p class="adm-eyebrow">Automated messaging</p><h2>WhatsApp connection</h2><p class="adm-note">Clinic number, auto-confirm, reminders and message templates.</p></div></div><div class="wa-body"><div class="adm-empty"><span class="adm-spinner" aria-hidden="true"></span>Loading WhatsApp settings…</div></div>';
    target.appendChild(section);
    bind(section);
    A().get('/api/admin/whatsapp').then(function (d) {
      var body = section.querySelector('.wa-body'); if (!body) return;
      state.status = d.status || EMPTY_STATUS; state.templates = d.templates || [];
      render(body);
    }).catch(function (e) {
      var body = section.querySelector('.wa-body');
      if (body) body.innerHTML = '<div class="adm-empty is-error">' + esc(e.message || 'Could not load WhatsApp settings.') + '</div>';
    });
  }

  window.CSAdminWA = { mount: mount };
})();
