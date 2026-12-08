import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatEnquiryStatus, formatKolkataTimestamp } from '../lib/formatters';
import type { EnquiryFollowUpStatus, PatientEnquiry } from '../types/clinic';

interface EnquiriesViewProps {
  enquiries: PatientEnquiry[];
  initialSelectedId: string | null;
  onClearInitialSelected: () => void;
  onUpdateEnquiry: (
    id: string,
    patch: { followUpStatus: EnquiryFollowUpStatus; preferredDoctor: string; staffNotes: string }
  ) => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
}

const DOCTOR_OPTIONS = [
  'Not specified',
  'Dr. G. Mohan Reddy — Gastroenterology',
  'Dr. K. Sirisha Reddy — Dermatology',
  'Both Doctors Mentioned (Staff Review)',
];

export function EnquiriesView({
  enquiries,
  initialSelectedId,
  onClearInitialSelected,
  onUpdateEnquiry,
  onOpenConversation,
}: EnquiriesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EnquiryFollowUpStatus>('all');
  const [doctorFilter, setDoctorFilter] = useState<'all' | 'gastro' | 'derm' | 'unspecified'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);

  const [editStatus, setEditStatus] = useState<EnquiryFollowUpStatus>('pending');
  const [editDoctor, setEditDoctor] = useState('Not specified');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      onClearInitialSelected();
    }
  }, [initialSelectedId, onClearInitialSelected]);

  const selectedEnquiry = useMemo(
    () => enquiries.find((e) => e.id === selectedId) ?? null,
    [enquiries, selectedId]
  );

  useEffect(() => {
    if (selectedEnquiry) {
      setEditStatus(selectedEnquiry.followUpStatus);
      setEditDoctor(selectedEnquiry.preferredDoctor || 'Not specified');
      setEditNotes(selectedEnquiry.staffNotes || '');
    }
  }, [selectedEnquiry]);

  const filteredEnquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enquiries.filter((item) => {
      if (statusFilter !== 'all' && item.followUpStatus !== statusFilter) return false;
      if (doctorFilter === 'gastro' && !item.preferredDoctor.includes('Mohan')) return false;
      if (doctorFilter === 'derm' && !item.preferredDoctor.includes('Sirisha')) return false;
      if (doctorFilter === 'unspecified' && item.preferredDoctor !== 'Not specified') return false;
      if (q) {
        const hay = `${item.callerName} ${item.callerPhone} ${item.purpose} ${item.preferredDoctor} ${item.staffNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enquiries, searchQuery, statusFilter, doctorFilter]);

  async function handleSave() {
    if (!selectedEnquiry) return;
    setSaving(true);
    try {
      await onUpdateEnquiry(selectedEnquiry.id, {
        followUpStatus: editStatus,
        preferredDoctor: editDoctor,
        staffNotes: editNotes,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h2 className="text-xl font-semibold text-zinc-950">Patient Enquiries</h2>
          <p className="text-xs text-zinc-500 mt-1">
            Incoming WhatsApp patient replies captured via verified Meta webhooks. Authorised staff can mark enquiries as pending, contacted, or resolved. No medical advice or automated booking confirmations.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-md self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'contacted', label: 'Contacted' },
              { id: 'resolved', label: 'Resolved' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Doctor Filter */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="enquiries-search" className="sr-only">
            Search patient enquiries
          </label>
          <input
            id="enquiries-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by caller, phone, enquiry purpose, or staff notes..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="doctor-filter" className="text-xs text-zinc-500 whitespace-nowrap">
            Preferred Doctor
          </label>
          <select
            id="doctor-filter"
            value={doctorFilter}
            onChange={(e) =>
              setDoctorFilter(e.target.value as 'all' | 'gastro' | 'derm' | 'unspecified')
            }
            className="px-3 py-2 text-xs border border-zinc-300 rounded-md bg-white focus:border-zinc-900 focus:outline-none"
          >
            <option value="all">All doctors</option>
            <option value="gastro">Dr. G. Mohan Reddy (Gastroenterology)</option>
            <option value="derm">Dr. K. Sirisha Reddy (Dermatology)</option>
            <option value="unspecified">Not specified</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div
          className={`${selectedEnquiry ? 'xl:col-span-2' : 'xl:col-span-3'} border border-zinc-200 rounded-lg bg-white overflow-hidden`}
        >
          {filteredEnquiries.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-900">
                {enquiries.length === 0
                  ? 'No patient enquiries received yet'
                  : 'No patient enquiries match the selected filters'}
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Incoming WhatsApp replies from patients will be listed here automatically once the Meta WhatsApp webhook is connected.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                    <th className="py-3 px-5">Caller</th>
                    <th className="py-3 px-4">Enquiry Purpose</th>
                    <th className="py-3 px-4">Preferred Doctor</th>
                    <th className="py-3 px-4">Received (IST)</th>
                    <th className="py-3 px-5">Follow-Up Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {filteredEnquiries.map((enquiry) => {
                    const statusInfo = formatEnquiryStatus(enquiry.followUpStatus);
                    const isSelected = selectedEnquiry?.id === enquiry.id;
                    return (
                      <tr
                        key={enquiry.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-zinc-100/80' : 'hover:bg-zinc-50/70'
                        }`}
                      >
                        <td className="py-3.5 px-5 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedId(enquiry.id)}
                            className="text-left group cursor-pointer"
                          >
                            <p className="font-medium text-zinc-950 group-hover:underline">
                              {enquiry.callerName}
                            </p>
                            <p className="font-mono text-xs tabular-nums text-zinc-500 mt-0.5">
                              {enquiry.callerPhone}
                            </p>
                          </button>
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-sm">
                          <p className="text-xs text-zinc-800 leading-relaxed">{enquiry.purpose}</p>
                          {enquiry.staffNotes && (
                            <p className="text-[11px] text-zinc-500 mt-1">
                              Note: {enquiry.staffNotes}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-zinc-700">
                          {enquiry.preferredDoctor}
                        </td>
                        <td className="py-3.5 px-4 align-top font-mono text-xs tabular-nums text-zinc-600 whitespace-nowrap">
                          <span>{formatKolkataTimestamp(enquiry.receivedAtIso)}</span>
                          <span className="block font-sans text-zinc-500">
                            {enquiry.receivedWeekday}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 align-top whitespace-nowrap">
                          <div className="flex items-center justify-between gap-3">
                            <span className={`text-xs ${statusInfo.toneClass}`}>
                              {statusInfo.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedId(enquiry.id)}
                              className="text-xs font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-2 cursor-pointer"
                            >
                              Update
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Side Detail Editor Panel */}
        {selectedEnquiry && (
          <section
            aria-label="Update patient enquiry"
            className="border border-zinc-200 rounded-lg bg-white p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-zinc-200">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950">
                  {selectedEnquiry.callerName}
                </h3>
                <p className="font-mono text-xs tabular-nums text-zinc-500 mt-0.5">
                  {selectedEnquiry.callerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close enquiry detail panel"
                className="p-1 text-zinc-500 hover:text-zinc-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-500">Patient Message</p>
              <p className="text-sm text-zinc-900 leading-relaxed">{selectedEnquiry.purpose}</p>
              <p className="text-[11px] text-zinc-500">
                Auto-acknowledgement: {selectedEnquiry.autoAckSent ? 'Sent (1x)' : 'Not sent'} ·{' '}
                {selectedEnquiry.receivedWeekday}
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t border-zinc-200">
              <div>
                <label
                  htmlFor="edit-followup-status"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Follow-Up Status
                </label>
                <select
                  id="edit-followup-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as EnquiryFollowUpStatus)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white focus:border-zinc-900 focus:outline-none"
                >
                  <option value="pending">Pending</option>
                  <option value="contacted">Contacted</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-preferred-doctor"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Preferred Doctor
                </label>
                <select
                  id="edit-preferred-doctor"
                  value={editDoctor}
                  onChange={(e) => setEditDoctor(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white focus:border-zinc-900 focus:outline-none"
                >
                  {DOCTOR_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-staff-notes"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Reception Callback Notes
                </label>
                <textarea
                  id="edit-staff-notes"
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Record callback attempt time or reception handoff notes (no clinical advice)..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenConversation(selectedEnquiry.conversationId)}
                  className="text-xs font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-2 cursor-pointer"
                >
                  Open Conversation
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Follow-Up'}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
