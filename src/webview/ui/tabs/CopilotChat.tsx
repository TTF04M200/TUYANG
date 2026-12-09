// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { isChatProviderProtocol } from '@core/model-registry';
import type { CopilotAttachment, CopilotMessage, CopilotPlanCard } from '@core/types';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useCopilotStore } from '@webview/store/useCopilotStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { CopilotComposer } from '../components/CopilotComposer';
import { CopilotPlanCardView } from '../components/CopilotPlanCardView';

export type CopilotChatProps = Readonly<Record<string, never>>;

export function CopilotChat(_props: CopilotChatProps) {
  const endpoints = useConfigStore((state) => state.config.endpoints);
  const activeChatEndpointId = useConfigStore((state) => state.config.activeChatEndpointId);
  const setActiveChatEndpointId = useConfigStore((state) => state.setActiveChatEndpointId);
  const setEndpointActiveModel = useConfigStore((state) => state.setEndpointActiveModel);
  const setSettingsOpen = useWorkbenchStore((state) => state.setSettingsOpen);
  const messages = useCopilotStore((state) => state.messages);
  const attachments = useCopilotStore((state) => state.draftAttachments);
  const inputText = useCopilotStore((state) => state.inputText);
  const sending = useCopilotStore((state) => state.sending);
  const busyAttachment = useCopilotStore((state) => state.busyAttachment);
  const setInputText = useCopilotStore((state) => state.setInputText);
  const captureCanvas = useCopilotStore((state) => state.captureCanvasToCopilot);
  const captureLayer = useCopilotStore((state) => state.captureLayerAsRef);
  const uploadFile = useCopilotStore((state) => state.uploadFileAsRef);
  const removeAttachment = useCopilotStore((state) => state.removeAttachment);
  const reorderReferences = useCopilotStore((state) => state.reorderReferenceAttachments);
  const appendInputToken = useCopilotStore((state) => state.appendInputToken);
  const sendMessage = useCopilotStore((state) => state.sendMessage);
  const restoreMessageToInput = useCopilotStore((state) => state.restoreMessageToInput);
  const resendMessage = useCopilotStore((state) => state.resendMessage);
  const abortRequest = useCopilotStore((state) => state.abortRequest);
  const clearConversation = useCopilotStore((state) => state.clearConversation);
  const applyPlan = useCopilotStore((state) => state.applyPlanToWorkbench);
  const onApplyPlan = useCallback((
    planCard: CopilotPlanCard,
    messageAttachments: readonly CopilotAttachment[] | undefined,
    autoGenerate: boolean,
  ) => {
    void applyPlan(planCard, messageAttachments, autoGenerate);
  }, [applyPlan]);

  const chatEndpoints = endpoints.filter((endpoint) =>
    isChatProviderProtocol(endpoint.protocol),
  );
  const mentionOptions = useMemo(() => {
    const canvas = attachments.find((attachment) => attachment.kind === 'canvas');
    return [
      {
        id: canvas?.id ?? 'canvas',
        token: '图1',
        label: '主画布',
        previewSrc: canvas
          ? `data:${canvas.mimeType};base64,${canvas.previewBase64 || canvas.imageBase64}`
          : undefined,
      },
      ...attachments.filter((attachment) => attachment.kind === 'reference').map((attachment, index) => ({
        id: attachment.id,
        token: `图${index + 2}`,
        label: attachment.label,
        previewSrc: `data:${attachment.mimeType};base64,${attachment.previewBase64 || attachment.imageBase64}`,
      })),
    ];
  }, [attachments]);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
      <CopilotMessageList
        messages={messages}
        sending={sending}
        onApplyPlan={onApplyPlan}
        onRestoreMessage={restoreMessageToInput}
        onResendMessage={resendMessage}
      />

      <CopilotComposer
        chatEndpoints={chatEndpoints}
        activeChatEndpointId={activeChatEndpointId}
        onSelectEndpoint={(id) => void setActiveChatEndpointId(id)}
        onSelectModel={(endpointId, modelId) => void setEndpointActiveModel(endpointId, modelId)}
        onOpenSettings={() => setSettingsOpen(true)}
        value={inputText}
        mentionOptions={mentionOptions}
        sending={sending}
        attachments={attachments}
        busyAttachment={busyAttachment}
        onNewSession={clearConversation}
        onCaptureCanvas={() => void captureCanvas()}
        onCaptureLayer={() => void captureLayer()}
        onUploadFile={(file) => void uploadFile(file)}
        onRemoveAttachment={removeAttachment}
        onReorderReferences={reorderReferences}
        onInsertReferenceToken={appendInputToken}
        canSend={!busyAttachment && (inputText.trim().length > 0 || attachments.length > 0)}
        onChange={setInputText}
        onSend={() => void sendMessage()}
        onAbort={abortRequest}
      />
    </div>
  );
}

type MessageActionHandlers = {
  onRestoreMessage: (messageId: string) => void;
  onResendMessage: (messageId: string) => Promise<void>;
};

function CopilotMessageActions({
  messageId, sending, onRestoreMessage, onResendMessage, errorCard = false,
}: MessageActionHandlers & { messageId: string; sending: boolean; errorCard?: boolean }) {
  const buttonClass = errorCard
    ? 'rounded-[2px] border border-line-subtle bg-surface-1 px-2 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40'
    : 'rounded-[2px] px-1 py-0.5 text-[10px] text-ink-secondary hover:text-ink-primary disabled:opacity-40';

  return (
    <div className={`flex flex-wrap gap-1 ${errorCard ? '' : 'justify-end'}`}>
      <button type="button" className={buttonClass} onClick={() => onRestoreMessage(messageId)}>
        贴回对话
      </button>
      <button type="button" className={buttonClass} disabled={sending} onClick={() => void onResendMessage(messageId)}>
        再次发送
      </button>
    </div>
  );
}

type CopilotMessageListProps = MessageActionHandlers & {
  messages: readonly CopilotMessage[];
  sending: boolean;
  onApplyPlan: (
    planCard: CopilotPlanCard,
    attachments: readonly CopilotAttachment[] | undefined,
    autoGenerate: boolean,
  ) => void;
};

const CopilotMessageList = memo(function CopilotMessageList({
  messages, sending, onApplyPlan, onRestoreMessage, onResendMessage,
}: CopilotMessageListProps) {
  const streamEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    streamEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, sending]);

  let precedingUserMessage: CopilotMessage | undefined;
  let precedingAttachments: ReadonlyArray<CopilotAttachment> | undefined;

  return (
    <section
      className="ty-panel-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      aria-label="多模态对话流与建议卡"
    >
      <div
        className="min-h-0 min-w-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto p-2.5"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 && !sending && (
          <p className="flex h-full items-center justify-center text-center text-[11px] text-ink-muted">
            抓取主图或输入需求开始对话
          </p>
        )}

        {messages.map((message) => {
          if (message.role === 'user') {
            precedingUserMessage = message;
            precedingAttachments = message.attachments;
            return (
              <div key={message.id} className="flex min-w-0 justify-end">
                <div className="min-w-0 max-w-[92%] space-y-1.5 rounded-[2px] border border-line-subtle bg-surface-2 p-2">
                  <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-ink-primary [overflow-wrap:anywhere]">
                    {message.text}
                  </p>
                  {message.attachments && message.attachments.length > 0 && (
                    <div className="flex min-w-0 flex-wrap justify-end gap-1">
                      {message.attachments.map((attachment) => (
                        <span
                          key={attachment.id}
                          className="max-w-full truncate rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-0.5 text-[10px] text-ink-secondary"
                          title={attachment.label}
                        >
                          {attachment.kind === 'canvas' ? '画布' : '参考'} · {attachment.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <CopilotMessageActions
                    messageId={message.id}
                    sending={sending}
                    onRestoreMessage={onRestoreMessage}
                    onResendMessage={onResendMessage}
                  />
                </div>
              </div>
            );
          }

          const triggerUserMessage = precedingUserMessage;
          const triggerAttachments = precedingAttachments;
          const planCard = message.planCard;
          return (
            <div
              key={message.id}
              className="min-w-0 space-y-2 rounded-[2px] border border-line-subtle bg-surface-0 p-2"
            >
              {(message.modelLabel || message.durationMs !== undefined) && (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[10px] text-ink-muted">
                  {message.modelLabel && (
                    <span className="min-w-0 truncate [overflow-wrap:anywhere]">
                      {message.modelLabel}
                    </span>
                  )}
                  {message.durationMs !== undefined && (
                    <span className="ty-num ml-auto">{message.durationMs} ms</span>
                  )}
                </div>
              )}
              {message.text && (
                <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-ink-secondary [overflow-wrap:anywhere]">
                  {message.text}
                </p>
              )}
              {message.error && (
                <div
                  role="alert"
                  className="whitespace-pre-wrap break-words rounded-[2px] border border-[#d95c5c] bg-surface-1 p-2 text-[11px] text-[#d95c5c] [overflow-wrap:anywhere]"
                >
                  {message.error}
                </div>
              )}
              {message.error && triggerUserMessage && (
                <CopilotMessageActions
                  messageId={triggerUserMessage.id}
                  sending={sending}
                  onRestoreMessage={onRestoreMessage}
                  onResendMessage={onResendMessage}
                  errorCard
                />
              )}
              {planCard && (
                <CopilotPlanCardView
                  planCard={planCard}
                  onApplyToWorkbench={() => onApplyPlan(planCard, triggerAttachments, false)}
                  onDirectGenerate={() => onApplyPlan(planCard, triggerAttachments, true)}
                />
              )}
            </div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2 text-[11px] text-ink-muted" role="status">
            <span className="ty-led ty-led-warn" aria-hidden="true" />
            正在分析画面并生成修图方案…
          </div>
        )}
        <div ref={streamEnd} />
      </div>
    </section>
  );
});
