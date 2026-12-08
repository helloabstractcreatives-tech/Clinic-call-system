import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { formatKolkataTimestamp } from '../lib/formatters';
import type { CompanionDevice } from '../types/clinic';

interface DeviceStatusViewProps {
  devices: CompanionDevice[];
  onGenerateDeviceToken: (
    deviceId: string
  ) => Promise<{ bearerTokenOneTimeDisplay: string; warning: string } | null>;
}

const SAMPLE_PAYLOAD = `{
  "eventId": "evt_20261129_001",
  "deviceId": "dev_kurnool_desk_01",
  "callerPhone": "+919848012345",
  "occurredAtIso": "2026-11-29T05:45:00.000Z",
  "callState": "MISSED",
  "ringDurationSeconds": 18
}`;

export function DeviceStatusView({ devices, onGenerateDeviceToken }: DeviceStatusViewProps) {
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [issuedToken, setIssuedToken] = useState<{ token: string; warning: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleIssueToken(deviceId: string) {
    setIssuingId(deviceId);
    try {
      const result = await onGenerateDeviceToken(deviceId);
      if (result) {
        setIssuedToken({
          token: result.bearerTokenOneTimeDisplay,
          warning: result.warning,
        });
      }
    } finally {
      setIssuingId(null);
    }
  }

  async function handleCopyToken() {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored in headless browsers without clipboard permissions
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-zinc-200">
        <h2 className="text-xl font-semibold text-zinc-950">
          Android Companion Device Status &amp; API Contract
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          The existing clinic Android handset keeps its regular mobile SIM and default dialer. Call detection requires a separate native Kotlin companion app verified directly on the physical phone.
        </p>
      </div>

      {/* Honest Feasibility & Hardware Status Notice */}
      <section className="border border-zinc-200 rounded-lg bg-zinc-50 p-6 space-y-2">
        <h3 className="text-sm font-semibold text-zinc-950">
          Hardware Verification Status: Not Yet Tested on Clinic Handset
        </h3>
        <p className="text-xs text-zinc-600 leading-relaxed max-w-4xl">
          This web dashboard does <strong className="font-semibold text-zinc-900">not</strong> perform browser-based phone call detection. Android restricts caller-number access under <span className="font-mono text-zinc-800">READ_CALL_LOG</span> and Google Play Sensitive Permissions policy. Before production rollout, build and install the separate native Kotlin companion app (for internal clinic device distribution outside Play Store, or via approved enterprise MDM / <span className="font-mono text-zinc-800">CallScreeningService</span> / <span className="font-mono text-zinc-800">TelecomManager</span> testing) and verify unanswered incoming call detection without changing the default dialer.
        </p>
      </section>

      {/* Registered Devices Table */}
      <section className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200">
          <h3 className="text-sm font-semibold text-zinc-950">Authorised Clinic Handsets</h3>
        </div>
        <div className="divide-y divide-zinc-200">
          {devices.map((device) => (
            <div
              key={device.id}
              className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-6"
            >
              <div className="space-y-2 max-w-2xl">
                <div className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className="font-semibold text-zinc-950">{device.deviceName}</span>
                  <span className="text-zinc-300" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-zinc-500">{device.id}</span>
                </div>
                <p className="text-xs text-zinc-600 leading-relaxed">{device.notes}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 pt-2 text-xs text-zinc-600">
                  <p>
                    Status:{' '}
                    <span className="font-medium text-amber-700">
                      {device.verificationState === 'verified_live'
                        ? 'Verified on Physical Handset'
                        : device.verificationState === 'registered_test_only'
                          ? 'Token Issued — Physical Test Pending'
                          : 'Unverified — Setup Pending'}
                    </span>
                  </p>
                  <p>
                    SIM Configuration: <span className="text-zinc-900">{device.simLabel}</span>
                  </p>
                  <p>
                    Token Hint:{' '}
                    <span className="font-mono text-zinc-900">{device.tokenHint}</span>
                  </p>
                  <p>
                    Last Heartbeat:{' '}
                    <span className="font-mono tabular-nums text-zinc-900">
                      {device.lastHeartbeatAt
                        ? formatKolkataTimestamp(device.lastHeartbeatAt)
                        : 'Never connected'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  disabled={issuingId === device.id}
                  onClick={() => handleIssueToken(device.id)}
                  className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {issuingId === device.id ? 'Generating...' : 'Generate Test Device Token'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {issuedToken && (
          <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-900">
                One-Time Device Bearer Token (Test Mode)
              </p>
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Token'}</span>
              </button>
            </div>
            <p className="font-mono text-xs bg-white border border-zinc-200 rounded p-2.5 text-zinc-900 break-all">
              {issuedToken.token}
            </p>
            <p className="text-[11px] text-amber-700">{issuedToken.warning}</p>
          </div>
        )}
      </section>

      {/* Companion API Contract Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-zinc-200 rounded-lg bg-white p-6 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-950">
            Endpoint: POST /api/call-events
          </h3>
          <p className="text-xs text-zinc-600 leading-relaxed">
            The Kotlin companion app submits unanswered incoming call events over HTTPS with either a device Bearer token (<span className="font-mono">Authorization: Bearer &lt;token&gt;</span>) or an HMAC-SHA256 signature (<span className="font-mono">X-Tanvi-Signature</span> + <span className="font-mono">X-Tanvi-Timestamp</span>).
          </p>
          <pre className="p-4 rounded-md bg-zinc-50 border border-zinc-200 text-xs font-mono text-zinc-800 overflow-x-auto leading-relaxed">
            {SAMPLE_PAYLOAD}
          </pre>
        </div>

        <div className="border border-zinc-200 rounded-lg bg-white p-6 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-950">
            Android Policy &amp; Architecture Guardrails
          </h3>
          <ul className="space-y-2.5 text-xs text-zinc-600 leading-relaxed list-disc pl-4">
            <li>
              <strong className="text-zinc-900">No default dialer replacement:</strong> Keep the manufacturer Phone app and clinic SIM untouched for normal incoming and outgoing calls.
            </li>
            <li>
              <strong className="text-zinc-900">Restricted permissions honesty:</strong> Accessing incoming caller numbers via <span className="font-mono">READ_CALL_LOG</span> or <span className="font-mono">READ_PHONE_STATE</span> is restricted on Google Play. Use direct internal clinic APK installation (sideloaded/MDM on the single clinic handset) rather than bypassing Play Store review.
            </li>
            <li>
              <strong className="text-zinc-900">Idempotency &amp; offline queue:</strong> Generate a unique <span className="font-mono">eventId</span> per missed call on the handset and retry via Android <span className="font-mono">WorkManager</span>; the backend safely deduplicates replayed IDs.
            </li>
            <li>
              Full specification available in <span className="font-mono text-zinc-900">docs/ANDROID_COMPANION_API.md</span>.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
