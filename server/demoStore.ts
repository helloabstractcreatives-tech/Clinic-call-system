import crypto from 'node:crypto';
import {
  DEFAULT_SUNDAY_ACK_MESSAGE,
  DEFAULT_SUNDAY_CLOSED_MESSAGE,
  DEFAULT_WEEKDAY_ACK_MESSAGE,
  DEFAULT_WEEKDAY_MISSED_MESSAGE,
  computeDashboardMetrics,
  getKolkataTimeInfo,
} from '../src/lib/clinicRules';
import type {
  ActivityLog,
  ClinicSettings,
  CompanionDevice,
  ConsentRecord,
  ConversationThread,
  DashboardStatePayload,
  MissedCallRecord,
  PatientEnquiry,
  PatientRecord,
  StaffUser,
  WhatsAppMessage,
} from '../src/types/clinic';
import { getWhatsAppConfig } from './whatsappClient';

/**
 * Phase 1 & 3 Demo/Test Mode store mirroring all 10 planned Firestore collections.
 * Every seeded record is explicitly marked `isDemoRecord: true` so staff never
 * confuse demo records with real patient records.
 */
export class ClinicDemoStore {
  public users: StaffUser[];
  public settings: ClinicSettings;
  public devices: CompanionDevice[];
  public calls: MissedCallRecord[];
  public patients: PatientRecord[];
  public consentRecords: ConsentRecord[];
  public conversations: ConversationThread[];
  public messages: WhatsAppMessage[];
  public enquiries: PatientEnquiry[];
  public activityLogs: ActivityLog[];

  // Server-side idempotency sets
  public processedCallEventIds: Set<string>;
  public processedWebhookMessageIds: Set<string>;
  // Server-side test-mode device tokens (deviceId -> token)
  public deviceTokens: Map<string, string>;

  constructor() {
    this.processedCallEventIds = new Set<string>([
      'demo_evt_001',
      'demo_evt_002',
      'demo_evt_003',
      'demo_evt_004',
      'demo_evt_005',
      'demo_evt_006',
    ]);
    this.processedWebhookMessageIds = new Set<string>([
      'wamid.DEMO.IN.001',
      'wamid.DEMO.IN.002',
      'wamid.DEMO.IN.003',
    ]);
    this.deviceTokens = new Map<string, string>();

    // Load any authorized device tokens from server environment
    const envDevices = (process.env.ANDROID_AUTHORIZED_DEVICES ?? '').trim();
    if (envDevices) {
      for (const pair of envDevices.split(',')) {
        const [deviceId, token] = pair.split(':').map((s) => s.trim());
        if (deviceId && token) {
          this.deviceTokens.set(deviceId, token);
        }
      }
    }

    this.users = [
      {
        id: 'user_admin_01',
        email: 'clinic.admin@tanvigastroskin.example',
        displayName: 'Clinic Administrator (Demo)',
        role: 'admin',
        active: true,
        createdAt: '2026-11-01T04:30:00.000Z',
      },
      {
        id: 'user_staff_01',
        email: 'frontdesk.kurnool@tanvigastroskin.example',
        displayName: 'Front Desk Coordinator (Demo)',
        role: 'staff',
        active: true,
        createdAt: '2026-11-01T04:35:00.000Z',
      },
    ];

    this.settings = {
      id: 'clinic_primary',
      clinicName: 'Tanvi Gastro & Skin Clinic',
      location: 'Kurnool, Andhra Pradesh, India',
      timezone: 'Asia/Kolkata',
      clinicPhoneLabel: 'Existing Clinic Mobile SIM (Preserved — No Virtual Number)',
      doctors: [
        {
          id: 'doc_gastro',
          name: 'Dr. G. Mohan Reddy',
          specialty: 'Gastroenterology',
        },
        {
          id: 'doc_derm',
          name: 'Dr. K. Sirisha Reddy',
          specialty: 'Dermatology',
        },
      ],
      schedule: [
        {
          day: 'Monday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Tuesday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Wednesday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Thursday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Friday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Saturday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours to be configured',
        },
        {
          day: 'Sunday',
          isOpen: false,
          openTime: '',
          closeTime: '',
          hoursConfigured: true,
          note: 'Clinic closed — Sunday auto-message & Monday callback queue',
        },
      ],
      templates: {
        sundayClosedTemplateName:
          process.env.WHATSAPP_TEMPLATE_SUNDAY_CLOSED ?? 'tanvi_sunday_closed_followup',
        weekdayMissedTemplateName:
          process.env.WHATSAPP_TEMPLATE_WEEKDAY_MISSED ?? 'tanvi_weekday_missed_call',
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
        notifyEmail: 'frontdesk.kurnool@tanvigastroskin.example',
      },
      updatedAt: '2026-11-25T05:30:00.000Z',
      updatedBy: 'Initial Clinic Configuration',
    };

    this.devices = [
      {
        id: 'dev_kurnool_desk_01',
        deviceName: 'Kurnool Reception Android Phone (Pending Physical Setup)',
        manufacturerModel: 'Not yet paired — target clinic Android handset',
        androidVersion: 'Pending device check (Android 11+)',
        appVersion: 'Companion APK not yet installed',
        simLabel: 'Existing Clinic Mobile SIM',
        verificationState: 'not_tested_on_handset',
        status: 'unverified_setup_pending',
        tokenHint: 'Not issued yet',
        lastHeartbeatAt: null,
        eventsSubmittedCount: 0,
        notes:
          'Android call detection has NOT been verified on the clinic handset yet. Complete native Kotlin companion app validation on physical device before live rollout.',
        isDemoRecord: true,
      },
    ];

    this.consentRecords = [
      {
        id: 'consent_001',
        phoneNumber: '+919848011201',
        patientName: 'Srinivasulu Reddy (Demo)',
        status: 'opted_in',
        source: 'front_desk_registration',
        documentedAt: '2026-10-14T05:10:00.000Z',
        optedOutAt: null,
        recordedBy: 'Front Desk Coordinator (Demo)',
        notes: 'Signed registration slip consenting to WhatsApp follow-up messages.',
        isDemoRecord: true,
      },
      {
        id: 'consent_002',
        phoneNumber: '+919848011202',
        patientName: 'Lakshmi Narayana (Demo)',
        status: 'opted_in',
        source: 'clinic_intake_form',
        documentedAt: '2026-11-02T06:20:00.000Z',
        optedOutAt: null,
        recordedBy: 'Front Desk Coordinator (Demo)',
        notes: 'Documented clinic intake WhatsApp consent.',
        isDemoRecord: true,
      },
      {
        id: 'consent_003',
        phoneNumber: '+919848011203',
        patientName: 'Padmavathi Devi (Demo)',
        status: 'opted_in',
        source: 'patient_whatsapp_initiation',
        documentedAt: '2026-11-18T08:05:00.000Z',
        optedOutAt: null,
        recordedBy: 'WhatsApp Webhook (Demo)',
        notes: 'Patient previously messaged clinic WhatsApp Business number.',
        isDemoRecord: true,
      },
      {
        id: 'consent_004',
        phoneNumber: '+919848011204',
        patientName: 'Unregistered Caller (Demo)',
        status: 'no_consent',
        source: 'none_recorded',
        documentedAt: null,
        optedOutAt: null,
        recordedBy: 'System Compliance Gate',
        notes: 'No WhatsApp opt-in on file; missed call alone does not establish consent.',
        isDemoRecord: true,
      },
      {
        id: 'consent_005',
        phoneNumber: '+919848011205',
        patientName: 'Venkatesh Rao (Demo)',
        status: 'opted_out',
        source: 'whatsapp_stop_keyword',
        documentedAt: '2026-09-12T04:00:00.000Z',
        optedOutAt: '2026-11-20T11:30:00.000Z',
        recordedBy: 'WhatsApp Webhook (Demo)',
        notes: 'Caller replied STOP on 20 Nov 2026. All automated WhatsApp messages suppressed.',
        isDemoRecord: true,
      },
      {
        id: 'consent_006',
        phoneNumber: '+919848011206',
        patientName: 'Anitha Kumari (Demo)',
        status: 'opted_in',
        source: 'front_desk_registration',
        documentedAt: '2026-11-10T05:45:00.000Z',
        optedOutAt: null,
        recordedBy: 'Front Desk Coordinator (Demo)',
        notes: 'Registered dermatology follow-up consent.',
        isDemoRecord: true,
      },
    ];

    this.patients = [
      {
        id: 'pat_001',
        phoneNumber: '+919848011201',
        displayName: 'Srinivasulu Reddy (Demo)',
        preferredDoctor: 'Dr. G. Mohan Reddy — Gastroenterology',
        totalMissedCalls: 2,
        lastContactAt: '2026-11-22T05:18:00.000Z',
        isDemoRecord: true,
      },
      {
        id: 'pat_002',
        phoneNumber: '+919848011202',
        displayName: 'Lakshmi Narayana (Demo)',
        preferredDoctor: 'Dr. K. Sirisha Reddy — Dermatology',
        totalMissedCalls: 1,
        lastContactAt: '2026-11-24T06:42:00.000Z',
        isDemoRecord: true,
      },
      {
        id: 'pat_003',
        phoneNumber: '+919848011203',
        displayName: 'Padmavathi Devi (Demo)',
        preferredDoctor: 'Dr. G. Mohan Reddy — Gastroenterology',
        totalMissedCalls: 1,
        lastContactAt: '2026-11-23T09:15:00.000Z',
        isDemoRecord: true,
      },
      {
        id: 'pat_004',
        phoneNumber: '+919848011206',
        displayName: 'Anitha Kumari (Demo)',
        preferredDoctor: 'Dr. K. Sirisha Reddy — Dermatology',
        totalMissedCalls: 1,
        lastContactAt: '2026-11-25T05:12:00.000Z',
        isDemoRecord: true,
      },
    ];

    this.calls = [
      {
        id: 'call_demo_001',
        eventId: 'demo_evt_001',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011201',
        callerName: 'Srinivasulu Reddy (Demo)',
        timestampIso: '2026-11-22T05:10:00.000Z', // Sunday 10:40 AM IST
        weekday: 'Sunday',
        isSunday: true,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'read',
        whatsappMessageId: 'msg_demo_001',
        enquiryId: 'enq_demo_001',
        enquiryStatus: 'open',
        scenario: 'sunday_closed',
        complianceNote: 'Verified documented opt-in (front desk registration).',
        isDemoRecord: true,
      },
      {
        id: 'call_demo_002',
        eventId: 'demo_evt_002',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011202',
        callerName: 'Lakshmi Narayana (Demo)',
        timestampIso: '2026-11-24T06:35:00.000Z', // Tuesday 12:05 PM IST
        weekday: 'Tuesday',
        isSunday: false,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'delivered',
        whatsappMessageId: 'msg_demo_004',
        enquiryId: 'enq_demo_002',
        enquiryStatus: 'pending_callback',
        scenario: 'weekday_missed',
        complianceNote: 'Verified documented opt-in (clinic intake form).',
        isDemoRecord: true,
      },
      {
        id: 'call_demo_003',
        eventId: 'demo_evt_003',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011203',
        callerName: 'Padmavathi Devi (Demo)',
        timestampIso: '2026-11-23T09:05:00.000Z', // Monday 2:35 PM IST
        weekday: 'Monday',
        isSunday: false,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'read',
        whatsappMessageId: 'msg_demo_007',
        enquiryId: 'enq_demo_003',
        enquiryStatus: 'completed',
        scenario: 'weekday_missed',
        complianceNote: 'Verified documented opt-in (patient whatsapp initiation).',
        isDemoRecord: true,
      },
      {
        id: 'call_demo_004',
        eventId: 'demo_evt_004',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011204',
        callerName: 'Unregistered Caller (Demo)',
        timestampIso: '2026-11-25T04:50:00.000Z', // Wednesday 10:20 AM IST
        weekday: 'Wednesday',
        isSunday: false,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'blocked_no_opt_in',
        whatsappMessageId: null,
        enquiryId: null,
        enquiryStatus: 'no_reply_yet',
        scenario: 'weekday_missed',
        complianceNote:
          'Blocked: Missed phone call alone does not establish WhatsApp opt-in. Staff callback required.',
        isDemoRecord: true,
      },
      {
        id: 'call_demo_005',
        eventId: 'demo_evt_005',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011206',
        callerName: 'Anitha Kumari (Demo)',
        timestampIso: '2026-11-25T05:12:00.000Z', // Wednesday 10:42 AM IST
        weekday: 'Wednesday',
        isSunday: false,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'failed',
        whatsappMessageId: 'msg_demo_010',
        enquiryId: null,
        enquiryStatus: 'no_reply_yet',
        scenario: 'weekday_missed',
        complianceNote: 'Meta Cloud API delivery error simulated in demo: number unreachable on WhatsApp (131026).',
        isDemoRecord: true,
      },
      {
        id: 'call_demo_006',
        eventId: 'demo_evt_006',
        deviceId: 'dev_kurnool_desk_01',
        callerPhone: '+919848011205',
        callerName: 'Venkatesh Rao (Demo)',
        timestampIso: '2026-11-25T06:05:00.000Z', // Wednesday 11:35 AM IST
        weekday: 'Wednesday',
        isSunday: false,
        callStatus: 'missed_unanswered',
        whatsappStatus: 'blocked_opted_out',
        whatsappMessageId: null,
        enquiryId: null,
        enquiryStatus: 'no_reply_yet',
        scenario: 'weekday_missed',
        complianceNote: 'Blocked: Patient opted out via STOP keyword on 20 Nov 2026.',
        isDemoRecord: true,
      },
    ];

    this.conversations = [
      {
        id: 'conv_demo_001',
        phoneNumber: '+919848011201',
        patientName: 'Srinivasulu Reddy (Demo)',
        lastMessageAtIso: '2026-11-22T05:18:10.000Z',
        lastInboundAtIso: '2026-11-22T05:18:00.000Z',
        lastMessagePreview:
          'Need to check Monday slot availability for Dr. G. Mohan Reddy for gastric follow-up.',
        autoAckSentForLatestCycle: true,
        unreadCount: 1,
        scenario: 'sunday_closed',
        consentStatus: 'opted_in',
        isDemoRecord: true,
      },
      {
        id: 'conv_demo_002',
        phoneNumber: '+919848011202',
        patientName: 'Lakshmi Narayana (Demo)',
        lastMessageAtIso: '2026-11-24T06:42:10.000Z',
        lastInboundAtIso: '2026-11-24T06:42:00.000Z',
        lastMessagePreview:
          'Calling for skin consultation with Dr. K. Sirisha Reddy regarding recurring rash.',
        autoAckSentForLatestCycle: true,
        unreadCount: 1,
        scenario: 'weekday_missed',
        consentStatus: 'opted_in',
        isDemoRecord: true,
      },
      {
        id: 'conv_demo_003',
        phoneNumber: '+919848011203',
        patientName: 'Padmavathi Devi (Demo)',
        lastMessageAtIso: '2026-11-23T09:15:10.000Z',
        lastInboundAtIso: '2026-11-23T09:15:00.000Z',
        lastMessagePreview:
          'Enquiring whether endoscopy report from last week is ready for collection.',
        autoAckSentForLatestCycle: true,
        unreadCount: 0,
        scenario: 'weekday_missed',
        consentStatus: 'opted_in',
        isDemoRecord: true,
      },
    ];

    this.messages = [
      {
        id: 'msg_demo_001',
        wamid: 'wamid.DEMO.OUT.001',
        conversationId: 'conv_demo_001',
        phoneNumber: '+919848011201',
        direction: 'outbound',
        kind: 'template_sunday_closed',
        templateName: 'tanvi_sunday_closed_followup',
        body: DEFAULT_SUNDAY_CLOSED_MESSAGE,
        timestampIso: '2026-11-22T05:10:05.000Z',
        deliveryStatus: 'read',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_002',
        wamid: 'wamid.DEMO.IN.001',
        conversationId: 'conv_demo_001',
        phoneNumber: '+919848011201',
        direction: 'inbound',
        kind: 'patient_reply',
        templateName: null,
        body: 'Need to check Monday slot availability for Dr. G. Mohan Reddy for gastric follow-up.',
        timestampIso: '2026-11-22T05:18:00.000Z',
        deliveryStatus: 'received',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_003',
        wamid: 'wamid.DEMO.OUT.002',
        conversationId: 'conv_demo_001',
        phoneNumber: '+919848011201',
        direction: 'outbound',
        kind: 'auto_ack_sunday',
        templateName: null,
        body: DEFAULT_SUNDAY_ACK_MESSAGE,
        timestampIso: '2026-11-22T05:18:10.000Z',
        deliveryStatus: 'delivered',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_004',
        wamid: 'wamid.DEMO.OUT.003',
        conversationId: 'conv_demo_002',
        phoneNumber: '+919848011202',
        direction: 'outbound',
        kind: 'template_weekday_missed',
        templateName: 'tanvi_weekday_missed_call',
        body: DEFAULT_WEEKDAY_MISSED_MESSAGE,
        timestampIso: '2026-11-24T06:35:05.000Z',
        deliveryStatus: 'delivered',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_005',
        wamid: 'wamid.DEMO.IN.002',
        conversationId: 'conv_demo_002',
        phoneNumber: '+919848011202',
        direction: 'inbound',
        kind: 'patient_reply',
        templateName: null,
        body: 'Calling for skin consultation with Dr. K. Sirisha Reddy regarding recurring rash.',
        timestampIso: '2026-11-24T06:42:00.000Z',
        deliveryStatus: 'received',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_006',
        wamid: 'wamid.DEMO.OUT.004',
        conversationId: 'conv_demo_002',
        phoneNumber: '+919848011202',
        direction: 'outbound',
        kind: 'auto_ack_weekday',
        templateName: null,
        body: DEFAULT_WEEKDAY_ACK_MESSAGE,
        timestampIso: '2026-11-24T06:42:10.000Z',
        deliveryStatus: 'delivered',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_007',
        wamid: 'wamid.DEMO.OUT.005',
        conversationId: 'conv_demo_003',
        phoneNumber: '+919848011203',
        direction: 'outbound',
        kind: 'template_weekday_missed',
        templateName: 'tanvi_weekday_missed_call',
        body: DEFAULT_WEEKDAY_MISSED_MESSAGE,
        timestampIso: '2026-11-23T09:05:05.000Z',
        deliveryStatus: 'read',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_008',
        wamid: 'wamid.DEMO.IN.003',
        conversationId: 'conv_demo_003',
        phoneNumber: '+919848011203',
        direction: 'inbound',
        kind: 'patient_reply',
        templateName: null,
        body: 'Enquiring whether endoscopy report from last week is ready for collection.',
        timestampIso: '2026-11-23T09:15:00.000Z',
        deliveryStatus: 'received',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_009',
        wamid: 'wamid.DEMO.OUT.006',
        conversationId: 'conv_demo_003',
        phoneNumber: '+919848011203',
        direction: 'outbound',
        kind: 'auto_ack_weekday',
        templateName: null,
        body: DEFAULT_WEEKDAY_ACK_MESSAGE,
        timestampIso: '2026-11-23T09:15:10.000Z',
        deliveryStatus: 'read',
        failureReason: null,
        retryCount: 0,
        mode: 'test',
        isDemoRecord: true,
      },
      {
        id: 'msg_demo_010',
        wamid: 'wamid.DEMO.FAIL.001',
        conversationId: 'conv_demo_fail_004',
        phoneNumber: '+919848011206',
        direction: 'outbound',
        kind: 'template_weekday_missed',
        templateName: 'tanvi_weekday_missed_call',
        body: DEFAULT_WEEKDAY_MISSED_MESSAGE,
        timestampIso: '2026-11-25T05:12:08.000Z',
        deliveryStatus: 'failed',
        failureReason: 'Recipient phone number not registered on WhatsApp (Meta error 131026)',
        retryCount: 2,
        mode: 'test',
        isDemoRecord: true,
      },
    ];

    this.enquiries = [
      {
        id: 'enq_demo_001',
        callerPhone: '+919848011201',
        callerName: 'Srinivasulu Reddy (Demo)',
        conversationId: 'conv_demo_001',
        callId: 'call_demo_001',
        purpose:
          'Need to check Monday slot availability for Dr. G. Mohan Reddy for gastric follow-up.',
        preferredDoctor: 'Dr. G. Mohan Reddy — Gastroenterology',
        receivedAtIso: '2026-11-22T05:18:00.000Z',
        receivedWeekday: 'Sunday',
        followUpStatus: 'open',
        autoAckSent: true,
        staffNotes: 'Sunday enquiry — queued for Monday morning reception callback.',
        updatedAtIso: '2026-11-22T05:18:10.000Z',
        isDemoRecord: true,
      },
      {
        id: 'enq_demo_002',
        callerPhone: '+919848011202',
        callerName: 'Lakshmi Narayana (Demo)',
        conversationId: 'conv_demo_002',
        callId: 'call_demo_002',
        purpose:
          'Calling for skin consultation with Dr. K. Sirisha Reddy regarding recurring rash.',
        preferredDoctor: 'Dr. K. Sirisha Reddy — Dermatology',
        receivedAtIso: '2026-11-24T06:42:00.000Z',
        receivedWeekday: 'Tuesday',
        followUpStatus: 'pending_callback',
        autoAckSent: true,
        staffNotes: 'Attempted return call at 2:10 PM IST; line busy — retry before closing.',
        updatedAtIso: '2026-11-24T08:45:00.000Z',
        isDemoRecord: true,
      },
      {
        id: 'enq_demo_003',
        callerPhone: '+919848011203',
        callerName: 'Padmavathi Devi (Demo)',
        conversationId: 'conv_demo_003',
        callId: 'call_demo_003',
        purpose: 'Enquiring whether endoscopy report from last week is ready for collection.',
        preferredDoctor: 'Dr. G. Mohan Reddy — Gastroenterology',
        receivedAtIso: '2026-11-23T09:15:00.000Z',
        receivedWeekday: 'Monday',
        followUpStatus: 'completed',
        autoAckSent: true,
        staffNotes: 'Front desk called back at 3:10 PM IST and confirmed report pickup window.',
        updatedAtIso: '2026-11-23T09:42:00.000Z',
        isDemoRecord: true,
      },
    ];

    this.activityLogs = [
      {
        id: 'log_demo_001',
        timestampIso: '2026-11-25T06:05:01.000Z',
        actor: 'Compliance Gate',
        action: 'WhatsApp dispatch blocked (opted out)',
        category: 'consent',
        detail: 'Blocked automated follow-up to +919848011205 due to prior STOP opt-out.',
        isDemoRecord: true,
      },
      {
        id: 'log_demo_002',
        timestampIso: '2026-11-25T05:12:08.000Z',
        actor: 'WhatsApp Cloud API (Test Mode)',
        action: 'Delivery failure recorded',
        category: 'whatsapp',
        detail: 'Simulated delivery failure for +919848011206 (Meta code 131026).',
        isDemoRecord: true,
      },
      {
        id: 'log_demo_003',
        timestampIso: '2026-11-25T04:50:01.000Z',
        actor: 'Compliance Gate',
        action: 'WhatsApp dispatch blocked (no opt-in)',
        category: 'consent',
        detail: 'Caller +919848011204 has no documented WhatsApp opt-in on file.',
        isDemoRecord: true,
      },
    ];
  }

  public addActivity(
    actor: string,
    action: string,
    category: ActivityLog['category'],
    detail: string,
    isDemoRecord = true
  ): void {
    this.activityLogs.unshift({
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      timestampIso: new Date().toISOString(),
      actor,
      action,
      category,
      detail,
      isDemoRecord,
    });
    if (this.activityLogs.length > 100) {
      this.activityLogs = this.activityLogs.slice(0, 100);
    }
  }

  public getDashboardState(): DashboardStatePayload {
    const waConfig = getWhatsAppConfig();
    const nowKolkata = getKolkataTimeInfo(new Date());

    return {
      system: {
        mode: waConfig.mode === 'live' ? 'live' : 'demo_test',
        whatsappMode: waConfig.mode,
        whatsappCredentialsConfigured: waConfig.credentialsConfigured,
        firebaseConnected: false,
        androidDeviceVerifiedOnHandset: false,
        timezone: 'Asia/Kolkata',
        webhookPath: '/api/webhooks/whatsapp',
        callEventsPath: '/api/call-events',
        currentKolkataTime: nowKolkata.formattedDateTime,
        currentKolkataWeekday: nowKolkata.weekday,
        isCurrentlySunday: nowKolkata.isSunday,
      },
      metrics: computeDashboardMetrics(this.calls, this.messages, this.enquiries),
      settings: this.settings,
      devices: this.devices,
      calls: this.calls,
      patients: this.patients,
      consentRecords: this.consentRecords,
      conversations: this.conversations,
      messages: this.messages,
      enquiries: this.enquiries,
      activityLogs: this.activityLogs,
      users: this.users,
    };
  }
}
