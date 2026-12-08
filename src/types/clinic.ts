export type NavSection =
  | 'overview'
  | 'missed-calls'
  | 'enquiries'
  | 'conversations'
  | 'message-logs'
  | 'schedule'
  | 'devices'
  | 'settings';

export type WeekdayKey =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type UserRole = 'admin' | 'staff';

export interface StaffUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface DaySchedule {
  day: WeekdayKey;
  isOpen: boolean;
  openTime: string; // HH:mm in Asia/Kolkata, empty when TBD or closed
  closeTime: string; // HH:mm in Asia/Kolkata, empty when TBD or closed
  hoursConfigured: boolean;
  note?: string;
}

export interface DoctorProfile {
  id: string;
  name: string;
  specialty: 'Gastroenterology' | 'Dermatology';
}

export interface ClinicSettings {
  id: string;
  clinicName: string;
  location: string;
  timezone: 'Asia/Kolkata';
  clinicPhoneLabel: string;
  doctors: DoctorProfile[];
  schedule: DaySchedule[];
  templates: {
    sundayClosedTemplateName: string;
    weekdayMissedTemplateName: string;
    sundayClosedMessage: string;
    weekdayMissedMessage: string;
    sundayAckMessage: string;
    weekdayAckMessage: string;
  };
  duplicateSuppressionMinutes: number;
  notifications: {
    emailSummaryEnabled: boolean;
    notifyOnDeliveryFailure: boolean;
    notifyOnSundayEnquiry: boolean;
    notifyEmail: string;
  };
  updatedAt: string;
  updatedBy: string;
}

export type DeviceVerificationState = 'awaiting_first_event' | 'active';

export interface CompanionDevice {
  id: string;
  deviceName: string;
  automationTool: 'MacroDroid';
  simLabel: string;
  verificationState: DeviceVerificationState;
  lastEventAt: string | null;
  eventsSubmittedCount: number;
  notes: string;
}

export type ConsentStatus = 'opted_in' | 'opted_out' | 'no_consent';

export type ConsentSource =
  | 'front_desk_registration'
  | 'clinic_intake_form'
  | 'patient_whatsapp_initiation'
  | 'none_recorded'
  | 'whatsapp_stop_keyword';

export interface ConsentRecord {
  id: string;
  phoneNumber: string; // E.164 e.g. +919848012345
  patientName: string;
  status: ConsentStatus;
  source: ConsentSource;
  documentedAt: string | null;
  optedOutAt: string | null;
  recordedBy: string;
  notes: string;
}

export interface PatientRecord {
  id: string;
  phoneNumber: string;
  displayName: string;
  preferredDoctor: string | null;
  totalMissedCalls: number;
  lastContactAt: string;
}

export type CallRecordStatus = 'missed_unanswered' | 'duplicate_suppressed';

export type CallWhatsAppStatus =
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'blocked_no_opt_in'
  | 'blocked_opted_out'
  | 'suppressed_duplicate'
  | 'not_configured';

export type EnquiryFollowUpStatus = 'pending' | 'contacted' | 'resolved';

export interface MissedCallRecord {
  id: string;
  eventId: string;
  deviceId: string;
  callerPhone: string;
  callerName: string;
  timestampIso: string;
  weekday: WeekdayKey;
  isSunday: boolean;
  callStatus: CallRecordStatus;
  whatsappStatus: CallWhatsAppStatus;
  whatsappMessageId: string | null;
  enquiryId: string | null;
  enquiryStatus: EnquiryFollowUpStatus | 'no_reply_yet';
  scenario: 'sunday_closed' | 'weekday_missed';
  complianceNote: string;
}

export interface PatientEnquiry {
  id: string;
  callerPhone: string;
  callerName: string;
  conversationId: string;
  callId: string | null;
  purpose: string;
  preferredDoctor: string;
  receivedAtIso: string;
  receivedWeekday: WeekdayKey;
  followUpStatus: EnquiryFollowUpStatus;
  autoAckSent: boolean;
  staffNotes: string;
  updatedAtIso: string;
}

export type MessageDirection = 'outbound' | 'inbound';

export type MessageDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'received';

export type MessageKind =
  | 'template_sunday_closed'
  | 'template_weekday_missed'
  | 'auto_ack_sunday'
  | 'auto_ack_weekday'
  | 'patient_reply'
  | 'staff_manual_template'
  | 'opt_out_confirmation';

export interface WhatsAppMessage {
  id: string;
  wamid: string;
  conversationId: string;
  phoneNumber: string;
  direction: MessageDirection;
  kind: MessageKind;
  templateName: string | null;
  body: string;
  timestampIso: string;
  deliveryStatus: MessageDeliveryStatus;
  failureReason: string | null;
  retryCount: number;
}

export interface ConversationThread {
  id: string;
  phoneNumber: string;
  patientName: string;
  lastMessageAtIso: string;
  lastInboundAtIso: string | null;
  lastMessagePreview: string;
  autoAckSentForLatestCycle: boolean;
  unreadCount: number;
  scenario: 'sunday_closed' | 'weekday_missed';
  consentStatus: ConsentStatus;
}

export interface ActivityLog {
  id: string;
  timestampIso: string;
  actor: string;
  action: string;
  category: 'call_event' | 'whatsapp' | 'consent' | 'enquiry' | 'settings' | 'device';
  detail: string;
}

export interface SystemRuntimeStatus {
  whatsappCredentialsConfigured: boolean;
  whatsappWebhookConfigured: boolean;
  macrodroidSecretConfigured: boolean;
  firebaseConnected: boolean;
  firebaseProjectId: string | null;
  timezone: 'Asia/Kolkata';
  publicBaseUrl: string;
  webhookPath: string;
  callEventsPath: string;
  currentKolkataTime: string;
  currentKolkataWeekday: WeekdayKey;
  isCurrentlySunday: boolean;
  missingSecrets: string[];
}

export interface DashboardMetrics {
  totalMissedCalls: number;
  whatsappMessagesSent: number;
  deliveryFailures: number;
  pendingEnquiries: number;
  contactedEnquiries: number;
  resolvedEnquiries: number;
}

export interface DashboardStatePayload {
  system: SystemRuntimeStatus;
  metrics: DashboardMetrics;
  settings: ClinicSettings;
  devices: CompanionDevice[];
  calls: MissedCallRecord[];
  patients: PatientRecord[];
  consentRecords: ConsentRecord[];
  conversations: ConversationThread[];
  messages: WhatsAppMessage[];
  enquiries: PatientEnquiry[];
  activityLogs: ActivityLog[];
  users: StaffUser[];
}

export interface MacroDroidCallEventInput {
  eventId?: string;
  deviceId: string;
  callerPhone: string;
  callerName?: string;
  callTimestamp: string;
  callStatus: string;
}
