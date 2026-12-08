import { useEffect, useState, type FormEvent } from 'react';
import type { ClinicSettings, SystemRuntimeStatus } from '../types/clinic';

interface SettingsViewProps {
  settings: ClinicSettings;
  system: SystemRuntimeStatus;
  onSaveSettings: (patch: Partial<ClinicSettings>) => Promise<void>;
}

export function SettingsView({ settings, system, onSaveSettings }: SettingsViewProps) {
  const [sundayTemplateName, setSundayTemplateName] = useState(
    settings.templates.sundayClosedTemplateName
  );
  const [weekdayTemplateName, setWeekdayTemplateName] = useState(
    settings.templates.weekdayMissedTemplateName
  );
  const [sundayClosedMessage, setSundayClosedMessage] = useState(
    settings.templates.sundayClosedMessage
  );
  const [weekdayMissedMessage, setWeekdayMissedMessage] = useState(
    settings.templates.weekdayMissedMessage
  );
  const [sundayAckMessage, setSundayAckMessage] = useState(settings.templates.sundayAckMessage);
  const [weekdayAckMessage, setWeekdayAckMessage] = useState(settings.templates.weekdayAckMessage);
  const [suppressionMinutes, setSuppressionMinutes] = useState(
    settings.duplicateSuppressionMinutes
  );
  const [emailSummaryEnabled, setEmailSummaryEnabled] = useState(
    settings.notifications.emailSummaryEnabled
  );
  const [notifyOnDeliveryFailure, setNotifyOnDeliveryFailure] = useState(
    settings.notifications.notifyOnDeliveryFailure
  );
  const [notifyOnSundayEnquiry, setNotifyOnSundayEnquiry] = useState(
    settings.notifications.notifyOnSundayEnquiry
  );
  const [notifyEmail, setNotifyEmail] = useState(settings.notifications.notifyEmail);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSundayTemplateName(settings.templates.sundayClosedTemplateName);
    setWeekdayTemplateName(settings.templates.weekdayMissedTemplateName);
    setSundayClosedMessage(settings.templates.sundayClosedMessage);
    setWeekdayMissedMessage(settings.templates.weekdayMissedMessage);
    setSundayAckMessage(settings.templates.sundayAckMessage);
    setWeekdayAckMessage(settings.templates.weekdayAckMessage);
    setSuppressionMinutes(settings.duplicateSuppressionMinutes);
    setEmailSummaryEnabled(settings.notifications.emailSummaryEnabled);
    setNotifyOnDeliveryFailure(settings.notifications.notifyOnDeliveryFailure);
    setNotifyOnSundayEnquiry(settings.notifications.notifyOnSundayEnquiry);
    setNotifyEmail(settings.notifications.notifyEmail);
  }, [settings]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings({
        templates: {
          sundayClosedTemplateName: sundayTemplateName,
          weekdayMissedTemplateName: weekdayTemplateName,
          sundayClosedMessage,
          weekdayMissedMessage,
          sundayAckMessage,
          weekdayAckMessage,
        },
        duplicateSuppressionMinutes: Number(suppressionMinutes) || 30,
        notifications: {
          emailSummaryEnabled,
          notifyOnDeliveryFailure,
          notifyOnSundayEnquiry,
          notifyEmail,
        },
      });
      setFeedback('Settings saved successfully.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      <div className="pb-4 border-b border-zinc-200">
        <h2 className="text-xl font-semibold text-zinc-950">Clinic Administration Settings</h2>
        <p className="text-xs text-zinc-500 mt-1">
          Configure approved WhatsApp message templates, single automatic acknowledgements, duplicate-message suppression, and staff notifications. API keys and Meta tokens are managed strictly in server-side environment secrets and never exposed in the browser.
        </p>
      </div>

      {/* Integration Readiness Summary */}
      <section className="border border-zinc-200 rounded-lg bg-zinc-50 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <p className="text-zinc-500">Firebase Database &amp; Auth</p>
          <p className="font-semibold text-amber-700 mt-1">
            {system.firebaseConnected ? 'Connected' : 'Pending Phase 2 Confirmation'}
          </p>
          <p className="text-zinc-500 mt-0.5">
            Recommended region: asia-south1 (Mumbai) for Kurnool, AP.
          </p>
        </div>
        <div>
          <p className="text-zinc-500">Meta WhatsApp Cloud API</p>
          <p className="font-semibold text-amber-700 mt-1">
            {system.whatsappCredentialsConfigured
              ? `Configured (${system.whatsappMode} mode)`
              : 'Test Mode (Server Secrets Pending)'}
          </p>
          <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
            Webhook: {system.webhookPath}
          </p>
        </div>
        <div>
          <p className="text-zinc-500">Security &amp; Compliance</p>
          <p className="font-semibold text-emerald-700 mt-1">Opt-In Gate Active</p>
          <p className="text-zinc-500 mt-0.5">
            No medical advice · No automated booking confirmation.
          </p>
        </div>
      </section>

      {/* Approved WhatsApp Message Templates */}
      <section className="border border-zinc-200 rounded-lg bg-white p-6 space-y-6">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950">
            Approved Missed-Call WhatsApp Templates
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            Business-initiated messages must match Meta-approved template names and wording in Meta Business Manager.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="sunday-template-name"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Sunday Closed Meta Template Name
              </label>
              <input
                id="sunday-template-name"
                type="text"
                value={sundayTemplateName}
                onChange={(e) => setSundayTemplateName(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-zinc-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="sunday-closed-message"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Sunday Closed Message Copy
              </label>
              <textarea
                id="sunday-closed-message"
                rows={8}
                value={sundayClosedMessage}
                onChange={(e) => setSundayClosedMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="weekday-template-name"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Monday–Saturday Meta Template Name
              </label>
              <input
                id="weekday-template-name"
                type="text"
                value={weekdayTemplateName}
                onChange={(e) => setWeekdayTemplateName(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-zinc-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="weekday-missed-message"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Monday–Saturday Missed-Call Message Copy
              </label>
              <textarea
                id="weekday-missed-message"
                rows={8}
                value={weekdayMissedMessage}
                onChange={(e) => setWeekdayMissedMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Single Automatic Acknowledgements */}
      <section className="border border-zinc-200 rounded-lg bg-white p-6 space-y-6">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950">
            Automatic Patient-Reply Acknowledgements (Max 1 per Cycle)
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            Sent once inside Meta&apos;s 24-hour customer-service window after the patient shares the purpose of their call.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label
              htmlFor="sunday-ack-message"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Sunday Reply Acknowledgement
            </label>
            <textarea
              id="sunday-ack-message"
              rows={5}
              value={sundayAckMessage}
              onChange={(e) => setSundayAckMessage(e.target.value)}
              className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md"
            />
          </div>

          <div>
            <label
              htmlFor="weekday-ack-message"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Monday–Saturday Reply Acknowledgement
            </label>
            <textarea
              id="weekday-ack-message"
              rows={5}
              value={weekdayAckMessage}
              onChange={(e) => setWeekdayAckMessage(e.target.value)}
              className="w-full px-3 py-2 text-xs leading-relaxed border border-zinc-300 rounded-md"
            />
          </div>
        </div>
      </section>

      {/* Duplicate Suppression & Notification Preferences */}
      <section className="border border-zinc-200 rounded-lg bg-white p-6 space-y-5">
        <h3 className="text-sm font-semibold text-zinc-950">
          Duplicate Suppression &amp; Staff Notifications
        </h3>

        <div className="max-w-xs">
          <label
            htmlFor="duplicate-suppression"
            className="block text-xs font-medium text-zinc-700 mb-1"
          >
            Duplicate-Message Suppression Window (Minutes)
          </label>
          <input
            id="duplicate-suppression"
            type="number"
            min={5}
            max={1440}
            value={suppressionMinutes}
            onChange={(e) => setSuppressionMinutes(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-md"
          />
          <p className="text-[11px] text-zinc-500 mt-1">
            Repeat missed calls from the same caller within this window will be logged without re-sending WhatsApp templates.
          </p>
        </div>

        <div className="space-y-3 pt-2 border-t border-zinc-200">
          <label className="flex items-center gap-3 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={emailSummaryEnabled}
              onChange={(e) => setEmailSummaryEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
            />
            <span>Send Monday morning summary of all Sunday missed calls &amp; enquiries</span>
          </label>

          <label className="flex items-center gap-3 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyOnDeliveryFailure}
              onChange={(e) => setNotifyOnDeliveryFailure(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
            />
            <span>Alert front desk when a Meta WhatsApp message fails delivery</span>
          </label>

          <label className="flex items-center gap-3 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyOnSundayEnquiry}
              onChange={(e) => setNotifyOnSundayEnquiry(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
            />
            <span>Flag Sunday enquiries at the top of Monday callback queue</span>
          </label>
        </div>

        <div className="max-w-md pt-2">
          <label htmlFor="notify-email" className="block text-xs font-medium text-zinc-700 mb-1">
            Front-Desk Notification Email
          </label>
          <input
            id="notify-email"
            type="email"
            value={notifyEmail}
            onChange={(e) => setNotifyEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md"
          />
        </div>
      </section>

      <div className="flex items-center justify-between gap-4 pt-2">
        <div className="text-xs">
          {feedback && <span className="text-emerald-700 font-medium">{feedback}</span>}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving Settings...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}
