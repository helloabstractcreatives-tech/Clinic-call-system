export interface WhatsAppRuntimeConfig {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
  apiVersion: string;
  appSecret: string;
  webhookVerifyToken: string;
  credentialsConfigured: boolean;
  webhookConfigured: boolean;
}

export function getWhatsAppConfig(): WhatsAppRuntimeConfig {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  const businessAccountId = (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET ?? '').trim();
  const webhookVerifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION ?? 'v21.0').trim();

  const credentialsConfigured = Boolean(accessToken && phoneNumberId);
  const webhookConfigured = Boolean(appSecret && webhookVerifyToken);

  return {
    accessToken,
    phoneNumberId,
    businessAccountId,
    apiVersion,
    appSecret,
    webhookVerifyToken,
    credentialsConfigured,
    webhookConfigured,
  };
}

export interface SendMessageResult {
  ok: boolean;
  wamid: string;
  deliveryStatus: 'sent' | 'failed';
  retryCount: number;
  failureReason: string | null;
  notConfigured?: boolean;
}

const MAX_RETRIES = 3;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Dispatches an approved Meta WhatsApp Business Platform template message
 * via the official Meta Graph API. Never mocks or simulates delivery.
 */
export async function sendWhatsAppTemplate(params: {
  toPhoneE164: string;
  templateName: string;
  languageCode?: string;
}): Promise<SendMessageResult> {
  const config = getWhatsAppConfig();
  if (!config.credentialsConfigured) {
    return {
      ok: false,
      wamid: '',
      deliveryStatus: 'failed',
      retryCount: 0,
      failureReason:
        'Meta WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID) are not configured on the server.',
      notConfigured: true,
    };
  }

  const recipientDigits = params.toPhoneE164.replace(/[^\d]/g, '');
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
        const wamid = responseData.messages?.[0]?.id ?? '';
        return {
          ok: true,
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
    wamid: '',
    deliveryStatus: 'failed',
    retryCount: attempt,
    failureReason: lastError,
  };
}

/**
 * Sends a single automatic acknowledgement strictly inside Meta's open 24-hour
 * customer-service window via the official Meta Graph API. Never mocks responses.
 */
export async function sendWhatsAppSessionText(params: {
  toPhoneE164: string;
  body: string;
}): Promise<SendMessageResult> {
  const config = getWhatsAppConfig();
  if (!config.credentialsConfigured) {
    return {
      ok: false,
      wamid: '',
      deliveryStatus: 'failed',
      retryCount: 0,
      failureReason:
        'Meta WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID) are not configured on the server.',
      notConfigured: true,
    };
  }

  const recipientDigits = params.toPhoneE164.replace(/[^\d]/g, '');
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
        const wamid = responseData.messages?.[0]?.id ?? '';
        return {
          ok: true,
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
    wamid: '',
    deliveryStatus: 'failed',
    retryCount: attempt,
    failureReason: lastError,
  };
}
