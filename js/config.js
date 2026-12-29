/* ==========================================================================
   Click Srushti — single source of truth
   Anything inside [[ ... ]] is a marked placeholder awaiting verified content.
   Set flags and clinic fields only after the clinic confirms them.
   No secrets belong in this file.
   ========================================================================== */
window.CS_CONFIG = {
  /* Exact pinned CDN versions (three is loaded with dynamic import(), see js/gl.js) */
  versions: {
    three: '0.170.0',
    gsap: '3.13.0',
    lenis: '1.3.4'
  },

  flags: {
    treatments3d: false,   /* 3D treatment objects: only after doctor confirms each */
    prpApproved: false,    /* PRP overview wording: true after Dr. Sejal approves it */
    crm: true              /* Local clinic server (slots, requests, chat, admin). Front-end falls back gracefully if it is offline. */
  },

  clinic: {
    name: 'Srushti Clinic',
    doctor: 'Dr. Sejal More',
    credentials: 'BAMS',
    role: 'Founder, Srushti Clinic',
    domain: '',            /* [[DOMAIN]] e.g. https://clicksrushti.in */
    whatsapp: '918421441704', /* supplied by the clinic: 8421441704 (India, +91) — same number for phone + WhatsApp */
    phone: '+91 84214 41704', /* supplied by the clinic */
    email: '',             /* [[EMAIL]] */
    address: '',           /* [[ADDRESS]] */
    timings: 'OPD: 6:00 PM – 10:00 PM (evening)', /* supplied: OPD 6–10 PM; doctor sees patients until the last patient is attended */
    opd: { start: '18:00', end: '22:00', workingDays: [] }, /* offline bookings stay disabled until clinic days are configured */
    mapUrl: '',            /* [[MAP_URL]] */
    instagram: '',         /* [[INSTAGRAM_HANDLE]] */
    instagramUrl: ''       /* [[INSTAGRAM_URL]] */
  },

  assets: {
    cutout: 'public/images/dr-sejal-profile.webp',
    doctorPhoto: 'public/images/dr-sejal-profile.webp',
    floorPlan: '',         /* assets/floor-plan.png when the real plan is shared */
    /* Illustrative stock photos sourced from Unsplash (see CREDITS.md). They are clearly labelled
       as illustrative and are NOT Srushti Clinic, its staff or its patients. Replace with real
       clinic photographs once the clinic supplies them. */
    gallery: [
      { src: 'public/images/clinic-exterior.webp', alt: 'Illustrative stock photo of a modern hospital-style building with a covered entrance — not Srushti Clinic.' },
      { src: 'public/images/clinic-reception.webp', alt: 'Illustrative stock photo of a bright, plant-filled waiting lounge with white chairs — not Srushti Clinic.' },
      { src: 'public/images/clinic-consultation.webp', alt: 'Illustrative stock photo of a clinician writing notes during a consultation — not Dr. Sejal, Srushti Clinic or its patients.' }
    ]
  },

  copy: {
    about: {
      story: '[[ABOUT_STORY — 3–4 lines from Dr. Sejal, in her own words]]',
      approach: '[[CARE_APPROACH — 1–2 lines on how she cares for her patients]]'
    },

    /* Small labels rendered around illustrations (editable from Admin → Settings → Website content). */
    labels: {
      meetDoctor: 'Meet the doctor',
      illustrative: 'Illustrative stock photo',
      illustrativeVisual: 'Illustrative visual',
      illustrativeNotClinic: 'Illustrative stock photo — not Srushti Clinic',
      reviewsEyebrow: 'Reviews',
      reviewsTitle: 'In patients’ words'
    },

    journey: [
      { labelKey: 'journey.degree', value: '[[DEGREE — e.g. BAMS]]', meta: '[[COLLEGE]] · [[YEAR]]' },
      { labelKey: 'journey.training', value: '[[TRAINING — institution, focus and year]]', meta: '' },
      { labelKey: 'journey.experience', value: '[[EXPERIENCE — roles, places and years]]', meta: '' },
      { labelKey: 'journey.clinic', value: '[[CLINIC OPENING YEAR]]', meta: 'Srushti Clinic' }
    ],

    /* General process overview, not a promise of outcome. Needs Dr. Sejal's sign-off. */
    prp: [
      { key: 'prp.step1', caption: 'A clinician reviews the patient’s concerns, relevant health history and scalp. They discuss whether this procedure is appropriate, its limitations, possible risks, alternatives and expected costs before deciding on a plan.' },
      { key: 'prp.step2', caption: 'A small blood sample is collected into a tube. A centrifuge separates its components into layers. The clinician identifies and prepares the platelet-rich portion according to the equipment and protocol being used; preparation can vary between clinics.' },
      { key: 'prp.step3', caption: 'If the clinician recommends proceeding, the prepared material is applied to the scalp using the technique selected for that patient. The clinician explains aftercare and whether follow-up is appropriate. Results and treatment plans vary; PRP is not a guaranteed outcome.' }
    ],

    /* Every service stays switched off (enabled: false) until Dr. Sejal confirms it. */
    services: [
      { id: 'hair-consultation', name: 'Hair consultation', summary: '[[HAIR_CONSULTATION_SUMMARY — 1–2 lines]]', image: 'public/images/scalp-assessment.webp', imageAlt: 'Illustrative stock photo of a hair and scalp assessment using a handheld magnifying device.', enabled: false },
      { id: 'prp-consultation', name: 'PRP consultation', summary: '[[PRP_CONSULTATION_SUMMARY — 1–2 lines]]', image: 'public/images/scalp-treatment.webp', imageAlt: 'Illustrative stock photo of a clinician performing a dermatology treatment; this is not a Srushti Clinic scene.', enabled: false }
    ],

    gallery: [
      { key: 'exterior', label: 'Exterior', placeholder: '[[CLINIC_PHOTO — exterior]]' },
      { key: 'reception', label: 'Reception', placeholder: '[[CLINIC_PHOTO — reception]]' },
      { key: 'consultation', label: 'Consultation room', placeholder: '[[CLINIC_PHOTO — consultation room]]' }
    ],

    faq: [
      { q: 'How do I request an appointment?', a: 'Use the booking form to tell the clinic when you are generally available. The clinic checks its diary and contacts you with an open consultation time. Your request is not confirmed until the clinic confirms the date and time.', approved: true },
      { q: 'Is my appointment confirmed when I submit the form?', a: 'No. A request is not a confirmed appointment. Your slot is confirmed only when the clinic replies on WhatsApp. You can also message the clinic yourself using the WhatsApp button on your request pass.', approved: true },
      { q: 'What are the OPD timings?', a: 'OPD runs from 6:00 PM to 10:00 PM in the evening. The doctor sees patients until the last patient is attended. Online slots are every 30 minutes.', approved: true },
      { q: 'What happens in a PRP consultation?', a: '[[FAQ_PRP_CONSULTATION_ANSWER — awaiting Dr. Sejal\'s approval]]', approved: false },
      { q: 'Will PRP work for my hair loss?', a: '[[FAQ_PRP_RESULTS_ANSWER — awaiting Dr. Sejal\'s approval]]', approved: false }
    ],

    /* Reviews appear only with written permission. Keep empty until then. */
    reviews: []
  }
};
