import crypto from 'node:crypto';
import type {
  ClinicSettings,
  ConsentRecord,
  DashboardMetrics,
  MissedCallRecord,
  PatientEnquiry,
  WeekdayKey,
  WhatsAppMessage,
} from '../types/clinic';

export const CLINIC_TIMEZONE = 'Asia/Kolkata' as const;

export const DEFAULT_SUNDAY_CLOSED_MESSAGE = `Thank you for contacting Tanvi Gastro & Skin Clinic.

Our clinic is closed today (Sunday).

We have received your call. Please let us know the purpose of your call.

Our team will get back to you on Monday.

Thank you for your patience.`;

export const DEFAULT_SUNDAY_ACK_MESSAGE = `Thank you for sharing the details.

Your message has been received successfully. Our team will review your enquiry and contact you on Monday.

We appreciate your patience.`;

export const DEFAULT_WEEKDAY_MISSED_MESSAGE = `Thank you for calling Tanvi Gastro & Skin Clinic.

We couldn't attend your call at the moment.

Please let us know the purpose of your call. Our team will get back to you shortly.`;

export const DEFAULT_WEEKDAY_ACK_MESSAGE = `Thank you for sharing the details.

We have received your message. Our team will review your enquiry and get back to you shortly.`;

export const OPT_OUT_CONFIRMATION_MESSAGE =
  'You have been opted out of automated WhatsApp messages from Tanvi Gastro & Skin Clinic. You may still call our clinic number during working hours (Monday to Saturday).';

export interface KolkataTimeInfo {
  weekday: WeekdayKey;
  isSunday: boolean;
  formattedDateTime: string;
  formattedDate: string;
  formattedTime: string;
  hour24: number;
  minute: number;
}

const VALID_WEEKDAYS: readonly WeekdayKey[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/**
 * Resolves exact local weekday and time in Asia/Kolkata regardless of server UTC offset.
 */
export function getKolkataTimeInfo(input: Date | string): KolkataTimeInfo {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid timestamp supplied for Asia/Kolkata conversion');
  }

  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: CLINIC_TIMEZONE,
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const lookup = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';

  const rawWeekday = lookup('weekday') as WeekdayKey;
  const weekday: WeekdayKey = VALID_WEEKDAYS.includes(rawWeekday) ? rawWeekday : 'Monday';
  const hour24 = Number.parseInt(lookup('hour'), 10) % 24;
  const minute = Number.parseInt(lookup('minute'), 10);

  const formattedDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: CLINIC_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

  const formattedTime = new Intl.DateTimeFormat('en-IN', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return {
    weekday,
    isSunday: weekday === 'Sunday',
    formattedDateTime: `${formattedDate}, ${formattedTime} IST`,
    formattedDate,
    formattedTime,
    hour24,
    minute,
  };
}

/**
 * Parses timestamps sent by MacroDroid HTTP Request actions:
 * - ISO-8601 strings (e.g. "2026-11-29T10:45:00+05:30" or UTC "Z")
 * - Unix epoch seconds (10 digits) or milliseconds (13 digits)
 * - Local IST date-time string without offset (e.g. "2026-11-29 10:45:00" -> treated as +05:30)
 */
export function parseMacroDroidTimestamp(raw: string | number | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;

  // Unix epoch seconds (10 digits)
  if (/^\d{10}$/.test(text)) {
    const d = new Date(Number.parseInt(text, 10) * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // Unix epoch milliseconds (13 digits)
  if (/^\d{13}$/.test(text)) {
    const d = new Date(Number.parseInt(text, 10));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // MacroDroid formatted YYYY-MM-DD HH:mm:ss or YYYY-MM-DDTHH:mm:ss without timezone -> assume Asia/Kolkata (+05:30)
  const localMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss = '00'] = localMatch;
    const isoIst = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}+05:30`;
    const parsed = new Date(isoIst);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  // Standard ISO-8601 with explicit offset (including single-digit MacroDroid fields like 2026-11-29T9:5:3+05:30)
  const offsetMatch = text.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?([Zz]|[+-]\d{2}:\d{2})$/
  );
  if (offsetMatch) {
    const [, y, m, d, hh, mm, ss = '00', tz] = offsetMatch;
    const normalized = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}${tz}`;
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
}

/**
 * Generates a deterministic idempotency key for MacroDroid call events
 * (bucketed to 1-minute resolution when no explicit eventId is provided).
 */
export function buildMacroDroidEventId(params: {
  explicitEventId?: string;
  deviceId: string;
  callerPhoneE164: string;
  occurredAtIso: string;
}): string {
  const cleanExplicit = params.explicitEventId?.trim();
  if (cleanExplicit && /^[a-zA-Z0-9_\-:.]{4,128}$/.test(cleanExplicit)) {
    return cleanExplicit;
  }
  const minuteBucket = params.occurredAtIso.slice(0, 16); // YYYY-MM-DDTHH:mm
  const digest = crypto
    .createHash('sha256')
    .update(`${params.deviceId}|${params.callerPhoneE164}|${minuteBucket}`)
    .digest('hex')
    .slice(0, 24);
  return `md_${digest}`;
}

/**
 * Normalizes Indian mobile numbers to strict E.164 (+91XXXXXXXXXX).
 * Returns null if the number is invalid or private/withheld.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const digitsOnly = trimmed.replace(/[^\d]/g, '');

  // Standard 10-digit Indian mobile number starting with 6-9
  if (digitsOnly.length === 10 && /^[6-9]\d{9}$/.test(digitsOnly)) {
    return `+91${digitsOnly}`;
  }

  // Leading 0 + 10-digit Indian mobile number
  if (digitsOnly.length === 11 && /^0[6-9]\d{9}$/.test(digitsOnly)) {
    return `+91${digitsOnly.slice(1)}`;
  }

  // 91 + 10-digit Indian mobile number
  if (digitsOnly.length === 12 && /^91[6-9]\d{9}$/.test(digitsOnly)) {
    return `+${digitsOnly}`;
  }

  // International E.164 fallback (10 to 15 digits with leading +)
  if (trimmed.startsWith('+') && digitsOnly.length >= 10 && digitsOnly.length <= 15) {
    return `+${digitsOnly}`;
  }

  return null;
}

export interface EligibilityDecision {
  eligible: boolean;
  reason:
    | 'eligible_opted_in'
    | 'blocked_no_opt_in'
    | 'blocked_opted_out'
    | 'suppressed_duplicate';
  complianceNote: string;
}

/**
 * Enforces Meta WhatsApp Business compliance:
 * 1. A missed phone call alone NEVER counts as opt-in.
 * 2. Opted-out callers are strictly blocked.
 * 3. Repeat missed calls inside duplicateSuppressionMinutes are suppressed.
 */
export function checkWhatsAppEligibility(params: {
  phoneNumber: string;
  occurredAtIso: string;
  consent: ConsentRecord | undefined;
  recentCalls: MissedCallRecord[];
  duplicateSuppressionMinutes: number;
}): EligibilityDecision {
  const { phoneNumber, occurredAtIso, consent, recentCalls, duplicateSuppressionMinutes } = params;
  const nowMs = new Date(occurredAtIso).getTime();

  const windowMs = Math.max(1, duplicateSuppressionMinutes) * 60 * 1000;
  const duplicateCall = recentCalls.find((call) => {
    if (call.callerPhone !== phoneNumber) return false;
    if (
      call.whatsappStatus !== 'sent' &&
      call.whatsappStatus !== 'delivered' &&
      call.whatsappStatus !== 'read'
    ) {
      return false;
    }
    const deltaMs = Math.abs(nowMs - new Date(call.timestampIso).getTime());
    return deltaMs <= windowMs;
  });

  if (duplicateCall) {
    return {
      eligible: false,
      reason: 'suppressed_duplicate',
      complianceNote: `Duplicate automated WhatsApp message suppressed within ${duplicateSuppressionMinutes}-minute cooldown window.`,
    };
  }

  if (!consent || consent.status === 'no_consent') {
    return {
      eligible: false,
      reason: 'blocked_no_opt_in',
      complianceNote:
        'Blocked: Missed phone call alone does not establish WhatsApp opt-in. Documented patient consent is required.',
    };
  }

  if (consent.status === 'opted_out') {
    return {
      eligible: false,
      reason: 'blocked_opted_out',
      complianceNote: 'Blocked: Patient previously opted out of WhatsApp messages.',
    };
  }

  return {
    eligible: true,
    reason: 'eligible_opted_in',
    complianceNote: `Verified documented opt-in (${consent.source.replace(/_/g, ' ')}).`,
  };
}

/**
 * Checks whether a conversation is within Meta's 24-hour customer service window
 * measured from the patient's most recent inbound WhatsApp message.
 */
export function isWithinCustomerServiceWindow(
  lastInboundAtIso: string | null,
  referenceIso: string = new Date().toISOString()
): { isOpen: boolean; hoursRemaining: number } {
  if (!lastInboundAtIso) {
    return { isOpen: false, hoursRemaining: 0 };
  }
  const inboundMs = new Date(lastInboundAtIso).getTime();
  const refMs = new Date(referenceIso).getTime();
  if (Number.isNaN(inboundMs) || Number.isNaN(refMs) || refMs < inboundMs) {
    return { isOpen: false, hoursRemaining: 0 };
  }
  const elapsedMs = refMs - inboundMs;
  const windowMs = 24 * 60 * 60 * 1000;
  if (elapsedMs >= windowMs) {
    return { isOpen: false, hoursRemaining: 0 };
  }
  const hoursRemaining = Math.max(0, Number(((windowMs - elapsedMs) / (60 * 60 * 1000)).toFixed(1)));
  return { isOpen: true, hoursRemaining };
}

/**
 * Selects the clinic-approved Sunday or Monday-Saturday missed-call template based on Asia/Kolkata time.
 */
export function selectMissedCallTemplate(
  occurredAtIso: string,
  settings: ClinicSettings
): {
  scenario: 'sunday_closed' | 'weekday_missed';
  templateName: string;
  body: string;
  weekday: WeekdayKey;
  isSunday: boolean;
} {
  const timeInfo = getKolkataTimeInfo(occurredAtIso);
  const dayRule = settings.schedule.find((d) => d.day === timeInfo.weekday);
  const isClosedDay = timeInfo.isSunday || (dayRule ? !dayRule.isOpen : false);

  if (isClosedDay) {
    return {
      scenario: 'sunday_closed',
      templateName: settings.templates.sundayClosedTemplateName,
      body: settings.templates.sundayClosedMessage,
      weekday: timeInfo.weekday,
      isSunday: timeInfo.isSunday,
    };
  }

  return {
    scenario: 'weekday_missed',
    templateName: settings.templates.weekdayMissedTemplateName,
    body: settings.templates.weekdayMissedMessage,
    weekday: timeInfo.weekday,
    isSunday: false,
  };
}

/**
 * Selects the clinic-approved single automatic acknowledgement message.
 */
export function selectAcknowledgementMessage(
  receivedAtIso: string,
  settings: ClinicSettings
): {
  scenario: 'sunday_closed' | 'weekday_missed';
  body: string;
} {
  const timeInfo = getKolkataTimeInfo(receivedAtIso);
  if (timeInfo.isSunday) {
    return {
      scenario: 'sunday_closed',
      body: settings.templates.sundayAckMessage,
    };
  }
  return {
    scenario: 'weekday_missed',
    body: settings.templates.weekdayAckMessage,
  };
}

const OPT_OUT_PATTERNS = [
  /^\s*stop\s*$/i,
  /^\s*unsubscribe\s*$/i,
  /^\s*opt\s*out\s*$/i,
  /^\s*stop\s+messages?\s*$/i,
  /^\s*do\s+not\s+message\s*$/i,
  /^\s*cancel\s+whatsapp\s*$/i,
];

export function isOptOutMessage(text: string): boolean {
  const normalized = text.trim();
  return OPT_OUT_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Extracts preferred clinic doctor if mentioned in a patient's enquiry text.
 * Never offers medical advice or confirms appointments.
 */
export function detectPreferredDoctor(text: string): string {
  const lower = text.toLowerCase();
  const mentionsGastro =
    lower.includes('mohan') ||
    lower.includes('gastro') ||
    lower.includes('stomach') ||
    lower.includes('endoscopy') ||
    lower.includes('liver') ||
    lower.includes('acidity');
  const mentionsDerm =
    lower.includes('sirisha') ||
    lower.includes('skin') ||
    lower.includes('derm') ||
    lower.includes('hair') ||
    lower.includes('rash') ||
    lower.includes('acne');

  if (mentionsGastro && !mentionsDerm) {
    return 'Dr. G. Mohan Reddy — Gastroenterology';
  }
  if (mentionsDerm && !mentionsGastro) {
    return 'Dr. K. Sirisha Reddy — Dermatology';
  }
  if (mentionsGastro && mentionsDerm) {
    return 'Both Doctors Mentioned (Staff Review)';
  }
  return 'Not specified';
}

/**
 * Verifies HMAC-SHA256 signatures (Meta X-Hub-Signature-256) using constant-time comparison.
 */
export function verifyHmacSignature(
  rawPayload: string | Buffer,
  providedHeader: string | undefined,
  secret: string
): boolean {
  if (!providedHeader || !secret) return false;
  const prefix = 'sha256=';
  const providedHex = providedHeader.startsWith(prefix)
    ? providedHeader.slice(prefix.length).trim()
    : providedHeader.trim();

  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawPayload)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Constant-time comparison for shared HTTP header secrets (e.g., X-Tanvi-Device-Secret).
 */
export function verifySharedSecret(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Computes the 6 administrative dashboard KPI metrics deterministically.
 */
export function computeDashboardMetrics(
  calls: MissedCallRecord[],
  messages: WhatsAppMessage[],
  enquiries: PatientEnquiry[]
): DashboardMetrics {
  const outboundMessages = messages.filter((m) => m.direction === 'outbound');
  const sentCount = outboundMessages.filter(
    (m) =>
      m.deliveryStatus === 'sent' ||
      m.deliveryStatus === 'delivered' ||
      m.deliveryStatus === 'read'
  ).length;
  const deliveryFailures = outboundMessages.filter((m) => m.deliveryStatus === 'failed').length;

  return {
    totalMissedCalls: calls.length,
    whatsappMessagesSent: sentCount,
    deliveryFailures,
    pendingEnquiries: enquiries.filter((e) => e.followUpStatus === 'pending').length,
    contactedEnquiries: enquiries.filter((e) => e.followUpStatus === 'contacted').length,
    resolvedEnquiries: enquiries.filter((e) => e.followUpStatus === 'resolved').length,
  };
}
