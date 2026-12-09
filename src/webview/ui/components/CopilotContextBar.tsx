// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useRef } from 'react';
import type { CopilotAttachment } from '@core/types';
import { MAX_COPILOT_ATTACHMENTS } from '@webview/store/useCopilotStore';
import { ReferenceThumbnail, useReferenceDrag, useReferenceWheelScroll } from './ReferenceThumbnail';

export interface CopilotContextBarProps {
  readonly attachments: ReadonlyArray<CopilotAttachment>;
  readonly busyAttachment: boolean;
  readonly sending: boolean;
  readonly onCaptureCanvas: () => void;
  readonly onCaptureLayer: () => void;
  readonly onUploadFile: (file: File) => void;
  readonly onRemoveAttachment: (id: string) => void;
  readonly onReorderReferences: (from: number, to: number) => void;
  readonly onInsertReferenceToken: (token: string) => void;
}

export function CopilotContextBar(props: CopilotContextBarProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollRef = useReferenceWheelScroll();
  const totalCount = props.attachments.length;
  const referenceCount = props.attachments.filter(
    (attachment) => attachment.kind === 'reference',
  ).length;
  const disabled = props.busyAttachment || props.sending;
  const referenceDisabled = disabled || totalCount >= MAX_COPILOT_ATTACHMENTS;
  const drag = useReferenceDrag(props.onReorderReferences);
  let referenceNumber = 0;

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div
        ref={scrollRef}
        className="ty-scroll-x flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden pb-0.5"
      >
        {props.attachments.map((attachment) => {
          const index = attachment.kind === 'reference' ? referenceNumber++ : undefined;
          return (
            <ReferenceThumbnail
              key={attachment.id}
              id={attachment.id}
              token={index === undefined ? '图1' : `图${index + 2}`}
              label={attachment.label}
              previewSrc={`data:${attachment.mimeType};base64,${attachment.previewBase64 || attachment.imageBase64}`}
              width={attachment.width}
              height={attachment.height}
              index={index}
              sortable={index !== undefined && referenceCount > 1}
              disabled={disabled}
              drag={drag}
              onInsert={props.onInsertReferenceToken}
              onRemove={props.onRemoveAttachment}
            />
          );
        })}

        <button
          type="button"
          onClick={props.onCaptureCanvas}
          disabled={disabled}
          title="抓取当前画布作为主图（图1）"
          className="h-9 shrink-0 rounded-[2px] border border-dashed border-line-subtle bg-surface-0 px-2 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
        >
          +主图
        </button>
        <button
          type="button"
          onClick={props.onCaptureLayer}
          disabled={referenceDisabled}
          title="抓取当前选区作为参考图（整图请先 Ctrl+A）"
          className="h-9 shrink-0 rounded-[2px] border border-dashed border-line-subtle bg-surface-0 px-2 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
        >
          +参考
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={referenceDisabled}
          className="h-9 shrink-0 rounded-[2px] border border-dashed border-line-subtle bg-surface-0 px-2 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
        >
          +上传
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) props.onUploadFile(file);
        }}
      />
      <span className="ty-num shrink-0 text-[10px] text-ink-muted">{totalCount}/{MAX_COPILOT_ATTACHMENTS}</span>
    </div>
  );
}
