# Phase 1 — verification checklist & results

**Scope:** Phase 1 only — structure, design system, content placeholders, Phase 1 smart features.
**Date:** 2026-12-27
**Tested with:** headless Chrome 159.0.8154.113 driven through the DevTools protocol (Node v26.15.1), local preview server `http://127.0.0.1:8124/`. Node is needed only for the optional preview server; the site itself has no runtime dependencies.

**Historical scope:** this checklist records the static Phase 1 website before the local CRM was integrated. It does not verify the current server-backed booking, data storage, admin desk or WhatsApp outbox. See the root README and privacy draft for the current behavior.

Legend: ✅ pass · ⚠️ pass with a note · ➖ not applicable in Phase 1

---

## 1. Load & console

| Check | Result |
| --- | --- |
| `index.html` loads, 0 uncaught exceptions, 0 console errors, 0 failed requests (fresh profile, desktop 1440×900) | ✅ (after favicon fix, see §9) |
| Same on mobile 375×812 DPR 2 with touch emulation | ✅ |
| `privacy.html` loads cleanly on desktop and mobile | ✅ |
| `file://` double-click launch (no server): intro, content, styles, calendar, JSON-LD all present, 0 errors | ✅ |
| Every file served with 200 (CSS, JS, favicon, robots, sitemap) | ✅ |
| No request for any image/font/video that does not exist | ✅ (0 image files by design) |

## 2. Loader shell

| Check | Result |
| --- | --- |
| First visit shows the counter, labels and Skip; completes and fades into the page | ✅ |
| Timing on hardware-accelerated headless Chrome: desktop ≈ 2.17 s, mobile ≈ 2.20 s (hard cap 2.2 s + 0.18 s hand-off + 0.62 s fade) | ✅ |
| Reduced-motion: shortened (≈ 1.1 s to clear, no long fade) | ✅ |
| Repeat visit in the same tab (reload): loader skipped, `html.intro-seen.intro-done`, loader `hidden` | ✅ (after fix) |
| Skip button ends the intro immediately (measured ≈ 0.75 s to fully hidden, i.e. the 0.62 s fade) | ✅ |
| Page behind the loader is not painted/animated while loading (`html.is-loading` hides content, pauses aurora blobs) | ✅ |
| Labels come from the language dictionary (EN/HI/MR) | ✅ |
| ⚠️ Software-rendered headless (SwiftShader) takes ~3.5 s to first paint; the hard cap still ends the intro as soon as the first frame fires. Real GPUs paint in ~0.4 s (measured with GPU-backed headless). | ⚠️ environment note |

## 3. Layout & responsiveness

| Check | Result |
| --- | --- |
| 1440×900 desktop: all sections render, document width = viewport (no horizontal scroll) | ✅ |
| 375×812 mobile: all sections render, document width = 375 (no horizontal scroll), dock hidden, sticky booking bar visible, menu button visible | ✅ |
| Width sweep 320, 360, 390, 414, 600, 768, 900, 1024, 1100, 1180, 1279, 1280, 1440, 1920 px — overflow offenders: none at any width | ✅ |
| Header bar fits at 320 px and at the 1100 px navigation breakpoint (bar scroll overflow = 0 everywhere) | ✅ |
| Mobile menu opens, `aria-expanded` toggles, focus moves to it, closes on link tap / outside tap / Esc, no overflow while open | ✅ |
| Mobile sticky booking bar and chat FAB do not overlap each other or the chat panel | ✅ |
| Sections present: hero, portrait-opened doctor profile, PRP (three scroll stages), hair follicle (labelled SVG), services, clinic (plan + visit + gallery), FAQ, booking (calendar), contact, footer, privacy link | ✅ |
| Reviews section hidden by default (`#reviewsMount[hidden]`) | ✅ |

## 4. Booking request dialog

| Check | Result |
| --- | --- |
| Opens from header CTA, hero CTA, PRP CTA, dock button, sticky mobile button, booking section button, chat | ✅ |
| Step 1 blocks empty concern → "Please choose a topic." | ✅ |
| Step 2 blocks missing time window and past dates; `min` = today | ✅ |
| Step 3 blocks short name and invalid phone (`12345`); accepts `98765 43210` | ✅ |
| Step 4 blocks missing consent | ✅ |
| Summary shows name, +91 phone, concern, date, time window | ✅ |
| Pass panel title: "Request ready — not yet confirmed" · status "AWAITING CLINIC REPLY" · note "This is a request only. Your slot is not confirmed until the clinic replies on WhatsApp." | ✅ |
| Pass panel never uses the word "confirmed" except in the "not confirmed" wording | ✅ |
| WhatsApp number configured (`clinic.whatsapp = '918421441704'`, live since the number was supplied): pass panel shows **Send on WhatsApp ↗** + **Copy message**, link is `https://wa.me/918421441704?text=<URL-encoded message>`, notice not shown | ✅ |
| Number is also shown as a WhatsApp contact card (`+91 84214 41704`, translated label in HI/MR) and offered by the chat hand-off | ✅ |
| WhatsApp number earlier empty (Phase 1 default before the number arrived): no link, "Copy message" + visible notice about the missing number | ✅ (tested before the number was added; the empty-number path is still in the code) |
| Copy button copies the draft and label flips to "Copied" | ✅ |
| "Make another request" resets form and returns to step 1 | ✅ |
| Esc closes the dialog and returns focus to the opener | ✅ |
| Tab / Shift+Tab cycle stays inside the dialog (step 1 and pass panel) | ✅ (after fix, see §9) |
| Mobile 375 px: dialog fits the viewport (10..365 of 375), scrolls internally, pass panel buttons wrap full width, no page overflow | ✅ |
| Language switch while the dialog is open re-renders it (Marathi legend/title/step checked) | ✅ |
| Honeypot field present (`company`), hidden from users | ✅ |
| Nothing is sent or stored anywhere in Phase 1 (no network call on submit) | ✅ |

## 5. Chat assistant

| Check | Result |
| --- | --- |
| Opens from the FAB, focus moves to the input, quick chips rendered, `aria-expanded` correct | ✅ |
| Greeting/unknown text → "I can only answer a few approved questions…" + contact button | ✅ |
| "what are the clinic timings?" → "Clinic timings: [[TIMINGS]]" | ✅ |
| Medical question ("will PRP cure my hair fall completely?") → routed to the clinic/contact, no advice given | ✅ |
| Romanised Hindi "booking कैसे करें" → booking help + "Open booking form" | ✅ |
| Location chip → "Clinic address: [[ADDRESS]]" | ✅ |
| "Talk to the clinic" chip → contact options + "Go to contact section" | ✅ |
| "Open booking form" opens the booking dialog and closes the chat | ✅ |
| Close button hides the panel, focus returns to the FAB | ✅ |
| Only `approved: true` FAQ answers can ever be quoted | ✅ (both unapproved answers lack the flag) |
| Mobile: panel sits above the sticky CTA without overlapping it | ✅ |

## 6. Language (EN / हिंदी / मराठी)

| Check | Result |
| --- | --- |
| Switch EN → HI → MR updates all `[data-i18n]`, `data-i18n-aria`, `data-i18n-ph` nodes; 0 missing/unchanged keys in HI and MR | ✅ |
| Clinical / placeholder copy from `config.js` stays English in all languages (by design) | ✅ |
| Choice saved in `localStorage` (`cs-lang`) and restored after reload | ✅ |
| `html[lang]` updated; language buttons `aria-pressed` correct | ✅ |
| Hero, About, Services chip, theme button label, booking dialog, calendar month/days in HI and MR | ✅ |
| No horizontal overflow in HI/MR desktop or Marathi mobile 375 px | ✅ |
| Back to EN restores original strings | ✅ |
| Placeholder pages/nav labels in MR at 375 px (header fits, menu button present) | ✅ |

## 7. Theme, motion, effects

| Check | Result |
| --- | --- |
| Theme toggle switches `data-theme` day ↔ evening; saved (`cs-theme`); restored after reload; `meta[theme-color]` updates (`#f7f2e9` / `#0b1f31`); `aria-pressed` + label update | ✅ |
| First visit follows system `prefers-color-scheme` when nothing is stored | ✅ |
| Evening theme legible across hero, PRP, clinic, FAQ, booking pass, privacy | ✅ (screenshots 53, 60–64, 69) |
| Effect levels: desktop → `high`, touch/mobile → `medium` or `light`, reduced-motion → `light` | ✅ |
| Magnetic cursor + magnetic buttons + tilt: desktop fine-pointer only; never on touch; absent under reduced motion | ✅ |
| Dock scroll-spy highlights the right item for about, journey, prp, services, clinic, faq, booking, contact | ✅ |
| Sounds muted by default; dock toggle flips `aria-pressed`, label and `localStorage` (`cs-sound`) | ✅ |
| Scroll reveals: all 55 reveal targets end up visible after scrolling | ✅ (after fix, see §9) |
| Reduced motion emulation: `data-motion="reduced"`, `data-fx="light"`, no cursor node, all reveals visible immediately (`opacity: 1`), 0 running animations | ✅ |
| FAQ accordions: click toggles `aria-expanded` and panel `hidden`, height animates | ✅ |
| Calendar: current month rendered, Monday-first, today marked, localized in HI/MR | ✅ |
| `no-webgl` emulation: hook present, hero/portrait/all content identical | ✅ |
| JSON-LD: valid `MedicalClinic` object, only verified fields, empty placeholder fields omitted | ✅ |

## 8. Accessibility (axe-core 4.10.2)

Rules: WCAG 2.0 A/AA + 2.1 AA + 2.2 AA + best-practice.

| Page / state | Violations |
| --- | --- |
| Home desktop top (day) | 0 ✅ |
| Home desktop full page, everything revealed | 0 ✅ |
| Booking dialog step 1 / step 2 / pass panel | 0 ✅ |
| Chat open | 0 ✅ |
| Home desktop in Hindi / Marathi | 0 ✅ |
| Home mobile 375 top / full page / chat open | 0 ✅ |
| Privacy desktop day / evening | 0 ✅ |

Also checked manually: skip link first in tab order; dialog labelled by title + description; icon-only buttons carry `aria-label`; FAQ buttons are real `<button aria-expanded aria-controls>`; form fields wrapped in labels; decorative SVGs `aria-hidden`; loader `role="status"`.

## 9. Issues found during testing and fixed

| # | Issue | Fix |
| --- | --- | --- |
| 1 | `favicon.ico` 404 on first load in a fresh browser profile (inline data-URI icon was not enough) | Added real `favicon.ico` (32×32) and `favicon.svg`; both pages link them |
| 2 | Invalid markup: a stray second `</main>`; `<aside>` landmark nested inside `<main>` (axe `landmark-complementary-is-top-level`) | Removed the duplicate tag; calendar card is now `<div role="group">` |
| 3 | Tab from the last control in the booking dialog fell out to `<body>` before re-entering | Explicit Tab/Shift+Tab focus loop on the dialog |
| 4 | Loader could wait for a slow `window.load`/fonts beyond the 2.2 s cap | Hard cap at `MAX_MS`; frame-rate independent (floor-based) counter; clean "seen" path also sets `hidden` |
| 5 | Google Fonts stylesheet was render-blocking (~0.5 s here, longer on slow networks) | Non-blocking load (preload + `media="print" onload`) with `<noscript>` fallback and `display=swap` |
| 6 | Very fast programmatic scrolls could skip an `IntersectionObserver` reveal (fast-jump fallback) | `observeReveals()` also runs on each scroll frame |
| 7 | Loader caption touched the tick ring on ≤ 480 px screens | Smaller caption + tighter offset under 480 px |
| 8 | Mobile loader typography: label larger than inner ring | Same fix as #7 |

## 10. PageSpeed / Web Vitals

Not measured in this environment (headless software rendering is not representative, and there is no production host yet). Deferred to Phase 6 deployment testing; the Phase 1 mitigation is already in place: fonts async, no image payload, loader hides work until the first frame.

## 11. Not verified here (be aware)

- Real devices and browsers other than Chromium (Safari iOS, Firefox, Samsung Internet) — clean, standards-only code was used, but do a quick pass on a phone before launch.
- Real screen readers (VoiceOver / TalkBack / NVDA) — structure and axe results are clean; a manual pass is recommended before launch.
- WhatsApp link hand-off on an actual phone with the real clinic number (until `clinic.whatsapp` is filled in).
- Email/SMS/analytics: none exist in Phase 1.

## 12. Screenshot index (`preview/`)

| File(s) | Shows |
| --- | --- |
| `00-loader-desktop.png`, `00b-loader-mobile.png` | Loader shell at 63 % (real markup/styles, frozen for capture) |
| `01-…` – `11-footer-desktop.png` | Desktop 1440: hero, about, journey, PRP, follicle, services, clinic, FAQ, booking, contact, footer |
| `20-…` – `31-menu-mobile.png` | Mobile 375: every section, footer, open menu |
| `50-booking-*.png`, `51`–`53`, `71`–`72` | Booking dialog: validation errors, steps, pass panel (no number / with number / evening / mobile) |
| `54-chat-open.png`, `55-chat-messages.png`, `73-chat-mobile.png` | Chat assistant desktop and mobile |
| `56`–`59`, `64` | Hindi desktop, Marathi dialog + mobile, Hindi in evening theme |
| `60`–`63`, `69` | Evening theme: hero, PRP, clinic, FAQ, privacy |
| `65-320-hero.png` | Narrow 320 px hero |
| `66-no-webgl-hero.png`, `67-reduced-motion-hero.png` | Fallback and reduced-motion states |
| `68`, `70` | Privacy policy desktop (day) and mobile |
| `full-desktop.png`, `full-mobile.png` | Whole-page captures |

`preview/` is for review only and can be deleted at any time.

## 13. Phase 1 gate

- [x] Structure, design system and content placeholders complete
- [x] Phase 1 smart features (dock, magnetic cursor, ripples, EN/HI/MR, day/evening, muted sounds, sticky mobile booking bar, chat assistant, accessible booking dialog)
- [x] No invented clinic facts, credentials, reviews, results or claims
- [x] Treatments and PRP text visibly switched off / awaiting approval
- [x] 375 px first, 0 overflow 320–1920 px, 0 console errors
- [x] Reduced motion, WebGL fallback hook, keyboard support, real text, SEO + JSON-LD
- [x] Privacy policy draft page
- [ ] **Awaiting clinic content** (see `content/placeholders.md`) — site works meanwhile with visible `[[PLACEHOLDER]]` markers
- [ ] **Awaiting your approval to start Phase 2** (3D stethoscope loader + hero)
