import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  formatConsentStatus,
  formatDeliveryStatus,
  formatKolkataShortTime,
  formatKolkataTimestamp,
} from '../lib/formatters';
import { isWithinCustomerServiceWindow } from '../lib/clinicRules';
import type { ConversationThread, WhatsAppMessage } from '../types/clinic';

interface ConversationsViewProps {
  conversations: ConversationThread[];
  messages: WhatsAppMessage[];
  initialConversationId: string | null;
  onClearInitialConversation: () => void;
  onSimulatePatientReply: (
    phoneNumber: string,
    messageText: string,
    scenarioOverride: 'sunday_ist' | 'weekday_ist' | 'now_ist'
  ) => Promise<void>;
}

export function ConversationsView({
  conversations,
  messages,
  initialConversationId,
  onClearInitialConversation,
  onSimulatePatientReply,
}: ConversationsViewProps) {
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversationId ?? conversations[0]?.id ?? null
  );
  const [simReplyText, setSimReplyText] = useState('');
  const [simScenario, setSimScenario] = useState<'sunday_ist' | 'weekday_ist' | 'now_ist'>(
    'weekday_ist'
  );
  const [sendingSim, setSendingSim] = useState(false);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedConvId(initialConversationId);
      onClearInitialConversation();
    } else if (!selectedConvId && conversations.length > 0) {
      setSelectedConvId(conversations[0].id);
    }
  }, [initialConversationId, onClearInitialConversation, selectedConvId, conversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? conversations[0] ?? null,
    [conversations, selectedConvId]
  );

  const threadMessages = useMemo(() => {
    if (!activeConversation) return [];
    return messages
      .filter((m) => m.conversationId === activeConversation.id)
      .sort((a, b) => new Date(a.timestampIso).getTime() - new Date(b.timestampIso).getTime());
  }, [messages, activeConversation]);

  const serviceWindow = activeConversation
    ? isWithinCustomerServiceWindow(activeConversation.lastInboundAtIso)
    : { isOpen: false, hoursRemaining: 0 };

  async function handleSimulateReply(e: FormEvent) {
    e.preventDefault();
    if (!activeConversation || !simReplyText.trim()) return;
    setSendingSim(true);
    try {
      await onSimulatePatientReply(activeConversation.phoneNumber, simReplyText.trim(), simScenario);
      setSimReplyText('');
    } finally {
      setSendingSim(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-zinc-200">
        <h2 className="text-xl font-semibold text-zinc-950">WhatsApp Conversations</h2>
        <p className="text-xs text-zinc-500 mt-1">
          Complete history of approved missed-call templates, patient replies received via Meta Cloud API webhooks, single automatic acknowledgements, and 24-hour customer-service windows.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-zinc-200 rounded-lg bg-white overflow-hidden min-h-[560px]">
        {/* Thread List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-200 divide-y divide-zinc-200 overflow-y-auto max-h-[640px]">
          {conversations.length === 0 ? (
            <p className="p-6 text-xs text-zinc-500">No conversations recorded yet.</p>
          ) : (
            conversations.map((conv) => {
              const isSelected = activeConversation?.id === conv.id;
              const consent = formatConsentStatus(conv.consentStatus);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedConvId(conv.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-zinc-100' : 'hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-zinc-950 truncate">{conv.patientName}</p>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500 shrink-0">
                      {formatKolkataShortTime(conv.lastMessageAtIso)}
                    </span>
                  </div>
                  <p className="font-mono text-xs tabular-nums text-zinc-500 mt-0.5">
                    {conv.phoneNumber}
                  </p>
                  <p className="text-xs text-zinc-600 line-clamp-2 mt-1.5 leading-snug">
                    {conv.lastMessagePreview}
                  </p>
                  <div className="flex items-center gap-2 mt-2 text-[11px] text-zinc-500">
                    <span className={consent.toneClass}>{consent.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{conv.scenario === 'sunday_closed' ? 'Sunday Flow' : 'Weekday Flow'}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Thread Detail */}
        <div className="lg:col-span-8 flex flex-col justify-between bg-white">
          {!activeConversation ? (
            <div className="p-12 text-center text-sm text-zinc-500">
              Select a conversation to view WhatsApp history.
            </div>
          ) : (
            <>
              <div className="px-6 py-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-zinc-50/70">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950">
                    {activeConversation.patientName}
                  </h3>
                  <p className="font-mono text-xs tabular-nums text-zinc-500">
                    {activeConversation.phoneNumber}
                  </p>
                </div>

                <div className="text-xs text-zinc-600 sm:text-right space-y-0.5">
                  <p>
                    24h Service Window:{' '}
                    <span
                      className={`font-medium ${
                        serviceWindow.isOpen ? 'text-emerald-700' : 'text-zinc-500'
                      }`}
                    >
                      {serviceWindow.isOpen
                        ? `Open (${serviceWindow.hoursRemaining}h remaining)`
                        : 'Closed (Approved template required)'}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Auto-Ack Cycle:{' '}
                    {activeConversation.autoAckSentForLatestCycle
                      ? 'Already sent once (duplicates suppressed)'
                      : 'Ready for next patient reply'}
                  </p>
                </div>
              </div>

              <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[420px]">
                {threadMessages.map((msg) => {
                  const isOutbound = msg.direction === 'outbound';
                  const delivery = formatDeliveryStatus(msg.deliveryStatus);
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-xl rounded-lg px-4 py-3 text-sm whitespace-pre-line leading-relaxed border ${
                          isOutbound
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-zinc-50 text-zinc-900 border-zinc-200'
                        }`}
                      >
                        {msg.body}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500">
                        <span>{isOutbound ? 'Clinic Automated' : 'Patient Inbound'}</span>
                        {msg.templateName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{msg.templateName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatKolkataTimestamp(msg.timestampIso)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${delivery.toneClass}`}>
                          {delivery.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Test Mode Webhook Reply Simulator */}
              <form
                onSubmit={handleSimulateReply}
                className="p-4 border-t border-zinc-200 bg-zinc-50 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label
                    htmlFor="simulate-patient-reply"
                    className="text-xs font-medium text-zinc-700"
                  >
                    Test Webhook: Simulate Incoming Patient WhatsApp Reply (or type STOP to test opt-out)
                  </label>
                  <select
                    aria-label="Reply day scenario"
                    value={simScenario}
                    onChange={(e) =>
                      setSimScenario(e.target.value as 'sunday_ist' | 'weekday_ist' | 'now_ist')
                    }
                    className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                  >
                    <option value="weekday_ist">Weekday IST Reply</option>
                    <option value="sunday_ist">Sunday IST Reply</option>
                    <option value="now_ist">Current IST Time</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="simulate-patient-reply"
                    type="text"
                    value={simReplyText}
                    onChange={(e) => setSimReplyText(e.target.value)}
                    placeholder="e.g. Calling for Dr. K. Sirisha Reddy skin appointment on Monday, or STOP"
                    className="flex-1 px-3 py-2 text-sm bg-white border border-zinc-300 rounded-md focus:border-zinc-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingSim || !simReplyText.trim()}
                    className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {sendingSim ? 'Processing...' : 'Simulate Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
