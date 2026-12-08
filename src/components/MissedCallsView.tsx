import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  formatEnquiryStatus,
  formatKolkataTimestamp,
  formatWhatsAppCallStatus,
} from '../lib/formatters';
import type { CallWhatsAppStatus, MissedCallRecord } from '../types/clinic';

interface MissedCallsViewProps {
  calls: MissedCallRecord[];
  onOpenMacroDroidGuide: () => void;
  onSendManualTemplate: (phoneNumber: string, isSunday: boolean) => Promise<void>;
  onRecordConsent: (phoneNumber: string, callerName: string) => Promise<void>;
}

export function MissedCallsView({
  calls,
  onOpenMacroDroidGuide,
  onSendManualTemplate,
  onRecordConsent,
}: MissedCallsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState<'all' | 'sunday' | 'weekday'>('all');
  const [waFilter, setWaFilter] = useState<'all' | CallWhatsAppStatus>('all');
  const [busyCallId, setBusyCallId] = useState<string | null>(null);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return calls.filter((call) => {
      if (dayFilter === 'sunday' && !call.isSunday) return false;
      if (dayFilter === 'weekday' && call.isSunday) return false;
      if (waFilter !== 'all' && call.whatsappStatus !== waFilter) return false;
      if (q) {
        const hay = `${call.callerPhone} ${call.callerName} ${call.weekday} ${call.complianceNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [calls, searchQuery, dayFilter, waFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h2 className="text-xl font-semibold text-zinc-950">Missed Calls Log</h2>
          <p className="text-xs text-zinc-500 mt-1">
            Tracks unanswered calls submitted by MacroDroid on the clinic Android phone, Asia/Kolkata weekday routing, and Meta WhatsApp opt-in enforcement.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-md self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All Days' },
              { id: 'sunday', label: 'Sunday Closed' },
              { id: 'weekday', label: 'Mon–Sat' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDayFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                dayFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Status Filter Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="missed-calls-search" className="sr-only">
            Search missed calls
          </label>
          <input
            id="missed-calls-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by phone number, caller name, weekday, or compliance note..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="missed-calls-wa-filter" className="text-xs text-zinc-500 whitespace-nowrap">
            WhatsApp Status
          </label>
          <select
            id="missed-calls-wa-filter"
            value={waFilter}
            onChange={(e) => setWaFilter(e.target.value as 'all' | CallWhatsAppStatus)}
            className="px-3 py-2 text-xs border border-zinc-300 rounded-md bg-white focus:border-zinc-900 focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="sent">Sent</option>
            <option value="delivered">Delivered</option>
            <option value="read">Read</option>
            <option value="failed">Delivery Failed</option>
            <option value="blocked_no_opt_in">Blocked — No Opt-In</option>
            <option value="blocked_opted_out">Blocked — Opted Out</option>
            <option value="suppressed_duplicate">Suppressed — Duplicate</option>
            <option value="not_configured">Meta API Not Configured</option>
          </select>
        </div>
      </div>

      {/* Missed Calls Data Grid */}
      <div className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
        {filteredCalls.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-900">
              {calls.length === 0
                ? 'No missed calls recorded yet'
                : 'No missed calls match your current filters'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              {calls.length === 0
                ? 'Configure MacroDroid on the clinic Android handset to POST real missed calls to /api/call-events.'
                : 'Clear your search query or status filter to view all recorded calls.'}
            </p>
            {calls.length === 0 && (
              <button
                type="button"
                onClick={onOpenMacroDroidGuide}
                className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
              >
                Open MacroDroid Setup Guide
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-5">Caller Number</th>
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Weekday</th>
                  <th className="py-3 px-4">Call Status</th>
                  <th className="py-3 px-4">WhatsApp Status</th>
                  <th className="py-3 px-4">Enquiry Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-sm">
                {filteredCalls.map((call) => {
                  const wa = formatWhatsAppCallStatus(call.whatsappStatus);
                  const enq = formatEnquiryStatus(call.enquiryStatus);
                  const isBusy = busyCallId === call.id;

                  return (
                    <tr key={call.id} className="hover:bg-zinc-50/70 transition-colors align-top">
                      <td className="py-3.5 px-5">
                        <p className="font-mono text-xs font-medium tabular-nums text-zinc-950">
                          {call.callerPhone}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">{call.callerName}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-zinc-600 whitespace-nowrap">
                        {formatKolkataTimestamp(call.timestampIso)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-800 whitespace-nowrap">
                        <span className="font-medium">{call.weekday}</span>
                        <span className="block text-zinc-500">
                          {call.isSunday ? 'Sunday Closed' : 'Working Day'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-700 whitespace-nowrap">
                        {call.callStatus === 'duplicate_suppressed'
                          ? 'Duplicate Suppressed'
                          : 'Missed (Unanswered)'}
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className={`text-xs font-medium ${wa.toneClass}`}>{wa.label}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                          {call.complianceNote}
                        </p>
                      </td>
                      <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${enq.toneClass}`}>
                        {enq.label}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {call.whatsappStatus === 'blocked_no_opt_in' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyCallId(call.id);
                              try {
                                await onRecordConsent(call.callerPhone, call.callerName);
                              } finally {
                                setBusyCallId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-zinc-800 border border-zinc-300 rounded-md hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? 'Saving...' : 'Document Opt-In'}
                          </button>
                        ) : call.whatsappStatus === 'failed' || call.whatsappStatus === 'not_configured' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyCallId(call.id);
                              try {
                                await onSendManualTemplate(call.callerPhone, call.isSunday);
                              } finally {
                                setBusyCallId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-zinc-800 border border-zinc-300 rounded-md hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? 'Sending...' : 'Retry Template'}
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-400">Logged</span>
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
  );
}
