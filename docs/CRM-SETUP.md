# CRM setup — real data only (Supabase on static hosting, Node backend locally)

The clinic desk (`/admin.html`) never shows sample or demo patients. It shows:

- **Real Supabase data** when a Supabase project is configured and a staff member signs in with **email + one-time code (OTP)**.
- **Real local SQLite data** when you run `node server.js` and open `/admin` (username + password, for local/self-hosted use).
- An honest **setup / unconfigured** screen when neither is available. Nothing is invented.

---

## Option A — Supabase on the static Vercel site (recommended for production)

The Vercel deployment is a static site. In this mode the browser talks directly to your Supabase project using the signed-in staff member's JWT; **row-level security (RLS)** decides what that person may read or write. Only the **public `anon` key** is ever placed in the website. Never put the `service_role` key in anything under `js/`, `admin.html`, or `index.html`.

### 1. Create the project and apply the migrations

Create a Supabase project (Mumbai / `ap-south-1` is closest to the clinic). Then apply, in order, in the SQL editor (or with the Supabase CLI):

1. `supabase/migrations/20261227000000_clinic_crm.sql`
2. `supabase/migrations/20261229000000_crm_supabase_auth.sql`
3. `supabase/migrations/20261229000001_public_intake.sql` (restricted public booking/chat intake + staff chat summary; see below)

The second migration adds:

- staff email / Auth user allow-list columns,
- `site_content`, `case_photos`, `reviews` tables,
- the `in_consult` appointment state in the active-slot index,
- staff-only RLS on every CRM table (`public.is_clinic_staff()`),
- public read-only views `public_settings`, `public_cases`, `public_reviews` for the website,
- storage buckets `case-photos` (private) and `site-assets` (public-read, staff-write),
- the `public.is_public_case_photo()` helper used only to allow short-lived signed URLs for consent-cleared published case photos.

### 2. Configure email OTP (email ID + one-time code sign-in)

1. **Authentication → Providers → Email**: enable Email. Disable "Confirm email" only if you rely purely on OTP; OTP sign-in works with it enabled.
2. **Authentication → Email Templates → Magic Link**: replace the body so it actually shows the 6-digit code, for example:

   ```html
   <h2>Your Srushti Clinic sign-in code</h2>
   <p>Enter this code in the clinic desk:</p>
   <p style="font-size:28px;letter-spacing:6px;font-weight:700">{{ .Token }}</p>
   <p>This code expires shortly. If you did not request it, ignore this email.</p>
   ```

   Without `{{ .Token }}` staff only receive a link and cannot type the code. Set the OTP expiry to a short window (e.g. 10 minutes) in **Authentication → Providers → Email**.
3. Configure **custom SMTP** (Authentication → Settings → SMTP) with a clinic mailbox so codes are delivered reliably and are not rate-limited by Supabase's default mailer.
4. **Authentication → URL Configuration**: add `https://srushtios.vercel.app` as the Site URL / redirect URL (and the local preview origin if you test locally).

### 3. Allow-list each staff member (two steps)

Every staff member needs **both**:

1. A user in **Authentication → Users** (use "Invite user" or "Add user" with their email), and
2. A matching row in `public.staff`:

   ```sql
   insert into public.staff (email, auth_user_id, display_name, role, created_at)
   values ('doctor@example.com', '<auth user uuid>', 'Dr. Sejal More', 'doctor', now()::text);
   ```

   `auth_user_id` may be `null`; the row still matches by lower-case `email`. Matching is case-insensitive. Staff who sign in successfully but are **not** in `public.staff` see "not authorised" and RLS returns no CRM rows.

This deliberately replaces the local username/password login. To change a password in Supabase mode, use **Settings → Password** inside the CRM (it calls Supabase Auth `updateUser` and does not store passwords in any table).

### 4. Point the website at the project

Open Supabase **Project Settings → API** and copy:

- **Project URL** (e.g. `https://abcdefgh.supabase.co`)
- **anon / public key**

Then either:

- edit `js/supabase-config.js` and fill `window.CS_SUPABASE_CONFIG = { url: '...', anonKey: '...' }` and redeploy, **or**
- visit `/admin.html`, enter the URL + anon key once in the setup panel (saved only in that browser's `localStorage` under `cs-supabase-config`), then sign in with email + OTP.

The same two values are used by `js/cms.js` and `js/social-proof.js` for public website reads. With no configuration the public site silently keeps its built-in defaults and hides the cases/reviews sections.

### 5. What works in Supabase (static-host) mode

| Feature | Supabase static mode |
| --- | --- |
| Email + OTP sign-in, staff allow-list, sign-out | Yes |
| Overview, schedule/diary, appointments (create/reschedule/confirm/status), patients, sittings, holidays/slot blocks | Yes |
| Settings, website content CMS (text + uploads to `site-assets`) | Yes |
| Doctor profile photo upload (`site-assets`) | Yes |
| Consent-gated before/after case records + private photo upload to `case-photos` | Yes |
| Reviews (pending by default, permission reference required) + Google review link | Yes |
| Inbox / chat transcripts, AI draft reply (on-device), save reply, open `wa.me` to deliver | Yes |
| Password change | Yes (via Supabase Auth) |
| CSV export, audit log | Yes |
| WhatsApp Cloud API credentials / verify / sync templates / send test | **No** (server-only; shows read-only "not connected") |
| Automatic WhatsApp Cloud sends, webhook, cron reminders, n8n | **No** (needs the Node server in Option B) |
| Case photos on the public website | **Only** published cases with documented public-use consent, served through RLS-checked short-lived signed URLs (see below) |

Where a feature needs the server, the CRM says so and disables the control instead of pretending to save anything.

### 6. How the public website reads data

- `site_content`: public `SELECT` (staff-managed CMS overrides).
- `public_reviews` view: only rows with `visibility = 'published'`, `permission_on_file = 1` and a non-empty `permission_ref`.
- `public_cases` view + signed URLs: only rows with `visibility = 'published'`, documented consent for scope `public` (reference + date), and explicit acknowledgement when the patient is identifiable. The private bucket is never made public. The website requests `POST /storage/v1/object/sign/case-photos/<path>` as anon, which RLS allows only for object names attached to such a published case.
- `public_settings`: only `google_review_url`.

### 7. Bucket notes

- `case-photos` — **private**. Staff read/write via their JWT; the public can only obtain short-lived signed URLs for consent-cleared published cases. Files live at `<caseId>/<kind>-<timestamp>-<random>.<ext>`.
- `site-assets` — **public-read** (serves CMS images and the doctor profile photo), staff-only writes.

Both buckets enforce 8 MB and `image/png`, `image/jpeg`, `image/webp`.

---

## Option B — Local / self-hosted Node server (full features, incl. WhatsApp automation)

```powershell
node --env-file=.env server.js
```

or set environment variables directly (see `.env.example`). Open `http://127.0.0.1:8124/admin` for the clinic desk and `http://127.0.0.1:8124/admin.html` for the static-style desk that auto-detects the local API.

- Uses Node's built-in SQLite (`node:sqlite`) under `data/` (override with `CS_DATA_DIR`). Private case photos and uploads live under that data directory, **not** in `public/` or `assets/content/`.
- On a fresh database the server prints a one-time generated staff password in the terminal (unless `ADMIN_PASSWORD` is set). Change it in **Admin → Settings → Password**.
- Local admin operations are also available at `/api/admin/*` (session cookie + CSRF header); WhatsApp Cloud webhooks/reminders need a public HTTPS host and `CRON_SECRET`.
- Case photos on the public website are served only for published, consent-cleared records via `/api/cases/:id/before|after` with `Cache-Control: private, no-store`.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT`, `HOST` | Local server bind (default `8124`, `127.0.0.1`) |
| `CS_DATA_DIR` | Directory for SQLite DB, private case photos, audit/uploads (default `./data`) |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Initial local staff login (never ship `anuragr`/`1234`; set a real password or read the one-time printed one) |
| `TRUST_PROXY=1` | Trust `X-Forwarded-For` when behind a reverse proxy |
| `CRON_SECRET` | Shared secret for `POST /api/internal/reminders` (`x-cron-secret`) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Meta WhatsApp Cloud API credentials (server-only; env always overrides CRM-stored values) |
| `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_GRAPH_VERSION` | Approved template language (default `en`) and Graph version (default `v21.0`) |
| `WHATSAPP_DOCTOR_NUMBER` | Default doctor alert recipient |

Never commit `.env`; `.env.local` and `.env` are git-ignored.

---

## AI message analysis & reply drafts

`js/crm-ai.js` (`window.CSCrmAI`) runs entirely on-device (browser and Node, no external API key). It classifies the latest patient messages (intent, language EN/HI/MR, urgency, sentiment), extracts key points, summarises the thread and drafts a reply in the patient's language.

- Nothing is sent automatically.
- In the Inbox chat view, **AI analyse & draft** fills the composer with the suggested text; staff edit it and press **Send**, which asks for confirmation and then saves the reply to the transcript and opens `wa.me` so staff press send in WhatsApp.
- It is labelled "On-device AI" because no LLM provider is connected. To use an LLM later, add a server-side proxy (never expose API keys in the browser) and keep the human confirmation step.

---

## Honest current state

- `js/supabase-config.js` holds the clinic's public Supabase project URL + anon key. Its public read views answered with no published rows during verification; real content appears only after staff publish it. Confirm `20261229000001_public_intake.sql` and the staff Auth/allow-list setup before relying on live sign-in.
- No WhatsApp Cloud API credentials or approved Utility templates are configured, so automated WhatsApp sending is inactive; the Inbox still opens `wa.me` drafts after staff confirmation.
- n8n is not configured; automation stays visibly off.
- Email OTP delivery depends on the Supabase project's SMTP/template setup described above and an invited staff Auth user.

## Public intake and live inbox

Apply `20261229000001_public_intake.sql` after the two migrations above. It creates
restricted public intake functions and a staff-only conversation summary. Set the
Project URL and public anon key in `js/supabase-config.js` before deploying so
all visitors use the same project. The setup screen stores values only in the
current browser. Never use a secret or service-role key in the browser.

Invite each staff member in Supabase Auth and add their matching email to
`public.staff` as described above. Configure the email OTP template and SMTP.
The admin desk uses email OTP for sign-in and lets signed-in staff set or change
their password in Settings.

Website requests and chats are saved through the intake functions. A booking
submitted from the same browser session associates the provided contact details
with that chat. Staff replies to website chats appear in the visitor's open
chat on the next refresh cycle. The inbox and visitor chat check for updates
every 15 seconds while visible. WhatsApp delivery still requires the clinic's
WhatsApp integration or a manual WhatsApp send.

Verify with a dedicated test project and test staff account before accepting
patient information. No existing patient records are deleted by these migrations.
