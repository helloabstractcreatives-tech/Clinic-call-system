# MacroDroid Setup Guide — Tanvi Call Assistant

**Clinic:** Tanvi Gastro & Skin Clinic, Kurnool, Andhra Pradesh, India  
**Handset Requirement:** Existing clinic Android phone with its regular mobile SIM and default Phone dialer. No custom APK, no Android Studio, no root, and no call forwarding.

---

## Before You Start

1. Deploy the Tanvi Call Assistant backend to a public HTTPS URL (for example, your Cloud Run / AI Studio Shared App URL).
2. In your server **Secrets / Environment Variables**, set a strong random value (at least 32 characters) for:
   - `MACRODROID_DEVICE_SECRET`
   - `MACRODROID_AUTHORIZED_DEVICE_IDS` (set to `clinic-kurnool-phone-01`)
3. Keep that exact `MACRODROID_DEVICE_SECRET` handy while setting up the phone.

---

## Step 1: Install MacroDroid on the Clinic Phone

1. Open **Google Play Store** on the clinic's Android phone.
2. Search for **MacroDroid - Device Automation** (by ArloSoft) and tap **Install**.
3. Open MacroDroid and grant the requested Phone, Call Log, and Notification permissions.

---

## Step 2: Create the Missed Call Macro

1. On the MacroDroid home screen, tap **Add Macro**.
2. At the top, set the macro name to:
   `Tanvi Missed Call Forwarder`

### Configure Trigger (Missed Call)
1. Under the red **Triggers** section, tap **+**.
2. Tap **Call/SMS** -> **Call Missed**.
3. Choose **Select Contact(s)** -> **Any Number** -> **OK**.
   *(This captures every unanswered incoming patient call without altering the clinic's normal ringtone or dialer.)*

---

## Step 3: Add the HTTP Request Action

1. Under the blue **Actions** section, tap **+**.
2. Tap **Web Interactions** -> **HTTP Request**.
3. Configure the **General** tab:
   - **Request Method:** `POST`
   - **URL:** `https://<YOUR-DEPLOYED-DOMAIN>/api/call-events`
   - **Timeout:** `30 seconds`
   - Enable **Block next actions until complete** (optional).

4. Open the **Header params** tab and add these two headers:
   - Header 1:
     - **Parameter name:** `Content-Type`
     - **Value:** `application/json`
   - Header 2:
     - **Parameter name:** `X-Tanvi-Device-Secret`
     - **Value:** `<paste your exact MACRODROID_DEVICE_SECRET>`

5. Open the **Content Body** tab:
   - **Content Type:** `application/json`
   - **Source:** `Text`
   - **Body text:** paste this exact JSON:

```json
{
  "callerPhone": "{call_number}",
  "callTimestamp": "{year}-{month_digit}-{dayofmonth}T{hour}:{minute}:{second}+05:30",
  "callStatus": "MISSED",
  "deviceId": "clinic-kurnool-phone-01"
}
```

6. Tap **OK** to save the action, then tap the **checkmark / save icon** at the bottom-right to save the macro.

---

## Step 4: Configure Background & Battery Permissions (Critical)

Android phones aggressively pause background apps unless exempted. Complete **all** steps below on the clinic handset:

1. **Disable Battery Optimization (All Android Phones):**
   - Open Android **Settings** -> **Apps** -> **MacroDroid** -> **Battery**.
   - Select **Unrestricted** (or **Don't optimize**).
2. **Keep Persistent Notification Enabled:**
   - Open MacroDroid -> **Settings** -> **Notification Bar Options** -> ensure **Show MacroDroid Icon** is turned **ON**.
3. **Brand-Specific Background Settings:**
   - **Samsung:** Settings -> Battery -> Background usage limits -> **Never sleeping apps** -> add **MacroDroid**.
   - **Xiaomi / Redmi / Poco:** Settings -> Apps -> Manage apps -> MacroDroid -> turn **Autostart** ON -> Battery saver -> **No restrictions**.
   - **OnePlus / Oppo / Realme:** Settings -> Apps -> MacroDroid -> Battery usage -> enable **Allow foreground activity**, **Allow background activity**, and **Allow auto launch**.
   - **Vivo / iQOO:** Settings -> Battery -> Background power consumption management -> MacroDroid -> **Don't restrict background power usage**.
4. **Mobile Data & Wi-Fi:**
   - Ensure the clinic phone stays connected to Wi-Fi or mobile data so MacroDroid can send the HTTPS POST immediately after a missed call.

---

## Step 5: Verify on the Clinic Phone

1. First, document opt-in for your own test mobile number under **WhatsApp Message Logs -> Consent & Opt-Out Registry** in the admin dashboard.
2. Call the clinic mobile number from that test mobile phone and let it ring until it disconnects unanswered (do not answer).
3. Within 5–10 seconds, refresh **Missed Calls** in the Tanvi Call Assistant dashboard:
   - Confirm the caller phone number, Asia/Kolkata timestamp, and weekday appear.
   - Confirm the **Device Status** page updates to **Active** with `Events Received: 1`.
   - Confirm the WhatsApp status reflects the real Meta Cloud API response (Sunday closed template on Sunday, weekday missed-call template Monday–Saturday).
4. Test a second unanswered call from the same number within 30 minutes and confirm duplicate WhatsApp suppression works.
5. Test an unanswered call from a number **without** documented opt-in and confirm WhatsApp dispatch is **Blocked — No Opt-In**.
