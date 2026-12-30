/* Srushti Clinic — consented before/after photos, authentic patient reviews and the
   official Google review link. Data comes from the clinic server (/api/cases, /api/reviews)
   or, on static hosting when Supabase is configured in js/supabase-config.js, from the
   public Supabase views (published, consent-cleared rows only + short-lived signed photo
   URLs). Sections stay hidden unless real published records or a Google review URL exist.
   Never invents content. */
(function () {
  'use strict';

  var cfg = window.CS_CONFIG || {};
  var state = { cases: [], reviews: [], googleReviewUrl: '', loaded: false };
  var scheduled = false;
  var GOOGLE_LINK = /^https:\/\/(?:g\.page|maps\.app\.goo\.gl|search\.google\.com|www\.google\.com|google\.com|maps\.google\.com)\/[^\s]+$/i;

  function byId(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function real(v) { return typeof v === 'string' && v.trim() !== ''; }
  function t(key, vars, fallback) {
    if (window.CS && window.CS.i18n && typeof window.CS.i18n.t === 'function') {
      var out = window.CS.i18n.t(key, vars);
      if (out && out !== key) return out;
    }
    return fallback != null ? fallback : key;
  }
  function label(key, fallback) {
    var l = (cfg.copy && cfg.copy.labels) || {};
    return real(l[key]) ? l[key] : fallback;
  }
  function fmtDay(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).length > 10 ? iso : iso + 'T00:00:00');
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function safeGoogleUrl(v) {
    var url = String(v || '').trim();
    return GOOGLE_LINK.test(url) ? url : '';
  }
  function stars(n) {
    var count = Math.max(1, Math.min(5, Number(n) || 5));
    var out = '';
    for (var i = 1; i <= 5; i++) out += '<span class="' + (i <= count ? 'is-on' : '') + '" aria-hidden="true">★</span>';
    return '<div class="review-stars" role="img" aria-label="' + esc(t('social.ratingLabel', { n: count }, count + ' out of 5 stars')) + '">' + out + '</div>';
  }

  function caseCard(c, i) {
    var title = real(c.title) ? c.title : 'Patient case';
    var shots = '';
    var images = c.images || {};
    if (c.hasBefore) {
      var beforeSrc = images.before || ('/api/cases/' + encodeURIComponent(c.id) + '/before');
      shots += '<div class="case-shot"><img src="' + esc(beforeSrc) + '" alt="' +
        esc(t('social.beforeAlt', { title: title }, 'Before photo — ' + title)) + '" loading="lazy" decoding="async">' +
        '<span class="case-tag">' + esc(t('social.before', null, 'Before')) + '</span></div>';
    }
    if (c.hasAfter) {
      var afterSrc = images.after || ('/api/cases/' + encodeURIComponent(c.id) + '/after');
      shots += '<div class="case-shot"><img src="' + esc(afterSrc) + '" alt="' +
        esc(t('social.afterAlt', { title: title }, 'After photo — ' + title)) + '" loading="lazy" decoding="async">' +
        '<span class="case-tag">' + esc(t('social.after', null, 'After')) + '</span></div>';
    }
    var meta = [];
    if (real(c.procedure)) meta.push(c.procedure);
    if (real(c.patientLabel)) meta.push(c.patientLabel);
    return '<figure class="case-card glass" data-reveal data-tilt style="--d:' + (i * 80) + 'ms">' +
      '<div class="case-pair">' + shots + '</div>' +
      '<figcaption><strong>' + esc(title) + '</strong>' +
      (meta.length ? '<span>' + esc(meta.join(' · ')) + '</span>' : '') +
      '<em>' + esc(t('social.consented', null, 'Shared with written consent')) + '</em></figcaption></figure>';
  }

  function renderCases() {
    var mount = byId('casesMount');
    if (!mount) return;
    var list = state.cases || [];
    if (!list.length) { mount.innerHTML = ''; mount.hidden = true; return; }
    mount.hidden = false;
    mount.innerHTML = '<section class="section section-tight" id="patient-cases" aria-labelledby="cases-title"><div class="wrap">' +
      '<header class="section-head" data-reveal><p class="eyebrow"><span class="eyebrow-num" aria-hidden="true">' +
      esc(t('social.casesBadge', null, 'BA')) + '</span><span>' + esc(t('social.casesEyebrow', null, 'Patient photos')) + '</span></p>' +
      '<h2 id="cases-title">' + esc(t('social.casesTitle', null, 'Before & after, shared with consent')) + '</h2>' +
      '<p class="lead">' + esc(t('social.casesNote', null, 'Published only with the patient’s written consent for website use. Individual results vary from person to person; these photos are not a promise of outcome.')) + '</p></header>' +
      '<div class="cases-grid">' + list.map(caseCard).join('') + '</div></div></section>';
  }

  function reviewCard(r, i) {
    var source = real(r.source) ? r.source : t('social.patientFeedback', null, 'Patient feedback');
    return '<figure class="review glass" data-reveal style="--d:' + (i * 80) + 'ms">' + stars(r.rating) +
      '<blockquote>“' + esc(r.body) + '”</blockquote>' +
      '<figcaption><strong>' + esc(r.author) + '</strong> · ' + esc(source) + (real(r.reviewedOn) ? ' · ' + esc(fmtDay(r.reviewedOn)) : '') + '</figcaption></figure>';
  }

  function renderReviews() {
    var mount = byId('reviewsMount');
    if (!mount) return;
    var list = state.reviews || [];
    var google = safeGoogleUrl(state.googleReviewUrl);
    if (!list.length && !google) { mount.innerHTML = ''; mount.hidden = true; return; }
    mount.hidden = false;
    var grid = list.length ? '<div class="review-grid">' + list.map(reviewCard).join('') + '</div>' : '';
    var note = list.length ? '<p class="social-note">' + esc(t('social.reviewsNote', null, 'Patient feedback published only with written permission on file.')) + '</p>' : '';
    var googleBlock = google
      ? '<div class="social-google">' +
        (list.length ? '' : '<p class="social-google-lead">' + esc(t('social.googleReviewCta', null, 'Your experience can help someone else. Share it on Google in your own words.')) + '</p>') +
        '<a class="btn btn-primary" href="' + esc(google) + '" target="_blank" rel="noopener noreferrer">' +
        esc(t('social.googleReview', null, 'Write a review on Google')) + ' <span aria-hidden="true">↗</span></a>' +
        '<p class="social-note">' + esc(t('social.googleReviewNote', null, 'Opens Google’s own review form. The clinic never posts a review on a patient’s behalf.')) + '</p></div>'
      : '';
    mount.innerHTML = '<section class="section section-tight" id="reviews" aria-labelledby="reviews-title"><div class="wrap">' +
      '<header class="section-head" data-reveal><p class="eyebrow"><span class="eyebrow-num">07</span><span>' +
      esc(label('reviewsEyebrow', 'Reviews')) + '</span></p>' +
      '<h2 id="reviews-title">' + esc(label('reviewsTitle', 'In patients\' words')) + '</h2></header>' +
      grid + note + googleBlock + '</div></section>';
  }

  function render() {
    renderCases();
    renderReviews();
    try { document.dispatchEvent(new CustomEvent('cs:rendered')); } catch (e) {}
  }
  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () { scheduled = false; render(); }, 0);
  }

  function fetchJson(url) {
    if (!window.fetch) return Promise.resolve(null);
    return fetch(url, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function supabaseCfg() {
    var c = window.CS_SUPABASE_CONFIG || {};
    var url = String(c.url || '').trim().replace(/\/+$/, '');
    var key = String(c.anonKey || c.anon_key || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || key.length < 20) return null;
    return { url: url, anonKey: key };
  }
  function headersFor(c) {
    return { apikey: c.anonKey, Authorization: 'Bearer ' + c.anonKey, Accept: 'application/json' };
  }
  function sbGet(c, path) {
    return fetch(c.url + '/rest/v1/' + path, { cache: 'no-store', headers: headersFor(c) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  function signPhoto(c, path) {
    if (!path || !window.fetch) return Promise.resolve('');
    var encoded = String(path).split('/').map(encodeURIComponent).join('/');
    return fetch(c.url + '/storage/v1/object/sign/case-photos/' + encoded, {
      method: 'POST',
      headers: { apikey: c.anonKey, Authorization: 'Bearer ' + c.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 3600 })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var signed = d && (d.signedURL || d.signedUrl || d.signed_url);
      if (!signed) return '';
      signed = String(signed);
      if (/^https?:\/\//i.test(signed)) return signed;
      return c.url + '/storage/v1' + (signed.charAt(0) === '/' ? '' : '/') + signed;
    }).catch(function () { return ''; });
  }
  function fetchSupabaseSocial() {
    var c = supabaseCfg();
    if (!c || !window.fetch) return Promise.resolve(null);
    return Promise.all([
      sbGet(c, 'public_cases?select=id,title,procedure,patient_label,has_before,has_after,before_path,after_path,updated_at&order=updated_at.desc'),
      sbGet(c, 'public_reviews?select=id,author,rating,body,source,reviewed_on,created_at&order=reviewed_on.desc&limit=50'),
      sbGet(c, 'public_settings?select=key,value')
    ]).then(function (res) {
      var caseRows = Array.isArray(res[0]) ? res[0] : [];
      var reviewRows = Array.isArray(res[1]) ? res[1] : [];
      var settingRows = Array.isArray(res[2]) ? res[2] : [];
      var googleUrl = '';
      settingRows.forEach(function (s) { if (s && s.key === 'google_review_url') googleUrl = s.value || ''; });
      return Promise.all(caseRows.map(function (row) {
        var item = {
          id: row.id, title: row.title || '', procedure: row.procedure || '',
          patientLabel: row.patient_label || '', hasBefore: !!row.has_before, hasAfter: !!row.has_after,
          updatedAt: row.updated_at, images: {}
        };
        var jobs = [];
        if (item.hasBefore && row.before_path) jobs.push(signPhoto(c, row.before_path).then(function (u) { if (u) item.images.before = u; }));
        if (item.hasAfter && row.after_path) jobs.push(signPhoto(c, row.after_path).then(function (u) { if (u) item.images.after = u; }));
        return Promise.all(jobs).then(function () { return item; });
      })).then(function (cases) {
        return {
          cases: cases,
          reviews: reviewRows.map(function (row) {
            return {
              id: row.id, author: row.author || '', rating: row.rating, body: row.body || '',
              source: row.source || '', reviewedOn: row.reviewed_on || ''
            };
          }),
          googleReviewUrl: googleUrl
        };
      });
    }).catch(function () { return null; });
  }

  function load() {
    if (!window.fetch) { state.loaded = true; render(); return Promise.resolve(); }
    return Promise.all([fetchJson('/api/cases'), fetchJson('/api/reviews')]).then(function (res) {
      var cases = res[0] && res[0].ok && Array.isArray(res[0].cases) ? res[0].cases : null;
      var reviewData = res[1] && res[1].ok ? res[1] : null;
      if (cases || reviewData) {
        state.cases = cases || [];
        state.reviews = reviewData && Array.isArray(reviewData.reviews) ? reviewData.reviews : [];
        state.googleReviewUrl = reviewData && reviewData.googleReviewUrl ? reviewData.googleReviewUrl : '';
        state.loaded = true;
        render();
        return null;
      }
      return fetchSupabaseSocial().then(function (data) {
        state.cases = data && Array.isArray(data.cases) ? data.cases : [];
        state.reviews = data && Array.isArray(data.reviews) ? data.reviews : [];
        state.googleReviewUrl = data && data.googleReviewUrl ? data.googleReviewUrl : '';
        state.loaded = true;
        render();
      });
    });
  }

  /* content.js re-renders static sections and clears the reviews mount on language/content
     changes; re-draw the live lists afterwards. */
  document.addEventListener('cs:lang', scheduleRender);
  document.addEventListener('cs:content', scheduleRender);

  window.CS = window.CS || {};
  window.CS.socialProof = { reload: load, render: render };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
