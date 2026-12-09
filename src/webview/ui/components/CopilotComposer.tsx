// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useCallback, useState } from 'react';
import type { EndpointProfile } from '@core/types';
import {
  getEndpointModels,
  getModelDisplayName,
  resolveEndpointModelProtocol,
} from '@webview/core/providers/model-discovery';
import { CardCornerResizeHandles } from './CardCornerResizeHandles';
import { CopilotContextBar, type CopilotContextBarProps } from './CopilotContextBar';
import { getProtocolShortTag } from './EndpointModelPicker';
import type { MentionImageOption } from './ImageMentionMenu';
import { ImageMentionTextarea } from './ImageMentionTextarea';

export interface CopilotComposerProps extends CopilotContextBarProps {
  readonly onNewSession: () => void;
  readonly chatEndpoints: ReadonlyArray<EndpointProfile>;
  readonly activeChatEndpointId: string | undefined;
  readonly onSelectEndpoint: (id: string) => void;
  readonly onSelectModel: (endpointId: string, modelId: string) => void;
  readonly onOpenSettings: () => void;
  readonly value: string;
  readonly mentionOptions: ReadonlyArray<MentionImageOption>;
  readonly canSend: boolean;
  readonly onChange: (text: string) => void;
  readonly onSend: () => void;
  readonly onAbort: () => void;
}

export function CopilotComposer(props: CopilotComposerProps) {
  const [inputHeight, setInputHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('tuyang.copilotInput.height.v1'));
      return Number.isFinite(saved) && saved >= 88 ? Math.min(360, Math.round(saved)) : 88;
    } catch { return 88; }
  });
  const updateInputHeight = useCallback((next: number) => {
    setInputHeight(next);
    try { localStorage.setItem('tuyang.copilotInput.height.v1', String(next)); } catch { /* ignore */ }
  }, []);
  const activeEndpoint = props.chatEndpoints.find(
    (endpoint) => endpoint.id === props.activeChatEndpointId,
  );
  const models = activeEndpoint ? getEndpointModels(activeEndpoint) : [];

  return (
    <section className="ty-panel-card shrink-0 space-y-1.5 p-2" aria-label="消息输入">
      <div className="grid min-w-0 grid-cols-10 items-center gap-1.5">
        <select
          aria-label="对话 API"
          value={activeEndpoint?.id ?? ''}
          onChange={(event) => props.onSelectEndpoint(event.target.value)}
          disabled={props.sending || props.chatEndpoints.length === 0}
          className={`${activeEndpoint ? 'col-span-3' : 'col-span-10'} min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[11px] text-ink-primary disabled:opacity-60`}
        >
          {!activeEndpoint && <option value="">选择对话 API</option>}
          {props.chatEndpoints.map((endpoint) => (
            <option key={endpoint.id} value={endpoint.id}>
              {endpoint.name}
            </option>
          ))}
        </select>
        {activeEndpoint && (
          <select
            aria-label="选择对话模型"
            value={activeEndpoint.modelId.trim()}
            disabled={props.sending || models.length <= 1}
            onChange={(event) => props.onSelectModel(activeEndpoint.id, event.currentTarget.value)}
            className="ty-num col-span-7 min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[10px] text-ink-primary disabled:opacity-60"
          >
            {models.length === 0 && <option value="">未配置模型</option>}
            {models.map((modelId) => {
              const tag = getProtocolShortTag(resolveEndpointModelProtocol(activeEndpoint, modelId));
              return (
                <option key={modelId} value={modelId}>
                  {getModelDisplayName(activeEndpoint, modelId)} · {tag}
                </option>
              );
            })}
          </select>
        )}
      </div>
      {!activeEndpoint?.apiKey.trim() && (
        <button
          type="button"
          onClick={props.onOpenSettings}
          className="text-left text-[10px] text-accent underline decoration-line-strong underline-offset-2 hover:text-ink-primary"
        >
          未配置 Key · 打开设置
        </button>
      )}
      <CopilotContextBar
        attachments={props.attachments}
        busyAttachment={props.busyAttachment}
        sending={props.sending}
        onCaptureCanvas={props.onCaptureCanvas}
        onCaptureLayer={props.onCaptureLayer}
        onUploadFile={props.onUploadFile}
        onRemoveAttachment={props.onRemoveAttachment}
        onReorderReferences={props.onReorderReferences}
        onInsertReferenceToken={props.onInsertReferenceToken}
      />
      <div className="relative min-w-0">
        <CardCornerResizeHandles
          corner="top-left"
          value={inputHeight}
          min={88}
          max={360}
          onChange={updateInputHeight}
          onReset={() => updateInputHeight(88)}
        />
        <ImageMentionTextarea
          rows={4}
          style={{ height: `${inputHeight}px` }}
          value={props.value}
          options={props.mentionOptions}
          onChange={props.onChange}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (props.canSend && !props.sending) props.onSend();
            }
          }}
          placeholder="描述修图需求，@ 引用参考图…"
          aria-label="输入消息"
          className="block w-full min-w-0 resize-none rounded-[2px] border border-line-subtle bg-surface-0 p-2 pl-4 text-[11px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-line-strong focus:outline-none"
        />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={props.onNewSession}
          disabled={props.busyAttachment}
          className="shrink-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-50"
        >
          新会话
        </button>
        {props.sending ? (
          <button
            type="button"
            onClick={props.onAbort}
            className="shrink-0 rounded-[2px] border border-[#d95c5c] bg-surface-2 px-3 py-1 text-[11px] font-medium text-[#d95c5c] hover:bg-surface-3"
          >
            中断
          </button>
        ) : (
          <button
            type="button"
            onClick={props.onSend}
            disabled={!props.canSend}
            className="shrink-0 rounded-[2px] bg-ink-primary px-3 py-1 text-[11px] font-semibold text-surface-0 hover:opacity-90 disabled:opacity-40"
          >
            发送
          </button>
        )}
      </div>
    </section>
  );
}
