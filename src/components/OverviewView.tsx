import { ArrowRight } from 'lucide-react';
import {
  formatEnquiryStatus,
  formatKolkataShortTime,
  formatWhatsAppCallStatus,
} from '../lib/formatters';
import type { DashboardStatePayload, NavSection } from '../types/clinic';

interface OverviewViewProps {
  data: DashboardStatePayload;
  onNavigate: (section: NavSection) => void;
  onOpenEnquiry: (enquiryId: string) => void;
}

export function OverviewView({ data, onNavigate, onOpenEnquiry }: OverviewViewProps) {
  const { metrics, calls, enquiries, settings, system } = data;

  const kpiItems = [
    {
      label: 'Total Missed Calls',
      value: metrics.totalMissedCalls,
      target: 'missed-calls' as NavSection,
    },
    {
      label: 'WhatsApp Messages Sent',
      value: metrics.whatsappMessagesSent,
      target: 'message-logs' as NavSection,
    },
    {
      label: 'Delivery Failures',
      value: metrics.deliveryFailures,
      target: 'message-logs' as NavSection,
      alert: metrics.deliveryFailures > 0,
    },
    {
      label: 'Pending Enquiries',
      value: metrics.pendingEnquiries,
      target: 'enquiries' as NavSection,
    },
    {
      label: 'Contacted Enquiries',
      value: metrics.contactedEnquiries,
      target: 'enquiries' as NavSection,
    },
    {
      label: 'Resolved Follow-ups',
      value: metrics.resolvedEnquiries,
      target: 'enquiries' as NavSection,
    },
  ];

  const recentCalls = calls.slice(0, 5);
  const activeEnquiries = enquiries
    .filter((e) => e.followUpStatus !== 'resolved')
    .slice(0, 5);

  return (
    <div className="space-y-8">
      {/* Header & Honest Live Configuration Status */}
      <section className="pb-6 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-zinc-500">
            Tanvi Gastro &amp; Skin Clinic · Kurnool, Andhra Pradesh · {system.timezone}
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Missed-Call Recovery &amp; WhatsApp Operations
          </h2>
          <p className="text-sm text-zinc-600 max-w-3xl">
            Production backend connected directly to <strong className="font-semibold text-zinc-900">MacroDroid</strong> on the clinic Android phone and the official <strong className="font-semibold text-zinc-900">Meta WhatsApp Cloud API</strong>. No simulated patient records or mock messages are generated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 shrink-0">
          <span>
            Meta WhatsApp API:{' '}
            <strong
              className={`font-medium ${
                system.whatsappCredentialsConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.whatsappCredentialsConfigured ? 'Configured' : 'Secrets Pending'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            MacroDroid Auth:{' '}
            <strong
              className={`font-medium ${
                system.macrodroidSecretConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.macrodroidSecretConfigured ? 'Configured' : 'Secret Pending'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Firebase:{' '}
            <strong
              className={`font-medium ${
                system.firebaseConnected ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.firebaseConnected ? 'Connected' : 'Setup Pending'}
            </strong>
          </span>
        </div>
      </section>

      {/* 6 Required Overview Metrics */}
      <section aria-label="Key clinic metrics">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-zinc-200 rounded-lg divide-y md:divide-y-0 md:divide-x divide-zinc-200 bg-white overflow-hidden">
          {kpiItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="text-left p-5 hover:bg-zinc-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-zinc-900"
            >
              <p className="text-xs text-zinc-500 leading-snug">{item.label}</p>
              <p
                className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                  item.alert ? 'text-red-700' : 'text-zinc-950'
                }`}
              >
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Active Server Readiness Checklist when secrets/Firebase are still pending */}
      {(system.missingSecrets.length > 0 || !system.firebaseConnected) && (
        <section className="border border-zinc-200 rounded-lg bg-zinc-50 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-950">
              Complete Server Secrets to Activate Live Delivery
            </h3>
            <p className="text-xs text-zinc-600 max-w-3xl leading-relaxed">
              {system.missingSecrets.length > 0
                ? `Missing server environment secrets: ${system.missingSecrets.join(', ')}. `
                : ''}
              {!system.firebaseConnected
                ? 'Firebase project provisioning is pending IAM confirmation. '
                : ''}
              Configure these secrets in Google Cloud Run / AI Studio Secrets (never in frontend code), then pair MacroDroid on the clinic Android phone.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('devices')}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md whitespace-nowrap cursor-pointer"
            >
              MacroDroid Guide
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 text-xs font-medium text-zinc-800 border border-zinc-300 bg-white hover:bg-zinc-100 rounded-md whitespace-nowrap cursor-pointer"
            >
              Deployment &amp; Webhooks
            </button>
          </div>
        </section>
      )}

      {/* Pending Enquiries & Clinic Specialists */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 border border-zinc-200 rounded-lg p-6 bg-white">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-zinc-950">Active Patient Enquiries</h3>
            <button
              type="button"
              onClick={() => onNavigate('enquiries')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
            >
              <span>View all enquiries</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {activeEnquiries.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-900">No patient enquiries yet</p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                When patients reply to your WhatsApp Business number, verified Meta webhook events will appear here automatically for front-desk follow-up.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {activeEnquiries.map((enquiry) => {
                const statusInfo = formatEnquiryStatus(enquiry.followUpStatus);
                return (
                  <div
                    key={enquiry.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-sm">
                        <span className="font-medium text-zinc-950">{enquiry.callerName}</span>
                        <span className="font-mono text-xs tabular-nums text-zinc-500">
                          {enquiry.callerPhone}
                        </span>
                        <span className="text-zinc-300" aria-hidden="true">·</span>
                        <span className={`text-xs ${statusInfo.toneClass}`}>{statusInfo.label}</span>
                      </div>
                      <p className="text-xs text-zinc-600 line-clamp-1">{enquiry.purpose}</p>
                      <p className="text-xs text-zinc-500">
                        {enquiry.preferredDoctor} · {enquiry.receivedWeekday} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatKolkataShortTime(enquiry.receivedAtIso)}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenEnquiry(enquiry.id)}
                      className="px-3 py-1.5 text-xs font-medium text-zinc-800 border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border border-zinc-200 rounded-lg p-6 bg-white space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">Clinic Profile &amp; Specialists</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Existing clinic mobile SIM preserved via MacroDroid — no virtual numbers or call forwarding.
            </p>
          </div>

          <div className="divide-y divide-zinc-200 border-t border-b border-zinc-200">
            {settings.doctors.map((doc) => (
              <div key={doc.id} className="py-3">
                <p className="text-sm font-medium text-zinc-950">{doc.name}</p>
                <p className="text-xs text-zinc-500">{doc.specialty}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2 text-xs text-zinc-600">
            <p className="font-medium text-zinc-900">Operating Policy</p>
            <p>Working days: Monday to Saturday (exact hours configurable in Schedule).</p>
            <p>Sunday: Closed — approved Sunday template requests call purpose and queues Monday callback.</p>
            <p>Safeguard: Strict opt-in enforcement; no medical advice or automated appointment confirmations.</p>
          </div>
        </div>
      </section>

      {/* Recent Missed Calls */}
      <section className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-950">Recent Missed Calls</h3>
          <button
            type="button"
            onClick={() => onNavigate('missed-calls')}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
          >
            <span>Open full call log</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentCalls.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-900">Awaiting first MacroDroid call event</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Once MacroDroid is configured on the clinic Android phone, every real unanswered call will appear here with Asia/Kolkata weekday routing and WhatsApp delivery status.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-6">Caller</th>
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Weekday</th>
                  <th className="py-3 px-4">WhatsApp Status</th>
                  <th className="py-3 px-6">Enquiry Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-sm">
                {recentCalls.map((call) => {
                  const wa = formatWhatsAppCallStatus(call.whatsappStatus);
                  const enq = formatEnquiryStatus(call.enquiryStatus);
                  return (
                    <tr key={call.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-6">
                        <p className="font-medium text-zinc-950">{call.callerName}</p>
                        <p className="font-mono text-xs tabular-nums text-zinc-500">
                          {call.callerPhone}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-zinc-600 whitespace-nowrap">
                        {formatKolkataShortTime(call.timestampIso)}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-700 whitespace-nowrap">
                        {call.weekday}
                        {call.isSunday ? ' · Closed' : ''}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${wa.toneClass}`}>
                        {wa.label}
                      </td>
                      <td className={`py-3 px-6 text-xs whitespace-nowrap ${enq.toneClass}`}>
                        {enq.label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
