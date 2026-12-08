import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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

interface PersistedClinicState {
  users: StaffUser[];
  settings: ClinicSettings;
  devices: CompanionDevice[];
  calls: MissedCallRecord[];
  patients: PatientRecord[];
  consentRecords: ConsentRecord[];
  conversations: ConversationThread[];
  messages: WhatsAppMessage[];
  enquiries: PatientEnquiry[];
  activityLogs: ActivityLog[];
  processedCallEventIds: string[];
  processedWebhookMessageIds: string[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'clinic-state.json');

function readFirebaseConfigStatus(): { connected: boolean; projectId: string | null } {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return { connected: false, projectId: null };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
    };
    const projectId = (parsed.projectId ?? '').trim();
    if (!projectId || projectId === 'remixed-project-id') {
      return { connected: false, projectId: null };
    }
    return { connected: true, projectId };
  } catch {
    return { connected: false, projectId: null };
  }
}

/**
 * Clean production data store mirroring all 10 Firestore collections.
 * Contains ZERO simulated/demo patient records. Persists live configuration,
 * consent records, real MacroDroid missed-call events, and real Meta WhatsApp
 * webhook records cleanly on disk until Firestore provisioning is completed.
 */
export class ClinicStore {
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

  public processedCallEventIds: Set<string>;
  public processedWebhookMessageIds: Set<string>;

  constructor() {
    this.processedCallEventIds = new Set<string>();
    this.processedWebhookMessageIds = new Set<string>();

    this.users = [];
    this.calls = [];
    this.patients = [];
    this.consentRecords = [];
    this.conversations = [];
    this.messages = [];
    this.enquiries = [];
    this.activityLogs = [];

    this.settings = {
      id: 'clinic_primary',
      clinicName: 'Tanvi Gastro & Skin Clinic',
      location: 'Kurnool, Andhra Pradesh, India',
      timezone: 'Asia/Kolkata',
      clinicPhoneLabel: 'Existing Clinic Mobile SIM (Preserved — MacroDroid Integration)',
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
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Tuesday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Wednesday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Thursday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Friday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Saturday',
          isOpen: true,
          openTime: '',
          closeTime: '',
          hoursConfigured: false,
          note: 'Working day — exact hours configurable in Schedule',
        },
        {
          day: 'Sunday',
          isOpen: false,
          openTime: '',
          closeTime: '',
          hoursConfigured: true,
          note: 'Clinic closed — Sunday approved template & Monday callback queue',
        },
      ],
      templates: {
        sundayClosedTemplateName:
          (process.env.WHATSAPP_TEMPLATE_SUNDAY_CLOSED ?? 'tanvi_sunday_closed_followup').trim(),
        weekdayMissedTemplateName:
          (process.env.WHATSAPP_TEMPLATE_WEEKDAY_MISSED ?? 'tanvi_weekday_missed_call').trim(),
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
      updatedAt: new Date().toISOString(),
      updatedBy: 'Initial Clinic Configuration',
    };

    this.devices = [
      {
        id: 'clinic-kurnool-phone-01',
        deviceName: 'Kurnool Reception Android Phone (MacroDroid)',
        automationTool: 'MacroDroid',
        simLabel: 'Existing Clinic Mobile SIM (No Virtual Number)',
        verificationState: 'awaiting_first_event',
        lastEventAt: null,
        eventsSubmittedCount: 0,
        notes:
          'Configure MacroDroid Missed Call trigger on the clinic phone to POST JSON events to /api/call-events with the X-Tanvi-Device-Secret header.',
      },
    ];

    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedClinicState>;

      if (Array.isArray(parsed.users)) this.users = parsed.users;
      if (parsed.settings) this.settings = parsed.settings;
      if (Array.isArray(parsed.devices) && parsed.devices.length > 0) this.devices = parsed.devices;
      if (Array.isArray(parsed.calls)) this.calls = parsed.calls;
      if (Array.isArray(parsed.patients)) this.patients = parsed.patients;
      if (Array.isArray(parsed.consentRecords)) this.consentRecords = parsed.consentRecords;
      if (Array.isArray(parsed.conversations)) this.conversations = parsed.conversations;
      if (Array.isArray(parsed.messages)) this.messages = parsed.messages;
      if (Array.isArray(parsed.enquiries)) this.enquiries = parsed.enquiries;
      if (Array.isArray(parsed.activityLogs)) this.activityLogs = parsed.activityLogs;
      if (Array.isArray(parsed.processedCallEventIds)) {
        this.processedCallEventIds = new Set(parsed.processedCallEventIds);
      }
      if (Array.isArray(parsed.processedWebhookMessageIds)) {
        this.processedWebhookMessageIds = new Set(parsed.processedWebhookMessageIds);
      }
    } catch {
      // Ignore corrupt local file and start with clean clinic configuration
    }
  }

  public saveToDisk(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const snapshot: PersistedClinicState = {
        users: this.users,
        settings: this.settings,
        devices: this.devices,
        calls: this.calls,
        patients: this.patients,
        consentRecords: this.consentRecords,
        conversations: this.conversations,
        messages: this.messages,
        enquiries: this.enquiries,
        activityLogs: this.activityLogs,
        processedCallEventIds: Array.from(this.processedCallEventIds).slice(-2000),
        processedWebhookMessageIds: Array.from(this.processedWebhookMessageIds).slice(-2000),
      };
      fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only filesystem environments
    }
  }

  public addActivity(
    actor: string,
    action: string,
    category: ActivityLog['category'],
    detail: string
  ): void {
    this.activityLogs.unshift({
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      timestampIso: new Date().toISOString(),
      actor,
      action,
      category,
      detail,
    });
    if (this.activityLogs.length > 200) {
      this.activityLogs = this.activityLogs.slice(0, 200);
    }
    this.saveToDisk();
  }

  public getDashboardState(requestBaseUrl?: string): DashboardStatePayload {
    const waConfig = getWhatsAppConfig();
    const fbStatus = readFirebaseConfigStatus();
    const macrodroidSecretConfigured = Boolean((process.env.MACRODROID_DEVICE_SECRET ?? '').trim());
    const nowKolkata = getKolkataTimeInfo(new Date());

    const missingSecrets: string[] = [];
    if (!macrodroidSecretConfigured) missingSecrets.push('MACRODROID_DEVICE_SECRET');
    if (!waConfig.accessToken) missingSecrets.push('WHATSAPP_ACCESS_TOKEN');
    if (!waConfig.phoneNumberId) missingSecrets.push('WHATSAPP_PHONE_NUMBER_ID');
    if (!waConfig.appSecret) missingSecrets.push('WHATSAPP_APP_SECRET');
    if (!waConfig.webhookVerifyToken) missingSecrets.push('WHATSAPP_WEBHOOK_VERIFY_TOKEN');

    const envAppUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
    const publicBaseUrl =
      envAppUrl && envAppUrl !== 'MY_APP_URL'
        ? envAppUrl
        : (requestBaseUrl ?? 'https://your-deployed-service.run.app').replace(/\/+$/, '');

    return {
      system: {
        whatsappCredentialsConfigured: waConfig.credentialsConfigured,
        whatsappWebhookConfigured: waConfig.webhookConfigured,
        macrodroidSecretConfigured,
        firebaseConnected: fbStatus.connected,
        firebaseProjectId: fbStatus.projectId,
        timezone: 'Asia/Kolkata',
        publicBaseUrl,
        webhookPath: '/api/webhooks/whatsapp',
        callEventsPath: '/api/call-events',
        currentKolkataTime: nowKolkata.formattedDateTime,
        currentKolkataWeekday: nowKolkata.weekday,
        isCurrentlySunday: nowKolkata.isSunday,
        missingSecrets,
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
