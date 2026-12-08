import crypto from 'node:crypto';

export interface WhatsAppRuntimeConfig {
  mode: 'test' | 'live';
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  appSecret: string;
  webhookVerifyToken: string;
  credentialsConfigured: boolean;
}

export function getWhatsAppConfig(): WhatsAppRuntimeConfig {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET ?? '').trim();
  const webhookVerifyToken = (
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? 'tanvi_clinic_verify_token_test'
  ).trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION ?? 'v21.0').trim();

  const credentialsConfigured = Boolean(accessToken && phoneNumberId && appSecret);
  const requestedLive = (process.env.WHATSAPP_MODE ?? 'test').toLowerCase() === 'live';

  return {
    mode: requestedLive && credentialsConfigured ? 'live' : 'test',
    accessToken,
    phoneNumberId,
    apiVersion,
    appSecret,
    webhookVerifyToken,
    credentialsConfigured,
  };
}

export interface SendMessageResult {
  ok: boolean;
  mode: 'test' | 'live';
  wamid: string;
  deliveryStatus: 'sent_test_mode' | 'sent' | 'failed';
  retryCount: number;
  failureReason: string | null;
}

const MAX_RETRIES = 3;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Dispatches an approved Meta WhatsApp Business Platform template message
 * using the official Cloud API Graph endpoint. Uses bounded retries on transient
 * 429/5xx errors and stays strictly in test mode until live Meta credentials are provided.
 */
export async function sendWhatsAppTemplate(params: {
  toPhoneE164: string;
  templateName: string;
  languageCode?: string;
  previewBody: string;
}): Promise<SendMessageResult> {
  const config = getWhatsAppConfig();
  const recipientDigits = params.toPhoneE164.replace(/[^\d]/g, '');

  if (config.mode === 'test') {
    const simulatedWamid = `wamid.TEST.${crypto.randomBytes(10).toString('hex')}`;
    return {
      ok: true,
      mode: 'test',
      wamid: simulatedWamid,
      deliveryStatus: 'sent_test_mode',
      retryCount: 0,
      failureReason: null,
    };
  }

  // Strictly allowlisted official Meta Graph API URL — zero SSRF risk
  const safeVersion = /^v\d+\.\d+$/.test(config.apiVersion) ? config.apiVersion : 'v21.0';
  const safePhoneId = encodeURIComponent(config.phoneNumberId);
  const endpoint = `https://graph.facebook.com/${safeVersion}/${safePhoneId}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientDigits,
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.languageCode ?? 'en' },
    },
  };

  let attempt = 0;
  let lastError = 'Unknown Meta Cloud API failure';

  while (attempt < MAX_RETRIES) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const responseData = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string; code?: number };
      };

      if (response.ok) {
        const wamid =
          responseData.messages?.[0]?.id ?? `wamid.LIVE.${crypto.randomBytes(8).toString('hex')}`;
        return {
          ok: true,
          mode: 'live',
          wamid,
          deliveryStatus: 'sent',
          retryCount: attempt,
          failureReason: null,
        };
      }

      lastError = responseData.error?.message
        ? `Meta API (${responseData.error.code ?? response.status}): ${responseData.error.message}`
        : `Meta API HTTP ${response.status}`;

      const isTransient = response.status === 429 || response.status >= 500;
      if (!isTransient) {
        break;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Network error contacting Meta Cloud API';
    }

    attempt += 1;
    if (attempt < MAX_RETRIES) {
      await sleep(250 * 2 ** (attempt - 1));
    }
  }

  return {
    ok: false,
    mode: 'live',
    wamid: `wamid.FAILED.${crypto.randomBytes(8).toString('hex')}`,
    deliveryStatus: 'failed',
    retryCount: attempt,
    failureReason: lastError,
  };
}

/**
 * Sends a free-form acknowledgement message strictly inside Meta's open 24-hour
 * customer-service window (after the patient initiated a reply).
 */
export async function sendWhatsAppSessionText(params: {
  toPhoneE164: string;
  body: string;
}): Promise<SendMessageResult> {
  const config = getWhatsAppConfig();
  const recipientDigits = params.toPhoneE164.replace(/[^\d]/g, '');

  if (config.mode === 'test') {
    const simulatedWamid = `wamid.TEST.ACK.${crypto.randomBytes(8).toString('hex')}`;
    return {
      ok: true,
      mode: 'test',
      wamid: simulatedWamid,
      deliveryStatus: 'sent_test_mode',
      retryCount: 0,
      failureReason: null,
    };
  }

  const safeVersion = /^v\d+\.\d+$/.test(config.apiVersion) ? config.apiVersion : 'v21.0';
  const safePhoneId = encodeURIComponent(config.phoneNumberId);
  const endpoint = `https://graph.facebook.com/${safeVersion}/${safePhoneId}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientDigits,
    type: 'text',
    text: {
      preview_url: false,
      body: params.body,
    },
  };

  let attempt = 0;
  let lastError = 'Unknown Meta Cloud API failure';

  while (attempt < MAX_RETRIES) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const responseData = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string; code?: number };
      };

      if (response.ok) {
        const wamid =
          responseData.messages?.[0]?.id ?? `wamid.LIVE.ACK.${crypto.randomBytes(8).toString('hex')}`;
        return {
          ok: true,
          mode: 'live',
          wamid,
          deliveryStatus: 'sent',
          retryCount: attempt,
          failureReason: null,
        };
      }

      lastError = responseData.error?.message
        ? `Meta API (${responseData.error.code ?? response.status}): ${responseData.error.message}`
        : `Meta API HTTP ${response.status}`;

      if (!(response.status === 429 || response.status >= 500)) {
        break;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Network error contacting Meta Cloud API';
    }

    attempt += 1;
    if (attempt < MAX_RETRIES) {
      await sleep(250 * 2 ** (attempt - 1));
    }
  }

  return {
    ok: false,
    mode: 'live',
    wamid: `wamid.FAILED.${crypto.randomBytes(8).toString('hex')}`,
    deliveryStatus: 'failed',
    retryCount: attempt,
    failureReason: lastError,
  };
}
