/* Public intake via restricted Supabase RPCs. No credentials beyond the public key. */
(function () {
  'use strict';
  var api = window.CS && window.CS.api;
  if (!api) return;
  var original = api.raw;
  function config() {
    var base = window.CS_SUPABASE_CONFIG || {}, local = {};
    try { local = JSON.parse(localStorage.getItem('cs-supabase-config') || '{}'); } catch (_) {}
    return { url: String(base.url || local.url || '').replace(/\/+$/, ''), key: base.anonKey || local.anonKey || '' };
  }
  function request(method, path, body, opts) {
    var c = config();
    if (method !== 'POST' || !/^\/api\/(appointments|chat)$/.test(path)) return original(method, path, body, opts);
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(c.url) || c.key.length < 20)
      return Promise.resolve({ ok: false, status: 503, data: { message: 'Clinic connection is unavailable.' } });
    var chat = path === '/api/chat';
    var args = chat ? { p_session: body.sessionId, p_message: body.message, p_lang: body.lang } :
      { p_name: body.name, p_phone: body.phone, p_concern: body.concern, p_availability: body.availability, p_consent: body.consent === true, p_session: (function () { try { return sessionStorage.getItem('cs-chat-session'); } catch (_) { return null; } })() };
    return fetch(c.url + '/rest/v1/rpc/' + (chat ? 'submit_clinic_chat' : 'submit_clinic_request'), {
      method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args)
    }).then(function (r) {
      return r.json().then(function (data) {
        return { ok: r.ok, status: r.ok ? 200 : (data.code === 'P0001' ? 429 : r.status), data: data };
      });
    }).catch(function () { return { ok: false, status: 503, data: { message: 'Could not reach the clinic service.' } }; });
  }
  api.raw = request;
  api.post = function (url, body, opts) { return request('POST', url, body || {}, opts); };
})();
