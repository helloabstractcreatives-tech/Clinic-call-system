import { useMemo, useState, type FormEvent } from 'react';
import {
  formatConsentStatus,
  formatDeliveryStatus,
  formatKolkataTimestamp,
} from '../lib/formatters';
import type {
  ConsentRecord,
  ConsentSource,
  ConsentStatus,
  MessageDeliveryStatus,
  WhatsAppMessage,
} from '../types/clinic';

interface MessageLogsViewProps {
  messages: WhatsAppMessage[];
  consentRecords: ConsentRecord[];
  onSaveConsent: (payload: {
    phoneNumber: string;
    patientName: string;
    status: ConsentStatus;
    source: ConsentSource;
    notes: string;
  }) => Promise<void>;
}

export function MessageLogsView({
  messages,
  consentRecords,
  onSaveConsent,
}: MessageLogsViewProps) {
  const [activeTab, setActiveTab] = useState<'logs' | 'consent'>('logs');
  const [statusFilter, setStatusFilter] = useState<'all' | MessageDeliveryStatus>('all');

  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [statusInput, setStatusInput] = useState<ConsentStatus>('opted_in');
  const [sourceInput, setSourceInput] = useState<ConsentSource>('front_desk_registration');
  const [notesInput, setNotesInput] = useState('');
  const [savingConsent, setSavingConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  const filteredMessages = useMemo(() => {
    return messages.filter((m) => statusFilter === 'all' || m.deliveryStatus === statusFilter);
  }, [messages, statusFilter]);

  async function handleConsentSubmit(e: FormEvent) {
    e.preventDefault();
    setConsentError(null);
    if (!phoneInput.trim()) {
      setConsentError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setSavingConsent(true);
    try {
      await onSaveConsent({
        phoneNumber: phoneInput.trim(),
        patientName: nameInput.trim(),
        status: statusInput,
        source: sourceInput,
        notes: notesInput.trim(),
      });
      setPhoneInput('');
      setNameInput('');
      setNotesInput('');
    } catch (err) {
      setConsentError(err instanceof Error ? err.message : 'Unable to save consent record.');
    } finally {
      setSavingConsent(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h2 className="text-xl font-semibold text-zinc-950">
            WhatsApp Message Logs &amp; Consent Compliance
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Official Meta WhatsApp Business Platform Cloud API audit trail, delivery failure diagnostics, and documented patient opt-in / opt-out records.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-md self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'logs'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Delivery Logs ({messages.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('consent')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'consent'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Consent &amp; Opt-Out Registry ({consentRecords.length})
          </button>
        </div>
      </div>

      {activeTab === 'logs' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              Showing {filteredMessages.length} real Cloud API message events
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="log-status-filter" className="text-xs text-zinc-500">
                Status
              </label>
              <select
                id="log-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | MessageDeliveryStatus)}
                className="px-3 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
              >
                <option value="all">All</option>
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="read">Read</option>
                <option value="received">Received</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
            {filteredMessages.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900">No WhatsApp messages logged yet</p>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Every real Meta WhatsApp Cloud API template dispatch, delivery status receipt, and incoming reply will be recorded here with its Meta message ID.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                      <th className="py-3 px-5">Recipient / Sender</th>
                      <th className="py-3 px-4">Direction &amp; Type</th>
                      <th className="py-3 px-4">Template / Message ID</th>
                      <th className="py-3 px-4">Timestamp (IST)</th>
                      <th className="py-3 px-5">Delivery Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-sm">
                    {filteredMessages.map((msg) => {
                      const delivery = formatDeliveryStatus(msg.deliveryStatus);
                      return (
                        <tr key={msg.id} className="hover:bg-zinc-50/70 align-top">
                          <td className="py-3 px-5 font-mono text-xs tabular-nums text-zinc-900 whitespace-nowrap">
                            {msg.phoneNumber}
                          </td>
                          <td className="py-3 px-4 text-xs text-zinc-700 whitespace-nowrap">
                            <span className="font-medium capitalize">{msg.direction}</span>
                            <span className="block text-zinc-500">
                              {msg.kind.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <p className="font-mono text-[11px] text-zinc-800 truncate">
                              {msg.templateName ?? 'Session Message (24h Window)'}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-500 truncate mt-0.5">
                              {msg.wamid}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums text-zinc-600 whitespace-nowrap">
                            {formatKolkataTimestamp(msg.timestampIso)}
                          </td>
                          <td className="py-3 px-5 max-w-xs">
                            <p className={`text-xs font-medium ${delivery.toneClass}`}>
                              {delivery.label}
                            </p>
                            {msg.failureReason && (
                              <p className="text-[11px] text-red-700 mt-0.5 leading-snug">
                                {msg.failureReason} (Retries: {msg.retryCount})
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Consent Records Table */}
          <div className="xl:col-span-2 border border-zinc-200 rounded-lg bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200">
              <h3 className="text-sm font-semibold text-zinc-950">Documented Consent Registry</h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Meta policy requires explicit documented opt-in before business-initiated missed-call templates. A missed phone call alone is never valid consent.
              </p>
            </div>
            {consentRecords.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900">No consent records yet</p>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Use the form on the right to document patient WhatsApp opt-in collected at registration or clinic intake.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                      <th className="py-3 px-5">Patient &amp; Number</th>
                      <th className="py-3 px-4">Consent Status</th>
                      <th className="py-3 px-4">Evidence Source</th>
                      <th className="py-3 px-5">Updated (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-sm">
                    {consentRecords.map((rec) => {
                      const st = formatConsentStatus(rec.status);
                      return (
                        <tr key={rec.id} className="hover:bg-zinc-50/70 align-top">
                          <td className="py-3 px-5">
                            <p className="text-xs font-medium text-zinc-950">{rec.patientName}</p>
                            <p className="font-mono text-xs tabular-nums text-zinc-500 mt-0.5">
                              {rec.phoneNumber}
                            </p>
                          </td>
                          <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${st.toneClass}`}>
                            {st.label}
                          </td>
                          <td className="py-3 px-4 text-xs text-zinc-600">
                            <p className="capitalize">{rec.source.replace(/_/g, ' ')}</p>
                            {rec.notes && (
                              <p className="text-[11px] text-zinc-500 mt-0.5">{rec.notes}</p>
                            )}
                          </td>
                          <td className="py-3 px-5 font-mono text-xs tabular-nums text-zinc-500 whitespace-nowrap">
                            {rec.optedOutAt
                              ? formatKolkataTimestamp(rec.optedOutAt)
                              : rec.documentedAt
                                ? formatKolkataTimestamp(rec.documentedAt)
                                : 'Not documented'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add / Update Consent Form */}
          <form
            onSubmit={handleConsentSubmit}
            className="border border-zinc-200 rounded-lg bg-white p-6 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-zinc-950">Record or Update Consent</h3>
              <p className="text-xs text-zinc-500 mt-1">
                Log front-desk intake opt-in or manually opt out a patient number.
              </p>
            </div>

            <div>
              <label htmlFor="consent-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                Mobile Number
              </label>
              <input
                id="consent-phone"
                type="text"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+919848012345"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="consent-name" className="block text-xs font-medium text-zinc-700 mb-1">
                Patient Name
              </label>
              <input
                id="consent-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Patient name"
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="consent-status" className="block text-xs font-medium text-zinc-700 mb-1">
                Consent Status
              </label>
              <select
                id="consent-status"
                value={statusInput}
                onChange={(e) => setStatusInput(e.target.value as ConsentStatus)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white"
              >
                <option value="opted_in">Opted In (Documented)</option>
                <option value="opted_out">Opted Out (Block All)</option>
                <option value="no_consent">No Consent</option>
              </select>
            </div>

            <div>
              <label htmlFor="consent-source" className="block text-xs font-medium text-zinc-700 mb-1">
                Consent Source
              </label>
              <select
                id="consent-source"
                value={sourceInput}
                onChange={(e) => setSourceInput(e.target.value as ConsentSource)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white"
              >
                <option value="front_desk_registration">Front Desk Registration</option>
                <option value="clinic_intake_form">Clinic Intake Form</option>
                <option value="patient_whatsapp_initiation">Patient WhatsApp Initiation</option>
                <option value="whatsapp_stop_keyword">WhatsApp STOP Keyword</option>
              </select>
            </div>

            <div>
              <label htmlFor="consent-notes" className="block text-xs font-medium text-zinc-700 mb-1">
                Audit Notes
              </label>
              <input
                id="consent-notes"
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="e.g. Signed reception form on visit"
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
              />
            </div>

            {consentError && (
              <p role="alert" className="text-xs text-red-700">
                {consentError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingConsent}
              className="w-full px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 cursor-pointer"
            >
              {savingConsent ? 'Saving...' : 'Save Consent Record'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
