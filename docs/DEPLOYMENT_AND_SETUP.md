# Deployment, Meta WhatsApp & Firebase Setup Guide — Tanvi Call Assistant

This guide explains every configuration step in plain language for deploying **Tanvi Call Assistant** for **Tanvi Gastro & Skin Clinic, Kurnool, Andhra Pradesh, India**.

---

## 1. Public HTTPS Endpoints

Once deployed on Vercel, the Vite frontend is served by the CDN and the Express API is exposed through a catch-all Vercel Function. The same domain exposes these HTTPS endpoints:

| Integration | Method | Endpoint Path | Purpose |
| :--- | :--- | :--- | :--- |
| **MacroDroid (Clinic Phone)** | `POST` | `/api/call-events` | Receives real unanswered incoming call events authenticated via `X-Tanvi-Device-Secret`. |
| **Meta WhatsApp Webhook** | `GET` & `POST` | `/api/webhooks/whatsapp` | Handles Meta webhook verification challenge, delivery receipts, and incoming patient replies. |
| **Health Check** | `GET` | `/api/health` | Verifies server timezone (`Asia/Kolkata`) and which secrets are configured (never exposes secret values). |

---

## 2. Required Server-Side Secrets (Never Put in Frontend Code)

Configure these environment variables in **Vercel → Project Settings → Environment Variables**. Add server-side values to Preview and Production. Never use a `VITE_` prefix for secrets.

| Secret Name | Where to Get It | Purpose |
| :--- | :--- | :--- |
| `APP_URL` | Your deployed HTTPS URL (e.g. `https://...run.app`) | Displayed cleanly in the dashboard for MacroDroid & Meta setup. |
| `FIREBASE_PROJECT_ID` | Firebase Console -> Project settings -> General -> Project ID | Selects the Firebase project used by the server Admin SDK. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase Console -> Project settings -> Service Accounts -> Generate new private key | Full service-account JSON stored as a Vercel server-side environment variable. Never commit or share the key. |
| `CLINIC_ADMIN_EMAILS` | The clinic administrator's verified sign-in email (comma-separated) | Bootstraps the first administrator. All other staff require an active `users/{uid}` record. |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Firebase Console -> Project settings -> General -> Your apps -> Web app | Public Firebase Web App configuration used only for Firebase Authentication in the browser. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Web App configuration | Optional Firebase client configuration value. |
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

1. Create or select a Firebase project and create the Firestore database in `asia-south1` (Mumbai) before deploying.
2. Enable **Authentication -> Sign-in method -> Email/Password**. Create the administrator account and verify its email address.
3. Set `FIREBASE_PROJECT_ID` and the five `VITE_FIREBASE_*` Web App values shown in the environment table. The Web App values are public configuration, not API secrets.
4. Set `CLINIC_ADMIN_EMAILS` to the first administrator's verified email address. Do not put staff emails in this variable unless they should have full administrator access.
5. For each additional staff member, create their Firebase Authentication account, verify their email, then create `users/{uid}` in Firestore with:
   - `email`: their verified email address
   - `displayName`: their name
   - `role`: `staff`
   - `active`: `true`
   - `createdAt`: an ISO-8601 timestamp
6. For Vercel hosting, create a Firebase service account with the minimum required Firestore and Firebase Authentication permissions. Download its JSON key and store the entire JSON contents in Vercel as `FIREBASE_SERVICE_ACCOUNT_JSON` (Preview and Production). Also set `FIREBASE_PROJECT_ID=tanvi-call-assistant`. Never upload the JSON key to GitHub or expose it in the browser.
7. Deploy `firestore.rules`. These rules deliberately deny all direct browser database access. The Express API verifies Firebase ID tokens and roles, and the server Admin SDK performs database reads and writes.

**Vercel API routing:** `api/[...path].ts` sends `/api/*` requests to the existing Express application. The function disables Vercel's automatic body parser so Meta webhook signature verification receives the original raw bytes. The Vite frontend continues to be served from the static deployment.\n\n**Persistence:** Production startup now requires Firestore. It will not silently fall back to the instance-local `.data/clinic-state.json` file. The local file is retained only for non-production previews.

**Collections:** The 10 clinic collections are defined in `firebase-blueprint.json`; the server also uses an internal `_system/state` document for webhook/call idempotency keys.

---

## 5. End-to-End Verification Checklist

1. `GET /api/health` returns `200 OK` with `timezone: "Asia/Kolkata"`; `/api/dashboard/state` returns `401` without a Firebase ID token.
2. `POST /api/call-events` without `X-Tanvi-Device-Secret` returns `401 Unauthorized`.
3. `POST /api/call-events` with valid secret + opted-in caller dispatches the approved template via Meta Cloud API and logs the call.
4. Repeating the identical `POST /api/call-events` returns `409 Conflict` (duplicate rejected).
5. Patient replies on WhatsApp -> verified `POST /api/webhooks/whatsapp` saves the message, creates a `pending` enquiry in the dashboard, and sends at most **1** automatic acknowledgement inside the actual 24-hour customer-service window. A patient message does not grant ongoing business-initiated opt-in.
6. Clinic staff update the enquiry from **Pending** -> **Contacted** -> **Resolved** in the dashboard.
7. Patient replies `STOP` -> consent updates to `opted_out` and subsequent missed calls are blocked from sending WhatsApp templates.
