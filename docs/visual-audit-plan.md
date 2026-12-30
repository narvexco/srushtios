# Visual audit and placement plan

Scanned all HTML pages in the project: `index.html`, `admin.html`, `privacy.html`, and `admin-hosting-unavailable.html`. The public server routes `/` to the homepage and exposes the other three pages directly. This is a static HTML/CSS/JavaScript site, so the existing Three.js scenes can be reused without adding React.

## Page inventory

### `index.html` — clinic website

| Area | Current state | Planned visual |
| --- | --- | --- |
| Hero / doctor profile | Already uses the doctor portrait supplied in this project. | Keep it identified as Dr. Sejal’s supplied portrait, convert to local WebP, add explicit alt text, and add a layered photo frame with subtle pointer tilt. |
| PRP process | Three-step story uses four process photos; the image alt values are empty and their external provenance is unclear. | Replace with Pexels images whose photo pages mark them free, download to local WebP, add truthful descriptive alt text and layered-card depth. Label them as illustrative and not this clinic’s protocol. |
| Hair follicle | Already has a custom schematic and Three.js canvas fallback. | Keep the schematic and existing 3D geometry; add restrained motion/drag affordance without replacing the static fallback. |
| Hair science spotlight | Has a decorative hair-root image with unclear provenance. | Replace it with a verified free-licence hair-care image saved locally as WebP, with descriptive alt text and credit. |
| Treatment cards | Two text-only cards: Hair consultation and PRP consultation. | Add one locally stored, licensed, relevant image to each card, with image alt text and a small perspective tilt. Keep the current service text and booking controls unchanged. |
| Clinic floor plan | Already uses a clearly labelled illustrative 3D plan. | Keep the schematic; do not present it as the real clinic layout. |
| Clinic gallery | Three explicitly labelled placeholders for exterior, reception, and consultation room. | Keep these as clinic-owned photo placeholders; style them as calm framed panels and keep the upload-ready labels. Do not use stock as clinic imagery. |
| Booking | Booking form and diary preview are intentionally functional, with no photo slot. | Leave the form and booking layout intact; retain breathing room. |
| Contact | Contact details are data-driven; the clinic gallery placeholders above are the available real-photo slots. | Keep the contact information and add no fake clinic photo. |
| Reviews | Hidden until written permission is recorded. | Leave hidden; do not add patient imagery or invented reviews. |

### `admin.html` — clinic CRM

The login, dashboard, requests, patients, WhatsApp outbox, chats, settings, and audit views are data-entry or record views. Empty areas are loading/empty data states, not missing editorial images. Keep them clear and functional; keep the supplied doctor avatar and convert it to WebP.

### `privacy.html` — legal information

Text-only legal layout with draft markers. No visual slot is missing; keep it text-focused and preserve all policy text.

### `admin-hosting-unavailable.html` — public preview status

Single status card with contact actions. Its whitespace supports readability and the current status needs to remain prominent; no photo is needed.

## Implementation guardrails

- Put optimized local WebP assets under `/public/images` and reference those local files.
- Use no Google Images and no external image hotlinks. Include a `CREDITS.md` entry for each sourced or supplied asset, with its source page and licence/provenance.
- Do not use stock photos as Dr. Sejal, the clinic, clinic staff, or patients. Do not add before/after imagery.
- Reuse the project’s existing Three.js geometry and static fallbacks. Use lightweight card tilt/parallax and GSAP scroll reveals where they improve image presentation.
- Keep mobile effects light, preserve reduced-motion behavior, lazy-load below-the-fold images, and leave all visible copy and booking interactions unchanged.

## Implemented additions (final pass)

- **Cinema scenes** (`#story`, `#evening`, `#visit`, `#meet`) are built on Three.js/GSAP/Lenis CDN loads with static, no-pin fallbacks for reduced motion and small screens. All film and mosaic images now point at local WebP files in `public/images/` (converted from the supplied project assets) instead of the raw `.png`/`.jpg` originals.
- **Breathing space** between the consecutive full-bleed dark scenes is a quiet `.cinema-breath` divider (gradient matching neighbouring scenes, a centred gold hairline and a soft sky glow). The light kinetic ribbon already separates `#visit` from the PRP section.
- **Interactive 3D objects** (all built from simple Three.js geometry, no external models, each with a static SVG fallback): hair follicle (`js/follicle3d.js`), stethoscope loader (`js/three-loader.js`), PRP scene (`js/prp3d.js` + `js/prp-scroll.js`) and the serum dropper beside the hair-growth-cycle panel (`js/dropper3d.js`). All drag/keyboard rotatable where interactive, lazy-initialised when scrolled into view, and skipped when WebGL is unavailable or motion is reduced.
- **Contact grid** spare slot and **clinic gallery** are now filled with illustrative Unsplash stock photos (`clinic-exterior`, `clinic-reception`, `clinic-consultation`), converted to local WebP, shown as CSS-3D tilted/floating cards with glare and labelled "Illustrative stock photo" / "not Srushti Clinic". They remain replaceable by real clinic photos via `js/config.js → assets.gallery` (`copy.gallery` labels unchanged). The floor-plan hologram is untouched.
- **Six-step mosaic** (`#visit`) images were replaced per step so each of the six steps shows three relevant photos: concern (mirror, hairbrush, hair macro), time (planner, alarm clock, desk planner/clock), clinic diary (phone/laptop, desk computer, desk phone), meet the doctor (Dr. Sejal's supplied portrait + two stock consultation images), options (scan on tablet + tablet close-up + existing PRP consultation render) and confirm (three messaging/phone photos). The note "Photos are illustrative · General information only" stays visible.
- **Hair & scalp (`#follicle`)** gained a real-photo reference card (`scalp-hair-real.webp`, Unsplash macro of hands parting dark hair to show scalp and roots) beneath the 3D schematic labels, tilted gently in 3D and captioned as an illustrative stock photo — not a Srushti Clinic patient or a medical diagnosis.
- **Image provenance**: every file in `public/images/` is listed in `CREDITS.md` with its source page and licence (Pexels / Unsplash) or supply note (project/owner-supplied assets). All Unsplash-sourced files are new in this pass; no hotlinks are used.
- **Lazy scroll media** (`js/lazy-media.js`): the scroll-driven film, six-step mosaic and PRP stage keep hidden images deferred until their stage is active or adjacent, preload the next stage as the section approaches the viewport, pause offscreen image animations, and add a light scroll reveal to lazy below-the-fold images. No-JS and reduced-motion visitors keep normal lazy loading with no extra reveal animation, and CMS image overrides still update deferred images.

## Content CMS and WhatsApp CRM (final pass)

- **3D assets:** the clinic floor plan is a pre-rendered transparent WebP (`public/images/clinic-3d-floorplan.webp`) shown in the CSS-3D `.holo-floor` stage and labelled as illustrative, not the real clinic layout. The hair follicle uses the CC0 `public/models/hair-follicle-model.glb` with the `public/images/follicle-3d.webp` / SVG fallback. The loader uses `public/images/stethoscope-3d.webp` in CSS 3D (the old `js/three-loader.js` was removed) with a hard-cap timer so slow networks never hang.
- **Website content editor:** `Admin → Settings → Website content` edits every annotated text, translation (English/Hindi/Marathi), image, alt text, SEO/social field, evening-clock stage and hair-cycle tab. The field registry is generated by `scripts/build-content-registry.js` (`js/site-content-registry.js`); overrides persist in the `site_content` table through `GET/PUT /api/admin/site-content` and are applied on the public site by `js/cms.js`. Uploads are magic-byte checked (PNG/JPG/WebP, max 8 MB) and stored in `assets/content/` on the Node server, or in the Supabase `site-assets` bucket on static hosting through `js/admin-supabase.js`.
- **WhatsApp automation:** `Admin → Settings → WhatsApp connection` manages the Meta Cloud API credentials, verify token, templates and auto-confirm/reminders switches (environment variables still win). With approved templates and auto-confirm on, new website slot bookings are saved as `confirmed` and receive `appointment_confirmed`; the doctor still gets `doctor_new_booking`. Without credentials everything stays in outbox (`wa.me`) mode. See `docs/whatsapp-automation-setup.md`.
- **Real-data CRM:** no sample or preview records exist in the CRM. On static hosting (`/api/*` absent) it connects to Supabase with staff email + OTP and RLS; without a configured Supabase project it shows an honest setup screen. The Node server keeps local SQLite for self-hosted use. See `docs/CRM-SETUP.md`.
