# Click Srushti — website

Dr. Sejal More (BAMS, Founder, Click Srushti Clinic) · hair restoration and consultation.

**Current status:** the clinic website, real-data CRM (Supabase email + OTP on the static site, or local Node/SQLite), AI-assisted inbox drafts, consent-gated reviews/case photos, WhatsApp outbox, 3D stethoscope loader, scroll journey, and interactive PRP and follicle illustrations are implemented. Patients can submit general availability; staff choose an open slot from the diary and confirm it. The clinic’s working days must be saved in Settings before staff slot selection is active. Live Supabase, Meta WhatsApp Cloud delivery and email OTP delivery still need clinic/provider configuration (see [CRM setup](docs/CRM-SETUP.md) and [WhatsApp automation setup](docs/whatsapp-automation-setup.md)). Clinic details that are not confirmed remain visible as `[[PLACEHOLDER]]`.

**Confirmed contact details:** phone and WhatsApp `+91 84214 41704`; OPD hours 6:00 PM–10:00 PM. Email, address, map, social links and other clinic details remain placeholders.

---

## Run the website and clinic desk locally

Start the full local server with Node 22.5 or newer:

```powershell
cd C:\Users\HP\Desktop\click-srushti
node server.js
```

Open the website at `http://127.0.0.1:8124/` and the private clinic desk at `http://127.0.0.1:8124/admin`. The server has no npm dependencies. On a fresh database it prints a one-time generated admin password in the terminal; save it, then change it in **Admin → Settings → Password**. Optional environment variables are listed in `.env.example` (run with `node --env-file=.env server.js`). `preview.js` remains available for static website previews only. The static-hosted CRM uses Supabase email + OTP instead — see [docs/CRM-SETUP.md](docs/CRM-SETUP.md).

If port `8124` is already in use, run `node server.js 8125` and use `http://127.0.0.1:8125/` and `/admin` instead.

Pages:

| URL | What it is |
| --- | --- |
| `/` | Home (all sections) |
| `/privacy.html` | Draft privacy policy (awaiting legal review) |
| `/admin` | Staff sign-in, appointment CRM and WhatsApp outbox |
| `/robots.txt`, `/sitemap.xml` | SEO files, `[[DOMAIN]]` still to be filled |

Fonts (Instrument Serif + Geist) load from Google Fonts; offline the site falls back to Georgia / system sans and still works.

---

## Website and local CRM

| Area | State |
| --- | --- |
| Design system (`css/tokens.css`) | Sky blue `#a9d6f5`, soft beige `#eadfce`, ivory `#fbf8f3`, champagne gold `#c8a97e`, deep navy `#17324d`; Instrument Serif headings, Geist body; frosted-glass cards, pearly iridescence, soft bloom, aurora, grain |
| Day / evening theme | Toggle in the header and dock, saved in `localStorage` (`cs-theme`), follows the system preference on first visit |
| Sections | Loader shell → Hero (doctor portrait opens the complete profile) → PRP (three-part photo walkthrough) → Hair follicle (labelled illustration) → Services → Clinic (floor plan, visit info, gallery) → FAQ → Booking (calendar preview + live request dialog) → Contact → Footer |
| Reviews & case photos | **Hidden** until real, published records exist with documented patient permission (managed from CRM → Library; the public site loads `/api/reviews` + `/api/cases` or the Supabase public views; the Google review link only points to the clinic's official Google listing) |
| Booking dialog | 4 steps (concern → patient availability → name + phone → consent). Flexible requests are stored without reserving a slot. Staff review the request in Admin, choose an open slot from the clinic diary, then confirm it. Server-offline flow prepares a WhatsApp request |
| Chat assistant | Automatically answers approved FAQ topics, booking/timings/location, and the doctor profile saved in Admin. It identifies as the clinic assistant and routes medical questions to the clinic. On WhatsApp Cloud API, incoming text can receive an automatic assistant reply; appointment requests use a flexible availability flow with contact consent. Chat transcripts are saved in the local CRM |
| WhatsApp appointment alerts | WhatsApp booking requests are stored as pending CRM appointments. A doctor alert is queued and can be sent through WhatsApp Cloud API after configuring the doctor recipient and Meta-approved `doctor_new_booking` template. The doctor confirms requests in Admin. See [WhatsApp automation setup](docs/whatsapp-automation-setup.md) |
| Clinic desk (`/admin`) | Real data only (no sample records). Supabase mode: email + OTP login, RLS-restricted CRM data, on-device AI message analysis + reply draft with human confirmation, mobile chat opens the selected patient with Back and lazy scrolling. Local mode: username/password. Both: overview and diary, appointment confirmation/rescheduling/status (Expected → Waiting → In consult → Seen), patient records, doctor profile, website content CMS, consent-gated photo/review library, WhatsApp connection panel (honest inactive/read-only state until configured), schedule/holiday/slot settings, password change in Settings, CSV export and audit log |
| Smart features | Floating glass dock (desktop), magnetic cursor + magnetic buttons + tilt cards (fine pointer only), ripple on press, EN / हिंदी / मराठी switch, muted optional Web Audio sounds (off by default), sticky mobile booking button, mobile menu |
| Loader | Milestone-driven counter (`0–100%`, ~5 s, no Skip control, hard-cap timer) with a pre-rendered 3D stethoscope on supported devices; ring fallback when WebGL/CDN is unavailable or reduced motion is on |
| Accessibility | Real HTML text, keyboard-operable dialog with focus loop and Esc, skip link, `aria-*` states, reduced-motion mode, visible focus rings. axe-core: 0 violations (see checklist) |
| Performance | Effect levels `high` / `medium` / `light` via `data-fx` (pointer + cores + memory heuristics), respects `prefers-reduced-motion`, caps phone render scale and particle count, scroll-cinema images load per stage (hidden stages stay deferred until needed), offscreen image animations pause, lazy below-the-fold images reveal on scroll; no asset downloads until files are configured, loader keeps the page un-painted until it fades |
| WebGL fallback | 3D layers are optional. CSS/SVG and text remain available when WebGL, reduced-motion preference, or CDN availability disables 3D; low-tier touch devices keep the interactive 3D scenes at a smaller render scale |
| SEO | Title/description/OG tags, canonical-ready markup, JSON-LD `MedicalClinic` built only from verified fields, `robots.txt`, `sitemap.xml` |

Operational setup still needed: the clinic’s weekly schedule, approved WhatsApp Cloud API credentials/templates, doctor approval for treatment-specific copy or 3D objects, privacy/legal review, a verified domain, and production hosting/backups. The local CRM stores data in `data/clinic.db`. Deploying the CRM/admin API on Vercel also needs a managed persistent database and object storage for editable uploads; the local SQLite file and write-to-assets flow cannot be the durable production store there.

---

## How to update content (no build step)

Everything editable lives in **`js/config.js`** — one object, `window.CS_CONFIG`.

| Field | Meaning | Shown as until filled |
| --- | --- | --- |
| `clinic.whatsapp` | Digits with country code, e.g. `9198XXXXXXXX` | Pass panel offers **Copy message** + a notice instead of the WhatsApp link |
| `clinic.phone`, `clinic.whatsapp`, `clinic.timings` | Confirmed phone and OPD details | — |
| `clinic.email`, `address`, `mapUrl`, `instagram`, `instagramUrl` | Contact details awaiting confirmation | `[[EMAIL]]`, `[[ADDRESS]]`, … and no fake links |
| `clinic.domain` | Live domain (used for canonical/OG URLs after deployment) | — |
| `copy.about.story` / `approach` | Dr. Sejal's own words | `[[ABOUT_STORY]]`, `[[CARE_APPROACH]]` |
| `copy.journey[]` | Degree, college, year, training, experience, clinic opening year | `[[DEGREE]]` … |
| `copy.prp[]` | Step captions (generic process overview; needs Dr. Sejal's sign-off) | Shown with an "Awaiting approval" chip while `flags.prpApproved` is `false` |
| `copy.services[]` | `enabled: false` keeps every treatment switched off; `summary` text | Cards show "Awaiting confirmation" |
| `copy.faq[]` | `approved: true` items render + can be used by the chat assistant | Unapproved answers show `[[…]]` |
| `copy.gallery[]` / `assets.*` | Clinic-owned floor plan and gallery photos under `public/images/` | Styled, labelled placeholder frames |
| `copy.reviews[]` | Only with written permission | Section stays hidden |

**Flags** (`flags.*`): `treatments3d` and `prpApproved` stay `false` pending approval; `crm` is `true` for the local server-backed booking and clinic desk.

**Remembered preferences** (all optional, stored only in the visitor's browser):
`cs-theme` (`day`/`evening`), `cs-lang` (`en`/`hi`/`mr`), `cs-sound` (`on`/`off`), `cs-intro` (`1` once the intro played in this tab).

Anything inside `[[ … ]]` is deliberate: see **`content/placeholders.md`** for the full list of what is needed from the clinic.

`js/i18n.js` holds the UI strings for English, Hindi and Marathi. Clinical / placeholder copy from `config.js` stays English until the clinic approves translations.

---

## Scripts & load order

Plain scripts (no ES modules) at the end of `<body>`, all under the `window.CS` namespace — so the site opens from `file://` too.

| File | Role |
| --- | --- |
| `js/config.js` | `window.CS_CONFIG` — the single source of truth |
| `js/i18n.js` | EN/HI/MR UI dictionary + `CS.i18n.{t,setLang,apply,getLang}` |
| `js/theme.js` | day/evening theme, `meta[name=theme-color]`, `aria-pressed` |
| `js/content.js` | renders every data-driven section, escapes text, wraps `[[…]]` in `.ph`, builds JSON-LD |
| `js/fx.js` | effect level, reveals, parallax, dock scroll-spy, magnetic cursor, tilt, ripples, sounds, FAQ accordions, mobile menu |
| `js/lazy-media.js` | Defers hidden scroll-cinema images until their stage is near, preloads active/adjacent stages, pauses offscreen animations and reveals lazy below-the-fold images on scroll |
| `js/loader-shell.js` | Loader counter/ring, hard-cap timer and progress events (stethoscope art is `public/images/stethoscope-3d.webp`) |
| `js/cms.js` | Applies website-content overrides from `/api/site-content`, or from Supabase `site_content` when configured in `js/supabase-config.js` |
| `js/site-content-registry.js` | Generated list of editable website fields (built by `scripts/build-content-registry.js`) |
| `js/journey3d.js`, `js/prp3d.js`, `js/follicle3d.js` | Optional scroll journey and interactive illustrations |
| `js/booking.js` | availability request dialog, validation, WhatsApp draft, pass panel (`CS.booking`) |
| `js/chat.js` | Srushti Assistant widget (`CS.chat`) |
| `js/admin.js`, `js/admin-supabase.js` | staff sign-in (Supabase email + OTP or local password), CRM screens, appointments, inbox, settings; the Supabase adapter maps `/api/admin/*` calls to RLS-protected Supabase REST/Storage |
| `js/admin-wa.js` | Settings → WhatsApp connection: credentials, webhook token, template sync and auto-confirm (read-only/disabled on static hosting) |
| `js/admin-content.js` | Settings → Website content: grouped text/translation/image editor |
| `js/admin-library.js` | Consent-gated case photos (private storage) and authentic reviews (pending moderation, permission reference) |
| `js/crm-ai.js` | On-device message analysis + reply drafting (no external API key, never sends automatically) |
| `js/social-proof.js` | Public consented case/review section + official Google review link (hidden until real published records exist) |
| `js/supabase-config.js` | Public Supabase project URL + anon key (safe to publish; never the service_role key) |
| `js/supabase-intake.js` | Public booking/chat intake through restricted Supabase RPCs on static hosting (`docs/CRM-SETUP.md`) |
| `js/main.js` | applies saved language/theme, draws the illustrative calendar, WebGL capability hook |

CSS: `tokens.css` (variables) → `base.css` (reset, type, utilities, buttons, reveals) → `components.css` (aurora, loader, header, dock, dialog, chat, cards) → `sections.css` (per-section layout); `admin.css` styles the clinic desk.

---

## Folder map

```
click-srushti/
├─ index.html               home page
├─ privacy.html             draft privacy policy
├─ preview.js               local static preview server (dev only)
├─ favicon.svg / favicon.ico
├─ robots.txt / sitemap.xml
├─ css/  js/
├─ public/images/           local WebP visuals (see CREDITS.md)
├─ CREDITS.md               image sources, licence notes, and provenance
├─ content/placeholders.md  everything the clinic still needs to supply
├─ docs/CRM-SETUP.md        Supabase email+OTP CRM, RLS, storage, static-host limits
├─ docs/phase-1-checklist.md  what was tested in Phase 1 and the results
├─ docs/voice-receptionist-setup.md  safe AI phone-receptionist brief and activation requirements
├─ docs/whatsapp-automation-setup.md  Meta Cloud API, templates and webhook setup
├─ supabase/migrations/     SQL migrations for the real-data CRM
├─ .env.example             local server environment template
└─ preview/                 screenshots from the verification runs (safe to delete)
```

---

## Historical Phase 1 website verification (summary)

Tested in headless Chrome at 1440×900, 375×812 (mobile, DPR 2) and a width sweep from 320 px to 1920 px.

- 0 JavaScript exceptions, 0 console errors, 0 failed network requests on `index.html` and `privacy.html`
- No horizontal overflow at any tested width (320, 360, 390, 414, 600, 768, 900, 1024, 1100, 1180, 1279, 1280, 1440, 1920)
- Booking dialog: validation on every step, pass panel never claims a confirmed slot, copy button, "make another request", Esc returns focus, Tab loop stays inside the dialog, WhatsApp link format checked (`wa.me/<digits>?text=…`)
- Chat: quick chips, approved-FAQ matching, medical question routed to the clinic, unknown text → contact fallback
- Language: EN / HI / MR switch, all `data-i18n` keys resolve, choice survives reload; Marathi/Hindi layout checked at 375 px
- Theme: day ↔ evening, persists across reload, `theme-color` follows; loader is skipped on repeat visits in the same tab
- Reduced motion: `data-motion="reduced"`, `data-fx="light"`, no cursor, reveals shown immediately, loader shortened
- `no-webgl` emulation: page and all content render identically
- `file://` load works (no server required)
- axe-core 4.10.2 (WCAG 2.0/2.1/2.2 A + AA + best-practice): **0 violations** on desktop top, full page, booking pass panel, chat open, HI, MR, mobile 375 top/full/chat, privacy day + evening

Full record: `docs/phase-1-checklist.md`. Screenshots: `preview/`.

---

## Current limitations

- The 3D loader, scroll journey, and illustrations use pinned CDN modules; the page has a static fallback when those modules cannot load.
- Typography quality depends on Google Fonts being reachable; system fallbacks are in place.
- The clinic’s weekly working days still need to be confirmed and saved in Admin → Settings; patients can submit availability requests now, while staff slot selection stays off until the schedule is configured.
- WhatsApp uses the local outbox unless Meta Cloud API credentials and approved templates are configured. In Cloud API mode, approved transactional templates can be sent by the server. On the static Vercel host the WhatsApp connection panel is read-only and visibly inactive; the Inbox still saves confirmed replies and opens `wa.me` for staff to press send.
- Confirmed appointments are checked for 24-hour and 2-hour reminders. Without approved WhatsApp Cloud templates, reminders are added to the staff outbox for review and sending.
- WhatsApp replies need Meta Cloud API credentials (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, and `WHATSAPP_VERIFY_TOKEN`) plus a public HTTPS webhook at `/api/whatsapp/webhook` subscribed to the `messages` field. A phone number by itself is not sufficient to connect Cloud API. Reply `STOP` to pause the assistant and `START` to resume it.
- The Google Business Profile API can list reviews and manage owner replies; it does not create customer reviews. Admin can set the clinic's Google profile URL so visitors can open Google directly.
- Patient case images and testimonial quotes are not automatically published as website marketing. Review the NCISM professional conduct rules before displaying case outcomes or patient material publicly.
- The live Vercel site is static-only. `js/supabase-config.js` holds the clinic's public Supabase project URL + anon key, so after deploy the site reads published content/reviews/case photos from Supabase public views and `/admin.html` uses email + OTP against Supabase. Apply the migrations in `supabase/migrations/` (including `20261229000001_public_intake.sql` for public requests/chat) and confirm invited staff Auth users + matching `public.staff` rows before relying on live data; if the config is blank the desk shows an honest setup screen. WhatsApp Cloud sending, cron reminders, webhook and n8n still need a hosted Node backend (local/self-hosted mode). See `docs/CRM-SETUP.md`.
- The AI inbox drafts run on-device with no external model or API key; every reply requires staff review and confirmation before sending.
- Services and PRP wording stay visibly "pending approval" until the doctor signs off.

## Phase status

1. **Phase 1 — website complete.**
2. **Phase 2 — implemented.** The stethoscope loader and optional WebGL fallback are wired into the page.
3. **Phase 3 — implemented.** The scroll-driven 3D journey and PRP/follicle illustrations are wired in. Treatment-specific content remains gated on doctor approval.
4. **Phase 4 — local CRM complete.** SQLite, session-based staff login, flexible availability requests, staff slot selection, appointment desk, audit log, and local WhatsApp outbox are available.
5. **Phase 5 — integration code ready; provider setup pending.** Configure Meta credentials and submit/approve the transactional templates before live Cloud sends.
6. **Phase 6 — local hardening is in place; production setup pending.** Confirm working days and legal copy, then provide the clinic domain and hosting/backup configuration before publishing.
7. **AI phone receptionist — setup brief ready; not connected.** A live inbound agent needs a voice provider, a public n8n webhook, a persistent hosted clinic API, and a compatible route for the clinic's phone number. See `docs/voice-receptionist-setup.md`.
