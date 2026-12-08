# Deployment, Meta WhatsApp & Firebase Setup Guide — Tanvi Call Assistant

This guide explains every configuration step in plain language for deploying **Tanvi Call Assistant** for **Tanvi Gastro & Skin Clinic, Kurnool, Andhra Pradesh, India**.

---

## 1. Public HTTPS Endpoints

Once deployed (Google Cloud Run or AI Studio Shared App), your server exposes two live HTTPS endpoints:

| Integration | Method | Endpoint Path | Purpose |
| :--- | :--- | :--- | :--- |
| **MacroDroid (Clinic Phone)** | `POST` | `/api/call-events` | Receives real unanswered incoming call events authenticated via `X-Tanvi-Device-Secret`. |
| **Meta WhatsApp Webhook** | `GET` & `POST` | `/api/webhooks/whatsapp` | Handles Meta webhook verification challenge, delivery receipts, and incoming patient replies. |
| **Health Check** | `GET` | `/api/health` | Verifies server timezone (`Asia/Kolkata`) and which secrets are configured (never exposes secret values). |

---

## 2. Required Server-Side Secrets (Never Put in Frontend Code)

Configure these environment variables in your **Cloud Run / AI Studio Secrets** panel:

| Secret Name | Where to Get It | Purpose |
| :--- | :--- | :--- |
| `APP_URL` | Your deployed HTTPS URL (e.g. `https://...run.app`) | Displayed cleanly in the dashboard for MacroDroid & Meta setup. |
| `CLINIC_TIMEZONE` | `Asia/Kolkata` | Ensures exact Kurnool / IST weekday & Sunday closed detection. |
| `MACRODROID_DEVICE_SECRET` | Generate a random 32+ character password | Matches the `X-Tanvi-Device-Secret` header configured in MacroDroid. |
| `MACRODROID_AUTHORIZED_DEVICE_IDS` | `clinic-kurnool-phone-01` | Restricts `/api/call-events` strictly to authorized clinic handset ID(s). |
| `WHATSAPP_ACCESS_TOKEN` | Meta Business Manager -> System Users -> Permanent Token | Authenticates official Meta Cloud API message sends. |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta Developer Console -> WhatsApp -> API Setup | Identifies the clinic's WhatsApp Business Platform number. |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Meta Business Manager -> WhatsApp Accounts | Reference ID for your WhatsApp Business Account (WABA). |
| `WHATSAPP_APP_SECRET` | Meta Developer Console -> App Settings -> Basic | Cryptographically verifies `X-Hub-Signature-256` on every incoming Meta webhook POST. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Any custom random string you choose | Must match the Verify Token you type into Meta Developer Console -> Webhooks. |
| `WHATSAPP_TEMPLATE_SUNDAY_CLOSED` | Meta Business Manager -> Message Templates | Exact approved template name (default: `tanvi_sunday_closed_followup`). |
| `WHATSAPP_TEMPLATE_WEEKDAY_MISSED` | Meta Business Manager -> Message Templates | Exact approved template name (default: `tanvi_weekday_missed_call`). |

---

## 3. Meta WhatsApp Business Platform Setup

1. **Create & Approve Two Templates** in Meta Business Manager (Category: **Utility**, Language: **English (`en`)**):
   - **Template 1 (`tanvi_sunday_closed_followup`):**
     > Thank you for contacting Tanvi Gastro & Skin Clinic.
     >
     > Our clinic is closed today (Sunday).
     >
     > We have received your call. Please let us know the purpose of your call.
     >
     > Our team will get back to you on Monday.
     >
     > Thank you for your patience.
   - **Template 2 (`tanvi_weekday_missed_call`):**
     > Thank you for calling Tanvi Gastro & Skin Clinic.
     >
     > We couldn't attend your call at the moment.
     >
     > Please let us know the purpose of your call. Our team will get back to you shortly.

2. **Configure Meta Webhook**:
   - Open **Meta Developer Console -> Your App -> WhatsApp -> Configuration -> Webhook**.
   - **Callback URL:** `https://<YOUR-DEPLOYED-DOMAIN>/api/webhooks/whatsapp`
   - **Verify token:** Exact value of your server `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
   - Click **Verify and save**.
   - Under **Webhook fields**, subscribe to **`messages`**.

3. **Compliance Rules Enforced by Code**:
   - A missed phone call alone **never** constitutes WhatsApp opt-in. Only callers with documented consent (`opted_in`) in the Consent Registry receive automated business-initiated templates.
   - Replies containing `STOP`, `UNSUBSCRIBE`, or `OPT OUT` immediately opt the patient out and halt all future automated messages.
   - Automatic acknowledgements are sent **at most once** per cycle inside Meta's open 24-hour customer-service window.
   - No medical advice or automated appointment confirmations are ever sent.

---

## 4. Firebase Authentication & Cloud Firestore Setup

- **Recommended Firestore Region:** `asia-south1` (Mumbai) for low latency from Kurnool, Andhra Pradesh.
- **Database Blueprint:** All 10 collections (`users`, `clinicSettings`, `devices`, `calls`, `patients`, `consentRecords`, `conversations`, `messages`, `enquiries`, `activityLogs`) are defined in `firebase-blueprint.json`.
- **Security Rules:** Hardened role-based rules are prepared in `firestore.rules` (enforcing verified email sign-in, strict staff/admin roles, schema checks, and zero blanket public reads).
- **Important Note on Server-Side Firestore Access:** If you deploy on a user-owned Google Cloud / Firebase project, grant the Cloud Run service account the `roles/datastore.user` IAM role so `/api/call-events` and `/api/webhooks/whatsapp` can read and write Firestore directly via the Firebase Admin SDK.

---

## 5. End-to-End Verification Checklist

1. `GET /api/health` returns `200 OK` with `timezone: "Asia/Kolkata"` and zero `missingSecrets`.
2. `POST /api/call-events` without `X-Tanvi-Device-Secret` returns `401 Unauthorized`.
3. `POST /api/call-events` with valid secret + opted-in caller dispatches the approved template via Meta Cloud API and logs the call.
4. Repeating the identical `POST /api/call-events` returns `409 Conflict` (duplicate rejected).
5. Patient replies on WhatsApp -> verified `POST /api/webhooks/whatsapp` saves the message, creates a `pending` enquiry in the dashboard, and sends exactly **1** automatic acknowledgement.
6. Clinic staff update the enquiry from **Pending** -> **Contacted** -> **Resolved** in the dashboard.
7. Patient replies `STOP` -> consent updates to `opted_out` and subsequent missed calls are blocked from sending WhatsApp templates.
