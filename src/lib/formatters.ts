import type {
  CallWhatsAppStatus,
  ConsentStatus,
  EnquiryFollowUpStatus,
  MessageDeliveryStatus,
} from '../types/clinic';

export function formatKolkataTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatted} IST`;
}

export function formatKolkataShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatWhatsAppCallStatus(status: CallWhatsAppStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'read':
      return { label: 'Read', toneClass: 'text-emerald-700' };
    case 'delivered':
      return { label: 'Delivered', toneClass: 'text-emerald-700' };
    case 'sent_test_mode':
      return { label: 'Sent (Test Mode)', toneClass: 'text-zinc-900' };
    case 'failed':
      return { label: 'Delivery Failed', toneClass: 'text-red-700' };
    case 'blocked_no_opt_in':
      return { label: 'Blocked — No Opt-In', toneClass: 'text-amber-700' };
    case 'blocked_opted_out':
      return { label: 'Blocked — Opted Out', toneClass: 'text-red-700' };
    case 'suppressed_duplicate':
      return { label: 'Suppressed — Duplicate', toneClass: 'text-zinc-500' };
  }
}

export function formatEnquiryStatus(status: EnquiryFollowUpStatus | 'no_reply_yet'): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'open':
      return { label: 'Open', toneClass: 'text-zinc-900 font-semibold' };
    case 'pending_callback':
      return { label: 'Pending Callback', toneClass: 'text-amber-700 font-medium' };
    case 'completed':
      return { label: 'Completed', toneClass: 'text-emerald-700 font-medium' };
    case 'no_reply_yet':
      return { label: 'Awaiting Reply', toneClass: 'text-zinc-500' };
  }
}

export function formatDeliveryStatus(status: MessageDeliveryStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'read':
      return { label: 'Read', toneClass: 'text-emerald-700' };
    case 'delivered':
      return { label: 'Delivered', toneClass: 'text-emerald-700' };
    case 'sent':
      return { label: 'Sent', toneClass: 'text-zinc-800' };
    case 'sent_test_mode':
      return { label: 'Sent (Test Mode)', toneClass: 'text-zinc-700' };
    case 'queued':
      return { label: 'Queued', toneClass: 'text-zinc-500' };
    case 'received':
      return { label: 'Received', toneClass: 'text-zinc-900' };
    case 'failed':
      return { label: 'Failed', toneClass: 'text-red-700' };
  }
}

export function formatConsentStatus(status: ConsentStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'opted_in':
      return { label: 'Opted In', toneClass: 'text-emerald-700' };
    case 'opted_out':
      return { label: 'Opted Out', toneClass: 'text-red-700' };
    case 'no_consent':
      return { label: 'No Consent', toneClass: 'text-amber-700' };
  }
}
