# WhatsApp automation (CRM-managed)

The CRM can send appointment acknowledgements, confirmations and reminders through the **Meta WhatsApp Cloud API**, and can also run without credentials using the local **outbox** (`wa.me` drafts). Credentials and message templates are managed from **Admin → Settings → WhatsApp connection** (or with server environment variables, which always take precedence).

## How the clinic flow works

1. A visitor books on the website, through the chat assistant, or by messaging the clinic WhatsApp number.
2. The request is saved in the CRM (`status: new`) and a patient acknowledgement is created (`appointment_received` or `consultation_request_received`).
3. **Auto-confirm (optional):** when *Auto-confirm new website bookings* is on, Cloud API is configured, and `appointment_confirmed` is approved, a slot booking is saved directly as `confirmed` and the patient gets `appointment_confirmed` (`{{1}}` name, `{{2}}` date, `{{3}}` time, `{{4}}` reference) instead of the "received" acknowledgement. The doctor alert (`doctor_new_booking`) is still queued/sent. Consultation/availability requests are never auto-confirmed.
4. **Reminders:** a server timer checks every minute for confirmed appointments due in 24 h (`appointment_reminder_24h`) and 2 h (`appointment_reminder_2h`). Turn reminders off in the CRM panel or set `wa_reminders=0`.
5. **Doctor alert:** `doctor_new_booking` is the only clinic-directed template. Its recipient is the *Doctor alert number* in the CRM (or `WHATSAPP_DOCTOR_NUMBER`).
6. **Inbound WhatsApp messages** are verified by Meta's `X-Hub-Signature-256` signature, stored in the CRM Inbox under `wa:<number>`, and answered by the chat assistant inside WhatsApp's 24-hour service window.

## Delivery modes

| Mode | When | Behaviour |
| --- | --- | --- |
| `outbox` | No access token + phone number ID (default) | Every notification is queued in *Campaigns → Outbox* with a `wa.me` link. Nothing is marked sent until staff open the draft and confirm. |
| `cloud` | Token + phone number ID present | Approved templates are sent through `graph.facebook.com/<version>/<phone-number-id>/messages`. Failures fall back to the outbox draft with an error note. |

## Connect the clinic number (Meta setup)

1. Create/own a **Meta Business** portfolio, create an app with the **WhatsApp** product, and add the clinic's WhatsApp Business phone number (a regular WhatsApp account alone cannot use Cloud API).
2. Create a **System User** in Meta Business Settings with `whatsapp_business_messaging` and `whatsapp_business_management` permissions and generate a permanent access token.
3. In **Admin → Settings → WhatsApp connection** enter:
   - **Meta access token** (stored server-side; never shown again, only masked last 4 characters)
   - **Phone number ID** and **WhatsApp Business Account ID** (Meta → WhatsApp → API Setup)
   - **App secret** (Meta app → Settings → Basic) — used only to verify webhook signatures
   - **Verify token** — press **Generate new token**, copy the one-time value into Meta immediately
   - **Template language** (default `en`, must match the approved template language code exactly, e.g. `en` or `en_US`)
   - **Clinic WhatsApp business number** and **Doctor alert number**
4. In Meta → WhatsApp → Configuration → Webhook:
   - Callback URL: `https://YOUR-HTTPS-HOST/api/whatsapp/webhook`
   - Verify token: the value generated in step 3
   - Subscribe to the `messages` webhook field.
5. Press **Verify with Meta** in the CRM to confirm the token and phone ID (checks `display_phone_number`, `verified_name`, `quality_rating`).
6. Send a test confirmation to a staff mobile with **Send test** (uses `appointment_confirmed`).

Equivalent environment variables (optional; override CRM-stored values and cannot be edited from the UI):

`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_GRAPH_VERSION` (default `v21.0`), `WHATSAPP_DOCTOR_NUMBER`, `CRON_SECRET`.

Never commit secrets, paste them into chat, or expose them in client-side files. Rotate the token in Meta and save the new one in the CRM (or env) if it leaks.

## Message templates

Create these Utility templates in WhatsApp Manager with matching names, language and body variables. The CRM panel shows each template with its body and variable count; **Save template** updates the wording used for outbox drafts/previews and local approval state, **Sync templates from Meta** pulls real approval statuses and updates the `Approved in Meta` flags.

| Template | Variables |
| --- | --- |
| `appointment_received` | `{{1}}` name, `{{2}}` reference, `{{3}}` requested date/time |
| `consultation_request_received` | `{{1}}` name, `{{2}}` reference, `{{3}}` availability note |
| `appointment_confirmed` | `{{1}}` name, `{{2}}` date, `{{3}}` time, `{{4}}` reference |
| `appointment_reminder_24h` | `{{1}}` date, `{{2}}` time, `{{3}}` reference |
| `appointment_reminder_2h` | `{{1}}` date, `{{2}}` time, `{{3}}` reference |
| `appointment_rescheduled` | `{{1}}` name, `{{2}}` new date, `{{3}}` new time, `{{4}}` reference |
| `appointment_cancelled` | `{{1}}` name, `{{2}}` date, `{{3}}` time, `{{4}}` reference |
| `aftercare_general` | `{{1}}` name |
| `next_sitting_reminder` | `{{1}}` name, `{{2}}` due date |
| `feedback_request` | `{{1}}` name |
| `doctor_new_booking` | `{{1}}` reference, `{{2}}` name, `{{3}}` phone, `{{4}}` concern, `{{5}}` preferred time, `{{6}}` source |

Meta only delivers business-initiated messages using a template it has **approved**; locally ticking "Approved in Meta" does not make an unapproved template deliverable. Templates edited in the CRM are never overwritten by built-in seed text on restart. If the Meta template body changes, edit the CRM copy to match variable order.

Default seeded texts (shortened; full text is in `server/db.js` and the CRM panel):
- `appointment_confirmed`: `Hi {{1}}, your appointment at Srushti Clinic is confirmed for {{2}} at {{3}}. Your reference is {{4}}. Please arrive 10 minutes early.`
- `doctor_new_booking`: `New appointment request {{1}} from {{2}} (+91 {{3}}). Concern: {{4}}. Requested availability or time: {{5}}. Source: {{6}}. Please review and confirm in the clinic desk.`

## Reminder scheduling & serverless hosting

The standalone Node server runs the reminder check every minute. On hosts without a long-running process, schedule a daily (or hourly) HTTP `POST` to:

`https://YOUR-HTTPS-HOST/api/internal/reminders`

with header `x-cron-secret: <CRON_SECRET>`. A signed-in staff session from the same origin is also accepted (used by tests). The endpoint returns `{ ok, scheduled }` where `scheduled` is the number of reminders queued in that run.

## Hosting requirement (important)

The Vercel project currently deployed (`srushtios.vercel.app`) is **static only** — `vercel.json` only configures `outputDirectory`/`cleanUrls`. On that deployment:

- `/api/*` returns 404, so the desk uses the **Supabase adapter** (`js/admin-supabase.js`): staff sign in with email + OTP and real CRM data/CMS/images live in Supabase (RLS-protected) once the project URL + anon key are entered in `js/supabase-config.js` or the setup panel. Until configured, the desk shows an honest setup screen — never sample data.
- On that static host the WhatsApp connection panel is **read-only and clearly inactive**: Cloud API credentials, template sync/edit, test sends, webhook and cron reminders need the Node server. The Inbox still saves confirmed replies and opens `wa.me` for staff to press send.
- The Node server uses local SQLite at `data/clinic.db` (ignored by git and `.vercelignore`), which is not durable on serverless platforms.
- Local uploads are stored under the server's `CS_DATA_DIR`/`assets/content/`, not in durable cloud storage; Supabase mode uses the `site-assets` and private `case-photos` buckets.

To go live with real bookings, CRM, CMS persistence and WhatsApp automation, either connect the Supabase project (see [CRM setup](CRM-SETUP.md)) or host the Node app on a platform with a persistent disk/volume, and point Meta's webhook at that HTTPS host.

## Website content editor (related)

**Admin → Settings → Website content** lets staff edit all public website copy (English/Hindi/Marathi), clinic details, services, gallery images, FAQ, SEO/social text, the evening-clock stages, hair-cycle tabs and every annotated image/alt text. Changes are stored in the `site_content` table and applied by `js/cms.js` for every visitor (via `GET /api/site-content` on the Node server, or the public `site_content` table on Supabase). Uploaded images are validated (PNG/JPG/WebP, ≤ 8 MB) and saved under `assets/content/` on the Node server or the public `site-assets` bucket in Supabase. There is no local preview draft mode; edits only appear once saved by signed-in staff.

## Notes for the current clinic deployment

- Outbox mode is the only zero-credential fallback: all notifications still appear as one-tap `wa.me` drafts.
- The old "Doctor appointment alerts" settings card remains for backwards compatibility; both it and the new WhatsApp panel edit the same doctor number/approval flags.
- Do not add automated patient messaging without the patient's consent (the booking form records consent in `consents`) and do not send medical advice or diagnosis through templates.
