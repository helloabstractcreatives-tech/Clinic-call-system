import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  DEFAULT_SUNDAY_ACK_MESSAGE,
  DEFAULT_SUNDAY_CLOSED_MESSAGE,
  DEFAULT_WEEKDAY_ACK_MESSAGE,
  DEFAULT_WEEKDAY_MISSED_MESSAGE,
  buildMacroDroidEventId,
  checkWhatsAppEligibility,
  computeDashboardMetrics,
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
} from './clinicRules';
import type { ClinicSettings, ConsentRecord, MissedCallRecord, PatientEnquiry, WhatsAppMessage } from '../types/clinic';

const clinicSettings: ClinicSettings = {
  id: 'clinic_primary',
  clinicName: 'Tanvi Gastro & Skin Clinic',
  location: 'Kurnool, Andhra Pradesh, India',
  timezone: 'Asia/Kolkata',
  clinicPhoneLabel: 'Existing Clinic Mobile SIM (Preserved)',
  doctors: [
    { id: 'doc_1', name: 'Dr. G. Mohan Reddy', specialty: 'Gastroenterology' },
    { id: 'doc_2', name: 'Dr. K. Sirisha Reddy', specialty: 'Dermatology' },
  ],
  schedule: [
    { day: 'Monday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Tuesday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Wednesday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Thursday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Friday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Saturday', isOpen: true, openTime: '', closeTime: '', hoursConfigured: false },
    { day: 'Sunday', isOpen: false, openTime: '', closeTime: '', hoursConfigured: true },
  ],
  templates: {
    sundayClosedTemplateName: 'tanvi_sunday_closed_followup',
    weekdayMissedTemplateName: 'tanvi_weekday_missed_call',
    sundayClosedMessage: DEFAULT_SUNDAY_CLOSED_MESSAGE,
    weekdayMissedMessage: DEFAULT_WEEKDAY_MISSED_MESSAGE,
    sundayAckMessage: DEFAULT_SUNDAY_ACK_MESSAGE,
    weekdayAckMessage: DEFAULT_WEEKDAY_ACK_MESSAGE,
  },
  duplicateSuppressionMinutes: 30,
  notifications: {
    emailSummaryEnabled: true,
    notifyOnDeliveryFailure: true,
    notifyOnSundayEnquiry: true,
    notifyEmail: '',
  },
  updatedAt: '2026-12-08T00:00:00.000Z',
  updatedBy: 'System',
};

test('getKolkataTimeInfo accurately detects Sunday IST even when UTC is Saturday evening', () => {
  const info = getKolkataTimeInfo('2026-11-28T19:00:00.000Z');
  assert.equal(info.weekday, 'Sunday');
  assert.equal(info.isSunday, true);
  assert.equal(info.hour24, 0);
  assert.equal(info.minute, 30);
});

test('parseMacroDroidTimestamp handles IST strings, single-digit MacroDroid fields, and epoch seconds', () => {
  assert.equal(
    parseMacroDroidTimestamp('2026-11-29T10:30:00+05:30'),
    '2026-11-29T05:00:00.000Z'
  );
  assert.equal(
    parseMacroDroidTimestamp('2026-11-29T9:5:3+05:30'),
    '2026-11-29T03:35:03.000Z'
  );
  assert.equal(
    parseMacroDroidTimestamp('2026-11-29 10:30:00'),
    '2026-11-29T05:00:00.000Z'
  );
  assert.equal(parseMacroDroidTimestamp('1764392400'), '2025-11-29T05:00:00.000Z');
  assert.equal(parseMacroDroidTimestamp('not-a-date'), null);
});

test('buildMacroDroidEventId produces stable deterministic IDs within the same minute bucket', () => {
  const id1 = buildMacroDroidEventId({
    deviceId: 'clinic-kurnool-phone-01',
    callerPhoneE164: '+919848012345',
    occurredAtIso: '2026-11-29T05:10:02.000Z',
  });
  const id2 = buildMacroDroidEventId({
    deviceId: 'clinic-kurnool-phone-01',
    callerPhoneE164: '+919848012345',
    occurredAtIso: '2026-11-29T05:10:48.000Z',
  });
  const id3 = buildMacroDroidEventId({
    deviceId: 'clinic-kurnool-phone-01',
    callerPhoneE164: '+919848012345',
    occurredAtIso: '2026-11-29T05:11:01.000Z',
  });
  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
});

test('selectMissedCallTemplate chooses Sunday closed script on Sunday IST and weekday script Mon-Sat', () => {
  const sundaySelection = selectMissedCallTemplate('2026-11-29T04:45:00.000Z', clinicSettings);
  assert.equal(sundaySelection.scenario, 'sunday_closed');
  assert.equal(sundaySelection.isSunday, true);
  assert.equal(sundaySelection.body, DEFAULT_SUNDAY_CLOSED_MESSAGE);

  const mondaySelection = selectMissedCallTemplate('2026-11-30T04:45:00.000Z', clinicSettings);
  assert.equal(mondaySelection.scenario, 'weekday_missed');
  assert.equal(mondaySelection.isSunday, false);
  assert.equal(mondaySelection.body, DEFAULT_WEEKDAY_MISSED_MESSAGE);
});

test('selectAcknowledgementMessage returns exact Sunday vs weekday clinic acknowledgement', () => {
  const sundayAck = selectAcknowledgementMessage('2026-11-29T06:00:00.000Z', clinicSettings);
  assert.equal(sundayAck.body, DEFAULT_SUNDAY_ACK_MESSAGE);

  const weekdayAck = selectAcknowledgementMessage('2026-11-30T06:00:00.000Z', clinicSettings);
  assert.equal(weekdayAck.body, DEFAULT_WEEKDAY_ACK_MESSAGE);
});

test('normalizeIndianPhone normalizes 10-digit, 0-prefixed, and +91 numbers to E.164', () => {
  assert.equal(normalizeIndianPhone('9848012345'), '+919848012345');
  assert.equal(normalizeIndianPhone('098480 12345'), '+919848012345');
  assert.equal(normalizeIndianPhone('+91 98480-12345'), '+919848012345');
  assert.equal(normalizeIndianPhone('12345'), null);
});

test('checkWhatsAppEligibility blocks callers without opt-in, opted-out callers, and duplicates', () => {
  const noOptIn = checkWhatsAppEligibility({
    phoneNumber: '+919848011111',
    occurredAtIso: '2026-11-29T05:00:00.000Z',
    consent: undefined,
    recentCalls: [],
    duplicateSuppressionMinutes: 30,
  });
  assert.equal(noOptIn.eligible, false);
  assert.equal(noOptIn.reason, 'blocked_no_opt_in');

  const optedOutConsent: ConsentRecord = {
    id: 'c1',
    phoneNumber: '+919848022222',
    patientName: 'Caller',
    status: 'opted_out',
    source: 'whatsapp_stop_keyword',
    documentedAt: null,
    optedOutAt: '2026-11-20T05:00:00.000Z',
    recordedBy: 'Webhook',
    notes: '',
  };
  const optedOut = checkWhatsAppEligibility({
    phoneNumber: '+919848022222',
    occurredAtIso: '2026-11-29T05:00:00.000Z',
    consent: optedOutConsent,
    recentCalls: [],
    duplicateSuppressionMinutes: 30,
  });
  assert.equal(optedOut.eligible, false);
  assert.equal(optedOut.reason, 'blocked_opted_out');

  const optedInConsent: ConsentRecord = {
    ...optedOutConsent,
    id: 'c2',
    phoneNumber: '+919848033333',
    status: 'opted_in',
    source: 'front_desk_registration',
    documentedAt: '2026-11-01T05:00:00.000Z',
    optedOutAt: null,
  };

  const priorCall: MissedCallRecord = {
    id: 'call_1',
    eventId: 'evt_1',
    deviceId: 'clinic-kurnool-phone-01',
    callerPhone: '+919848033333',
    callerName: 'Caller',
    timestampIso: '2026-11-29T04:45:00.000Z',
    weekday: 'Sunday',
    isSunday: true,
    callStatus: 'missed_unanswered',
    whatsappStatus: 'sent',
    whatsappMessageId: 'msg_1',
    enquiryId: null,
    enquiryStatus: 'no_reply_yet',
    scenario: 'sunday_closed',
    complianceNote: 'ok',
  };

  const duplicate = checkWhatsAppEligibility({
    phoneNumber: '+919848033333',
    occurredAtIso: '2026-11-29T05:00:00.000Z',
    consent: optedInConsent,
    recentCalls: [priorCall],
    duplicateSuppressionMinutes: 30,
  });
  assert.equal(duplicate.eligible, false);
  assert.equal(duplicate.reason, 'suppressed_duplicate');

  const allowed = checkWhatsAppEligibility({
    phoneNumber: '+919848033333',
    occurredAtIso: '2026-11-29T05:30:00.000Z',
    consent: optedInConsent,
    recentCalls: [priorCall],
    duplicateSuppressionMinutes: 30,
  });
  assert.equal(allowed.eligible, true);
  assert.equal(allowed.reason, 'eligible_opted_in');
});

test('isWithinCustomerServiceWindow enforces Meta 24-hour messaging window', () => {
  const open = isWithinCustomerServiceWindow(
    '2026-11-29T06:00:00.000Z',
    '2026-11-29T18:00:00.000Z'
  );
  assert.equal(open.isOpen, true);
  assert.equal(open.hoursRemaining, 12);

  const expired = isWithinCustomerServiceWindow(
    '2026-11-28T06:00:00.000Z',
    '2026-11-29T06:05:00.000Z'
  );
  assert.equal(expired.isOpen, false);
  assert.equal(expired.hoursRemaining, 0);
});

test('isOptOutMessage and detectPreferredDoctor classify patient replies accurately', () => {
  assert.equal(isOptOutMessage('STOP'), true);
  assert.equal(isOptOutMessage('  opt out  '), true);
  assert.equal(isOptOutMessage('Please book consultation with Dr Mohan'), false);

  assert.equal(
    detectPreferredDoctor('Need to consult Dr. Mohan Reddy for stomach acidity'),
    'Dr. G. Mohan Reddy — Gastroenterology'
  );
  assert.equal(
    detectPreferredDoctor('Skin rash consultation with Dr Sirisha'),
    'Dr. K. Sirisha Reddy — Dermatology'
  );
  assert.equal(detectPreferredDoctor('Calling regarding lab report timing'), 'Not specified');
});

test('verifyHmacSignature and verifySharedSecret validate credentials in constant time', () => {
  const secret = 'unit_test_secret_123';
  const payload = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const digest = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyHmacSignature(payload, `sha256=${digest}`, secret), true);
  assert.equal(verifyHmacSignature(payload, `sha256=${'0'.repeat(64)}`, secret), false);
  assert.equal(verifySharedSecret('my_macrodroid_secret', 'my_macrodroid_secret'), true);
  assert.equal(verifySharedSecret('wrong_secret', 'my_macrodroid_secret'), false);
});

test('computeDashboardMetrics aggregates all 6 required KPI counters with pending/contacted/resolved', () => {
  const calls: MissedCallRecord[] = [
    {
      id: 'c1',
      eventId: 'e1',
      deviceId: 'clinic-kurnool-phone-01',
      callerPhone: '+919848011111',
      callerName: 'A',
      timestampIso: '2026-11-29T05:00:00.000Z',
      weekday: 'Sunday',
      isSunday: true,
      callStatus: 'missed_unanswered',
      whatsappStatus: 'delivered',
      whatsappMessageId: 'm1',
      enquiryId: 'enq1',
      enquiryStatus: 'pending',
      scenario: 'sunday_closed',
      complianceNote: '',
    },
  ];
  const messages: WhatsAppMessage[] = [
    {
      id: 'm1',
      wamid: 'w1',
      conversationId: 'conv1',
      phoneNumber: '+919848011111',
      direction: 'outbound',
      kind: 'template_sunday_closed',
      templateName: 'tanvi_sunday_closed_followup',
      body: 'msg',
      timestampIso: '2026-11-29T05:01:00.000Z',
      deliveryStatus: 'delivered',
      failureReason: null,
      retryCount: 0,
    },
    {
      id: 'm2',
      wamid: 'w2',
      conversationId: 'conv2',
      phoneNumber: '+919848022222',
      direction: 'outbound',
      kind: 'template_weekday_missed',
      templateName: 'tanvi_weekday_missed_call',
      body: 'msg',
      timestampIso: '2026-11-29T05:02:00.000Z',
      deliveryStatus: 'failed',
      failureReason: 'Recipient number not on WhatsApp (131026)',
      retryCount: 2,
    },
  ];
  const enquiries: PatientEnquiry[] = [
    {
      id: 'enq1',
      callerPhone: '+919848011111',
      callerName: 'A',
      conversationId: 'conv1',
      callId: 'c1',
      purpose: 'Appointment enquiry',
      preferredDoctor: 'Dr. G. Mohan Reddy — Gastroenterology',
      receivedAtIso: '2026-11-29T05:05:00.000Z',
      receivedWeekday: 'Sunday',
      followUpStatus: 'pending',
      autoAckSent: true,
      staffNotes: '',
      updatedAtIso: '2026-11-29T05:05:00.000Z',
    },
    {
      id: 'enq2',
      callerPhone: '+919848022222',
      callerName: 'B',
      conversationId: 'conv2',
      callId: null,
      purpose: 'Follow up',
      preferredDoctor: 'Dr. K. Sirisha Reddy — Dermatology',
      receivedAtIso: '2026-11-28T05:05:00.000Z',
      receivedWeekday: 'Saturday',
      followUpStatus: 'contacted',
      autoAckSent: true,
      staffNotes: '',
      updatedAtIso: '2026-11-28T05:05:00.000Z',
    },
    {
      id: 'enq3',
      callerPhone: '+919848033333',
      callerName: 'C',
      conversationId: 'conv3',
      callId: null,
      purpose: 'Report pickup',
      preferredDoctor: 'Not specified',
      receivedAtIso: '2026-11-27T05:05:00.000Z',
      receivedWeekday: 'Friday',
      followUpStatus: 'resolved',
      autoAckSent: true,
      staffNotes: 'Called back',
      updatedAtIso: '2026-11-27T06:05:00.000Z',
    },
  ];

  const metrics = computeDashboardMetrics(calls, messages, enquiries);
  assert.deepEqual(metrics, {
    totalMissedCalls: 1,
    whatsappMessagesSent: 1,
    deliveryFailures: 1,
    pendingEnquiries: 1,
    contactedEnquiries: 1,
    resolvedEnquiries: 1,
  });
});
