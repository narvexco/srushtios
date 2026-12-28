/* Click Srushti — public doctor profile, editable from Admin → Settings. */
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  var dialog = doc.getElementById('doctorProfileDialog');
  if (!dialog) return;
  var lastFocus = null;

  function show(id, value) {
    var node = doc.getElementById(id);
    if (node) node.textContent = value || '';
  }
  function fact(wrapper, field, value) {
    var row = doc.getElementById(wrapper);
    var node = doc.getElementById(field);
    if (node) node.textContent = value || '';
    if (row) row.hidden = !value;
  }
  function apply(profile) {
    var p = profile || {};
    var name = p.name || 'Dr. Sejal More';
    var image = p.photo || 'public/images/dr-sejal-profile.webp';
    show('doctorProfileName', name);
    show('doctorProfileDegreeLine', [p.degree, p.specialization].filter(Boolean).join(' · '));
    show('doctorProfileBio', p.bio);
    fact('doctorProfileDegreeFact', 'doctorProfileDegree', p.degree);
    fact('doctorProfileSpecialtyFact', 'doctorProfileSpecialization', p.specialization);
    fact('doctorProfileExperienceFact', 'doctorProfileExperience', p.experience);
    fact('doctorProfileQualificationsBlock', 'doctorProfileQualifications', p.qualifications);
    fact('doctorProfileFocusBlock', 'doctorProfileFocusAreas', p.focusAreas);
    fact('doctorProfileStoryBlock', 'doctorProfileBio', p.bio);
    fact('doctorProfileApproachBlock', 'doctorProfileApproach', p.approach);
    var empty = doc.getElementById('doctorProfileEmptyNote');
    if (empty) empty.hidden = !!(p.bio || p.approach || p.qualifications || p.focusAreas || p.experience || p.specialization);
    var bio = doc.getElementById('doctorProfileBio');
    if (bio) bio.textContent = p.bio || '';
    var photoUrl = /^https?:\/\//i.test(image) ? image : '/' + String(image).replace(/^\/+/, '');
    var img = doc.getElementById('doctorProfilePhoto');
    if (img) { img.src = photoUrl; img.alt = name + ', portrait supplied by the clinic owner'; }
    var title = doc.getElementById('hero-title');
    if (title) title.textContent = name;
    var heroSub = doc.querySelector('.hero-sub');
    var cfg = window.CS_CONFIG || {};
    if (heroSub && p.degree) heroSub.textContent = p.degree + (cfg.clinic && cfg.clinic.role ? ' · ' + cfg.clinic.role : '');
    var googleLink = doc.getElementById('googleBusinessLink');
    if (googleLink) {
      var googleUrl = String(p.googleProfileUrl || '');
      var safe = /^https:\/\/(?:g\.page|maps\.app\.goo\.gl|www\.google\.com|maps\.google\.com)\//i.test(googleUrl);
      googleLink.hidden = !safe;
      if (safe) googleLink.href = googleUrl;
    }
  }

  function open(opener) {
    lastFocus = opener || doc.activeElement;
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    root.classList.add('dialog-open');
    window.setTimeout(function () {
      var close = doc.getElementById('doctorProfileClose');
      if (close && dialog.open) close.focus();
    }, 20);
  }
  function close() {
    if (dialog.open) {
      if (dialog.close) dialog.close();
      else { dialog.removeAttribute('open'); onClose(); }
    }
  }
  function onClose() {
    if (!doc.querySelector('dialog[open]')) root.classList.remove('dialog-open');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (_) {} }
  }

  doc.addEventListener('click', function (event) {
    var opener = event.target.closest && event.target.closest('[data-profile-open]');
    if (opener) { event.preventDefault(); open(opener); return; }
    if (event.target === dialog) { close(); return; }
    if (event.target.closest && event.target.closest('#doctorProfileClose')) { close(); return; }
    if (event.target.closest && event.target.closest('#doctorProfileBook')) {
      close();
      window.setTimeout(function () {
        var book = doc.querySelector('[data-book]');
        if (book) book.click();
      }, 80);
    }
  });
  dialog.addEventListener('close', onClose);
  doc.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && dialog.open) close();
  });

  window.fetch('/api/profile', { credentials: 'same-origin', cache: 'no-store' }).then(function (response) {
    if (!response.ok) throw new Error('Profile unavailable');
    return response.json();
  }).then(function (data) { if (data && data.profile) apply(data.profile); }).catch(function () {
    var cfg = window.CS_CONFIG || {};
    apply({ name: cfg.clinic && cfg.clinic.doctor, degree: cfg.clinic && cfg.clinic.credentials, photo: cfg.assets && cfg.assets.doctorPhoto });
  });
})();
