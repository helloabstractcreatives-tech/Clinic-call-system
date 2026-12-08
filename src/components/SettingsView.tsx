import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy } from 'lucide-react';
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
  const [copiedUrl, setCopiedUrl] = useState<'webhook' | 'calls' | null>(null);

  const webhookUrl = `${system.publicBaseUrl}${system.webhookPath}`;
  const callEventsUrl = `${system.publicBaseUrl}${system.callEventsPath}`;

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

  async function copyEndpoint(text: string, which: 'webhook' | 'calls') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(which);
      window.setTimeout(() => setCopiedUrl((prev) => (prev === which ? null : prev)), 2000);
    } catch {
      // Ignore if clipboard API blocked
    }
  }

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
        <h2 className="text-xl font-semibold text-zinc-950">
          Clinic Settings, Webhooks &amp; Deployment
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          Configure Meta-approved templates, single automatic acknowledgements, duplicate-message suppression, and staff notifications. All Meta tokens and MacroDroid secrets are read strictly from server environment secrets and never exposed in the browser.
        </p>
      </div>

      {/* Deployment Endpoints & Server Secret Status */}
      <section className="border border-zinc-200 rounded-lg bg-zinc-50 p-6 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950">
            Deployed Public HTTPS Endpoints &amp; Server Readiness
          </h3>
          <p className="text-xs text-zinc-600 mt-1">
            Register these exact HTTPS URLs in Meta Developer Console (WhatsApp Webhooks) and MacroDroid on the clinic Android handset.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-zinc-200 rounded-md p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-900">Meta WhatsApp Webhook URL</span>
              <button
                type="button"
                onClick={() => copyEndpoint(webhookUrl, 'webhook')}
                className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-950 cursor-pointer"
              >
                {copiedUrl === 'webhook' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl === 'webhook' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="font-mono text-[11px] text-zinc-800 break-all">{webhookUrl}</p>
            <p className="text-zinc-500">
              Supports Meta <span className="font-mono">GET</span> verification challenge and{' '}
              <span className="font-mono">POST</span> <span className="font-mono">X-Hub-Signature-256</span> events.
            </p>
          </div>

          <div className="bg-white border border-zinc-200 rounded-md p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-900">MacroDroid Call-Events URL</span>
              <button
                type="button"
                onClick={() => copyEndpoint(callEventsUrl, 'calls')}
                className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-950 cursor-pointer"
              >
                {copiedUrl === 'calls' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl === 'calls' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="font-mono text-[11px] text-zinc-800 break-all">{callEventsUrl}</p>
            <p className="text-zinc-500">
              Authenticates <span className="font-mono">X-Tanvi-Device-Secret</span> header and deduplicates missed calls.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2 border-t border-zinc-200 text-xs">
          <div>
            <p className="text-zinc-500">Meta Cloud API</p>
            <p
              className={`font-semibold mt-1 ${
                system.whatsappCredentialsConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.whatsappCredentialsConfigured ? 'Configured' : 'Secrets Pending'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Meta Webhook Secrets</p>
            <p
              className={`font-semibold mt-1 ${
                system.whatsappWebhookConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.whatsappWebhookConfigured ? 'Configured' : 'Secrets Pending'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">MacroDroid Secret</p>
            <p
              className={`font-semibold mt-1 ${
                system.macrodroidSecretConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.macrodroidSecretConfigured ? 'Configured' : 'Secret Pending'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Firebase Firestore</p>
            <p
              className={`font-semibold mt-1 ${
                system.firebaseConnected ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {system.firebaseConnected ? 'Connected' : 'Setup Pending'}
            </p>
          </div>
        </div>
      </section>

      {/* Approved WhatsApp Message Templates */}
      <section className="border border-zinc-200 rounded-lg bg-white p-6 space-y-6">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950">
            Approved Missed-Call WhatsApp Templates
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            Template names must match approved templates in Meta Business Manager (English). Messages are dispatched only when valid patient opt-in exists.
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
                Sunday Closed Message Copy (Reference)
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
                Monday–Saturday Missed-Call Message Copy (Reference)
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
            Sent once inside Meta&apos;s 24-hour customer-service window when a patient replies with the purpose of their call.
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
            Repeat missed calls from the same caller within this window are logged without re-sending WhatsApp templates.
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
            placeholder="frontdesk@tanviclinic.in"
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
