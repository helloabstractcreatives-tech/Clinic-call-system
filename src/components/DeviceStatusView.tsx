import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { formatKolkataTimestamp } from '../lib/formatters';
import type { CompanionDevice, SystemRuntimeStatus } from '../types/clinic';

interface DeviceStatusViewProps {
  devices: CompanionDevice[];
  system: SystemRuntimeStatus;
}

const MACRODROID_JSON_TEMPLATE = `{
  "callerPhone": "{call_number}",
  "callTimestamp": "{year}-{month_digit}-{dayofmonth}T{hour}:{minute}:{second}+05:30",
  "callStatus": "MISSED",
  "deviceId": "clinic-kurnool-phone-01"
}`;

export function DeviceStatusView({ devices, system }: DeviceStatusViewProps) {
  const [copiedKey, setCopiedKey] = useState<'url' | 'json' | 'header' | null>(null);

  const callEventsUrl = `${system.publicBaseUrl}${system.callEventsPath}`;

  async function copyText(text: string, key: 'url' | 'json' | 'header') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-zinc-200">
        <h2 className="text-xl font-semibold text-zinc-950">
          MacroDroid Setup &amp; Clinic Android Phone Status
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          No custom Android app, Kotlin build, or Android Studio is required. Use MacroDroid directly on the clinic&apos;s existing Android phone while keeping the regular mobile SIM and default dialer unchanged.
        </p>
      </div>

      {/* Live Endpoint & Authentication Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-zinc-200 rounded-lg bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-950">
              1. MacroDroid POST Endpoint
            </h3>
            <button
              type="button"
              onClick={() => copyText(callEventsUrl, 'url')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
            >
              {copiedKey === 'url' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'url' ? 'Copied' : 'Copy URL'}</span>
            </button>
          </div>
          <p className="font-mono text-xs bg-zinc-50 border border-zinc-200 rounded-md p-3 text-zinc-900 break-all">
            POST {callEventsUrl}
          </p>

          <div className="space-y-2 pt-2 border-t border-zinc-200">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-900">Required Custom HTTP Headers</p>
              <button
                type="button"
                onClick={() => copyText('X-Tanvi-Device-Secret', 'header')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
              >
                {copiedKey === 'header' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'header' ? 'Copied' : 'Copy Header Name'}</span>
              </button>
            </div>
            <div className="font-mono text-xs bg-zinc-50 border border-zinc-200 rounded-md p-3 space-y-1 text-zinc-800">
              <p>Content-Type: application/json</p>
              <p>X-Tanvi-Device-Secret: &lt;value of server MACRODROID_DEVICE_SECRET&gt;</p>
            </div>
            <p className="text-xs text-zinc-600">
              Server secret status:{' '}
              <strong
                className={`font-medium ${
                  system.macrodroidSecretConfigured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {system.macrodroidSecretConfigured
                  ? 'MACRODROID_DEVICE_SECRET is configured on the server'
                  : 'MACRODROID_DEVICE_SECRET not set yet — add it in Cloud Run / AI Studio Secrets'}
              </strong>
            </p>
          </div>
        </div>

        <div className="border border-zinc-200 rounded-lg bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-950">
              2. MacroDroid JSON Request Body
            </h3>
            <button
              type="button"
              onClick={() => copyText(MACRODROID_JSON_TEMPLATE, 'json')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
            >
              {copiedKey === 'json' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'json' ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
          <pre className="p-3.5 rounded-md bg-zinc-50 border border-zinc-200 text-xs font-mono text-zinc-800 whitespace-pre-wrap break-all leading-relaxed">
            {MACRODROID_JSON_TEMPLATE}
          </pre>
          <p className="text-xs text-zinc-500 leading-relaxed">
            MacroDroid automatically substitutes <span className="font-mono text-zinc-800">{'{call_number}'}</span> and the Asia/Kolkata date/time fields at the moment an incoming call is missed. Duplicate events within the same minute or cooldown window are automatically rejected.
          </p>
        </div>
      </section>

      {/* Step-by-step MacroDroid Instructions */}
      <section className="border border-zinc-200 rounded-lg bg-white p-6 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-zinc-950">
            Step-by-Step Clinic Phone Configuration (MacroDroid)
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            Follow these steps once on the clinic&apos;s existing Android phone. Full printable guide is also saved in <span className="font-mono">docs/MACRODROID_SETUP.md</span>.
          </p>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 text-xs text-zinc-700 leading-relaxed">
          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">01. Install MacroDroid</p>
            <p>
              Install <strong>MacroDroid - Device Automation</strong> from Google Play on the clinic&apos;s existing Android handset. Keep the regular Phone app and clinic SIM untouched.
            </p>
          </li>

          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">02. Add Missed Call Trigger</p>
            <p>
              Tap <strong>Add Macro</strong>, name it <strong>Tanvi Missed Call Forwarder</strong>, tap <strong>Triggers (+)</strong> &rarr; <strong>Call/SMS</strong> &rarr; <strong>Call Missed</strong> &rarr; select <strong>Any Number</strong> (so every missed patient call is captured).
            </p>
          </li>

          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">03. Add HTTP Request Action</p>
            <p>
              Tap <strong>Actions (+)</strong> &rarr; <strong>Web Interactions</strong> &rarr; <strong>HTTP Request</strong>. Choose Method <strong>POST</strong> and paste the live endpoint URL shown above.
            </p>
          </li>

          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">04. Set Headers &amp; JSON Body</p>
            <p>
              Open the <strong>Header params</strong> tab and add <span className="font-mono">X-Tanvi-Device-Secret</span> with your exact server secret. Open <strong>Content Body</strong>, set Content Type to <span className="font-mono">application/json</span>, and paste the JSON block above.
            </p>
          </li>

          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">05. Grant Call &amp; Battery Permissions</p>
            <p>
              Allow Phone and Call Log permissions when prompted. Then open Android <strong>Settings &rarr; Apps &rarr; MacroDroid &rarr; Battery</strong> and set it to <strong>Unrestricted</strong> (disable Battery Optimization).
            </p>
          </li>

          <li className="space-y-1">
            <p className="font-semibold text-zinc-950">06. Keep Background Running &amp; Verify</p>
            <p>
              Enable MacroDroid&apos;s persistent notification and manufacturer Autostart (Samsung: <em>Never Sleeping Apps</em>; Xiaomi/OnePlus/Vivo: <em>Autostart / Allow Background Activity</em>). Call the clinic phone from a test mobile, let it ring unanswered, and confirm it appears under <strong>Missed Calls</strong>.
            </p>
          </li>
        </ol>
      </section>

      {/* Registered Devices Table */}
      <section className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200">
          <h3 className="text-sm font-semibold text-zinc-950">Clinic Handset Activity</h3>
        </div>
        <div className="divide-y divide-zinc-200">
          {devices.map((device) => (
            <div
              key={device.id}
              className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className="font-semibold text-zinc-950">{device.deviceName}</span>
                  <span className="text-zinc-300" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-zinc-500">{device.id}</span>
                </div>
                <p className="text-xs text-zinc-600">{device.notes}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-zinc-600">
                  <span>
                    Status:{' '}
                    <strong
                      className={`font-medium ${
                        device.verificationState === 'active'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {device.verificationState === 'active'
                        ? 'Active — Verified Live Events Received'
                        : 'Awaiting First MacroDroid Event'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Events Received:{' '}
                    <strong className="font-mono tabular-nums text-zinc-900">
                      {device.eventsSubmittedCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Last Event:{' '}
                    <strong className="font-mono tabular-nums text-zinc-900">
                      {device.lastEventAt ? formatKolkataTimestamp(device.lastEventAt) : 'None yet'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
