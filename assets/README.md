# assets/ — real photos & media (nothing here yet)

Phase 1 ships with **zero image files**: every visual is drawn in CSS/SVG so the site makes no failed requests and shows no stock or AI-generated "doctor" photos.
Never use a stand-in or generated portrait of Dr. Sejal or of the clinic — only real, approved files go here.

## Files the site is ready to use

| File | Used in | Recommended | Notes |
| --- | --- | --- | --- |
| `sejal-cutout.png` | Hero portrait (arched frame) | Transparent PNG/WebP cutout, tall crop ~4:5, 1200–1600 px on the long edge | Face-safe area in the top 60 %; the frame is 4:5 with an arched top |
| `sejal-photo.jpg` | About (arched frame) | 1200×1500 px, 4:5 | Natural light, clinic or neutral background |
| `floor-plan.png` | Clinic section | SVG or PNG, ≤ 300 KB | Real plan only; a schematic placeholder is shown until then |
| `gallery/exterior.jpg`, `reception.jpg`, `consultation-room.jpg` | Clinic gallery | 1600×1100 px (3:2), each ≤ 250 KB | Real clinic photos, with permission |

Also possibly useful later: `og-image.jpg` (1200×630) for WhatsApp/social link previews, and a 180×180 `apple-touch-icon.png`.

## How to switch a file on

Edit `js/config.js`:

```js
assets: {
  cutout: 'assets/sejal-cutout.png',
  doctorPhoto: 'assets/sejal-photo.jpg',
  floorPlan: 'assets/floor-plan.png',
  gallery: [
    { src: 'assets/gallery/exterior.jpg', alt: 'Click Srushti Clinic entrance' },
    { src: 'assets/gallery/reception.jpg', alt: 'Reception desk' },
    { src: 'assets/gallery/consultation-room.jpg', alt: 'Consultation room' }
  ]
}
```

As soon as a path is set and the file exists, the matching placeholder frame is replaced. Gallery credits/alt text must describe only what is visible (no claims).

## House rules

- **Written permission** for anything showing the doctor, staff, patients or the clinic interior.
- No before/after photos, no result photos, no awards or certificates until each is verified and approved in writing.
- No photos of patients or recognisable people without consent.
- Optimise before adding: WebP/AVIF where possible, JPEG/PNG otherwise; keep each under ~250 KB.
- File names: lowercase, hyphens, no spaces (`consultation-room.jpg`).
- These files are not tracked or served by Phase 1; anything placed here is your responsibility until Phase 6 deployment hardening.
