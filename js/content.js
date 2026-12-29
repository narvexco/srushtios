/* Click Srushti — content renderer (placeholders stay visible until verified copy is added to config.js) */
(function () {
  'use strict';
  var cfg = window.CS_CONFIG;

  function t(key, vars) { return window.CS && window.CS.i18n ? window.CS.i18n.t(key, vars) : key; }
  function byId(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* Turns [[...]] markers into styled, honest placeholders */
  function ph(s) {
    return esc(s).replace(/\[\[([^\]]+)\]\]/g, '<span class="ph" title="Placeholder — awaiting verified content">[[$1]]</span>');
  }
  function real(v) { return typeof v === 'string' && v.trim() !== ''; }
  function label(key, fallback) {
    var l = (cfg.copy && cfg.copy.labels) || {};
    return real(l[key]) ? l[key] : fallback;
  }

  function loadScriptOnce(src) {
    var s = document.createElement('script'); s.src = src; s.async = true;
    document.head.appendChild(s);
  }

  var ICON = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h3.5l1.6 4.2-2.2 1.6a12 12 0 0 0 6.3 6.3l1.6-2.2L20 15.5V19a2 2 0 0 1-2.2 2C10.9 20.3 3.7 13.1 3 6.2A2 2 0 0 1 5 4Z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="m4.5 8 7.5 5.5L19.5 8"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13Z"/><path d="M9 4.5v13M15 6.5v13"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.6" cy="7.4" r=".9" fill="currentColor" stroke="none"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-11.9 7L4 20l1.5-4A8 8 0 1 1 20 11.5Z"/><path d="M9.2 9.4c.3 2.5 2.3 4.5 4.8 4.8l.9-1.1-1.8-.8-.7.6a5 5 0 0 1-1.8-1.8l.6-.7-.8-1.8-1.2.8Z"/></svg>',
    img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m4.5 17 5-4.5 3.5 3 3-2.5 3.5 3"/></svg>'
  };

  /* ---------- Hero portrait: static photo + caption, upgraded to a 60k/25k point cloud by hero-points.js ---------- */
  function renderPortrait() {
    var el = byId('heroPortrait');
    if (!el) return;
    var a = cfg.assets.cutout;
    /* build once so the WebGL canvas (mounted by hero-points.js) survives language switches */
    if (!el.querySelector('.portrait-profile-trigger')) {
      var alt = t('hero.portraitAlt');
      el.innerHTML =
        (real(a) ? '<img class="portrait-img" id="heroPhoto" src="' + esc(a) + '" alt="' + esc(alt) + '" width="1169" height="1280" decoding="async" fetchpriority="high">' : '') +
        '<div class="portrait-fallback" aria-hidden="true">' +
          '<span class="pf-ring pf-ring-1"></span><span class="pf-ring pf-ring-2"></span>' +
          '<span class="pf-orb"></span><span class="pf-grid"></span><span class="pf-glow"></span>' +
        '</div>' +
        '<button type="button" class="portrait-profile-trigger" data-profile-open aria-haspopup="dialog" aria-controls="doctorProfileDialog" aria-label="Meet Dr. Sejal More and view her profile">' +
          '<span class="portrait-cap glass-chip"><span class="dot" aria-hidden="true"></span>' +
            '<span class="pc-text"></span><span class="profile-cta-label">' + esc(label('meetDoctor', 'Meet the doctor')) + ' <span aria-hidden="true">↗</span></span>' +
          '</span>' +
        '</button>';
    }
    var img = byId('heroPhoto');
    if (img) img.alt = t('hero.portraitAlt');
    var txt = el.querySelector('.pc-text');
    if (txt) txt.textContent = t('hero.portraitCap');
  }

  /* ---------- PRP steps (sticky 3D stage is driven by prp3d.js) ---------- */
  var STEP_ICONS = [
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8.5A2.5 2.5 0 0 1 8.5 6h15A2.5 2.5 0 0 1 26 8.5v10a2.5 2.5 0 0 1-2.5 2.5H15l-5.5 4.5V21H8.5A2.5 2.5 0 0 1 6 18.5v-10Z"/><path d="M11 11.5h10M11 15.5h6"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 5.5s7 7.8 7 12.8a7 7 0 0 1-14 0c0-5 7-12.8 7-12.8Z"/><path d="M12.5 19a3.5 3.5 0 0 0 3.5 3.5"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="5.5"/><circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 5 27 11 16 17 5 11 16 5Z"/><path d="m5 16 11 6 11-6M5 21l11 6 11-6"/></svg>',
    '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4.5s6.5 7.4 6.5 12.2a6.5 6.5 0 0 1-13 0C9.5 11.9 16 4.5 16 4.5Z"/><path d="M8.5 26.5c2.5-1.6 5-1.6 7.5 0s5 1.6 7.5 0"/></svg>'
  ];
  function renderPrp() {
    var el = byId('prpSteps');
    if (!el) return;
    el.classList.toggle('is-single', cfg.copy.prp.length === 1);
    el.innerHTML = cfg.copy.prp.map(function (s, i) {
      var n = String(i + 1).padStart(2, '0');
      return '<li class="prp-step glass" data-step="' + (i + 1) + '"' + (i === 0 ? ' aria-current="step"' : '') + '>' +
        '<div class="prp-top"><span class="prp-num">' + n + '</span>' +
          '<button class="prp-jump" type="button" data-prp-step="' + (i + 1) + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" aria-label="' + esc(t('prp.hintTap')) + '">' + STEP_ICONS[i] + '</button></div>' +
        '<h3>' + esc(t(s.key)) + '</h3>' +
        '<p>' + esc(s.caption) + '</p>' +
      '</li>';
    }).join('');
  }

  /* ---------- Follicle labels (also drive the 3D highlight in follicle3d.js) ---------- */
  function renderFollicle() {
    var el = byId('follicleLabels');
    if (!el) return;
    var keys = ['follicle.l1', 'follicle.l2', 'follicle.l3', 'follicle.l4', 'follicle.l5'];
    el.innerHTML = keys.map(function (k, i) {
      return '<li class="fl-item" data-reveal style="--d:' + (i * 60) + 'ms">' +
        '<button class="fl-btn" type="button" data-fol="' + (i + 1) + '" aria-pressed="false">' +
        '<span class="fl-num" aria-hidden="true">' + (i + 1) + '</span><span>' + esc(t(k)) + '</span></button></li>';
    }).join('');
  }

  /* ---------- Services ---------- */
  function renderServices() {
    var el = byId('servicesGrid');
    if (!el) return;
    el.innerHTML = cfg.copy.services.map(function (s, i) {
      var on = !!s.enabled;
      var media = real(s.image) ? '<figure class="svc-media"><img src="' + esc(s.image) + '" alt="' + esc(s.imageAlt || ('Illustrative stock photo for ' + s.name)) + '" loading="lazy" decoding="async"><span class="visual-label" aria-hidden="true">' + esc(label('illustrativeVisual', 'Illustrative visual')) + '</span></figure>' : '';
      return '<article class="svc-card glass" data-reveal data-tilt style="--d:' + (i * 90) + 'ms">' +
        media +
        '<div class="svc-top"><span class="chip' + (on ? ' chip-on' : '') + '"><span class="dot" aria-hidden="true"></span>' + esc(on ? t('services.enabled') : t('services.pending')) + '</span>' +
        '<span class="svc-idx" aria-hidden="true">' + String(i + 1).padStart(2, '0') + '</span></div>' +
        '<h3>' + esc(s.name) + '</h3>' +
        '<p class="svc-copy">' + ph(s.summary) + '</p>' +
        (on ? '<button class="btn btn-ghost btn-sm" type="button" data-book data-concern="' + esc(s.id) + '" data-magnetic>' + esc(t('cta.book')) + '</button>' : '') +
        '<span class="svc-glare" aria-hidden="true"></span>' +
      '</article>';
    }).join('');
  }

  /* ---------- Clinic: illustrative 3D model stage, gallery, visit info ---------- */
  function holoPin(x, y, z, labelKey) {
    return '<span class="holo-pin" style="--x:' + x + '%;--y:' + y + '%;--z:' + z + 'px">' +
      '<span class="holo-tag">' + esc(t(labelKey)) + '</span></span>';
  }
  function renderClinic() {
    var plan = byId('floorPlan'), gallery = byId('clinicGallery'), visit = byId('clinicVisit'), holoNote = byId('holoNote'), holoFrame = byId('holoFrame');
    if (plan && !plan.querySelector('.holo-stage') && !plan.querySelector('.plan-img')) {
      if (real(cfg.assets.floorPlan)) {
        plan.innerHTML = '<img class="plan-img" src="' + esc(cfg.assets.floorPlan) + '" alt="Illustrative floor plan of Srushti Clinic" loading="lazy" decoding="async">';
        if (holoNote) holoNote.hidden = true;
      } else {
        plan.innerHTML =
          '<div class="holo-stage" id="holoStage" tabindex="0" role="img" aria-label="Illustrative 3D clinic model with a waiting area, reception, consultation rooms, a treatment room and a washroom — not Srushti Clinic\'s actual floor plan. Drag or use the arrow keys to rotate.">' +
            '<div class="holo-floor holo-floor--model">' +
              '<img class="holo-model" src="' + esc(real(cfg.assets.holoModel) ? cfg.assets.holoModel : 'public/images/clinic-3d-floorplan.webp') + '" width="1261" height="973" alt="Illustrative 3D cutaway model of a clinic interior: waiting area, reception desk, consultation rooms, a treatment room and a washroom. Not Srushti Clinic\'s actual floor plan." loading="lazy" decoding="async" draggable="false">' +
              holoPin(34, 20, 62, 'clinic.entry') +
              holoPin(45, 31, 74, 'clinic.holoReception') +
              holoPin(30, 62, 66, 'clinic.holoConsult') +
              holoPin(61, 46, 72, 'clinic.holoProcedure') +
              holoPin(83, 33, 58, 'clinic.holoWash') +
              '<span class="holo-x" aria-hidden="true"></span><span class="holo-z" aria-hidden="true"></span>' +
            '</div>' +
            '<span class="holo-sheen" aria-hidden="true"></span>' +
          '</div>' +
          '<p class="holo-drag note" aria-hidden="true">' + esc(t('clinic.dragHint')) + '</p>';
      }
    }
    if (gallery) {
      var realGallery = (cfg.assets.gallery || []).filter(function (g) { return real(g.src); });
      gallery.innerHTML = cfg.copy.gallery.map(function (g, i) {
        var src = realGallery[i] && realGallery[i].src;
        return '<figure class="gal-tile" data-gallery-kind="' + esc(g.key) + '" data-reveal data-tilt style="--d:' + (i * 80) + 'ms;--depth:' + (i === 1 ? 1 : 0) + '">' +
          '<div class="gal-media' + (src ? '' : ' gal-empty') + '">' +
            (src ? '<img src="' + esc(src) + '" alt="' + esc((realGallery[i] && realGallery[i].alt) || g.label) + '" loading="lazy" decoding="async">' :
              ICON.img + '<span class="ph">' + esc(g.placeholder) + '</span>') +
            (src ? '<span class="gal-tag">' + esc(label('illustrative', 'Illustrative stock photo')) + '</span>' : '') +
            '<span class="gal-chip">' + esc(g.label) + '</span>' +
            '<span class="gal-glare" aria-hidden="true"></span>' +
          '</div>' +
        '</figure>';
      }).join('');
    }
    if (visit) {
      var rows = [
        ['pin', t('contact.address'), cfg.clinic.address, '[[ADDRESS]]'],
        ['clock', t('contact.timings'), cfg.clinic.timings, '[[TIMINGS]]'],
        ['phone', t('contact.phone'), cfg.clinic.phone, '[[PHONE]]']
      ];
      visit.innerHTML = rows.map(function (r) {
        return '<li><span class="v-ico">' + ICON[r[0]] + '</span><span class="v-label">' + esc(r[1]) + '</span>' +
          '<span class="v-value">' + (real(r[2]) ? esc(r[2]) : '<span class="ph">' + esc(r[3]) + '</span>') + '</span></li>';
      }).join('');
    }
  }

  /* ---------- FAQ ---------- */
  function renderFaq() {
    var el = byId('faqList');
    if (!el) return;
    el.innerHTML = cfg.copy.faq.map(function (item, i) {
      var qid = 'faq-q-' + i, aid = 'faq-a-' + i;
      return '<div class="faq-item glass" data-reveal style="--d:' + (i * 60) + 'ms">' +
        '<h3 class="faq-h"><button class="faq-q" type="button" id="' + qid + '" aria-expanded="false" aria-controls="' + aid + '">' +
          '<span>' + esc(item.q) + '</span><span class="faq-sign" aria-hidden="true"></span></button></h3>' +
        '<div class="faq-a" id="' + aid + '" role="region" aria-labelledby="' + qid + '" hidden>' +
          '<div class="faq-a-in"><p>' + ph(item.a) + '</p>' +
          (item.approved ? '' : '<span class="chip chip-sm"><span class="dot" aria-hidden="true"></span>' + esc(t('services.pending')) + '</span>') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ---------- Reviews: only with written permission; otherwise omit entirely ---------- */
  function renderReviews() {
    var mount = byId('reviewsMount');
    if (!mount) return;
    var list = (cfg.copy.reviews || []).filter(function (r) { return r && r.approved === true && real(r.text) && real(r.name) && real(r.permissionRef); });
    if (!list.length) { mount.innerHTML = ''; mount.hidden = true; return; }
    mount.hidden = false;
    var items = list.map(function (r, i) {
      return '<figure class="review glass" data-reveal style="--d:' + (i * 80) + 'ms"><blockquote>“' + esc(r.text) + '”</blockquote>' +
        '<figcaption>' + esc(r.name) + (real(r.date) ? ' · ' + esc(r.date) : '') + '</figcaption></figure>';
    }).join('');
    mount.innerHTML = '<section class="section section-tight" id="reviews" aria-labelledby="reviews-title"><div class="wrap">' +
      '<header class="section-head" data-reveal><p class="eyebrow"><span class="eyebrow-num">07</span><span>' + esc(label('reviewsEyebrow', 'Reviews')) + '</span></p>' +
      '<h2 id="reviews-title">' + esc(label('reviewsTitle', 'In patients\' words')) + '</h2></header><div class="review-grid">' + items + '</div></div></section>';
  }

  /* ---------- Contact ---------- */
  function renderContact() {
    var el = byId('contactGrid');
    if (!el) return;
    var c = cfg.clinic;
    var waDigits = String(c.whatsapp || '').replace(/\D/g, '');
    var waOk = waDigits.length >= 10;
    var waDisplay = waOk ? '+' + waDigits.slice(0, waDigits.length - 10) + ' ' + waDigits.slice(-10, -5) + ' ' + waDigits.slice(-5) : '';
    var items = [
      { icon: 'pin', label: t('contact.address'), raw: c.address, phText: '[[ADDRESS]]' },
      { icon: 'clock', label: t('contact.timings'), raw: c.timings, phText: '[[TIMINGS]]' },
      { icon: 'phone', label: t('contact.phone'), raw: c.phone, phText: '[[PHONE]]', href: real(c.phone) ? 'tel:' + c.phone.replace(/[^\d+]/g, '') : '' }
    ];
    /* WhatsApp appears as soon as a number is configured (also used by the booking pass + chat) */
    if (waOk) items.push({ icon: 'wa', label: t('contact.whatsapp'), raw: waDisplay, href: 'https://wa.me/' + waDigits });
    items = items.concat([
      { icon: 'mail', label: t('contact.email'), raw: c.email, phText: '[[EMAIL]]', href: real(c.email) ? 'mailto:' + c.email : '' },
      { icon: 'map', label: t('contact.map'), raw: c.mapUrl, phText: '[[MAP_URL]]', href: real(c.mapUrl) ? c.mapUrl : '', linkText: t('contact.openMap') },
      { icon: 'ig', label: t('contact.instagram'), raw: c.instagram, phText: '[[INSTAGRAM_HANDLE]]', href: real(c.instagramUrl) ? c.instagramUrl : '' }
    ]);
    el.innerHTML = items.map(function (it, i) {
      var val;
      if (real(it.raw)) {
        if (it.href) {
          val = '<a class="c-link" href="' + esc(it.href) + '"' + (/^https?:/.test(it.href) ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' +
            esc(it.linkText || it.raw) + (it.linkText ? ' <span aria-hidden="true">↗</span>' : '') + '</a>';
          if (it.linkText) val += '<span class="c-sub">' + esc(it.raw) + '</span>';
        } else val = esc(it.raw);
      } else {
        val = '<span class="ph">' + esc(it.phText) + '</span>';
      }
      return '<article class="c-card glass" data-reveal style="--d:' + (i * 60) + 'ms">' +
        '<span class="c-ico">' + ICON[it.icon] + '</span>' +
        '<h3>' + esc(it.label) + '</h3>' +
        '<p class="c-value">' + val + '</p>' +
      '</article>';
    }).join('');
    /* Illustrative exterior stock photo fills the last-row slot (clearly labelled as not Srushti Clinic); swap for a real clinic photo when supplied. */
    var realGallery = (cfg.assets.gallery || []).filter(function (g) { return g && real(g.src); });
    var g0 = (cfg.copy.gallery || [])[0] || { key: 'exterior', label: 'Exterior', placeholder: '[[CLINIC_PHOTO — exterior]]' };
    var g0real = realGallery[0];
    if (g0) {
      el.innerHTML += '<figure class="c-photo glass" data-reveal data-tilt style="--d:' + (items.length * 60) + 'ms">' +
        '<div class="gal-media c-photo-media' + (g0real ? '' : ' gal-empty') + '" data-gallery-kind="' + esc(g0.key) + '">' +
          (g0real ? '<img src="' + esc(g0real.src) + '" alt="' + esc(real(g0real.alt) ? g0real.alt : g0.label) + '" loading="lazy" decoding="async">' :
            ICON.img + '<span class="ph">' + esc(g0.placeholder) + '</span>') +
          (g0real ? '<span class="gal-tag">' + esc(label('illustrativeNotClinic', 'Illustrative stock photo — not Srushti Clinic')) + '</span>' : '') +
          '<span class="gal-chip">' + esc(g0.label) + '</span>' +
          '<span class="gal-glare" aria-hidden="true"></span>' +
        '</div>' +
      '</figure>';
    }
  }

  /* ---------- SEO structured data (only verified values are emitted) ---------- */
  function renderLd() {
    var el = byId('ldJson');
    if (!el) return;
    var c = cfg.clinic;
    var ld = {
      '@context': 'https://schema.org',
      '@type': 'MedicalClinic',
      name: c.name,
      description: 'Hair restoration and consultation with Dr. Sejal More (BAMS).',
      founder: { '@type': 'Person', name: c.doctor, honorificPrefix: 'Dr.', hasCredential: c.credentials }
    };
    if (real(c.domain)) ld.url = c.domain;
    if (real(c.phone)) ld.telephone = c.phone;
    if (real(c.email)) ld.email = c.email;
    if (real(c.address)) ld.address = { '@type': 'PostalAddress', streetAddress: c.address };
    if (real(c.timings)) ld.openingHours = c.timings;
    if (real(c.mapUrl)) ld.hasMap = c.mapUrl;
    if (real(c.instagramUrl)) ld.sameAs = [c.instagramUrl];
    el.textContent = JSON.stringify(ld);
  }

  function renderAll() {
    renderPortrait(); renderPrp(); renderFollicle();
    renderServices(); renderClinic(); renderFaq(); renderReviews(); renderContact(); renderLd();
    var y = byId('year'); if (y) y.textContent = String(new Date().getFullYear());
  }

  document.addEventListener('cs:lang', function () { renderAll(); window.dispatchEvent(new CustomEvent('cs:rendered')); });
  window.CS = window.CS || {};
  window.CS.content = { renderAll: renderAll, ph: ph, esc: esc, real: real };
  renderAll();
})();
