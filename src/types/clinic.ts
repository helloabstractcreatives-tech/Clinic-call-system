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

export type DeviceVerificationState = 'not_tested_on_handset' | 'registered_test_only' | 'verified_live';

export interface CompanionDevice {
  id: string;
  deviceName: string;
  manufacturerModel: string;
  androidVersion: string;
  appVersion: string;
  simLabel: string;
  verificationState: DeviceVerificationState;
  status: 'unverified_setup_pending' | 'test_mode_only' | 'offline';
  tokenHint: string;
  lastHeartbeatAt: string | null;
  eventsSubmittedCount: number;
  notes: string;
  isDemoRecord: boolean;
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
  isDemoRecord: boolean;
}

export interface PatientRecord {
  id: string;
  phoneNumber: string;
  displayName: string;
  preferredDoctor: string | null;
  totalMissedCalls: number;
  lastContactAt: string;
  isDemoRecord: boolean;
}

export type CallRecordStatus = 'missed_unanswered' | 'duplicate_suppressed';

export type CallWhatsAppStatus =
  | 'sent_test_mode'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'blocked_no_opt_in'
  | 'blocked_opted_out'
  | 'suppressed_duplicate';

export type EnquiryFollowUpStatus = 'open' | 'pending_callback' | 'completed';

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
  isDemoRecord: boolean;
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
  isDemoRecord: boolean;
}

export type MessageDirection = 'outbound' | 'inbound';

export type MessageDeliveryStatus =
  | 'queued'
  | 'sent_test_mode'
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
  mode: 'test' | 'live';
  isDemoRecord: boolean;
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
  isDemoRecord: boolean;
}

export interface ActivityLog {
  id: string;
  timestampIso: string;
  actor: string;
  action: string;
  category: 'call_event' | 'whatsapp' | 'consent' | 'enquiry' | 'settings' | 'device';
  detail: string;
  isDemoRecord: boolean;
}

export interface SystemRuntimeStatus {
  mode: 'demo_test' | 'live';
  whatsappMode: 'test' | 'live';
  whatsappCredentialsConfigured: boolean;
  firebaseConnected: boolean;
  androidDeviceVerifiedOnHandset: boolean;
  timezone: 'Asia/Kolkata';
  webhookPath: string;
  callEventsPath: string;
  currentKolkataTime: string;
  currentKolkataWeekday: WeekdayKey;
  isCurrentlySunday: boolean;
}

export interface DashboardMetrics {
  totalMissedCalls: number;
  whatsappMessagesSent: number;
  deliveryFailures: number;
  openEnquiries: number;
  pendingCallbacks: number;
  completedFollowUps: number;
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

export interface CallEventInput {
  eventId: string;
  deviceId: string;
  callerPhone: string;
  callerName?: string;
  occurredAtIso: string;
  callState?: 'MISSED' | 'REJECTED_UNANSWERED';
  ringDurationSeconds?: number;
}
