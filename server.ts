import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getAdminAuth, getAdminFirestore } from './server/firebaseAdmin';
import { createServer as createViteServer } from 'vite';
import {
  OPT_OUT_CONFIRMATION_MESSAGE,
  buildMacroDroidEventId,
  checkWhatsAppEligibility,
  detectPreferredDoctor,
  getKolkataTimeInfo,
  isOptOutMessage,
  isWithinCustomerServiceWindow,
  normalizeIndianPhone,
  parseMacroDroidTimestamp,
  selectAcknowledgementMessage,
  selectMissedCallTemplate,
  verifyHmacSignature,
  verifySharedSecret,
} from './src/lib/clinicRules';
import type {
  ClinicSettings,
  ConsentSource,
  ConsentStatus,
  EnquiryFollowUpStatus,
  MissedCallRecord,
  PatientEnquiry,
  WhatsAppMessage,
} from './src/types/clinic';
import { ClinicStore } from './server/clinicStore';
import {
  getWhatsAppConfig,
  sendWhatsAppSessionText,
  sendWhatsAppTemplate,
} from './server/whatsappClient';

dotenv.config();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

type ClinicRole = 'admin' | 'staff';

interface ClinicSessionUser {
  uid: string;
  email: string;
  displayName: string;
  role: ClinicRole;
}

interface AuthenticatedRequest extends Request {
  clinicUser?: ClinicSessionUser;
}

async function authenticateClinicRequest(
  req: Request,
  res: Response,
  next: NextFunction,
  requiredRole: 'staff' | 'admin'
): Promise<void> {
  const authorization = req.header('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    res.status(401).json({ error: 'Sign in with an authorised clinic account to continue.' });
    return;
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(match[1]);
    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'A verified clinic email address is required.' });
      return;
    }

    const adminEmails = new Set(
      (process.env.CLINIC_ADMIN_EMAILS ?? '')
        .split(',')
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean)
    );

    let role: ClinicRole | null = null;
    let displayName = typeof decoded.name === 'string' ? decoded.name : email;

    if (adminEmails.has(email)) {
      role = 'admin';
    } else {
      const userSnapshot = await getAdminFirestore().collection('users').doc(decoded.uid).get();
      const profile = userSnapshot.data();
      if (
        userSnapshot.exists &&
        profile?.active === true &&
        (profile.role === 'admin' || profile.role === 'staff')
      ) {
        role = profile.role;
        if (typeof profile.displayName === 'string' && profile.displayName.trim()) {
          displayName = profile.displayName.trim();
        }
      }
    }

    if (!role) {
      res.status(403).json({ error: 'This account is not authorised for the clinic dashboard.' });
      return;
    }
    if (requiredRole === 'admin' && role !== 'admin') {
      res.status(403).json({ error: 'Administrator permission is required for this action.' });
      return;
    }

    (req as AuthenticatedRequest).clinicUser = {
      uid: decoded.uid,
      email,
      displayName,
      role,
    };
    next();
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (String(code).startsWith('auth/')) {
      res.status(401).json({ error: 'Your session has expired. Sign in again.' });
      return;
    }
    console.error('Clinic authentication failed:', error);
    res.status(503).json({ error: 'Firebase Authentication is temporarily unavailable.' });
  }
}

function requireClinicStaff(req: Request, res: Response, next: NextFunction): void {
  void authenticateClinicRequest(req, res, next, 'staff');
}

function requireClinicAdmin(req: Request, res: Response, next: NextFunction): void {
  void authenticateClinicRequest(req, res, next, 'admin');
}

const store = new ClinicStore();
const processingCallEventIds = new Set<string>();

function resolveRequestBaseUrl(req: Request): string {
  const proto = req.header('x-forwarded-proto') || req.protocol || 'https';
  const host = req.header('x-forwarded-host') || req.header('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

/**
 * Verifies same-origin header on dashboard mutation routes to prevent cross-site requests.
 */
function requireSameOriginMutation(req: Request, res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  const host = req.header('x-forwarded-host') || req.header('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        res.status(403).json({ error: 'Cross-origin mutation rejected.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }
  next();
}

/**
 * Authenticates MacroDroid POST /api/call-events requests using a custom HTTP header
 * (`X-Tanvi-Device-Secret`) verified in constant time against server secret
 * `process.env.MACRODROID_DEVICE_SECRET`, plus optional deviceId allowlist.
 */
function authenticateMacroDroidRequest(
  req: Request,
  deviceId: string
): { ok: boolean; status?: number; error?: string } {
  const expectedSecret = (process.env.MACRODROID_DEVICE_SECRET ?? '').trim();
  if (!expectedSecret) {
    return {
      ok: false,
      status: 503,
      error:
        'Server MACRODROID_DEVICE_SECRET is not configured. Add it in server Secrets before enabling MacroDroid.',
    };
  }

  const providedSecret =
    req.header('x-tanvi-device-secret') ?? req.header('x-device-secret') ?? '';

  if (!verifySharedSecret(providedSecret, expectedSecret)) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized MacroDroid request: invalid or missing X-Tanvi-Device-Secret header.',
    };
  }

  const allowedDevicesRaw = (process.env.MACRODROID_AUTHORIZED_DEVICE_IDS ?? '').trim();
  if (allowedDevicesRaw) {
    const allowedSet = new Set(
      allowedDevicesRaw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    );
    if (!allowedSet.has(deviceId)) {
      return {
        ok: false,
        status: 403,
        error: `Device "${deviceId}" is not in MACRODROID_AUTHORIZED_DEVICE_IDS.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Processes an authentic inbound patient WhatsApp reply from the verified Meta webhook:
 * - Idempotent on Meta WhatsApp message ID (`wamid`)
 * - Handles STOP / opt-out keywords immediately
 * - Saves conversation + patient enquiry (`pending`)
 * - Sends at most ONE real automatic acknowledgement inside Meta's 24-hour service window
 */
async function processInboundWhatsAppMessage(params: {
  wamid: string;
  fromPhoneRaw: string;
  textBody: string;
  timestampIso: string;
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
  const parsedTimestamp = new Date(params.timestampIso);
  const timestampIso = Number.isNaN(parsedTimestamp.getTime()) ? new Date().toISOString() : parsedTimestamp.toISOString();
  const timeInfo = getKolkataTimeInfo(timestampIso);

  let consent = store.consentRecords.find((c) => c.phoneNumber === normalizedPhone);
  let conversation = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
  const callerName =
    consent?.patientName ?? conversation?.patientName ?? `Caller ${normalizedPhone.slice(-4)}`;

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
      consentStatus: consent?.status ?? 'no_consent',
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
  };
  store.messages.unshift(inboundMsg);

  // Handle STOP / opt-out immediately
  if (isOptOutMessage(cleanText)) {
    if (consent) {
      consent.status = 'opted_out';
      consent.source = 'whatsapp_stop_keyword';
      consent.optedOutAt = timestampIso;
      consent.notes = `Patient replied "${cleanText}" via WhatsApp. Automated messages stopped.`;
    } else {
      consent = {
        id: `consent_${crypto.randomBytes(5).toString('hex')}`,
        phoneNumber: normalizedPhone,
        patientName: callerName,
        status: 'opted_out',
        source: 'whatsapp_stop_keyword',
        documentedAt: null,
        optedOutAt: timestampIso,
        recordedBy: 'Meta WhatsApp Webhook',
        notes: `Patient replied "${cleanText}" via WhatsApp. Automated messages stopped.`,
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
      wamid: confirmRes.wamid || `failed_${crypto.randomBytes(6).toString('hex')}`,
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
    });

    store.addActivity(
      'Meta WhatsApp Webhook',
      'Patient opted out via STOP keyword',
      'consent',
      `${normalizedPhone} marked opted_out; future automated templates blocked.`
    );

    await store.flush();
    return { idempotentReplay: false, optedOut: true, autoAckSent: false, enquiry: null };
  }

  // A patient-initiated conversation permits a reply inside the 24-hour
  // customer-service window, but does not grant ongoing business-initiated opt-in.
  // Only a separately documented clinic consent record can authorise future templates.

  // Save structured patient enquiry (default status: pending)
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
    followUpStatus: 'pending',
    autoAckSent: false,
    staffNotes: timeInfo.isSunday
      ? 'Sunday enquiry — review and contact patient on Monday.'
      : '',
    updatedAtIso: timestampIso,
  };
  store.enquiries.unshift(enquiry);

  if (latestCall) {
    latestCall.enquiryId = enquiry.id;
    latestCall.enquiryStatus = 'pending';
  }

  // Send AT MOST ONE real automatic acknowledgement inside Meta's 24-hour customer service window
  let autoAckSent = false;
  const windowCheck = isWithinCustomerServiceWindow(conversation.lastInboundAtIso, new Date().toISOString());
  if (!conversation.autoAckSentForLatestCycle && windowCheck.isOpen) {
    const ackSelection = selectAcknowledgementMessage(timestampIso, store.settings);
    const ackResult = await sendWhatsAppSessionText({
      toPhoneE164: normalizedPhone,
      body: ackSelection.body,
    });

    store.messages.unshift({
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      wamid: ackResult.wamid || `failed_${crypto.randomBytes(6).toString('hex')}`,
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
    });

    if (ackResult.ok) {
      conversation.autoAckSentForLatestCycle = true;
      enquiry.autoAckSent = true;
      autoAckSent = true;
    }
  }

  store.addActivity(
    'Meta WhatsApp Webhook',
    'Patient enquiry captured',
    'enquiry',
    `${normalizedPhone} (${timeInfo.weekday}) — ${autoAckSent ? '1 automatic acknowledgement sent via Meta Cloud API' : 'saved (acknowledgement not re-sent)'}`
  );

  await store.flush();
  return { idempotentReplay: false, optedOut: false, autoAckSent, enquiry };
}

export async function createExpressApp(
  options: { serveFrontend?: boolean } = {}
): Promise<express.Express> {
  await store.initialize();
  const app = express();

  // Capture raw bytes for Meta X-Hub-Signature-256 verification
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. HEALTH & DASHBOARD STATE
  // ---------------------------------------------------------------------------
  app.get('/api/health', (req, res) => {
    const state = store.getDashboardState(resolveRequestBaseUrl(req));
    res.json({
      status: 'ok',
      service: 'tanvi-call-assistant',
      timezone: state.system.timezone,
      kolkataTime: state.system.currentKolkataTime,
      whatsappCredentialsConfigured: state.system.whatsappCredentialsConfigured,
      whatsappWebhookConfigured: state.system.whatsappWebhookConfigured,
      macrodroidSecretConfigured: state.system.macrodroidSecretConfigured,
      firebaseConnected: state.system.firebaseConnected,
      missingSecrets: state.system.missingSecrets,
    });
  });

  app.get('/api/auth/me', requireClinicStaff, (req, res) => {
    res.json({ user: (req as AuthenticatedRequest).clinicUser });
  });

  app.get('/api/dashboard/state', requireClinicStaff, (req, res) => {
    res.json(store.getDashboardState(resolveRequestBaseUrl(req)));
  });

  // ---------------------------------------------------------------------------
  // 2. MACRODROID MISSED-CALL ENDPOINT (POST /api/call-events)
  // ---------------------------------------------------------------------------
  app.post('/api/call-events', async (req: RawBodyRequest, res: Response) => {
    let reservedEventId: string | null = null;
    try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const deviceId = String(body.deviceId ?? body.device_id ?? '').trim();
    if (!deviceId || deviceId.length > 128 || !/^[a-zA-Z0-9_\-.]+$/.test(deviceId)) {
      res.status(400).json({ error: 'Valid deviceId (letters, digits, _, -, .) is required.' });
      return;
    }

    const authCheck = authenticateMacroDroidRequest(req, deviceId);
    if (!authCheck.ok) {
      res.status(authCheck.status ?? 401).json({ error: authCheck.error });
      return;
    }

    const callStatusRaw = String(body.callStatus ?? body.call_status ?? '').trim().toUpperCase();
    if (callStatusRaw !== 'MISSED') {
      res.status(400).json({ error: 'Only callStatus "MISSED" is accepted by /api/call-events.' });
      return;
    }

    const rawPhone = String(body.callerPhone ?? body.caller_number ?? body.phone ?? '').trim();
    const normalizedPhone = normalizeIndianPhone(rawPhone);
    if (!normalizedPhone) {
      res.status(400).json({
        error: 'Invalid or withheld callerPhone. Provide a valid 10-digit Indian or E.164 mobile number.',
      });
      return;
    }

    const rawTimestamp = (body.callTimestamp ?? body.occurredAtIso ?? body.timestamp) as
      | string
      | number
      | undefined;
    const occurredAtIso = parseMacroDroidTimestamp(rawTimestamp) ?? new Date().toISOString();

    const eventId = buildMacroDroidEventId({
      explicitEventId: typeof body.eventId === 'string' ? body.eventId : undefined,
      deviceId,
      callerPhoneE164: normalizedPhone,
      occurredAtIso,
    });

    // Reject duplicate event submissions
    if (store.processedCallEventIds.has(eventId) || processingCallEventIds.has(eventId)) {
      res.status(409).json({
        duplicate: true,
        eventId,
        error: 'Duplicate call event rejected.',
      });
      return;
    }
    processingCallEventIds.add(eventId);
    reservedEventId = eventId;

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
      (typeof body.callerName === 'string' && body.callerName.trim()) ||
      existingConsent?.patientName ||
      store.patients.find((p) => p.phoneNumber === normalizedPhone)?.displayName ||
      `Caller ${normalizedPhone.slice(-4)}`;

    let whatsappStatus: MissedCallRecord['whatsappStatus'] = 'blocked_no_opt_in';
    let whatsappMessageId: string | null = null;
    let callStatus: MissedCallRecord['callStatus'] = 'missed_unanswered';
    let complianceNote = eligibility.complianceNote;

    if (eligibility.eligible) {
      const sendResult = await sendWhatsAppTemplate({
        toPhoneE164: normalizedPhone,
        templateName: templateDecision.templateName,
      });

      if (sendResult.notConfigured) {
        whatsappStatus = 'not_configured';
        complianceNote = sendResult.failureReason ?? 'Meta WhatsApp Cloud API not configured.';
      } else {
        whatsappStatus = sendResult.ok ? 'sent' : 'failed';
        if (!sendResult.ok && sendResult.failureReason) {
          complianceNote = sendResult.failureReason;
        }
      }

      let conversation = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
      if (!conversation) {
        conversation = {
          id: `conv_${crypto.randomBytes(5).toString('hex')}`,
          phoneNumber: normalizedPhone,
          patientName: callerName,
          lastMessageAtIso: occurredAtIso,
          lastInboundAtIso: null,
          lastMessagePreview: templateDecision.body.split('\n')[0] ?? 'Missed call template',
          autoAckSentForLatestCycle: false,
          unreadCount: 0,
          scenario: templateDecision.scenario,
          consentStatus: existingConsent?.status ?? 'no_consent',
        };
        store.conversations.unshift(conversation);
      } else {
        conversation.lastMessageAtIso = occurredAtIso;
        conversation.scenario = templateDecision.scenario;
        conversation.autoAckSentForLatestCycle = false;
      }

      const msgId = `msg_${crypto.randomBytes(5).toString('hex')}`;
      whatsappMessageId = msgId;

      store.messages.unshift({
        id: msgId,
        wamid: sendResult.wamid || `failed_${crypto.randomBytes(6).toString('hex')}`,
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
      });
    } else if (eligibility.reason === 'suppressed_duplicate') {
      whatsappStatus = 'suppressed_duplicate';
      callStatus = 'duplicate_suppressed';
    } else if (eligibility.reason === 'blocked_opted_out') {
      whatsappStatus = 'blocked_opted_out';
    } else {
      whatsappStatus = 'blocked_no_opt_in';
    }

    // Upsert patient record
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
      });
    }

    const callRecord: MissedCallRecord = {
      id: `call_${crypto.randomBytes(5).toString('hex')}`,
      eventId,
      deviceId,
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
      complianceNote,
    };

    store.processedCallEventIds.add(eventId);
    store.calls.unshift(callRecord);

    // Update or register MacroDroid device record
    let device = store.devices.find((d) => d.id === deviceId);
    if (!device) {
      device = {
        id: deviceId,
        deviceName: `Clinic Android Phone (${deviceId})`,
        automationTool: 'MacroDroid',
        simLabel: 'Existing Clinic Mobile SIM',
        verificationState: 'active',
        lastEventAt: new Date().toISOString(),
        eventsSubmittedCount: 1,
        notes: 'Verified live MacroDroid HTTP Request event received.',
      };
      store.devices.unshift(device);
    } else {
      device.verificationState = 'active';
      device.lastEventAt = new Date().toISOString();
      device.eventsSubmittedCount += 1;
    }

    store.addActivity(
      `MacroDroid (${deviceId})`,
      `Missed call processed (${templateDecision.weekday})`,
      'call_event',
      `${normalizedPhone} — ${whatsappStatus.replace(/_/g, ' ')}`
    );
    await store.flush();
    processingCallEventIds.delete(eventId);
    reservedEventId = null;

    res.status(201).json({
      accepted: true,
      eventId,
      call: callRecord,
      scenario: templateDecision.scenario,
    });
    } catch (error) {
      if (reservedEventId) processingCallEventIds.delete(reservedEventId);
      console.error('MacroDroid call event failed:', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. OFFICIAL META WHATSAPP WEBHOOK (VERIFICATION + EVENTS)
  // ---------------------------------------------------------------------------
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const waConfig = getWhatsAppConfig();
    if (!waConfig.webhookVerifyToken) {
      res.status(503).json({
        error: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured on the server.',
      });
      return;
    }

    const mode = String(req.query['hub.mode'] ?? '');
    const token = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');

    if (mode === 'subscribe' && verifySharedSecret(token, waConfig.webhookVerifyToken)) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }

    res.status(403).json({ error: 'Meta webhook verification token mismatch.' });
  });

  app.post('/api/webhooks/whatsapp', async (req: RawBodyRequest, res: Response) => {
    try {
    const waConfig = getWhatsAppConfig();
    if (!waConfig.appSecret) {
      res.status(503).json({
        error: 'WHATSAPP_APP_SECRET is not configured on the server for signature validation.',
      });
      return;
    }

    const signatureHeader = req.header('x-hub-signature-256');
    const valid = verifyHmacSignature(
      req.rawBody ?? Buffer.alloc(0),
      signatureHeader,
      waConfig.appSecret
    );
    if (!valid) {
      res.status(401).json({ error: 'Invalid X-Hub-Signature-256 webhook signature.' });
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
            if (linkedCall) {
              linkedCall.whatsappStatus = st.status;
            }
            processedStatuses += 1;
          }
        }

        for (const msg of value.messages ?? []) {
          if (!msg.id || !msg.from) continue;
          const textBody =
            msg.type === 'text' && msg.text?.body
              ? msg.text.body
              : `[Non-text WhatsApp message: ${msg.type ?? 'unknown'}]`;
          const messageEpochSeconds = Number.parseInt(msg.timestamp ?? '', 10);
          const tsIso = Number.isFinite(messageEpochSeconds) && messageEpochSeconds > 0
            ? new Date(messageEpochSeconds * 1000).toISOString()
            : new Date().toISOString();

          try {
            await processInboundWhatsAppMessage({
              wamid: msg.id,
              fromPhoneRaw: msg.from,
              textBody,
              timestampIso: tsIso,
            });
          } catch (error) {
            store.processedWebhookMessageIds.delete(msg.id);
            throw error;
          }
          processedMessages += 1;
        }
      }
    }

    if (processedStatuses > 0) store.saveToDisk();
    await store.flush();

    res.status(200).json({
      received: true,
      processedMessages,
      processedStatuses,
    });
    } catch (error) {
      console.error('Meta WhatsApp webhook failed:', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. OFFICIAL TEMPLATE SEND ENDPOINT (REAL META API ONLY, OPT-IN ENFORCED)
  // ---------------------------------------------------------------------------
  app.post('/api/whatsapp/send-template', requireClinicAdmin, requireSameOriginMutation, async (req: Request, res: Response) => {
    try {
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
    });

    if (sendRes.notConfigured) {
      res.status(503).json({
        ok: false,
        error: sendRes.failureReason,
      });
      return;
    }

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
      };
      store.conversations.unshift(conversation);
    }

    const msgRecord: WhatsAppMessage = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      wamid: sendRes.wamid || `failed_${crypto.randomBytes(6).toString('hex')}`,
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
    };
    store.messages.unshift(msgRecord);

    store.addActivity(
      'Clinic Admin',
      'Approved template dispatched via Meta Cloud API',
      'whatsapp',
      `${templateName} -> ${normalizedPhone} (${sendRes.deliveryStatus})`
    );
    await store.flush();

    res.status(sendRes.ok ? 200 : 502).json({
      ok: sendRes.ok,
      message: msgRecord,
      error: sendRes.failureReason,
    });
    } catch (error) {
      console.error('WhatsApp template dispatch failed', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. ADMIN ROUTES (ENQUIRIES: pending/contacted/resolved, CONSENT, SETTINGS)
  // ---------------------------------------------------------------------------
  app.patch('/api/enquiries/:id', requireClinicStaff, requireSameOriginMutation, async (req: Request, res: Response) => {
    try {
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

    const allowedStatuses: EnquiryFollowUpStatus[] = ['pending', 'contacted', 'resolved'];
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
      'Clinic Staff',
      'Enquiry follow-up updated',
      'enquiry',
      `${enquiry.callerName} marked ${enquiry.followUpStatus}.`
    );
    await store.flush();

    res.json({ ok: true, enquiry });
    } catch (error) {
      console.error('Patient enquiry update failed', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

  app.post('/api/consent', requireClinicAdmin, requireSameOriginMutation, async (req: Request, res: Response) => {
    try {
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
    const allowedSources: ConsentSource[] = [
      'front_desk_registration',
      'clinic_intake_form',
      'none_recorded',
      'whatsapp_stop_keyword',
    ];
    if (!allowedStatuses.includes(body.status as ConsentStatus)) {
      res.status(400).json({ error: 'Choose a valid consent status.' });
      return;
    }
    const status = body.status as ConsentStatus;
    const source = body.source as ConsentSource;
    if (!allowedSources.includes(source)) {
      res.status(400).json({ error: 'Use a documented clinic consent source. A WhatsApp message alone is not ongoing opt-in.' });
      return;
    }
    if (status === 'opted_in' && !['front_desk_registration', 'clinic_intake_form'].includes(source)) {
      res.status(400).json({ error: 'Opt-in must be documented through front-desk registration or the clinic intake form.' });
      return;
    }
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
        recordedBy: 'Clinic Staff',
        notes: (body.notes ?? '').trim().slice(0, 500),
      };
      store.consentRecords.unshift(record);
    }

    const conv = store.conversations.find((c) => c.phoneNumber === normalizedPhone);
    if (conv) {
      conv.consentStatus = status;
    }

    store.addActivity(
      'Clinic Staff',
      'Consent record updated',
      'consent',
      `${normalizedPhone} -> ${status.replace(/_/g, ' ')} (${source.replace(/_/g, ' ')})`
    );
    await store.flush();

    res.status(200).json({ ok: true, consent: record });
    } catch (error) {
      console.error('Consent update failed', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

  app.patch('/api/settings', requireClinicAdmin, requireSameOriginMutation, async (req: Request, res: Response) => {
    try {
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
      `Updated schedule/messages/suppression (${store.settings.duplicateSuppressionMinutes} min).`
    );
    await store.flush();

    res.json({ ok: true, settings: store.settings });
    } catch (error) {
      console.error('Clinic settings update failed', error);
      if (!res.headersSent) res.status(500).json({ error: 'Request could not be processed or persisted.' });
    }
  });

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
  // Vercel serves the Vite build from its CDN. The Express application is
  // used only for API requests there, avoiding a second competing frontend.
  // Local development and standalone Cloud Run can still serve the frontend.
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.VERCEL);
  const distDir = path.resolve(process.cwd(), 'dist');

  if (options.serveFrontend && !isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (options.serveFrontend && isProd && !process.env.VERCEL && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

export async function startServer(): Promise<void> {
  const app = await createExpressApp({ serveFrontend: true });
  const port = Number.parseInt(process.env.PORT ?? '3000', 10);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Tanvi Call Assistant server listening on http://0.0.0.0:${port}`);
  });
}

// Vercel imports createExpressApp from its catch-all API Function. Do not
// start a long-lived HTTP listener inside the serverless Function.
if (!process.env.VERCEL) {
  startServer().catch((error) => {
    console.error('Failed to start Tanvi Call Assistant server:', error);
    process.exit(1);
  });
}
