import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

interface TestCallModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted: (summary: string) => void;
}

export function TestCallModal({ open, onClose, onSubmitted }: TestCallModalProps) {
  const [callerPhone, setCallerPhone] = useState('+919848019999');
  const [callerName, setCallerName] = useState('Ramesh Kumar');
  const [scenarioOverride, setScenarioOverride] = useState<'sunday_ist' | 'weekday_ist' | 'now_ist'>(
    'sunday_ist'
  );
  const [ensureOptIn, setEnsureOptIn] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/test/simulate-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callerPhone,
          callerName,
          scenarioOverride,
          ensureOptIn,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        call?: { callerPhone: string; weekday: string; whatsappStatus: string };
      };

      if (!response.ok) {
        setError(data.error ?? 'Failed to simulate missed call.');
        setSubmitting(false);
        return;
      }

      const statusText = data.call
        ? `Test call logged for ${data.call.callerPhone} (${data.call.weekday}) — ${data.call.whatsappStatus.replace(/_/g, ' ')}.`
        : 'Test missed call processed.';
      setSubmitting(false);
      onSubmitted(statusText);
      onClose();
    } catch {
      setError('Network error while contacting backend test endpoint.');
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="test-call-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40"
    >
      <div className="w-full max-w-lg bg-white border border-zinc-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
          <div>
            <h2 id="test-call-modal-title" className="text-base font-semibold text-zinc-950">
              Test Missed-Call Workflow (Test Mode)
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Exercises the real Node.js schedule, opt-in compliance, and duplicate suppression pipeline without sending live Meta messages.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close test missed call modal"
            className="p-2 -mr-2 text-zinc-500 hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label htmlFor="sim-phone" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Caller Mobile Number (India)
            </label>
            <input
              id="sim-phone"
              type="text"
              required
              value={callerPhone}
              onChange={(e) => setCallerPhone(e.target.value)}
              placeholder="+919848019999"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="sim-name" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Caller Display Name (Demo Record)
            </label>
            <input
              id="sim-name"
              type="text"
              value={callerName}
              onChange={(e) => setCallerName(e.target.value)}
              placeholder="Ramesh Kumar"
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="sim-scenario" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Asia/Kolkata Day Scenario
            </label>
            <select
              id="sim-scenario"
              value={scenarioOverride}
              onChange={(e) =>
                setScenarioOverride(e.target.value as 'sunday_ist' | 'weekday_ist' | 'now_ist')
              }
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md bg-white focus:border-zinc-900 focus:outline-none"
            >
              <option value="sunday_ist">Scenario 1: Sunday Closed (11:15 AM IST)</option>
              <option value="weekday_ist">Scenario 2: Monday–Saturday Missed Call (11:15 AM IST)</option>
              <option value="now_ist">Current Live Asia/Kolkata Time</option>
            </select>
          </div>

          <div className="pt-1">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={ensureOptIn}
                onChange={(e) => setEnsureOptIn(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-zinc-900"
              />
              <span className="text-xs text-zinc-700 leading-relaxed">
                <span className="font-medium text-zinc-950 block">
                  Caller has documented WhatsApp opt-in on file
                </span>
                Uncheck to test the WhatsApp compliance block (a missed phone call alone never constitutes consent).
              </span>
            </label>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-zinc-700 border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Processing...' : 'Submit Test Call Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
