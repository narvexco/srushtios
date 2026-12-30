/* Srushti Clinic — CRM Settings: consent-gated before/after photos and authentic reviews.
   Private photo files stay in the clinic's private storage (server data/private/cases, or the
   Supabase case-photos bucket) and are served to signed-in staff only, never from public folders. */
(function () {
  'use strict';
  function A() { return window.CSAdmin || {}; }
  function toast(msg, bad) { var a = A(); if (a.showToast) a.showToast(msg, bad); }
  function get() { var a = A(); return a.get ? a.get.apply(a, arguments) : Promise.reject(new Error('Unavailable')); }
  function post() { var a = A(); return a.post ? a.post.apply(a, arguments) : Promise.reject(new Error('Unavailable')); }
  function put() { var a = A(); return a.put ? a.put.apply(a, arguments) : Promise.reject(new Error('Unavailable')); }
  function patch() { var a = A(); return a.patch ? a.patch.apply(a, arguments) : Promise.reject(new Error('Unavailable')); }
  function del() { var a = A(); return a.del ? a.del.apply(a, arguments) : Promise.reject(new Error('Unavailable')); }
  function icon(name) { var a = A(); return a.icon ? a.icon(name) : ''; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  var state = { cases: [], reviews: [], googleReviewUrl: '', loaded: false, loading: false, error: '' };
  var rootId = 'libRoot';

  function fmtDay(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).length > 10 ? iso : iso + 'T00:00:00');
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function inputValue(form, name) {
    var el = form && form.querySelector('[name="' + name + '"]');
    return el ? String(el.value || '').trim() : '';
  }
  function inputChecked(form, name) {
    var el = form && form.querySelector('[name="' + name + '"]');
    return !!(el && el.checked);
  }
  function readFile(form, name) {
    var el = form && form.querySelector('[name="' + name + '"]');
    return (el && el.files && el.files[0]) ? el.files[0] : null;
  }
  function showError(msg) {
    var a = A();
    if (a.showToast) a.showToast(msg, true);
  }
  function imgUrl(id, kind, version) {
    return '/api/admin/library/cases/' + encodeURIComponent(id) + '/image/' + kind + '?v=' + encodeURIComponent(version || '1');
  }
  function stars(n) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += '<span class="lib-star' + (i <= n ? ' is-on' : '') + '" aria-hidden="true">&#9733;</span>';
    return '<span class="lib-stars" aria-label="' + esc(n + ' out of 5') + '">' + out + '</span>';
  }
  function badge(text, cls) { return '<span class="adm-status ' + cls + '">' + esc(text) + '</span>'; }

  function liveNote() {
    return '<div class="wa-banner"><strong>Private by default</strong><span>Case photos stay in private storage outside the public website. Only published records with written consent for website use, an explicit confirmation and at least one photo appear on the public site.</span></div>';
  }

  function caseThumb(c, kind) {
    if (kind === 'before' && !c.hasBefore) return '';
    if (kind === 'after' && !c.hasAfter) return '';
    var src = (c.imageUrls && c.imageUrls[kind]) ? c.imageUrls[kind] : imgUrl(c.id, kind, c.updatedAt);
    return '<figure class="lib-thumb"><img src="' + esc(src) + '" alt="' + esc(kind === 'before' ? 'Before photo' : 'After photo') + ' — ' + esc(c.title) + '" loading="lazy"><figcaption>' + (kind === 'before' ? 'Before' : 'After') + '</figcaption></figure>';
  }
  function caseItemHtml(c) {
    var published = c.publiclyVisible;
    var status = published ? badge('Published on website', 'st-confirmed')
      : (c.visibility === 'published' ? badge('Not public — confirmation needed', 'st-cancelled') : badge('Private', 'st-new'));
    var thumbs = caseThumb(c, 'before') + caseThumb(c, 'after');
    return '<article class="lib-item" data-case-id="' + esc(c.id) + '">' +
      '<div class="lib-item-top"><div><strong>' + esc(c.title) + '</strong>' +
      '<small>' + esc(c.procedure || 'Procedure not specified') + ' &middot; Public label: ' + esc(c.patientLabel || 'Anonymous') + '</small></div>' + status + '</div>' +
      (thumbs ? '<div class="lib-thumbs">' + thumbs + '</div>' : '<div class="adm-empty">No before/after photo uploaded yet.</div>') +
      '<p class="adm-note">Consent reference: ' + esc(c.consentRef) + ' &middot; Signed on ' + esc(fmtDay(c.consentDate)) + ' &middot; Scope: ' + (c.consentScope === 'public' ? 'website publication allowed' : 'private record only') + ' &middot; Identifiable: ' + (c.identifiable ? 'yes' : 'no') + '</p>' +
      (c.notes ? '<p class="adm-note">Internal notes: ' + esc(c.notes) + '</p>' : '') +
      '<div class="adm-actions">' +
        (published
          ? '<button type="button" class="btn btn-sm btn-ghost" data-lib-case-private="' + esc(c.id) + '">Make private</button>'
          : '<button type="button" class="btn btn-sm btn-primary" data-lib-case-publish="' + esc(c.id) + '">Publish on website</button>') +
        '<button type="button" class="btn btn-sm btn-quiet" data-lib-case-delete="' + esc(c.id) + '">Delete record</button>' +
      '</div>' +
    '</article>';
  }

  function casesPanel() {
    var list = state.loading && !state.loaded ? '<div class="adm-empty">Loading photo records...</div>'
      : state.cases.length ? state.cases.map(caseItemHtml).join('') : '<div class="adm-empty">No before/after photo records yet.</div>';
    return '<section class="adm-panel lib-panel" id="libCasesPanel">' +
      '<div class="adm-panel-head"><div><p class="adm-eyebrow">Patient photos</p><h2>Before &amp; after cases</h2>' +
      '<p class="adm-note">Add photos only when written patient consent is on file. Nothing is published until you explicitly publish it, and identifiable photos need a second confirmation.</p></div></div>' +
      liveNote() +
      '<form id="libCaseForm" class="adm-settings-form" novalidate><fieldset>' +
        '<div class="adm-field-row">' +
          '<label>Case title<input name="title" maxlength="120" required placeholder="e.g. Crown density after 4 months"></label>' +
          '<label>Procedure or area<input name="procedure" maxlength="120" placeholder="e.g. PRP session plan"></label>' +
          '<label>Patient label shown publicly<input name="patientLabel" maxlength="60" placeholder="e.g. Anonymous or initials"></label>' +
        '</div>' +
        '<label class="adm-full-field">Internal clinic notes (never shown publicly)<textarea name="notes" rows="2" maxlength="600"></textarea></label>' +
        '<div class="adm-field-row">' +
          '<label>Written consent reference<input name="consentRef" maxlength="160" required placeholder="Signed form or message reference"></label>' +
          '<label>Consent date<input name="consentDate" type="date" required></label>' +
          '<label>Consent scope<select name="consentScope"><option value="record">Private clinic record only</option><option value="public">Website publication allowed</option></select></label>' +
        '</div>' +
        '<div class="adm-field-row">' +
          '<label>Visibility on website<select name="visibility"><option value="private">Private (default)</option><option value="published">Publish after upload</option></select></label>' +
          '<label class="adm-check"><input type="checkbox" name="identifiable" checked><span>Photos show an identifiable patient</span></label>' +
          '<label class="adm-check"><input type="checkbox" name="confirmIdentifiable"><span>Confirm uploaded photo consent covers public website use</span></label>' +
        '</div>' +
        '<div class="adm-field-row">' +
          '<label>Before photo (optional if after is supplied)<input type="file" name="beforeFile" accept="image/png,image/jpeg,image/webp"></label>' +
          '<label>After photo (optional if before is supplied)<input type="file" name="afterFile" accept="image/png,image/jpeg,image/webp"></label>' +
        '</div>' +
        '<label class="adm-check lib-consent-check"><input type="checkbox" name="consentDocumented" required><span>I have documented written patient consent for these photos</span></label>' +
        '<p class="adm-note">PNG, JPG or WebP, up to 8 MB each. Files are validated and saved to private clinic storage, never in public web folders.</p>' +
        '<div class="adm-actions"><button class="btn btn-primary" type="submit">Save case record</button></div>' +
      '</fieldset></form>' +
      '<div class="lib-list" data-lib-cases>' + list + '</div>' +
    '</section>';
  }

  function reviewItemHtml(r) {
    var status = r.visibility === 'published' ? badge('Published', 'st-confirmed')
      : (r.visibility === 'hidden' ? badge('Hidden', 'st-cancelled') : badge('Pending', 'st-new'));
    return '<article class="lib-item" data-review-id="' + esc(r.id) + '">' +
      '<div class="lib-item-top"><div><strong>' + esc(r.author) + '</strong> ' + stars(r.rating) +
      '<small>' + esc(r.source || 'Patient feedback') + (r.reviewedOn ? ' &middot; ' + esc(fmtDay(r.reviewedOn)) : '') + '</small></div>' + status + '</div>' +
      '<p class="lib-review-body">' + esc(r.body) + '</p>' +
      '<p class="adm-note">Permission on file: ' + (r.permissionOnFile ? 'yes' : 'no') + ' &middot; Reference: ' + esc(r.permissionRef || '—') + '</p>' +
      '<div class="adm-actions">' +
        (r.visibility !== 'published' ? '<button type="button" class="btn btn-sm btn-primary" data-lib-review-set="published" data-id="' + esc(r.id) + '">Publish</button>' : '') +
        (r.visibility !== 'hidden' ? '<button type="button" class="btn btn-sm btn-ghost" data-lib-review-set="hidden" data-id="' + esc(r.id) + '">Hide</button>' : '') +
        (r.visibility !== 'pending' ? '<button type="button" class="btn btn-sm btn-ghost" data-lib-review-set="pending" data-id="' + esc(r.id) + '">Move to pending</button>' : '') +
        '<button type="button" class="btn btn-sm btn-quiet" data-lib-review-delete="' + esc(r.id) + '">Delete</button>' +
      '</div>' +
    '</article>';
  }

  function reviewsPanel() {
    var list = state.loading && !state.loaded ? '<div class="adm-empty">Loading reviews...</div>'
      : state.reviews.length ? state.reviews.map(reviewItemHtml).join('') : '<div class="adm-empty">No authentic patient reviews added yet. Reviews stay hidden until permission is recorded and you publish them.</div>';
    return '<section class="adm-panel lib-panel" id="libReviewsPanel">' +
      '<div class="adm-panel-head"><div><p class="adm-eyebrow">Patient feedback</p><h2>Reviews &amp; Google review link</h2>' +
      '<p class="adm-note">Add only real patient-submitted feedback with written permission on file. Never invent reviews or post on a patient\'s behalf. The Google button opens Google\'s own review form for the patient.</p></div></div>' +
      '<form id="libGoogleForm" class="adm-settings-form"><fieldset>' +
        '<label class="adm-full-field">Official Google review link (optional)<input name="url" type="url" maxlength="500" value="' + esc(state.googleReviewUrl || '') + '" placeholder="https://g.page/r/.../review or https://search.google.com/local/writereview?placeid=..."></label>' +
        '<p class="adm-note">Shown as a button on the website so patients can write their own review on Google. Leave empty to hide the button.</p>' +
        '<div class="adm-actions"><button class="btn btn-ghost btn-sm" type="submit">Save Google review link</button></div>' +
      '</fieldset></form>' +
      '<form id="libReviewForm" class="adm-settings-form" novalidate><fieldset>' +
        '<div class="adm-field-row">' +
          '<label>Patient name or initials (as agreed)<input name="author" maxlength="80" required></label>' +
          '<label>Rating<select name="rating"><option value="5">5 — excellent</option><option value="4">4 — good</option><option value="3">3</option><option value="2">2</option><option value="1">1</option></select></label>' +
          '<label>Source<select name="source"><option value="Patient feedback">Patient feedback</option><option value="Google review">Google review</option><option value="Video testimonial">Video testimonial</option><option value="Other">Other</option></select></label>' +
        '</div>' +
        '<div class="adm-field-row">' +
          '<label>Review date<input name="reviewedOn" type="date"></label>' +
          '<label>Permission reference on file<input name="permissionRef" maxlength="160" required placeholder="Signed consent or message reference"></label>' +
          '<label>Visibility<select name="visibility"><option value="pending">Pending review</option><option value="published">Publish on website</option><option value="hidden">Hidden</option></select></label>' +
        '</div>' +
        '<label class="adm-full-field">Patient\'s review text<textarea name="body" rows="3" maxlength="1200" required placeholder="Paste the patient\'s own words exactly as shared with permission"></textarea></label>' +
        '<label class="adm-check lib-consent-check"><input type="checkbox" name="permissionOnFile" required><span>Written patient permission for this review is on file</span></label>' +
        '<div class="adm-actions"><button class="btn btn-primary" type="submit">Save review</button></div>' +
      '</fieldset></form>' +
      '<div class="lib-list" data-lib-reviews>' + list + '</div>' +
    '</section>';
  }

  function errorPanel() {
    return '<section class="adm-panel lib-panel"><div class="adm-empty is-error">Could not load photo and review records. ' + esc(state.error || '') + '</div>' +
      '<div class="adm-actions"><button type="button" class="btn btn-ghost btn-sm" data-lib-reload>Retry</button></div></section>';
  }

  function render(root) {
    if (!root) return;
    root.innerHTML = state.error ? errorPanel() : casesPanel() + reviewsPanel();
  }
  function refreshLists(root) {
    if (!root) return;
    var c = root.querySelector('[data-lib-cases]');
    if (c) c.innerHTML = state.cases.length ? state.cases.map(caseItemHtml).join('') : '<div class="adm-empty">No before/after photo records yet.</div>';
    var r = root.querySelector('[data-lib-reviews]');
    if (r) r.innerHTML = state.reviews.length ? state.reviews.map(reviewItemHtml).join('') : '<div class="adm-empty">No authentic patient reviews added yet. Reviews stay hidden until permission is recorded and you publish them.</div>';
    var g = root.querySelector('#libGoogleForm [name="url"]');
    if (g) g.value = state.googleReviewUrl || '';
  }
  function load(root) {
    root = root || document.getElementById(rootId);
    if (!root) return Promise.resolve();
    state.loading = true; state.error = '';
    if (!state.loaded) render(root);
    return get('/api/admin/library').then(function (d) {
      state.cases = (d && d.cases) || [];
      state.reviews = (d && d.reviews) || [];
      state.googleReviewUrl = (d && d.googleReviewUrl) || '';
      state.loaded = true; state.loading = false; state.error = '';
      if (state.cases.length || state.reviews.length || root.querySelector('[data-lib-cases]')) refreshLists(root);
      else render(root);
      if (root.querySelector('.lib-panel')) {
        var g = root.querySelector('#libGoogleForm [name="url"]');
        if (g) g.value = state.googleReviewUrl || '';
      }
    }).catch(function (e) {
      state.loading = false; state.error = (e && e.message) || 'Request failed';
      render(root);
    });
  }

  function uploadCaseImage(id, kind, file) {
    if (!file) return Promise.resolve(null);
    if (file.size > 8 * 1024 * 1024) return Promise.reject(new Error('Each photo must be 8 MB or smaller.'));
    if (['image/png', 'image/jpeg', 'image/webp'].indexOf(file.type) < 0) return Promise.reject(new Error('Choose PNG, JPG or WebP photos only.'));
    var a = A();
    if (typeof a.upload !== 'function') return Promise.reject(new Error('Photo upload is not available right now.'));
    return a.upload('/api/admin/library/cases/' + encodeURIComponent(id) + '/image/' + kind, file);
  }

  function submitCaseForm(form, root) {
    var title = inputValue(form, 'title');
    var consentRef = inputValue(form, 'consentRef');
    var consentDate = inputValue(form, 'consentDate');
    var consentScope = inputValue(form, 'consentScope') || 'record';
    var visibility = inputValue(form, 'visibility') || 'private';
    var identifiable = inputChecked(form, 'identifiable');
    var confirmIdentifiable = inputChecked(form, 'confirmIdentifiable');
    var beforeFile = readFile(form, 'beforeFile');
    var afterFile = readFile(form, 'afterFile');
    if (!inputChecked(form, 'consentDocumented')) { showError('Confirm written patient consent is documented before adding photos.'); return; }
    if (!title || !consentRef || !consentDate) { showError('Add a case title, consent reference and consent date.'); return; }
    if (!beforeFile && !afterFile) { showError('Choose at least one before or after photo.'); return; }
    if (visibility === 'published' && consentScope !== 'public') { showError('Select "Website publication allowed" as the consent scope before publishing.'); return; }
    if (visibility === 'published' && identifiable && !confirmIdentifiable) { showError('Confirm the written consent covers public website use of identifiable photos, or keep the case private.'); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    var createdId = null;
    post('/api/admin/library/cases', {
      title: title, procedure: inputValue(form, 'procedure'), patientLabel: inputValue(form, 'patientLabel'),
      notes: inputValue(form, 'notes'), consentDocumented: true, consentRef: consentRef, consentDate: consentDate,
      consentScope: consentScope, identifiable: identifiable, visibility: 'private'
    }).then(function (d) {
      createdId = d.case && d.case.id;
      if (!createdId) throw new Error('Case could not be created.');
      return uploadCaseImage(createdId, 'before', beforeFile).then(function () {
        return uploadCaseImage(createdId, 'after', afterFile);
      });
    }).then(function () {
      if (visibility !== 'published') return { published: false };
      return patch('/api/admin/library/cases/' + encodeURIComponent(createdId), {
        visibility: 'published', confirmIdentifiable: !!(identifiable && confirmIdentifiable)
      }).then(function () { return { published: true }; }).catch(function (e) {
        return { published: false, warning: e.message };
      });
    }).then(function (out) {
      form.reset();
      if (out && out.published) toast('Case saved and published with documented consent.');
      else if (out && out.warning) showError('Saved privately. ' + out.warning);
      else toast('Private case saved.');
      return load(root);
    }).catch(function (e) {
      if (createdId) {
        return del('/api/admin/library/cases/' + encodeURIComponent(createdId)).catch(function () {}).then(function () {
          showError('Could not save the photos: ' + (e.message || 'upload failed') + ' Nothing was kept.');
          return load(root);
        });
      }
      showError(e.message || 'Could not save the case.');
    }).then(function () {
      var b = document.querySelector('#libCaseForm button[type="submit"]');
      if (b) { b.disabled = false; b.textContent = 'Save case record'; }
    });
  }

  function submitReviewForm(form, root) {
    if (!inputChecked(form, 'permissionOnFile')) { showError('Confirm the patient\'s written permission is on file.'); return; }
    var payload = {
      author: inputValue(form, 'author'), rating: Number(inputValue(form, 'rating')) || 5,
      body: inputValue(form, 'body'), source: inputValue(form, 'source') || 'Patient feedback',
      reviewedOn: inputValue(form, 'reviewedOn'), permissionOnFile: true,
      permissionRef: inputValue(form, 'permissionRef'), visibility: inputValue(form, 'visibility') || 'pending'
    };
    if (!payload.author || !payload.body || !payload.permissionRef) { showError('Add the patient label, review text and permission reference.'); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    post('/api/admin/library/reviews', payload).then(function () {
      form.reset(); toast('Review saved.'); return load(root);
    }).catch(function (e) { showError(e.message || 'Could not save the review.'); }).then(function () {
      var b = document.querySelector('#libReviewForm button[type="submit"]');
      if (b) { b.disabled = false; b.textContent = 'Save review'; }
    });
  }

  function onClick(event) {
    var root = document.getElementById(rootId);
    var t = event.target.closest ? event.target.closest('button') : null;
    if (!t || !root || !root.contains(t)) return;
    if (t.hasAttribute('data-lib-reload')) { load(root); return; }
    var pid = t.getAttribute('data-lib-case-publish');
    if (pid) {
      var c = state.cases.filter(function (x) { return String(x.id) === String(pid); })[0];
      if (!c) return;
      if (c.identifiable && !window.confirm('These photos show an identifiable patient. Confirm the written consent on file covers public website use.')) return;
      t.disabled = true;
      patch('/api/admin/library/cases/' + encodeURIComponent(pid), { visibility: 'published', confirmIdentifiable: !!(c.identifiable) })
        .then(function () { toast('Case published on the website.'); return load(root); })
        .catch(function (e) { showError(e.message || 'Could not publish this case.'); if (t) t.disabled = false; });
      return;
    }
    var pidPrivate = t.getAttribute('data-lib-case-private');
    if (pidPrivate) {
      t.disabled = true;
      patch('/api/admin/library/cases/' + encodeURIComponent(pidPrivate), { visibility: 'private' })
        .then(function () { toast('Case is now private.'); return load(root); })
        .catch(function (e) { showError(e.message || 'Could not update visibility.'); if (t) t.disabled = false; });
      return;
    }
    var pidDel = t.getAttribute('data-lib-case-delete');
    if (pidDel) {
      if (!window.confirm('Delete this case record and its private photos? This cannot be undone.')) return;
      t.disabled = true;
      del('/api/admin/library/cases/' + encodeURIComponent(pidDel))
        .then(function () { toast('Case record deleted.'); return load(root); })
        .catch(function (e) { showError(e.message || 'Could not delete the case.'); if (t) t.disabled = false; });
      return;
    }
    var ridSet = t.getAttribute('data-lib-review-set');
    if (ridSet) {
      var rid = t.getAttribute('data-id');
      t.disabled = true;
      patch('/api/admin/library/reviews/' + encodeURIComponent(rid), { visibility: ridSet })
        .then(function () { toast(ridSet === 'published' ? 'Review published.' : 'Review visibility updated.'); return load(root); })
        .catch(function (e) { showError(e.message || 'Could not update the review.'); if (t) t.disabled = false; });
      return;
    }
    var ridDel = t.getAttribute('data-lib-review-delete');
    if (ridDel) {
      if (!window.confirm('Delete this review? This cannot be undone.')) return;
      t.disabled = true;
      del('/api/admin/library/reviews/' + encodeURIComponent(ridDel))
        .then(function () { toast('Review deleted.'); return load(root); })
        .catch(function (e) { showError(e.message || 'Could not delete the review.'); if (t) t.disabled = false; });
    }
  }

  function onSubmit(event) {
    var form = event.target;
    if (!form || !form.id) return;
    var root = document.getElementById(rootId);
    if (form.id === 'libCaseForm') { event.preventDefault(); submitCaseForm(form, root); }
    else if (form.id === 'libGoogleForm') {
      event.preventDefault();
      var url = inputValue(form, 'url');
      put('/api/admin/library/google-review', { url: url }).then(function (d) {
        state.googleReviewUrl = (d && d.googleReviewUrl) || '';
        toast(state.googleReviewUrl ? 'Google review link saved.' : 'Google review link cleared.');
        refreshLists(root);
      }).catch(function (e) { showError(e.message || 'Could not save the Google review link.'); });
    }
    else if (form.id === 'libReviewForm') { event.preventDefault(); submitReviewForm(form, root); }
  }

  function mount(target, data) {
    if (!target) return;
    var root = document.getElementById(rootId);
    if (!root || !target.contains(root)) {
      root = document.createElement('div');
      root.id = rootId;
      root.className = 'lib-root';
      target.appendChild(root);
    }
    if (!root._libBound) {
      root._libBound = true;
      root.addEventListener('click', onClick);
      root.addEventListener('submit', onSubmit);
    }
    load(root);
  }

  window.CSAdminLibrary = { mount: mount, reload: load };
})();
