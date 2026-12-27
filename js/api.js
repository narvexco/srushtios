/* Click Srushti — tiny fetch wrapper for the local clinic API.
   Never rejects: resolves { ok, status, data } so callers can fall back to offline mode cleanly. */
(function () {
  'use strict';
  var CS = window.CS = window.CS || {};
  var isFile = location.protocol === 'file:';

  function request(method, url, body, opts) {
    opts = opts || {};
    if (isFile) return Promise.resolve({ ok: false, status: 0, data: null, code: 'offline' });
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? window.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeout || 8000) : null;
    var headers = {};
    if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
    if (opts.headers) for (var k in opts.headers) if (Object.prototype.hasOwnProperty.call(opts.headers, k)) headers[k] = opts.headers[k];
    var init = { method: method, headers: headers, credentials: 'same-origin', cache: 'no-store' };
    if (body !== undefined && body !== null) init.body = JSON.stringify(body);
    if (ctrl) init.signal = ctrl.signal;
    return fetch(url, init).then(function (r) {
      if (timer) window.clearTimeout(timer);
      return r.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) { data = txt; }
        return { ok: r.ok, status: r.status, data: data, headers: r.headers };
      });
    }).catch(function () {
      if (timer) window.clearTimeout(timer);
      return { ok: false, status: 0, data: null, code: 'network' };
    });
  }

  CS.api = {
    file: isFile,
    raw: request,
    get: function (url, opts) { return request('GET', url, undefined, opts); },
    post: function (url, body, opts) { return request('POST', url, body || {}, opts); },
    patch: function (url, body, opts) { return request('PATCH', url, body || {}, opts); },
    put: function (url, body, opts) { return request('PUT', url, body || {}, opts); },
    del: function (url, opts) { return request('DELETE', url, undefined, opts); }
  };
})();
