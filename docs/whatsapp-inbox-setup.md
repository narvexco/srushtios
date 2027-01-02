# WhatsApp inbox setup

The CRM records appointment changes and queued/sent notifications in Supabase. Website chat remains available in the inbox. The WhatsApp webhook accepts signed Cloud API events for the configured business phone number.

## Production setup

In the Vercel project environment settings, add these server-only variables to Production and redeploy. The CRM Settings → WhatsApp panel shows which variables are present after staff sign-in. Presence alone does not verify Meta delivery.

| Variable | Value |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | The project's server-side Supabase key. Keep it private. |
| `SUPABASE_URL` | The Supabase project URL. Defaults to the clinic project. |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta business phone number ID |
| `WHATSAPP_ACCESS_TOKEN` | Meta system user access token with WhatsApp messaging access |
| `WHATSAPP_APP_SECRET` | Meta app secret |
| `WHATSAPP_VERIFY_TOKEN` | A private random string chosen for webhook verification |
| `WHATSAPP_TEMPLATE_LANG` | Approved template language code, defaults to `en` |
| `WHATSAPP_GRAPH_VERSION` | Supported Graph API version, defaults to `v23.0` |
| `WHATSAPP_WABA_ID` | Business account ID for live account verification |
| `WHATSAPP_APP_ID` | Meta app ID for checking the app's WABA subscription |

The legacy `WHATSAPP_TOKEN` name is also accepted for the access token. `SUPABASE_SECRET_KEY` is accepted as an alternative to `SUPABASE_SERVICE_ROLE_KEY`. Keep both types of Supabase server keys private. If `SUPABASE_URL` points to a different project from the bundled public configuration, also set `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY` for that project.

Enter secrets directly in the Vercel dashboard. Never put them in browser code, source control or chat.

In the Meta app's WhatsApp webhook settings, set the callback URL to `https://srushtios.vercel.app/api/whatsapp/webhook` and use the same verification token. Subscribe to the WhatsApp Business Account's `messages` field. For an eligible WhatsApp Business app coexistence account onboarded through a solution provider, also subscribe to `smb_message_echoes` to capture messages sent from the phone. Ensure the app is subscribed to the correct business account and phone number. See [Meta's coexistence onboarding guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users) and [echo reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/smb_message_echoes).

Send a test message from a patient phone to the connected business number and verify it appears in CRM Chats. Staff can reply through the Cloud API from the matching WhatsApp conversation. Free-form replies are subject to Meta's messaging window. Outbox templates require the corresponding Meta-approved template and recorded patient opt-in.

Use Settings → WhatsApp → Verify live connection to check the phone, WABA membership and app subscription. This read-only check cannot confirm coexistence echo delivery. Verify that with a message sent from the clinic's WhatsApp Business phone after onboarding.

WhatsApp messages sent independently in the phone app appear when Meta delivers `smb_message_echoes` for an eligible coexistence account. Past WhatsApp history is not imported. Media is shown as a type placeholder and any available caption. Phone numbers are required to link conversations; username-only events without a phone number are currently skipped.
