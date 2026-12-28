# Srushti Clinic AI receptionist setup

## Current status

The website does not currently answer phone calls. The public Vercel project is a static site; its `/admin` route does not expose the local appointment API or SQLite database. The site's microphone button is browser speech input for the website chat, not a telephone answering service.

The local CRM already has an optional outbound n8n webhook for appointment events. It cannot receive or carry live telephone audio. A real voice call needs a voice/telephony service plus a publicly reachable HTTPS endpoint. n8n can run the workflow and appointment follow-up, while the voice provider handles the live audio conversation.

## Receptionist behavior

Use this as the initial voice-agent instruction:

> You are the AI receptionist for Srushti Clinic. At the start of each call, say that you are an AI receptionist. You are not Dr. Sejal More and must never claim to be a doctor or clinician. Help callers with clinic contact information and appointment requests only. Speak in English, Hindi, or Marathi, following the caller's language.
>
> Do not diagnose, interpret symptoms, recommend medicines or procedures, promise results, or invent clinic details, prices, hours, credentials, or availability. For medical questions, say that Dr. Sejal or clinic staff must answer and offer a callback request or a transfer when staff transfer is configured. For urgent or emergency concerns, direct the caller to local emergency services rather than continuing an appointment conversation.
>
> For a routine appointment request, ask only for the caller's name, callback number, broad reason category (hair concern, PRP enquiry, or other), and when they are generally available. Read the details back for confirmation. Treat it as a request, never as a confirmed booking. Do not collect medical records, detailed histories, payment details, or identity documents. Do not record calls or retain full transcripts by default. If the caller does not want an AI conversation, offer a staff callback.

## Intended connection

1. The clinic's inbound number routes to a voice provider that supports live inbound AI calls.
2. The voice agent answers with the instructions above, collects a minimal callback/availability request, and tells the caller it is not confirmed yet.
3. Website and phone requests use one production appointment API/database. The API records each once with its source (`website` or `voice`) and keeps it in `new` / awaiting-clinic-confirmation status. The call provider's call ID acts as an idempotency key so a webhook retry cannot create a duplicate.
4. After a new request is saved, the server sends the doctor's WhatsApp Business number a short alert: `New appointment request from {{name}} ({{ref}}). Please review and confirm in the clinic desk.` If delivery fails, it stays in the CRM outbox for staff. WhatsApp Cloud API credentials and a suitable approved template are required for automated delivery.
5. Staff confirm or reschedule in the clinic system and contact the caller. The AI can say a slot is confirmed only after the production appointment API returns a confirmed booking.

## What is needed before activation

- A publicly reachable n8n instance and its production webhook URL.
- A voice provider account and its API credentials, entered directly in that provider's credential settings rather than in chat or source files.
- A phone-number route. For the clinic's existing Indian number, the carrier must support forwarding or SIP routing to the chosen voice provider. The provider must support the number's country and the caller ID path.
- A WhatsApp Business Platform setup with the clinic number, doctor recipient and credentials for sending the internal appointment alert.
- A hosted production appointment API with persistent storage. The current Vercel deployment is static and does not have this API.
- Clinic-approved hours, supported languages, staff transfer/callback number, and the call disclosure/retention policy.

## Free-plan limitation

Vapi documents one free US inbound number and $5 starter credits, but the number is US-only and calls consume credits. It cannot directly replace the clinic's Indian number as a free Indian inbound line. Connecting the existing number requires a compatible carrier/forwarding or SIP setup, and live call minutes are not guaranteed to be free. See [Vapi phone-number limits](https://docs.vapi.ai/free-telephony) and [Vapi pricing](https://vapi.ai/pricing).

Vapi documents n8n as a webhook/API integration, and its server URL can receive call events and respond to tool calls. See [Vapi integrations](https://docs.vapi.ai/tools/integrations) and [Vapi server URLs](https://docs.vapi.ai/server-url/).

## Recommended route for India

Do not point the clinic's Indian number at Vapi. Plivo's current India voice-agent guide says Indian call media must be anchored in India and lists Vapi as unsupported for Indian SIP termination. It lists LiveKit with India region pinning as a supported platform path. See [Plivo's India calling guide](https://www.plivo.com/docs/voice-agents/sip-trunking/deploy/calling-in-india).

The practical route is an India-region cloud voice number and SIP trunk, connected to an India-region voice agent. Keep the existing mobile/WhatsApp number unless its carrier confirms call forwarding to that trunk and quotes the forwarding charges. Indian number rental requires provider KYC; Plivo documents individual and business KYC paths in [India Number KYC](https://docs.plivo.com/docs/numbers/rent-india-numbers). Number rental, call minutes, AI usage and hosting may all have charges, so this is not a zero-cost production setup. Plivo currently lists domestic number rental at ₹200/month; check the provider's live quote before ordering in [India phone-number pricing](https://www.plivo.com/phone-numbers/pricing/in/).

n8n can then run in an India-region host for appointment requests and post-call notifications. It still needs a public HTTPS webhook and the clinic's persistent appointment API; the static Vercel deployment does not supply that API today.

## What can be free

The self-hosted n8n Community edition is free for workflows used by the clinic on infrastructure the clinic controls. A free n8n license does not include a hosted server, a phone number, call minutes, or AI speech/model usage. See [n8n's free self-hosting terms](https://support.n8n.io/article/can-i-get-n-8-n-for-free).

To keep a phone receptionist running in production, the clinic still needs a compliant Indian number or SIP route, an India-capable voice agent, a persistent database/API, and WhatsApp Business API access. Some vendors offer trial credits, but those do not make recurring patient calls or the whole workflow free.

## Activation checklist

- [ ] Choose whether to test with a temporary US Vapi number or connect the clinic's existing Indian line through its carrier.
- [ ] Create/connect the provider account and add credentials privately in the provider dashboard.
- [ ] Deploy n8n with HTTPS and configure authenticated webhooks.
- [ ] Deploy a persistent clinic API and connect the appointment request tool.
- [ ] Test English, Hindi, Marathi, staff callback, caller refusal, failed tool calls, and urgent medical questions.
- [ ] Confirm the disclosure and retention policy before routing real patient calls.
- [ ] Enable the number route only after the clinic approves the tested flow.
