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
3. For availability or booking actions, the agent calls an authenticated n8n webhook. n8n must only create a request in the clinic's production appointment API; it must never directly confirm a slot.
4. After the call, a separate n8n workflow sends the clinic a brief callback alert and stores only the minimum appointment-request fields needed by staff.
5. Staff confirm the time in the clinic system and contact the caller. The AI can say a slot is confirmed only after the production appointment API returns a confirmed booking.

## What is needed before activation

- A publicly reachable n8n instance and its production webhook URL.
- A voice provider account and its API credentials, entered directly in that provider's credential settings rather than in chat or source files.
- A phone-number route. For the clinic's existing Indian number, the carrier must support forwarding or SIP routing to the chosen voice provider. The provider must support the number's country and the caller ID path.
- A hosted production appointment API with persistent storage. The current Vercel deployment is static and does not have this API.
- Clinic-approved hours, supported languages, staff transfer/callback number, and the call disclosure/retention policy.

## Free-plan limitation

Vapi documents one free US inbound number and $5 starter credits, but the number is US-only and calls consume credits. It cannot directly replace the clinic's Indian number as a free Indian inbound line. Connecting the existing number requires a compatible carrier/forwarding or SIP setup, and live call minutes are not guaranteed to be free. See [Vapi phone-number limits](https://docs.vapi.ai/free-telephony) and [Vapi pricing](https://vapi.ai/pricing).

Vapi documents n8n as a webhook/API integration, and its server URL can receive call events and respond to tool calls. See [Vapi integrations](https://docs.vapi.ai/tools/integrations) and [Vapi server URLs](https://docs.vapi.ai/server-url/).

## Activation checklist

- [ ] Choose whether to test with a temporary US Vapi number or connect the clinic's existing Indian line through its carrier.
- [ ] Create/connect the provider account and add credentials privately in the provider dashboard.
- [ ] Deploy n8n with HTTPS and configure authenticated webhooks.
- [ ] Deploy a persistent clinic API and connect the appointment request tool.
- [ ] Test English, Hindi, Marathi, staff callback, caller refusal, failed tool calls, and urgent medical questions.
- [ ] Confirm the disclosure and retention policy before routing real patient calls.
- [ ] Enable the number route only after the clinic approves the tested flow.
