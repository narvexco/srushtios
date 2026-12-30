/* Click Srushti — public website content overrides.
   Loads saved text/image values from /api/site-content (clinic server) or, on static
   hosting with Supabase configured in js/supabase-config.js, reads the same published
   overrides from the public site_content table/RLS. Applies them to static HTML, the
   i18n dictionaries, CS_CONFIG and the dynamic widgets. Falls back silently to the
   built-in defaults when no backend is reachable. */
(function () {
  'use strict';
  var state = { overrides: {}, applied: false, queue: [] };

  function get(key) {
    return Object.prototype.hasOwnProperty.call(state.overrides, key) ? state.overrides[key] : undefined;
  }
  function text(key, fallback) {
    var v = get(key);
    return (typeof v === 'string' && v !== '') ? v : fallback;
  }
  function ready(fn) {
    if (typeof fn !== 'function') return;
    if (state.applied) { try { fn(); } catch (e) {} } else state.queue.push(fn);
  }
  function setPath(obj, path, value) {
    var parts = String(path || '').split('.').filter(Boolean);
    if (!parts.length) return;
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      var p = parts[i];
      if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = value;
  }
  function setMeta(selector, attr, value) {
    var el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  }

  function applyDom() {
    var o = state.overrides;
    var nodes = document.querySelectorAll('[data-cms]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-cms');
      if (typeof o[k] === 'string' && o[k] !== '') nodes[i].textContent = o[k];
    }
    var imgs = document.querySelectorAll('[data-cms-img]');
    for (var j = 0; j < imgs.length; j++) {
      var ik = imgs[j].getAttribute('data-cms-img');
      if (typeof o[ik] === 'string' && o[ik] !== '') {
        imgs[j].removeAttribute('srcset');
        if (imgs[j].hasAttribute('data-lazy-src') && !imgs[j].hasAttribute('src')) imgs[j].setAttribute('data-lazy-src', o[ik]);
        else imgs[j].setAttribute('src', o[ik]);
      }
      if (typeof o[ik + '.alt'] === 'string' && o[ik + '.alt'] !== '') imgs[j].setAttribute('alt', o[ik + '.alt']);
    }
  }

  function applySpecial() {
    var o = state.overrides;
    /* Evening clock static (reduced-motion) list */
    var items = document.querySelectorAll('.clk-static > li');
    for (var i = 0; i < items.length; i++) {
      var h = items[i].querySelector('h3'), p = items[i].querySelector('p');
      var tk = o['clock.' + i + '.title'], dk = o['clock.' + i + '.desc'];
      if (h && typeof tk === 'string' && tk !== '') h.textContent = tk;
      if (p && typeof dk === 'string' && dk !== '') p.textContent = dk;
    }
    /* Initial hair-cycle tab */
    var hsT = o['hs.anagen.title'], hsD = o['hs.anagen.text'];
    var hst = document.getElementById('hsPhaseTitle'), hsd = document.getElementById('hsPhaseText');
    if (hst && typeof hsT === 'string' && hsT !== '') hst.textContent = hsT;
    if (hsd && typeof hsD === 'string' && hsD !== '') hsd.textContent = hsD;
    /* SEO + social meta */
    if (o['seo.title']) document.title = o['seo.title'];
    setMeta('meta[name="description"]', 'content', o['seo.description']);
    setMeta('meta[property="og:title"]', 'content', o['seo.ogTitle']);
    setMeta('meta[property="og:description"]', 'content', o['seo.ogDescription']);
    /* Hero portrait image (rebuilt by content.js from CS_CONFIG; keep the mounted node in sync) */
    var hero = document.getElementById('heroPhoto');
    var cfg = window.CS_CONFIG || {};
    if (hero && cfg.assets && cfg.assets.cutout && hero.getAttribute('src') !== cfg.assets.cutout) hero.setAttribute('src', cfg.assets.cutout);
    var prof = document.getElementById('doctorProfilePhoto');
    var profSrc = (cfg.assets && cfg.assets.doctorPhoto) || (cfg.assets && cfg.assets.cutout);
    if (prof && profSrc && !/^assets\//.test(prof.getAttribute('src') || '')) prof.setAttribute('src', profSrc);
    var folSvg = document.getElementById('folSvgImg');
    if (folSvg && cfg.assets && cfg.assets.follicleImage) folSvg.setAttribute('href', cfg.assets.follicleImage);
    var holo = document.querySelector('.holo-model');
    if (holo && cfg.assets && cfg.assets.holoModel) holo.setAttribute('src', cfg.assets.holoModel);
  }

  function apply() {
    var o = state.overrides || {};
    var cfg = window.CS_CONFIG || (window.CS_CONFIG = {});
    var byLang = {}, hasI18n = false, cfgChanged = false;
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (typeof v !== 'string') return;
      var m = /^i18n:(en|hi|mr):(.+)$/.exec(k);
      if (m) { (byLang[m[1]] = byLang[m[1]] || {})[m[2]] = v; hasI18n = true; return; }
      if (k.indexOf('cfg.') === 0) { setPath(cfg, k.slice(4), v); cfgChanged = true; }
    });
    if (hasI18n && window.CS && CS.i18n && CS.i18n.add) {
      Object.keys(byLang).forEach(function (l) { CS.i18n.add(l, byLang[l]); });
    }
    applyDom();
    if (hasI18n) {
      if (window.CS && CS.i18n && CS.i18n.apply) CS.i18n.apply(); /* also dispatches cs:lang -> content.renderAll */
      else if (window.CS && CS.content) CS.content.renderAll();
    } else if (cfgChanged && window.CS && CS.content) {
      CS.content.renderAll();
    }
    applyDom();
    applySpecial();
    state.applied = true;
    var q = state.queue; state.queue = [];
    q.forEach(function (fn) { try { fn(); } catch (e) {} });
    try { document.dispatchEvent(new CustomEvent('cs:content')); } catch (e) {}
  }

  function supabaseCfg() {
    var c = window.CS_SUPABASE_CONFIG || {};
    var url = String(c.url || '').trim().replace(/\/+$/, '');
    var key = String(c.anonKey || c.anon_key || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || key.length < 20) return null;
    return { url: url, anonKey: key };
  }

  function fetchSupabaseContent() {
    var c = supabaseCfg();
    if (!c || !window.fetch) return Promise.resolve(null);
    return fetch(c.url + '/rest/v1/site_content?select=key,value', {
      cache: 'no-store',
      headers: { apikey: c.anonKey, Authorization: 'Bearer ' + c.anonKey, Accept: 'application/json' }
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rows) {
      if (!Array.isArray(rows)) return null;
      var out = {};
      rows.forEach(function (row) {
        if (row && typeof row.key === 'string' && typeof row.value === 'string') out[row.key] = row.value;
      });
      return out;
    }).catch(function () { return null; });
  }

  function boot() {
    var finish = function (content) {
      var merged = {};
      if (content && typeof content === 'object') Object.keys(content).forEach(function (k) { merged[k] = content[k]; });
      state.overrides = merged;
      apply();
    };
    if (!window.fetch) return finish(null);
    fetch('/api/site-content', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) return null;
        return r.json().then(function (d) { return d && d.ok && d.content ? d.content : null; }).catch(function () { return null; });
      })
      .then(function (content) { return content || fetchSupabaseContent(); })
      .then(function (content) { finish(content); })
      .catch(function () { finish(null); });
  }

  window.CS = window.CS || {};
  window.CS.cms = { text: text, get: get, ready: ready, apply: apply, hasOverrides: function () { return Object.keys(state.overrides).length > 0; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
