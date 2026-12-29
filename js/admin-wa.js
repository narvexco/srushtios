/* Srushti Clinic — CRM Settings: WhatsApp Cloud API connection, auto-confirm and templates.
   Mounted by js/admin.js inside Settings (#stBody). Uses window.CSAdmin helpers. */
(function () {
  'use strict';
  function A() { return window.CSAdmin || {}; }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var state = { status: null, templates: [], revealed: '' };

  var SAMPLE_STATUS = {
    mode: 'outbox', cloudConfigured: false, webhookConfigured: false, autoConfirmReady: false,
    tokenMasked: '', tokenSource: 'none', phoneNumberId: '', phoneIdSource: 'none', wabaId: '', wabaIdSource: 'none',
    appSecretSource: 'none', verifyTokenSource: 'none', langSource: 'none', templateLang: 'en',
    doctorRecipientConfigured: true, doctorTemplateApproved: false, doctorWhatsapp: '918421441704', notifyDoctor: true,
    autoConfirm: false, remindersEnabled: true, businessNumber: '', graphVersion: 'v21.0',
    webhookUrl: '/api/whatsapp/webhook', cronSecretConfigured: false
  };
  var SAMPLE_TEMPLATES = [
    { name: 'appointment_received', category: 'UTILITY', body: 'Hi {{1}}, we received your appointment request {{2}} for {{3}}. The clinic will confirm your slot on WhatsApp shortly.', approved: 1, edited: 0, meta_status: 'sample', params: 3 },
    { name: 'appointment_confirmed', category: 'UTILITY', body: 'Hi {{1}}, your appointment at Srushti Clinic is confirmed for {{2}} at {{3}}. Your reference is {{4}}. Please arrive 10 minutes early.', approved: 1, edited: 0, meta_status: 'sample', params: 4 },
    { name: 'appointment_reminder_24h', category: 'UTILITY', body: 'Reminder: your appointment at Srushti Clinic is on {{1}} at {{2}}. Reference {{3}}. Reply here if you need to reschedule.', approved: 1, edited: 0, meta_status: 'sample', params: 3 },
    { name: 'doctor_new_booking', category: 'UTILITY', body: 'New booking {{1}} — {{2}} (+91 {{3}}). Concern: {{4}}. Preferred: {{5}}. Source: {{6}}.', approved: 1, edited: 0, meta_status: 'sample', params: 6 }
  ];

  function isPreview() { var a = A(); return !!(a.state && a.state.preview); }
  function toast(msg, bad) { var a = A(); if (a.showToast) a.showToast(msg, bad); }
  function icon(name) { var a = A(); return a.icon ? a.icon(name) : ''; }
  function sourceLabel(src) { return src === 'env' ? 'Set on server (env)' : src === 'db' ? 'Saved in CRM' : 'Not set'; }

  function pill(label, ok, warn) {
    return '<span class="wa-pill ' + (ok ? 'is-ok' : warn ? 'is-warn' : 'is-off') + '">' + esc(label) + '</span>';
  }

  function templatesHtml() {
    if (!state.templates.length) return '<p class="adm-note">No templates found.</p>';
    return state.templates.map(function (t) {
      var nums = [];
      String(t.body || '').replace(/\{\{(\d+)\}\}/g, function (m, n) { nums.push(n); return m; });
      return '<article class="wa-tpl" data-tpl="' + esc(t.name) + '">' +
        '<header class="wa-tpl-head"><div><code class="wa-tpl-name">' + esc(t.name) + '</code>' +
        '<span class="wa-tpl-meta">' + esc(t.category || 'UTILITY') + ' · ' + (t.params || 0) + ' variable' + ((t.params || 0) === 1 ? '' : 's') +
        (t.meta_status && t.meta_status !== 'sample' ? ' · Meta: ' + esc(t.meta_status) : '') + (t.edited ? ' · edited in CRM' : '') + '</span></div>' +
        '<label class="wa-toggle"><input type="checkbox" data-tpl-approved' + (t.approved ? ' checked' : '') + '><span>Approved in Meta</span></label></header>' +
        '<textarea class="wa-tpl-body" rows="3" maxlength="1100" data-tpl-body aria-label="Template wording for ' + esc(t.name) + '">' + esc(t.body || '') + '</textarea>' +
        '<div class="wa-tpl-foot"><span class="adm-note">Meta only sends messages whose wording and variables match an approved template.</span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-tpl-save' + (isPreview() ? ' disabled' : '') + '>Save template</button></div></article>';
    }).join('');
  }

  function render(section) {
    var s = state.status || SAMPLE_STATUS;
    var preview = isPreview();
    var webhookUrl = (location.origin || '') + (s.webhookUrl || '/api/whatsapp/webhook');
    var phone = s.phoneNumberId || '';
    var envManaged = function (src) { return src === 'env'; };
    var html = '<div class="wa-banner' + (preview ? ' is-preview' : '') + '"><strong>' + icon('chat') + ' WhatsApp automation</strong>' +
      '<span>' + (preview ? 'Sample preview — connect the clinic server to save credentials and send real messages. Nothing on this screen is saved or sent.' : 'Connect the clinic WhatsApp number through Meta WhatsApp Cloud API so bookings auto-confirm and reminders send automatically.') + '</span></div>' +
      '<div class="wa-status-grid">' +
        '<div class="wa-status-card"><span>Delivery mode</span><strong>' + (s.cloudConfigured ? 'Cloud API' : 'Outbox (wa.me drafts)') + '</strong>' + pill(s.cloudConfigured ? 'Live sending' : 'No credentials yet', !!s.cloudConfigured, !s.cloudConfigured) + '</div>' +
        '<div class="wa-status-card"><span>Webhook signature</span><strong>' + (s.webhookConfigured ? 'Secured' : 'Not configured') + '</strong>' + pill(s.webhookConfigured ? 'App secret + verify token set' : 'Add app secret + verify token', !!s.webhookConfigured, false) + '</div>' +
        '<div class="wa-status-card"><span>Auto-confirm bookings</span><strong>' + (s.autoConfirmReady ? 'On' : s.autoConfirm ? 'Waiting for approval' : 'Off') + '</strong>' + pill(s.autoConfirmReady ? 'Confirmed automatically' : 'Manual confirmation', !!s.autoConfirmReady, !!s.autoConfirm) + '</div>' +
        '<div class="wa-status-card"><span>Doctor alerts</span><strong>' + (s.doctorTemplateApproved ? 'Template approved' : 'Not approved yet') + '</strong>' + pill(s.doctorRecipientConfigured ? 'Recipient: ' + esc(s.doctorWhatsapp || 'set') : 'Set doctor number', !!s.doctorRecipientConfigured, false) + '</div>' +
      '</div>' +

      '<div class="wa-grid">' +
        '<div class="wa-card"><h3>Webhook for Meta</h3><p class="adm-note">In Meta → WhatsApp → Configuration → Webhook, set the Callback URL and Verify token, then subscribe to <code>messages</code>.</p>' +
          '<div class="wa-copy"><code id="waWebhookUrl">' + esc(webhookUrl) + '</code><button type="button" class="btn btn-ghost btn-sm" data-wa-copy>Copy URL</button></div>' +
          '<div class="wa-copy"><code id="waVerifyToken">' + esc(state.revealed || (s.verifyTokenSource === 'none' ? '(not set — generate one)' : '•••••••• (hidden)')) + '</code>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-wa-gen-token' + (preview ? ' disabled' : '') + '>Generate new token</button></div>' +
          '<p class="adm-note">Verify token: ' + esc(sourceLabel(s.verifyTokenSource)) + '. It is shown once after generating — copy it into Meta right away.</p></div>' +
        '<div class="wa-card"><h3>How it works</h3><ol class="wa-steps">' +
          '<li><strong>Connect:</strong> paste the Meta access token and phone number ID below, then press Verify with Meta.</li>' +
          '<li><strong>Approve templates:</strong> create each named template in WhatsApp Manager (Utility category) and press Sync from Meta.</li>' +
          '<li><strong>Auto-confirm:</strong> turn on auto-confirm — new website bookings are instantly marked confirmed and the patient gets <code>appointment_confirmed</code>. The doctor still gets <code>doctor_new_booking</code>.</li>' +
          '<li><strong>Reminders:</strong> the server checks 24 h and 2 h reminders every minute. For serverless hosting schedule a daily POST to <code>/api/internal/reminders</code> with the <code>x-cron-secret</code> header' + (s.cronSecretConfigured ? ' (CRON_SECRET is set).' : ' (set CRON_SECRET on the server).') + '</li>' +
          '</ol></div>' +
      '</div>' +

      '<details class="wa-card wa-connect" open><summary><h3>Connection credentials</h3><span class="adm-note">Environment variables override values saved here.</span></summary>' +
        '<form id="waConnectForm" class="adm-settings-form" autocomplete="off">' +
          '<div class="adm-field-row">' +
            '<label>Meta access token<input type="password" name="token" autocomplete="new-password" placeholder="' + (envManaged(s.tokenSource) ? 'Managed in server environment' : s.tokenMasked ? esc(s.tokenMasked) + ' — leave blank to keep' : 'Paste permanent system-user token') + '"' + (envManaged(s.tokenSource) ? ' disabled' : '') + '></label>' +
            '<label>Phone number ID<input name="phoneNumberId" inputmode="numeric" value="' + esc(s.phoneIdSource === 'env' ? '' : phone) + '" placeholder="' + (s.phoneIdSource === 'env' ? 'Managed in server environment' : 'Digits from Meta API Setup') + '"' + (s.phoneIdSource === 'env' ? ' disabled' : '') + '></label>' +
            '<label>WhatsApp Business Account ID<input name="wabaId" inputmode="numeric" value="' + esc(s.wabaIdSource === 'env' ? '' : (s.wabaId || '')) + '" placeholder="' + (s.wabaIdSource === 'env' ? 'Managed in server environment' : 'For template sync') + '"' + (s.wabaIdSource === 'env' ? ' disabled' : '') + '></label>' +
          '</div>' +
          '<div class="adm-field-row">' +
            '<label>App secret<input type="password" name="appSecret" autocomplete="new-password" placeholder="' + (envManaged(s.appSecretSource) ? 'Managed in server environment' : s.appSecretSource === 'db' ? 'Saved — leave blank to keep' : 'Meta app → Settings → Basic') + '"' + (envManaged(s.appSecretSource) ? ' disabled' : '') + '></label>' +
            '<label>Verify token<input type="password" name="verifyToken" autocomplete="new-password" placeholder="' + (envManaged(s.verifyTokenSource) ? 'Managed in server environment' : s.verifyTokenSource === 'db' ? 'Saved — leave blank to keep' : 'Or press Generate new token') + '"' + (envManaged(s.verifyTokenSource) ? ' disabled' : '') + '></label>' +
            '<label>Template language<input name="templateLang" value="' + esc(s.templateLang || 'en') + '" placeholder="en"' + (envManaged(s.langSource) ? ' disabled' : '') + '></label>' +
          '</div>' +
          '<div class="adm-field-row">' +
            '<label>Clinic WhatsApp business number<input name="businessNumber" inputmode="tel" value="' + esc(s.businessNumber || '') + '" placeholder="+91 ..."></label>' +
            '<label>Doctor alert number<input name="doctorWhatsapp" inputmode="tel" value="' + esc(s.doctorWhatsapp || '') + '" placeholder="+91 ..."></label>' +
          '</div>' +
          '<div class="wa-checks">' +
            '<label class="adm-check"><input type="checkbox" name="autoConfirm" value="1"' + (s.autoConfirm ? ' checked' : '') + '> Auto-confirm new website bookings and send the confirmation template</label>' +
            '<label class="adm-check"><input type="checkbox" name="notifyDoctor" value="1"' + (s.notifyDoctor !== false ? ' checked' : '') + '> Send the doctor a new-booking alert</label>' +
            '<label class="adm-check"><input type="checkbox" name="remindersEnabled" value="1"' + (s.remindersEnabled !== false ? ' checked' : '') + '> Send 24 h and 2 h appointment reminders</label>' +
          '</div>' +
          '<div class="adm-actions"><button class="btn btn-primary" type="submit"' + (preview ? ' disabled' : '') + '>Save WhatsApp settings</button>' +
            '<button class="btn btn-ghost" type="button" data-wa-verify' + (preview ? ' disabled' : '') + '>Verify with Meta</button>' +
            '<button class="btn btn-ghost" type="button" data-wa-sync' + (preview ? ' disabled' : '') + '>Sync templates from Meta</button></div>' +
        '</form>' +
        '<div class="wa-test-row"><label>Send a real test confirmation to<input name="waTestTo" inputmode="tel" placeholder="10-digit staff mobile" aria-label="Test number"></label><button type="button" class="btn btn-ghost btn-sm" data-wa-test' + (preview ? ' disabled' : '') + '>Send test</button><span class="adm-note">Sends the <code>appointment_confirmed</code> template with sample values. Requires live Cloud API + approved template.</span></div>' +
      '</details>' +

      '<div class="wa-card wa-templates"><div class="wa-tpl-head-wrap"><h3>Message templates</h3><span class="adm-note">Edit wording shown in outbox drafts and CRM previews. Approval must happen in Meta; use Sync to refresh statuses.</span></div>' +
        '<div class="wa-tpl-list">' + templatesHtml() + '</div></div>';
    section.innerHTML = html;
  }

  function bind(section) {
    function renderBody() { var b = section.querySelector('.wa-body') || section; render(b); }
    section.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-wa-copy],[data-wa-gen-token],[data-wa-verify],[data-wa-sync],[data-wa-test],[data-tpl-save]');
      if (!btn || btn.disabled) return;
      if (btn.hasAttribute('data-wa-copy')) {
        var url = (location.origin || '') + ((state.status && state.status.webhookUrl) || '/api/whatsapp/webhook');
        var done = function () { toast('Webhook URL copied.'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { toast('Copy failed — select the URL manually.', true); });
        else toast('Copy failed — select the URL manually.', true);
        return;
      }
      if (isPreview()) { toast('Preview mode — nothing is sent or saved.', true); return; }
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
      if (isPreview()) { toast('Preview mode — nothing is saved.', true); return; }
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
    if (isPreview()) { state.status = SAMPLE_STATUS; state.templates = SAMPLE_TEMPLATES; render(section.querySelector('.wa-body')); return; }
    A().get('/api/admin/whatsapp').then(function (d) {
      var body = section.querySelector('.wa-body'); if (!body) return;
      state.status = d.status || SAMPLE_STATUS; state.templates = d.templates || [];
      render(body);
    }).catch(function (e) {
      var body = section.querySelector('.wa-body');
      if (body) body.innerHTML = '<div class="adm-empty is-error">' + esc(e.message || 'Could not load WhatsApp settings.') + '</div>';
    });
  }

  window.CSAdminWA = { mount: mount };
})();
