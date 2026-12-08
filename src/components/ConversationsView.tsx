import { useEffect, useMemo, useState } from 'react';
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
}

export function ConversationsView({
  conversations,
  messages,
  initialConversationId,
  onClearInitialConversation,
}: ConversationsViewProps) {
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversationId ?? conversations[0]?.id ?? null
  );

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

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-zinc-200">
        <h2 className="text-xl font-semibold text-zinc-950">WhatsApp Conversations</h2>
        <p className="text-xs text-zinc-500 mt-1">
          Live WhatsApp Business conversation history including approved missed-call templates, incoming patient replies via verified Meta webhooks, single automatic acknowledgements, and 24-hour customer-service windows.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-zinc-200 rounded-lg bg-white overflow-hidden min-h-[520px]">
        {/* Thread List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-200 divide-y divide-zinc-200 overflow-y-auto max-h-[600px]">
          {conversations.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-900">No conversations yet</p>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Conversations appear automatically when approved missed-call templates are sent or patients reply via Meta WhatsApp Cloud API webhooks.
              </p>
            </div>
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
            <div className="p-12 text-center space-y-2 my-auto">
              <p className="text-sm font-medium text-zinc-900">Awaiting WhatsApp activity</p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                Real incoming WhatsApp messages and delivery receipts from Meta Cloud API will render here in chronological order.
              </p>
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
                      ? 'Sent once (duplicate replies suppressed)'
                      : 'Ready for next patient reply'}
                  </p>
                </div>
              </div>

              <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[480px]">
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

              <div className="px-6 py-3.5 border-t border-zinc-200 bg-zinc-50 text-xs text-zinc-500">
                Clinical policy: Follow up with the patient by returning their phone call from the clinic handset. Automated replies never offer medical advice or confirm appointments.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
