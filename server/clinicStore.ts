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
import { getAdminFirestore, getFirebaseProjectId } from './firebaseAdmin';
import type { DocumentData, DocumentReference, Firestore } from 'firebase-admin/firestore';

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

/**
 * Production clinic store backed by Firestore. The JSON file is used only for
 * local previews when Firebase is not configured; deployed instances fail
 * closed instead of relying on an ephemeral filesystem.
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

  private firestore: Firestore | null = null;
  private firebaseProjectId: string | null = null;
  private persistenceQueue: Promise<void> = Promise.resolve();
  private persistenceError: string | null = null;
  private readonly persistedFingerprints = new Map<string, string>();

  private isProductionRuntime(): boolean {
    return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
  }

  private getCollectionBindings(): Array<{
    name: string;
    get: () => Array<{ id: string }>;
    set: (rows: Array<{ id: string }>) => void;
  }> {
    return [
      { name: 'users', get: () => this.users, set: (rows) => { this.users = rows as StaffUser[]; } },
      { name: 'clinicSettings', get: () => [this.settings], set: (rows) => { if (rows[0]) this.settings = rows[0] as ClinicSettings; } },
      { name: 'devices', get: () => this.devices, set: (rows) => { this.devices = rows as CompanionDevice[]; } },
      { name: 'calls', get: () => this.calls, set: (rows) => { this.calls = rows as MissedCallRecord[]; } },
      { name: 'patients', get: () => this.patients, set: (rows) => { this.patients = rows as PatientRecord[]; } },
      { name: 'consentRecords', get: () => this.consentRecords, set: (rows) => { this.consentRecords = rows as ConsentRecord[]; } },
      { name: 'conversations', get: () => this.conversations, set: (rows) => { this.conversations = rows as ConversationThread[]; } },
      { name: 'messages', get: () => this.messages, set: (rows) => { this.messages = rows as WhatsAppMessage[]; } },
      { name: 'enquiries', get: () => this.enquiries, set: (rows) => { this.enquiries = rows as PatientEnquiry[]; } },
      { name: 'activityLogs', get: () => this.activityLogs, set: (rows) => { this.activityLogs = rows as ActivityLog[]; } },
    ];
  }

  /**
   * Connects the store to Firestore and loads persisted clinic records before
   * the HTTP server starts accepting traffic. Production never falls back to
   * an ephemeral local file.
   */
  public async initialize(): Promise<void> {
    try {
      this.firebaseProjectId = getFirebaseProjectId();
      this.firestore = getAdminFirestore();

      for (const binding of this.getCollectionBindings()) {
        const snapshot = await this.firestore.collection(binding.name).get();
        if (snapshot.docs.length > 0) {
          binding.set(snapshot.docs.map((doc) => ({
            ...doc.data(),
            id: doc.id,
          })));
        }

        for (const doc of snapshot.docs) {
          this.persistedFingerprints.set(
            `${binding.name}/${doc.id}`,
            JSON.stringify(doc.data())
          );
        }
      }

      const implicitInitiationConsents = this.consentRecords.filter(
        (record) => record.source === 'patient_whatsapp_initiation' && record.status === 'opted_in'
      );
      for (const consent of implicitInitiationConsents) {
        consent.status = 'no_consent';
        consent.documentedAt = null;
        consent.notes = 'Migrated: an inbound WhatsApp conversation alone is not ongoing business-initiated opt-in.';
        const conversation = this.conversations.find((item) => item.phoneNumber === consent.phoneNumber);
        if (conversation) conversation.consentStatus = 'no_consent';
      }

      const metadata = await this.firestore.collection('_system').doc('state').get();
      if (metadata.exists) {
        const data = metadata.data() ?? {};
        if (Array.isArray(data.processedCallEventIds)) {
          this.processedCallEventIds = new Set(data.processedCallEventIds.filter((id: unknown) => typeof id === 'string'));
        }
        if (Array.isArray(data.processedWebhookMessageIds)) {
          this.processedWebhookMessageIds = new Set(data.processedWebhookMessageIds.filter((id: unknown) => typeof id === 'string'));
        }
        this.persistedFingerprints.set('_system/state', JSON.stringify(data));
      }

      this.saveToDisk();
      await this.flush();
    } catch (error) {
      this.firestore = null;
      this.firebaseProjectId = null;
      if (this.isProductionRuntime()) {
        throw error;
      }
      console.warn(
        'Firebase Admin is not available in this local preview. Persistent Firestore mode will activate after Firebase is configured.',
        error
      );
    }
  }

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

    if (!this.isProductionRuntime()) this.loadFromDisk();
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

  private captureSnapshot(): Array<{ name: string; rows: Array<{ id: string; data: DocumentData }> }> {
    return this.getCollectionBindings().map((binding) => ({
      name: binding.name,
      rows: binding.get().map((record) => {
        const cloned = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
        const id = String(cloned.id ?? '');
        delete cloned.id;
        return { id, data: cloned as DocumentData };
      }).filter((row) => Boolean(row.id)),
    }));
  }

  private async persistSnapshot(
    snapshot: Array<{ name: string; rows: Array<{ id: string; data: DocumentData }> }>
  ): Promise<void> {
    if (!this.firestore) return;

    type PendingWrite = {
      path: string;
      reference: DocumentReference;
      data?: DocumentData;
      fingerprint?: string;
      remove?: boolean;
    };
    const operations: PendingWrite[] = [];
    const currentPaths = new Set<string>();

    for (const collection of snapshot) {
      for (const row of collection.rows) {
        const documentPath = `${collection.name}/${row.id}`;
        currentPaths.add(documentPath);
        const fingerprint = JSON.stringify(row.data);
        if (this.persistedFingerprints.get(documentPath) !== fingerprint) {
          operations.push({
            path: documentPath,
            reference: this.firestore.collection(collection.name).doc(row.id),
            data: row.data,
            fingerprint,
          });
        }
      }

      const prefix = `${collection.name}/`;
      for (const existingPath of this.persistedFingerprints.keys()) {
        if (existingPath.startsWith(prefix) && !currentPaths.has(existingPath)) {
          operations.push({
            path: existingPath,
            reference: this.firestore.doc(existingPath),
            remove: true,
          });
        }
      }
    }

    const metadata = {
      processedCallEventIds: Array.from(this.processedCallEventIds).slice(-2000),
      processedWebhookMessageIds: Array.from(this.processedWebhookMessageIds).slice(-2000),
    };
    const metadataFingerprint = JSON.stringify(metadata);
    if (this.persistedFingerprints.get('_system/state') !== metadataFingerprint) {
      operations.push({
        path: '_system/state',
        reference: this.firestore.collection('_system').doc('state'),
        data: metadata,
        fingerprint: metadataFingerprint,
      });
    }

    for (let offset = 0; offset < operations.length; offset += 400) {
      const chunk = operations.slice(offset, offset + 400);
      const batch = this.firestore.batch();
      for (const operation of chunk) {
        if (operation.remove) batch.delete(operation.reference);
        else batch.set(operation.reference, operation.data ?? {});
      }
      await batch.commit();

      for (const operation of chunk) {
        if (operation.remove) this.persistedFingerprints.delete(operation.path);
        else this.persistedFingerprints.set(operation.path, operation.fingerprint ?? '');
      }
    }

    this.persistenceError = null;
  }

  public saveToDisk(): void {
    if (!this.firestore) {
      if (!this.isProductionRuntime()) this.saveLocalSnapshot();
      return;
    }

    const snapshot = this.captureSnapshot();
    this.persistenceQueue = this.persistenceQueue
      .then(() => this.persistSnapshot(snapshot))
      .catch((error) => {
        this.persistenceError = error instanceof Error ? error.message : 'Unknown Firestore write error';
        console.error('Firestore persistence failed:', error);
      });
  }

  private saveLocalSnapshot(): void {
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
      // Local preview persistence is best-effort only. Production uses Firestore.
    }
  }

  public async flush(): Promise<void> {
    await this.persistenceQueue;
    if (this.isProductionRuntime() && !this.firestore) {
      throw new Error('Firestore is not connected; refusing to report a successful data write.');
    }
    if (this.persistenceError) {
      throw new Error(`Firestore persistence failed: ${this.persistenceError}`);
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
    const fbStatus = { connected: Boolean(this.firestore && !this.persistenceError), projectId: this.firebaseProjectId };
    const macrodroidSecretConfigured = Boolean((process.env.MACRODROID_DEVICE_SECRET ?? '').trim());
    const nowKolkata = getKolkataTimeInfo(new Date());

    const missingSecrets: string[] = [];
    if (!macrodroidSecretConfigured) missingSecrets.push('MACRODROID_DEVICE_SECRET');
    if (!(process.env.CLINIC_ADMIN_EMAILS ?? '').trim()) missingSecrets.push('CLINIC_ADMIN_EMAILS');
    if (!fbStatus.connected) missingSecrets.push('FIREBASE_PROJECT_ID / Firestore Admin access');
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
