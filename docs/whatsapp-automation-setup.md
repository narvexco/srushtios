# WhatsApp appointment automation

The app's WhatsApp flow is ready to collect patient enquiries, ask for contact consent, and save a single `new` (pending) request to the CRM. The doctor alert is queued in the CRM outbox and is sent automatically only after Meta Cloud API is configured and the doctor alert template is approved. A request is never marked confirmed by the bot.

## Meta setup

1. Create a Meta Business app, add the WhatsApp product, and connect the clinic's WhatsApp Business phone number. A phone number alone cannot receive webhooks or send Cloud API messages.
2. In WhatsApp Manager, submit the following Utility template named `doctor_new_booking`, in language `en` (or set `WHATSAPP_TEMPLATE_LANG` to the exact language code Meta approves):

   `New appointment request {{1}} from {{2}} (+91 {{3}}). Concern: {{4}}. Requested availability or time: {{5}}. Source: {{6}}. Please review and confirm in the clinic desk.`

3. Add these server environment variables through the hosting provider's encrypted environment settings. Do not commit them or paste them into chat:

   - `WHATSAPP_TOKEN` — Meta system-user access token
   - `WHATSAPP_PHONE_NUMBER_ID` — the connected sender phone-number ID
   - `WHATSAPP_APP_SECRET` — app secret used to verify signed webhooks
   - `WHATSAPP_VERIFY_TOKEN` — a long random value you choose for webhook verification
   - `WHATSAPP_TEMPLATE_LANG` — optional; defaults to `en`

4. Set the Meta webhook callback URL to `https://YOUR-HTTPS-HOST/api/whatsapp/webhook`, enter the same verify token, and subscribe the WhatsApp object to the `messages` field. The server verifies Meta's signature before it accepts incoming messages.
5. In Admin → Settings → Doctor appointment alerts, confirm the doctor's WhatsApp number and choose **Approved in Meta** only after the exact template above is approved. If the number is also the Cloud API sender, use a separate doctor recipient number.
6. Send a patient test message to the clinic number. The assistant can collect an availability window, patient name, and explicit consent. The CRM should show a pending WhatsApp request and a doctor alert. The doctor then selects an open slot and confirms it in Admin; only then is a confirmation sent to the patient.

## Hosting requirement

The current Vercel project serves static files. The CRM API is a Node server backed by local SQLite at `data/clinic.db`; that file is not durable serverless storage. Before enabling patient traffic, deploy the Node API with a persistent database (and backups) and route `/api/whatsapp/webhook` to it. Do not point Meta webhooks at the static-only Vercel deployment. The local CRM can be run with `node server.js` for development.

The `srushti-clinic-crm` Supabase project was created in Mumbai and `supabase/migrations/20261227000000_clinic_crm.sql` was applied successfully. The CRM tables have RLS enabled and no public table policies; only a trusted server-side API should use a Supabase secret key. The local app still uses SQLite, so the Supabase project is not yet connected to the website or WhatsApp webhook. Do not direct patient traffic to it until the API has been moved to Supabase and deployed with its required environment variables.

n8n is not required for this WhatsApp booking flow. It can be added later for optional workflows, but it cannot replace the Meta WhatsApp Cloud API webhook or the CRM's persistent database.
