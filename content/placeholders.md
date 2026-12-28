# Click Srushti — placeholder & content request list

Everything on the site that is waiting for verified information from the clinic.
Nothing here has been invented: until an item is supplied, the site shows a visible `[[PLACEHOLDER]]`
or a labelled placeholder frame, and the related section stays switched off.

**Golden rules**
- No medical claims, results, awards, credentials, testimonials or clinic details are shown unless the clinic supplies and approves them.
- Reviews appear only with **written permission** (currently the section is hidden).
- Treatments and PRP wording stay flagged "pending approval" until Dr. Sejal signs off.

Where a field is filled in `js/config.js`, the key is given in `code font`.

---

## 1. Clinic & contact details → `js/config.js → clinic`

| Placeholder | Field | Notes |
| --- | --- | --- |
| `[[WHATSAPP_NUMBER]]` | `clinic.whatsapp` | **✅ Received (2026-12-27): 8421441704 → stored as `918421441704`.** Live in the booking pass ("Send on WhatsApp"), the Contact card and the chat hand-off. Change it in `js/config.js` if the number ever changes. |
| `[[PHONE]]` | `clinic.phone` | Clinic phone for the contact card (`tel:` link is created only when filled) |
| `[[EMAIL]]` | `clinic.email` | Contact email |
| `[[ADDRESS]]` | `clinic.address` | Full clinic address (Contact card, Clinic visit info, chat "location" reply) |
| `[[TIMINGS]]` | `clinic.timings` | Opening hours (Contact card, Clinic visit info, chat "timings" reply) |
| `[[MAP_URL]]` | `clinic.mapUrl` | Google Maps link (embed or place link) |
| `[[INSTAGRAM_HANDLE]]` | `clinic.instagram` | e.g. `@clicksrushti` |
| `[[INSTAGRAM_URL]]` | `clinic.instagramUrl` | Full profile URL |
| `[[DOMAIN]]` | `clinic.domain`, `robots.txt`, `sitemap.xml` | Live domain after deployment (canonical / OG URLs / sitemap) |

## 2. Doctor & story → `js/config.js → copy.about`, `copy.journey`

| Placeholder | Field | Notes |
| --- | --- | --- |
| `[[ABOUT_STORY — 3–4 lines from Dr. Sejal, in her own words]]` | `copy.about.story` | Written by Dr. Sejal, first person |
| `[[CARE_APPROACH — 1–2 lines on how she cares for her patients]]` | `copy.about.approach` | Her approach to care |
| `[[DEGREE — e.g. BAMS]]` | `copy.journey[0].value` | Exact degree wording as it should appear |
| `[[COLLEGE]]` | `copy.journey[0].meta` | College / university name |
| `[[YEAR]]` | `copy.journey[0].meta` | Year of degree |
| `[[TRAINING — institution, focus and year]]` | `copy.journey[1].value` | Internship / training details |
| `[[EXPERIENCE — roles, places and years]]` | `copy.journey[2].value` | Practice experience |
| `[[CLINIC OPENING YEAR]]` | `copy.journey[3].value` | Year Click Srushti Clinic opened |

## 3. PRP — review & sign-off → `js/config.js → copy.prp`, `flags.prpApproved`

The five steps (Consultation → Blood sample → Centrifuge → Plasma separation → Application) are shown as a **general process overview** with the note "Results vary from person to person…". The captions were drafted generically — Dr. Sejal needs to read, edit and approve them, or supply her own wording.

- [ ] Approve or rewrite the 5 step captions in `copy.prp[]`
- [ ] Confirm the "Results vary from person to person" note wording
- [ ] Set `flags.prpApproved: true` once approved (removes the "Awaiting approval" chip)

## 4. Services / treatments → `js/config.js → copy.services`, `flags.treatments3d`

Each service is `enabled: false` and shows "Awaiting confirmation". Nothing is advertised until confirmed.

| Placeholder | Field |
| --- | --- |
| `[[HAIR_CONSULTATION_SUMMARY — 1–2 lines]]` | `copy.services[0].summary` |
| `[[PRP_CONSULTATION_SUMMARY — 1–2 lines]]` | `copy.services[1].summary` |

To switch a service on: write the approved summary, set `enabled: true` on that item (and `flags.treatments3d: true` only when its 3D object is approved in Phase 3).

## 5. FAQ → `js/config.js → copy.faq`

Two process-only questions are already approved and visible (and are the only FAQ answers the chat assistant may quote):
- "How do I request an appointment?"
- "Is my appointment confirmed when I submit the form?"

Awaiting Dr. Sejal's written answers:
| Placeholder | Field |
| --- | --- |
| `[[FAQ_PRP_CONSULTATION_ANSWER — awaiting Dr. Sejal's approval]]` | `copy.faq[2].a` (then set `approved: true`) |
| `[[FAQ_PRP_RESULTS_ANSWER — awaiting Dr. Sejal's approval]]` | `copy.faq[3].a` (then set `approved: true`) |

The chat assistant only quotes answers whose `approved` flag is `true`, so an answer that is still pending is never repeated by the bot.

## 6. Photos & media → `public/images/`, `CREDITS.md`, and `js/config.js → assets`, `copy.gallery`

| Placeholder on site | File to supply | Config field |
| --- | --- | --- |
| Doctor portrait | `public/images/dr-sejal-profile.webp` — the clinic-supplied portrait; replace only with an authentic approved photo | `assets.cutout` and `assets.doctorPhoto` |
| Clinic floor plan | `public/images/floor-plan.webp` (real plan only) | `assets.floorPlan` |
| `[[CLINIC_PHOTO — exterior]]` | `public/images/clinic-exterior.webp` | `assets.gallery` + `copy.gallery` |
| `[[CLINIC_PHOTO — reception]]` | `public/images/clinic-reception.webp` | `assets.gallery` + `copy.gallery` |
| `[[CLINIC_PHOTO — consultation room]]` | `public/images/clinic-consultation-room.webp` | `assets.gallery` + `copy.gallery` |
| `[[CLINIC_PHOTOS]]` (note under the gallery heading, in `index.html`) | remove or replace this static note once real photos are in | — |

No stock photos of Dr. Sejal, staff or the clinic are used. Generic stock visuals are visibly labelled and credited in `CREDITS.md`; they must not be described as this clinic's staff or patients. See `assets/README.md` for photo handling.

## 7. Reviews → `js/config.js → copy.reviews`

- Section is **hidden by default** (`#reviewsMount` is `hidden`, `copy.reviews: []`).
- Only published with **written permission** from each patient (screenshots or exact approved wording, with name/initials as they agreed).
- Do not enable until permissions are on file.

## 8. Privacy policy → `privacy.html`

Draft legal text (awaiting legal review). Placeholders:

| Placeholder | Meaning |
| --- | --- |
| `[[CLINIC_LEGAL_NAME]]` | Registered / legal entity name of the clinic |
| `[[ADDRESS]]` | Clinic address |
| `[[PRIVACY_EMAIL]]` | Email for privacy requests |
| `[[PHONE]]` | Clinic phone |
| `[[RETENTION_PERIOD]]` | How long appointment request records are kept |
| `[[RESPONSE_PERIOD]]` | Time within which privacy requests are answered |
| `[[EFFECTIVE_DATE]]` | Date the policy takes effect |

(`[[LIKE_THIS]]` in the introduction is an example explaining the brackets — keep it or reword it.)

## 9. Translations (optional, later)

The interface chrome is translated into Hindi and Marathi. Once Dr. Sejal approves clinical copy in English, the same content can be translated (keeping clinical meaning identical). Until then, doctor-provided text stays in English in all languages.

---

## Quick checklist — what to send back

1. ~~WhatsApp number~~ ✅ received (8421441704) · phone, email, address, timings, map link, Instagram
2. Dr. Sejal's story and care approach (her own words)
3. Degree, college, year; training; experience; clinic opening year
4. PRP: approval or edits to the 5 captions + results-vary note
5. Services list to confirm (names, short descriptions) — and which to keep off
6. Written answers to the two PRP FAQ questions
7. Photos: cutout portrait, About photo, floor plan, 3 gallery photos (with permission)
8. Reviews — only if written permission is available
9. Privacy: legal entity name, privacy email, retention period, response period, effective date
10. Domain name (for sitemap / canonical / OG URLs)
