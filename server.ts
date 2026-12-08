import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  OPT_OUT_CONFIRMATION_MESSAGE,
  checkWhatsAppEligibility,
  detectPreferredDoctor,
  getKolkataTimeInfo,
  isOptOutMessage,
  isWithinCustomerServiceWindow,
  normalizeIndianPhone,
  selectAcknowledgementMessage,
  selectMissedCallTemplate,
  verifyHmacSignature,
} from './src/lib/clinicRules';
import type {
  CallEventInput,
  ClinicSettings,
  ConsentSource,
  ConsentStatus,
  EnquiryFollowUpStatus,
  MissedCallRecord,
  PatientEnquiry,
  WhatsAppMessage,
} from './src/types/clinic';
import { ClinicDemoStore } from './server/demoStore';
import {
  getWhatsAppConfig,
  sendWhatsAppSessionText,
  sendWhatsAppTemplate,
} from './server/whatsappClient';

dotenv.config();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const store = new ClinicDemoStore();

// Timing-safe string comparison helper
function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Authenticates incoming Android companion requests to POST /api/call-events.
 * Supports either:
 *  1. `Authorization: Bearer <device_token>` matched against authorized device tokens, OR
 *  2. `X-Tanvi-Signature: sha256=<hmac>` + `X-Tanvi-Timestamp` signed with ANDROID_DEVICE_HMAC_SECRET.
 */
function authenticateAndroidDevice(req: RawBodyRequest, deviceId: string): { ok: boolean; reason?: string } {
  const authHeader = req.header('authorization') ?? '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const hmacSecret = (process.env.ANDROID_DEVICE_HMAC_SECRET ?? '').trim();
  const signatureHeader = req.header('x-tanvi-signature');
  const timestampHeader = req.header('x-tanvi-timestamp');

  // Method 1: HMAC-SHA256 signed request with 5-minute replay protection
  if (signatureHeader && hmacSecret && req.rawBody) {
    if (timestampHeader) {
      const ts = Number.parseInt(timestampHeader, 10);
      const nowSec = Math.floor(Date.now() / 1000);
      if (Number.isNaN(ts) || Math.abs(nowSec - ts) > 300) {
        return { ok: false, reason: 'Request timestamp outside 5-minute replay window.' };
      }
    }
    const payloadToVerify = timestampHeader
      ? `${timestampHeader}.${req.rawBody.toString('utf8')}`
      : req.rawBody;
    const valid = verifyHmacSignature(payloadToVerify, signatureHeader, hmacSecret);
    if (valid) return { ok: true };
    return { ok: false, reason: 'Invalid X-Tanvi-Signature HMAC digest.' };
  }

  // Method 2: Device-bound Bearer token
  if (bearerMatch) {
    const providedToken = bearerMatch[1].trim();
    const expectedToken = store.deviceTokens.get(deviceId);
    if (expectedToken && timingSafeEqualString(providedToken, expectedToken)) {
      return { ok: true };
    }
    return { ok: false, reason: 'Unauthorized device token for supplied deviceId.' };
  }

  return {
    ok: false,
    reason:
      'Missing Android device credentials. Supply Authorization: Bearer <token> or X-Tanvi-Signature.',
  };
}

/**
 * Core missed-call processing pipeline shared by POST /api/call-events and Test-Mode simulator.
 */
async function processMissedCallEvent(
  input: CallEventInput,
  options: { isDemoSimulation: boolean; actorLabel: string }
): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  if (!input.eventId || typeof input.eventId !== 'string' || input.eventId.length > 128) {
    return { status: 400, body: { error: 'Valid eventId string (max 128 chars) is required.' } };
  }
  if (!input.deviceId || typeof input.deviceId !== 'string' || input.deviceId.length > 128) {
    return { status: 400, body: { error: 'Valid deviceId string (max 128 chars) is required.' } };
  }

  // Idempotency guard against duplicate eventId submissions
  if (store.processedCallEventIds.has(input.eventId)) {
    const existing = store.calls.find((c) => c.eventId === input.eventId);
    return {
      status: 200,
      body: {
        duplicateEventId: true,
        idempotentReplay: true,
        call: existing ?? null,
      },
    };
  }

  const normalizedPhone = normalizeIndianPhone(input.callerPhone ?? '');
  if (!normalizedPhone) {
    return {
      status: 400,
      body: { error: 'Invalid callerPhone. Provide an Indian 10-digit or E.164 mobile number.' },
    };
  }

  const occurredAtDate = new Date(input.occurredAtIso || new Date().toISOString());
  if (Number.isNaN(occurredAtDate.getTime())) {
    return { status: 400, body: { error: 'Invalid occurredAtIso timestamp.' } };
  }
  const occurredAtIso = occurredAtDate.toISOString();

  const templateDecision = selectMissedCallTemplate(occurredAtIso, store.settings);
  const existingConsent = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
  const eligibility = checkWhatsAppEligibility({
    phoneNumber: normalizedPhone,
    occurredAtIso,
    consent: existingConsent,
    recentCalls: store.calls,
    duplicateSuppressionMinutes: store.settings.duplicateSuppressionMinutes,
  });

  const callerName =
    input.callerName?.trim() ||
    existingConsent?.patientName ||
    store.patients.find((p) => p.phoneNumber === normalizedPhone)?.displayName ||
    `Caller ${normalizedPhone.slice(-4)}`;

  let whatsappStatus: MissedCallRecord['whatsappStatus'] = 'blocked_no_opt_in';
  let whatsappMessageId: string | null = null;
  let callStatus: MissedCallRecord['callStatus'] = 'missed_unanswered';

  if (eligibility.eligible) {
    const sendResult = await sendWhatsAppTemplate({
      toPhoneE164: normalizedPhone,
      templateName: templateDecision.templateName,
      previewBody: templateDecision.body,
    });

    whatsappStatus = sendResult.ok
      ? sendResult.deliveryStatus === 'sent_test_mode'
        ? 'sent_test_mode'
        : 'delivered'
      : 'failed';

    // Ensure conversation thread exists
    let conversation = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
    if (!conversation) {
      conversation = {
        id: `conv_${crypto.randomBytes(5).toString('hex')}`,
        phoneNumber: normalizedPhone,
        patientName: callerName,
        lastMessageAtIso: occurredAtIso,
        lastInboundAtIso: null,
        lastMessagePreview: templateDecision.body.split('\n')[0] ?? 'Missed call follow-up sent',
        autoAckSentForLatestCycle: false,
        unreadCount: 0,
        scenario: templateDecision.scenario,
        consentStatus: existingConsent?.status ?? 'opted_in',
        isDemoRecord: options.isDemoSimulation,
      };
      store.conversations.unshift(conversation);
    } else {
      conversation.lastMessageAtIso = occurredAtIso;
      conversation.lastMessagePreview =
        templateDecision.body.split('\n')[0] ?? 'Missed call follow-up sent';
      conversation.scenario = templateDecision.scenario;
      // Reset acknowledgement latch for this fresh missed-call follow-up cycle
      conversation.autoAckSentForLatestCycle = false;
    }

    const msgId = `msg_${crypto.randomBytes(5).toString('hex')}`;
    whatsappMessageId = msgId;

    const newMsg: WhatsAppMessage = {
      id: msgId,
      wamid: sendResult.wamid,
      conversationId: conversation.id,
      phoneNumber: normalizedPhone,
      direction: 'outbound',
      kind:
        templateDecision.scenario === 'sunday_closed'
          ? 'template_sunday_closed'
          : 'template_weekday_missed',
      templateName: templateDecision.templateName,
      body: templateDecision.body,
      timestampIso: new Date().toISOString(),
      deliveryStatus: sendResult.deliveryStatus,
      failureReason: sendResult.failureReason,
      retryCount: sendResult.retryCount,
      mode: sendResult.mode,
      isDemoRecord: options.isDemoSimulation,
    };
    store.messages.unshift(newMsg);
  } else {
    if (eligibility.reason === 'suppressed_duplicate') {
      whatsappStatus = 'suppressed_duplicate';
      callStatus = 'duplicate_suppressed';
    } else if (eligibility.reason === 'blocked_opted_out') {
      whatsappStatus = 'blocked_opted_out';
    } else {
      whatsappStatus = 'blocked_no_opt_in';
    }
  }

  // Upsert patient directory record
  const existingPatient = store.patients.find((p) => p.phoneNumber === normalizedPhone);
  if (existingPatient) {
    existingPatient.totalMissedCalls += 1;
    existingPatient.lastContactAt = occurredAtIso;
  } else {
    store.patients.unshift({
      id: `pat_${crypto.randomBytes(5).toString('hex')}`,
      phoneNumber: normalizedPhone,
      displayName: callerName,
      preferredDoctor: null,
      totalMissedCalls: 1,
      lastContactAt: occurredAtIso,
      isDemoRecord: options.isDemoSimulation,
    });
  }

  // Record missed call
  const callRecord: MissedCallRecord = {
    id: `call_${crypto.randomBytes(5).toString('hex')}`,
    eventId: input.eventId,
    deviceId: input.deviceId,
    callerPhone: normalizedPhone,
    callerName,
    timestampIso: occurredAtIso,
    weekday: templateDecision.weekday,
    isSunday: templateDecision.isSunday,
    callStatus,
    whatsappStatus,
    whatsappMessageId,
    enquiryId: null,
    enquiryStatus: 'no_reply_yet',
    scenario: templateDecision.scenario,
    complianceNote: eligibility.complianceNote,
    isDemoRecord: options.isDemoSimulation,
  };

  store.processedCallEventIds.add(input.eventId);
  store.calls.unshift(callRecord);

  // Update companion device stats if non-simulated heartbeat
  const matchedDevice = store.devices.find((d) => d.id === input.deviceId);
  if (matchedDevice && !options.isDemoSimulation) {
    matchedDevice.lastHeartbeatAt = new Date().toISOString();
    matchedDevice.eventsSubmittedCount += 1;
  }

  store.addActivity(
    options.actorLabel,
    `Missed call processed (${templateDecision.weekday})`,
    'call_event',
    `${normalizedPhone} — ${whatsappStatus.replace(/_/g, ' ')} (${eligibility.complianceNote})`,
    options.isDemoSimulation
  );

  return {
    status: 201,
    body: {
      accepted: true,
      call: callRecord,
      eligibility,
      templateScenario: templateDecision.scenario,
    },
  };
}

/**
 * Processes an inbound patient WhatsApp reply (from Meta webhook or test simulator):
 * - Idempotent on WhatsApp message ID (wamid)
 * - Detects STOP/opt-out keywords immediately
 * - Saves conversation + enquiry record
 * - Sends at most ONE automatic acknowledgement inside the 24-hour customer service window
 */
async function processInboundWhatsAppMessage(params: {
  wamid: string;
  fromPhoneRaw: string;
  textBody: string;
  timestampIso: string;
  isDemoSimulation: boolean;
}): Promise<{
  idempotentReplay: boolean;
  optedOut: boolean;
  autoAckSent: boolean;
  enquiry: PatientEnquiry | null;
}> {
  if (store.processedWebhookMessageIds.has(params.wamid)) {
    return { idempotentReplay: true, optedOut: false, autoAckSent: false, enquiry: null };
  }
  store.processedWebhookMessageIds.add(params.wamid);

  const normalizedPhone = normalizeIndianPhone(params.fromPhoneRaw) ?? params.fromPhoneRaw;
  const cleanText = params.textBody.trim().slice(0, 2000);
  const timestampIso = new Date(params.timestampIso).toISOString();
  const timeInfo = getKolkataTimeInfo(timestampIso);

  let consent = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
  let conversation = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
  const callerName =
    consent?.patientName ?? conversation?.patientName ?? `Patient ${normalizedPhone.slice(-4)}`;

  if (!conversation) {
    conversation = {
      id: `conv_${crypto.randomBytes(5).toString('hex')}`,
      phoneNumber: normalizedPhone,
      patientName: callerName,
      lastMessageAtIso: timestampIso,
      lastInboundAtIso: timestampIso,
      lastMessagePreview: cleanText.slice(0, 140),
      autoAckSentForLatestCycle: false,
      unreadCount: 1,
      scenario: timeInfo.isSunday ? 'sunday_closed' : 'weekday_missed',
      consentStatus: consent?.status ?? 'opted_in',
      isDemoRecord: params.isDemoSimulation,
    };
    store.conversations.unshift(conversation);
  } else {
    conversation.lastMessageAtIso = timestampIso;
    conversation.lastInboundAtIso = timestampIso;
    conversation.lastMessagePreview = cleanText.slice(0, 140);
    conversation.unreadCount += 1;
  }

  // Save incoming patient message
  const inboundMsg: WhatsAppMessage = {
    id: `msg_${crypto.randomBytes(5).toString('hex')}`,
    wamid: params.wamid,
    conversationId: conversation.id,
    phoneNumber: normalizedPhone,
    direction: 'inbound',
    kind: 'patient_reply',
    templateName: null,
    body: cleanText,
    timestampIso,
    deliveryStatus: 'received',
    failureReason: null,
    retryCount: 0,
    mode: getWhatsAppConfig().mode,
    isDemoRecord: params.isDemoSimulation,
  };
  store.messages.unshift(inboundMsg);

  // Handle STOP / opt-out immediately
  if (isOptOutMessage(cleanText)) {
    if (consent) {
      consent.status = 'opted_out';
      consent.source = 'whatsapp_stop_keyword';
      consent.optedOutAt = timestampIso;
      consent.notes = `Patient replied "${cleanText}" via WhatsApp. Automated messages halted.`;
    } else {
      consent = {
        id: `consent_${crypto.randomBytes(5).toString('hex')}`,
        phoneNumber: normalizedPhone,
        patientName: callerName,
        status: 'opted_out',
        source: 'whatsapp_stop_keyword',
        documentedAt: null,
        optedOutAt: timestampIso,
        recordedBy: 'WhatsApp Webhook',
        notes: `Patient replied "${cleanText}" via WhatsApp. Automated messages halted.`,
        isDemoRecord: params.isDemoSimulation,
      };
      store.consentRecords.unshift(consent);
    }
    conversation.consentStatus = 'opted_out';

    const confirmRes = await sendWhatsAppSessionText({
      toPhoneE164: normalizedPhone,
      body: OPT_OUT_CONFIRMATION_MESSAGE,
    });
    store.messages.unshift({
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      wamid: confirmRes.wamid,
      conversationId: conversation.id,
      phoneNumber: normalizedPhone,
      direction: 'outbound',
      kind: 'opt_out_confirmation',
      templateName: null,
      body: OPT_OUT_CONFIRMATION_MESSAGE,
      timestampIso: new Date().toISOString(),
      deliveryStatus: confirmRes.deliveryStatus,
      failureReason: confirmRes.failureReason,
      retryCount: confirmRes.retryCount,
      mode: confirmRes.mode,
      isDemoRecord: params.isDemoSimulation,
    });

    store.addActivity(
      'WhatsApp Webhook',
      'Patient opted out via STOP keyword',
      'consent',
      `${normalizedPhone} marked opted_out; future automated templates blocked.`,
      params.isDemoSimulation
    );

    return { idempotentReplay: false, optedOut: true, autoAckSent: false, enquiry: null };
  }

  // Patient initiated/replied on WhatsApp -> document opt-in if not already opted out
  if (!consent) {
    consent = {
      id: `consent_${crypto.randomBytes(5).toString('hex')}`,
      phoneNumber: normalizedPhone,
      patientName: callerName,
      status: 'opted_in',
      source: 'patient_whatsapp_initiation',
      documentedAt: timestampIso,
      optedOutAt: null,
      recordedBy: 'WhatsApp Webhook',
      notes: 'Patient replied directly via WhatsApp Business messaging.',
      isDemoRecord: params.isDemoSimulation,
    };
    store.consentRecords.unshift(consent);
    conversation.consentStatus = 'opted_in';
  }

  // Create or link patient enquiry
  const latestCall = store.calls.find((c) => c.callerPhone === normalizedPhone);
  const preferredDoctor = detectPreferredDoctor(cleanText);
  const enquiry: PatientEnquiry = {
    id: `enq_${crypto.randomBytes(5).toString('hex')}`,
    callerPhone: normalizedPhone,
    callerName,
    conversationId: conversation.id,
    callId: latestCall?.id ?? null,
    purpose: cleanText,
    preferredDoctor,
    receivedAtIso: timestampIso,
    receivedWeekday: timeInfo.weekday,
    followUpStatus: 'open',
    autoAckSent: false,
    staffNotes: timeInfo.isSunday
      ? 'Sunday enquiry — review and contact patient on Monday.'
      : 'Received via WhatsApp — pending front desk review.',
    updatedAtIso: timestampIso,
    isDemoRecord: params.isDemoSimulation,
  };
  store.enquiries.unshift(enquiry);

  if (latestCall) {
    latestCall.enquiryId = enquiry.id;
    latestCall.enquiryStatus = 'open';
  }

  // Send AT MOST ONE automatic acknowledgement inside the 24-hour customer service window
  let autoAckSent = false;
  const windowCheck = isWithinCustomerServiceWindow(conversation.lastInboundAtIso, timestampIso);
  if (!conversation.autoAckSentForLatestCycle && windowCheck.isOpen) {
    const ackSelection = selectAcknowledgementMessage(timestampIso, store.settings);
    const ackResult = await sendWhatsAppSessionText({
      toPhoneE164: normalizedPhone,
      body: ackSelection.body,
    });

    store.messages.unshift({
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      wamid: ackResult.wamid,
      conversationId: conversation.id,
      phoneNumber: normalizedPhone,
      direction: 'outbound',
      kind: ackSelection.scenario === 'sunday_closed' ? 'auto_ack_sunday' : 'auto_ack_weekday',
      templateName: null,
      body: ackSelection.body,
      timestampIso: new Date().toISOString(),
      deliveryStatus: ackResult.deliveryStatus,
      failureReason: ackResult.failureReason,
      retryCount: ackResult.retryCount,
      mode: ackResult.mode,
      isDemoRecord: params.isDemoSimulation,
    });

    conversation.autoAckSentForLatestCycle = true;
    enquiry.autoAckSent = true;
    autoAckSent = true;
  }

  store.addActivity(
    'WhatsApp Webhook',
    'Patient enquiry captured',
    'enquiry',
    `${normalizedPhone} (${timeInfo.weekday}) — ${autoAckSent ? '1 auto-acknowledgement sent' : 'saved without duplicate acknowledgement'}`,
    params.isDemoSimulation
  );

  return { idempotentReplay: false, optedOut: false, autoAckSent, enquiry };
}

async function startServer() {
  const app = express();
  const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);

  // Capture raw request bytes for cryptographic HMAC-SHA256 webhook & Android verification
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  // Basic security headers (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. HEALTH & DASHBOARD STATE
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    const waConfig = getWhatsAppConfig();
    const kolkata = getKolkataTimeInfo(new Date());
    res.json({
      status: 'ok',
      service: 'tanvi-call-assistant',
      timezone: 'Asia/Kolkata',
      kolkataTime: kolkata.formattedDateTime,
      whatsappMode: waConfig.mode,
      firebaseConnected: false,
      androidDeviceVerifiedOnHandset: false,
    });
  });

  app.get('/api/dashboard/state', (_req, res) => {
    res.json(store.getDashboardState());
  });

  // ---------------------------------------------------------------------------
  // 2. ANDROID COMPANION CALL-EVENT ENDPOINT
  // ---------------------------------------------------------------------------
  app.post('/api/call-events', async (req: RawBodyRequest, res: Response) => {
    const body = (req.body ?? {}) as Partial<CallEventInput>;
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';

    if (!deviceId) {
      res.status(400).json({ error: 'deviceId is required.' });
      return;
    }

    const authCheck = authenticateAndroidDevice(req, deviceId);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.reason ?? 'Unauthorized Android device.' });
      return;
    }

    const result = await processMissedCallEvent(
      {
        eventId: String(body.eventId ?? ''),
        deviceId,
        callerPhone: String(body.callerPhone ?? ''),
        callerName: typeof body.callerName === 'string' ? body.callerName : undefined,
        occurredAtIso: String(body.occurredAtIso ?? new Date().toISOString()),
        callState: body.callState,
        ringDurationSeconds: body.ringDurationSeconds,
      },
      { isDemoSimulation: false, actorLabel: `Android Device (${deviceId})` }
    );

    res.status(result.status).json(result.body);
  });

  // ---------------------------------------------------------------------------
  // 3. OFFICIAL META WHATSAPP WEBHOOK (VERIFICATION + EVENTS)
  // ---------------------------------------------------------------------------
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const mode = String(req.query['hub.mode'] ?? '');
    const token = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');
    const waConfig = getWhatsAppConfig();

    if (
      mode === 'subscribe' &&
      token.length > 0 &&
      timingSafeEqualString(token, waConfig.webhookVerifyToken)
    ) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }

    res.status(403).json({ error: 'Webhook verification failed.' });
  });

  app.post('/api/webhooks/whatsapp', async (req: RawBodyRequest, res: Response) => {
    const waConfig = getWhatsAppConfig();
    const signatureHeader = req.header('x-hub-signature-256');

    // Always validate X-Hub-Signature-256 when WHATSAPP_APP_SECRET is configured
    if (waConfig.appSecret) {
      const valid = verifyHmacSignature(req.rawBody ?? Buffer.alloc(0), signatureHeader, waConfig.appSecret);
      if (!valid) {
        res.status(401).json({ error: 'Invalid X-Hub-Signature-256 webhook signature.' });
        return;
      }
    } else if (waConfig.mode === 'live') {
      res.status(500).json({ error: 'WHATSAPP_APP_SECRET is required in live mode.' });
      return;
    }

    const payload = req.body as {
      object?: string;
      entry?: Array<{
        changes?: Array<{
          field?: string;
          value?: {
            messages?: Array<{
              id?: string;
              from?: string;
              timestamp?: string;
              type?: string;
              text?: { body?: string };
            }>;
            statuses?: Array<{
              id?: string;
              status?: 'sent' | 'delivered' | 'read' | 'failed';
              timestamp?: string;
              errors?: Array<{ code?: number; title?: string; message?: string }>;
            }>;
          };
        }>;
      }>;
    };

    if (payload?.object !== 'whatsapp_business_account') {
      res.status(400).json({ error: 'Unsupported webhook object type.' });
      return;
    }

    let processedMessages = 0;
    let processedStatuses = 0;

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        // Handle delivery status updates (sent, delivered, read, failed)
        for (const st of value.statuses ?? []) {
          if (!st.id || !st.status) continue;
          const targetMsg = store.messages.find((m) => m.wamid === st.id);
          if (targetMsg) {
            targetMsg.deliveryStatus = st.status;
            if (st.status === 'failed' && st.errors?.length) {
              const err = st.errors[0];
              targetMsg.failureReason = `${err.title ?? 'Delivery failed'} (${err.code ?? 'unknown'})`;
            }
            const linkedCall = store.calls.find((c) => c.whatsappMessageId === targetMsg.id);
            if (linkedCall && (st.status === 'delivered' || st.status === 'read' || st.status === 'failed')) {
              linkedCall.whatsappStatus = st.status;
            }
            processedStatuses += 1;
          }
        }

        // Handle incoming patient messages
        for (const msg of value.messages ?? []) {
          if (!msg.id || !msg.from) continue;
          const textBody =
            msg.type === 'text' && msg.text?.body
              ? msg.text.body
              : `[Non-text WhatsApp message: ${msg.type ?? 'unknown'}]`;
          const tsIso = msg.timestamp
            ? new Date(Number.parseInt(msg.timestamp, 10) * 1000).toISOString()
            : new Date().toISOString();

          await processInboundWhatsAppMessage({
            wamid: msg.id,
            fromPhoneRaw: msg.from,
            textBody,
            timestampIso: tsIso,
            isDemoSimulation: waConfig.mode === 'test',
          });
          processedMessages += 1;
        }
      }
    }

    res.status(200).json({
      received: true,
      processedMessages,
      processedStatuses,
    });
  });

  // ---------------------------------------------------------------------------
  // 4. OFFICIAL TEMPLATE SEND ENDPOINT (COMPLIANCE-GUARDED)
  // ---------------------------------------------------------------------------
  app.post('/api/whatsapp/send-template', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      phoneNumber?: string;
      templateType?: 'sunday_closed' | 'weekday_missed';
    };

    const normalizedPhone = normalizeIndianPhone(String(body.phoneNumber ?? ''));
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Valid E.164 or 10-digit Indian phoneNumber is required.' });
      return;
    }

    const consent = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
    if (!consent || consent.status !== 'opted_in') {
      res.status(403).json({
        error:
          consent?.status === 'opted_out'
            ? 'Blocked: Patient has opted out of WhatsApp messages.'
            : 'Blocked: No documented WhatsApp opt-in exists for this number.',
      });
      return;
    }

    const isSundayTemplate = body.templateType === 'sunday_closed';
    const templateName = isSundayTemplate
      ? store.settings.templates.sundayClosedTemplateName
      : store.settings.templates.weekdayMissedTemplateName;
    const messageBody = isSundayTemplate
      ? store.settings.templates.sundayClosedMessage
      : store.settings.templates.weekdayMissedMessage;

    const sendRes = await sendWhatsAppTemplate({
      toPhoneE164: normalizedPhone,
      templateName,
      previewBody: messageBody,
    });

    let conversation = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
    if (!conversation) {
      conversation = {
        id: `conv_${crypto.randomBytes(5).toString('hex')}`,
        phoneNumber: normalizedPhone,
        patientName: consent.patientName,
        lastMessageAtIso: new Date().toISOString(),
        lastInboundAtIso: null,
        lastMessagePreview: messageBody.split('\n')[0] ?? 'Approved template sent',
        autoAckSentForLatestCycle: false,
        unreadCount: 0,
        scenario: isSundayTemplate ? 'sunday_closed' : 'weekday_missed',
        consentStatus: consent.status,
        isDemoRecord: sendRes.mode === 'test',
      };
      store.conversations.unshift(conversation);
    }

    const msgRecord: WhatsAppMessage = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      wamid: sendRes.wamid,
      conversationId: conversation.id,
      phoneNumber: normalizedPhone,
      direction: 'outbound',
      kind: 'staff_manual_template',
      templateName,
      body: messageBody,
      timestampIso: new Date().toISOString(),
      deliveryStatus: sendRes.deliveryStatus,
      failureReason: sendRes.failureReason,
      retryCount: sendRes.retryCount,
      mode: sendRes.mode,
      isDemoRecord: sendRes.mode === 'test',
    };
    store.messages.unshift(msgRecord);

    store.addActivity(
      'Clinic Admin',
      `Approved template dispatched (${sendRes.mode} mode)`,
      'whatsapp',
      `${templateName} -> ${normalizedPhone} (${sendRes.deliveryStatus})`,
      sendRes.mode === 'test'
    );

    res.status(sendRes.ok ? 200 : 502).json({
      ok: sendRes.ok,
      message: msgRecord,
      mode: sendRes.mode,
    });
  });

  // ---------------------------------------------------------------------------
  // 5. CLEARLY LABELLED TEST-MODE WORKFLOW HARNESS (FOR DASHBOARD VERIFICATION)
  // ---------------------------------------------------------------------------
  app.post('/api/test/simulate-call', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      callerPhone?: string;
      callerName?: string;
      scenarioOverride?: 'sunday_ist' | 'weekday_ist' | 'now_ist';
      ensureOptIn?: boolean;
    };

    const normalizedPhone = normalizeIndianPhone(String(body.callerPhone ?? ''));
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (e.g. 9848012345).' });
      return;
    }

    // Optional test toggle to register or clear consent before testing compliance gate
    if (typeof body.ensureOptIn === 'boolean') {
      const existingConsent = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
      if (body.ensureOptIn) {
        if (existingConsent) {
          existingConsent.status = 'opted_in';
          existingConsent.source = 'front_desk_registration';
          existingConsent.documentedAt = new Date().toISOString();
          existingConsent.optedOutAt = null;
        } else {
          store.consentRecords.unshift({
            id: `consent_${crypto.randomBytes(5).toString('hex')}`,
            phoneNumber: normalizedPhone,
            patientName: body.callerName?.trim() || `Demo Caller ${normalizedPhone.slice(-4)}`,
            status: 'opted_in',
            source: 'front_desk_registration',
            documentedAt: new Date().toISOString(),
            optedOutAt: null,
            recordedBy: 'Test Simulator (Demo)',
            notes: 'Demo opt-in created during test simulation.',
            isDemoRecord: true,
          });
        }
      } else if (existingConsent && existingConsent.status === 'opted_in') {
        existingConsent.status = 'no_consent';
        existingConsent.source = 'none_recorded';
        existingConsent.documentedAt = null;
      }
    }

    // Choose deterministic Sunday IST or Weekday IST timestamp when requested
    let occurredAtIso = new Date().toISOString();
    if (body.scenarioOverride === 'sunday_ist') {
      // Next/recent Sunday 11:15 AM IST (05:45 UTC)
      occurredAtIso = '2026-11-29T05:45:00.000Z';
    } else if (body.scenarioOverride === 'weekday_ist') {
      // Monday 11:15 AM IST (05:45 UTC)
      occurredAtIso = '2026-11-30T05:45:00.000Z';
    }

    const result = await processMissedCallEvent(
      {
        eventId: `test_evt_${crypto.randomBytes(6).toString('hex')}`,
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: normalizedPhone,
        callerName: body.callerName?.trim()
          ? `${body.callerName.trim()} (Demo)`
          : undefined,
        occurredAtIso,
        callState: 'MISSED',
      },
      { isDemoSimulation: true, actorLabel: 'Test Simulator (Demo Mode)' }
    );

    res.status(result.status).json(result.body);
  });

  app.post('/api/test/simulate-reply', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      phoneNumber?: string;
      messageText?: string;
      scenarioOverride?: 'sunday_ist' | 'weekday_ist' | 'now_ist';
    };

    const normalizedPhone = normalizeIndianPhone(String(body.phoneNumber ?? ''));
    const messageText = String(body.messageText ?? '').trim();

    if (!normalizedPhone || !messageText) {
      res.status(400).json({ error: 'Both phoneNumber and messageText are required.' });
      return;
    }

    let timestampIso = new Date().toISOString();
    if (body.scenarioOverride === 'sunday_ist') {
      timestampIso = '2026-11-29T06:00:00.000Z';
    } else if (body.scenarioOverride === 'weekday_ist') {
      timestampIso = '2026-11-30T06:00:00.000Z';
    }

    const outcome = await processInboundWhatsAppMessage({
      wamid: `wamid.TEST.IN.${crypto.randomBytes(6).toString('hex')}`,
      fromPhoneRaw: normalizedPhone,
      textBody: messageText,
      timestampIso,
      isDemoSimulation: true,
    });

    res.status(200).json({ ok: true, ...outcome });
  });

  // ---------------------------------------------------------------------------
  // 6. ADMIN CRUD ROUTES (ENQUIRIES, CONSENT, SETTINGS, DEVICE TOKENS)
  // ---------------------------------------------------------------------------
  app.patch('/api/enquiries/:id', (req: Request, res: Response) => {
    const enquiry = store.enquiries.find((e) => e.id === req.params.id);
    if (!enquiry) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }

    const body = (req.body ?? {}) as {
      followUpStatus?: EnquiryFollowUpStatus;
      preferredDoctor?: string;
      staffNotes?: string;
    };

    const allowedStatuses: EnquiryFollowUpStatus[] = ['open', 'pending_callback', 'completed'];
    if (body.followUpStatus && allowedStatuses.includes(body.followUpStatus)) {
      enquiry.followUpStatus = body.followUpStatus;
      const linkedCall = store.calls.find((c) => c.enquiryId === enquiry.id);
      if (linkedCall) {
        linkedCall.enquiryStatus = body.followUpStatus;
      }
    }
    if (typeof body.preferredDoctor === 'string') {
      enquiry.preferredDoctor = body.preferredDoctor.trim().slice(0, 120);
    }
    if (typeof body.staffNotes === 'string') {
      enquiry.staffNotes = body.staffNotes.trim().slice(0, 1000);
    }
    enquiry.updatedAtIso = new Date().toISOString();

    store.addActivity(
      'Clinic Admin',
      'Enquiry follow-up updated',
      'enquiry',
      `${enquiry.callerName} marked ${enquiry.followUpStatus.replace(/_/g, ' ')}.`,
      enquiry.isDemoRecord
    );

    res.json({ ok: true, enquiry });
  });

  app.post('/api/consent', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      phoneNumber?: string;
      patientName?: string;
      status?: ConsentStatus;
      source?: ConsentSource;
      notes?: string;
    };

    const normalizedPhone = normalizeIndianPhone(String(body.phoneNumber ?? ''));
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Provide a valid 10-digit Indian mobile number.' });
      return;
    }

    const allowedStatuses: ConsentStatus[] = ['opted_in', 'opted_out', 'no_consent'];
    const status: ConsentStatus = allowedStatuses.includes(body.status as ConsentStatus)
      ? (body.status as ConsentStatus)
      : 'opted_in';
    const source: ConsentSource = body.source ?? 'front_desk_registration';
    const nowIso = new Date().toISOString();

    let record = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
    if (record) {
      record.patientName = body.patientName?.trim() || record.patientName;
      record.status = status;
      record.source = source;
      record.documentedAt = status === 'opted_in' ? nowIso : record.documentedAt;
      record.optedOutAt = status === 'opted_out' ? nowIso : null;
      record.notes = (body.notes ?? '').trim().slice(0, 500);
    } else {
      record = {
        id: `consent_${crypto.randomBytes(5).toString('hex')}`,
        phoneNumber: normalizedPhone,
        patientName: body.patientName?.trim() || `Patient ${normalizedPhone.slice(-4)}`,
        status,
        source,
        documentedAt: status === 'opted_in' ? nowIso : null,
        optedOutAt: status === 'opted_out' ? nowIso : null,
        recordedBy: 'Clinic Admin',
        notes: (body.notes ?? '').trim().slice(0, 500),
        isDemoRecord: true,
      };
      store.consentRecords.unshift(record);
    }

    const conv = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
    if (conv) {
      conv.consentStatus = status;
    }

    store.addActivity(
      'Clinic Admin',
      'Consent record updated',
      'consent',
      `${normalizedPhone} -> ${status.replace(/_/g, ' ')} (${source.replace(/_/g, ' ')})`,
      true
    );

    res.status(200).json({ ok: true, consent: record });
  });

  app.patch('/api/settings', (req: Request, res: Response) => {
    const patch = (req.body ?? {}) as Partial<ClinicSettings>;

    if (Array.isArray(patch.schedule) && patch.schedule.length === 7) {
      store.settings.schedule = patch.schedule.map((d) => ({
        day: d.day,
        isOpen: d.day === 'Sunday' ? false : Boolean(d.isOpen),
        openTime: typeof d.openTime === 'string' ? d.openTime.slice(0, 5) : '',
        closeTime: typeof d.closeTime === 'string' ? d.closeTime.slice(0, 5) : '',
        hoursConfigured: Boolean(d.openTime && d.closeTime) || d.day === 'Sunday',
        note: typeof d.note === 'string' ? d.note.slice(0, 140) : '',
      }));
    }

    if (patch.templates && typeof patch.templates === 'object') {
      const t = patch.templates;
      store.settings.templates = {
        sundayClosedTemplateName:
          typeof t.sundayClosedTemplateName === 'string' && t.sundayClosedTemplateName.trim()
            ? t.sundayClosedTemplateName.trim().slice(0, 100)
            : store.settings.templates.sundayClosedTemplateName,
        weekdayMissedTemplateName:
          typeof t.weekdayMissedTemplateName === 'string' && t.weekdayMissedTemplateName.trim()
            ? t.weekdayMissedTemplateName.trim().slice(0, 100)
            : store.settings.templates.weekdayMissedTemplateName,
        sundayClosedMessage:
          typeof t.sundayClosedMessage === 'string' && t.sundayClosedMessage.trim()
            ? t.sundayClosedMessage.trim().slice(0, 1024)
            : store.settings.templates.sundayClosedMessage,
        weekdayMissedMessage:
          typeof t.weekdayMissedMessage === 'string' && t.weekdayMissedMessage.trim()
            ? t.weekdayMissedMessage.trim().slice(0, 1024)
            : store.settings.templates.weekdayMissedMessage,
        sundayAckMessage:
          typeof t.sundayAckMessage === 'string' && t.sundayAckMessage.trim()
            ? t.sundayAckMessage.trim().slice(0, 1024)
            : store.settings.templates.sundayAckMessage,
        weekdayAckMessage:
          typeof t.weekdayAckMessage === 'string' && t.weekdayAckMessage.trim()
            ? t.weekdayAckMessage.trim().slice(0, 1024)
            : store.settings.templates.weekdayAckMessage,
      };
    }

    if (
      typeof patch.duplicateSuppressionMinutes === 'number' &&
      patch.duplicateSuppressionMinutes >= 5 &&
      patch.duplicateSuppressionMinutes <= 1440
    ) {
      store.settings.duplicateSuppressionMinutes = Math.round(patch.duplicateSuppressionMinutes);
    }

    if (patch.notifications && typeof patch.notifications === 'object') {
      store.settings.notifications = {
        emailSummaryEnabled: Boolean(patch.notifications.emailSummaryEnabled),
        notifyOnDeliveryFailure: Boolean(patch.notifications.notifyOnDeliveryFailure),
        notifyOnSundayEnquiry: Boolean(patch.notifications.notifyOnSundayEnquiry),
        notifyEmail:
          typeof patch.notifications.notifyEmail === 'string'
            ? patch.notifications.notifyEmail.trim().slice(0, 120)
            : store.settings.notifications.notifyEmail,
      };
    }

    store.settings.updatedAt = new Date().toISOString();
    store.settings.updatedBy = 'Clinic Administrator';

    store.addActivity(
      'Clinic Admin',
      'Clinic settings saved',
      'settings',
      `Updated schedule/messages/suppression (${store.settings.duplicateSuppressionMinutes} min).`,
      true
    );

    res.json({ ok: true, settings: store.settings });
  });

  app.post('/api/devices/token', (req: Request, res: Response) => {
    const deviceId = String((req.body as { deviceId?: string })?.deviceId ?? 'dev_kurnool_desk_01').trim();
    const device = store.devices.find((d) => d.id === deviceId);
    if (!device) {
      res.status(404).json({ error: 'Device record not found.' });
      return;
    }

    const token = `tca_dev_${crypto.randomBytes(24).toString('hex')}`;
    store.deviceTokens.set(device.id, token);
    device.tokenHint = `${token.slice(0, 12)}...${token.slice(-4)}`;
    device.status = 'test_mode_only';
    device.verificationState = 'registered_test_only';

    store.addActivity(
      'Clinic Admin',
      'Test-mode Android device token generated',
      'device',
      `Issued bearer credential (${device.tokenHint}) for ${device.id}. Physical handset verification still pending.`,
      true
    );

    res.status(201).json({
      ok: true,
      deviceId: device.id,
      bearerTokenOneTimeDisplay: token,
      warning:
        'Copy this token now into the native Kotlin Android companion app secure storage (EncryptedSharedPreferences). It will not be shown again.',
      device,
    });
  });

  // Error handler for malformed JSON bodies
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  // ---------------------------------------------------------------------------
  // FRONTEND SERVING (VITE DEV MIDDLEWARE OR PRODUCTION DIST)
  // ---------------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tanvi Call Assistant server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start Tanvi Call Assistant server:', error);
  process.exit(1);
});
