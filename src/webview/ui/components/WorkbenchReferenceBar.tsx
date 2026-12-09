// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useRef } from 'react';
import { getModelCapability, isImageProviderProtocol } from '@core/model-registry';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { ReferenceThumbnail, useReferenceDrag, useReferenceWheelScroll } from './ReferenceThumbnail';

export function WorkbenchReferenceBar() {
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useReferenceWheelScroll();
  const endpoints = useConfigStore((state) => state.config.endpoints);
  const activeEndpointId = useConfigStore((state) => state.config.activeEndpointId);
  const referenceSlots = useWorkbenchStore((state) => state.referenceSlots);
  const busyAction = useWorkbenchStore((state) => state.busyAction);
  const addReferenceFromLayer = useWorkbenchStore((state) => state.addReferenceFromLayer);
  const addReferenceFromFile = useWorkbenchStore((state) => state.addReferenceFromFile);
  const removeReference = useWorkbenchStore((state) => state.removeReference);
  const reorderReferences = useWorkbenchStore((state) => state.reorderReferences);
  const appendPromptToken = useWorkbenchStore((state) => state.appendPromptToken);
  const drag = useReferenceDrag(reorderReferences);

  const endpoint = endpoints.find((item) => item.id === activeEndpointId);
  const maxReferences =
    endpoint && isImageProviderProtocol(endpoint.protocol)
      ? getModelCapability(endpoint.protocol, endpoint.modelId, endpoint.modelAliases?.[endpoint.modelId]).maxReferenceImages
      : 4;

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div
        ref={scrollRef}
        className="ty-scroll-x flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden pb-0.5"
      >
        {referenceSlots.map((slot, index) => (
          <ReferenceThumbnail
            key={slot.id}
            id={slot.id}
            token={`图${index + 2}`}
            label={slot.label}
            previewSrc={`data:${slot.mimeType};base64,${slot.previewBase64}`}
            width={slot.width}
            height={slot.height}
            index={index}
            sortable={referenceSlots.length > 1}
            drag={drag}
            onInsert={appendPromptToken}
            onRemove={removeReference}
          />
        ))}

        <button
          type="button"
          disabled={Boolean(busyAction) || referenceSlots.length >= maxReferences}
          onClick={() => void addReferenceFromLayer()}
          title="抓取当前选区作为参考图（整图请先 Ctrl+A）"
          className="h-9 shrink-0 rounded-[2px] border border-dashed border-line-subtle bg-surface-0 px-2 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
        >
          +参考
        </button>
        <button
          type="button"
          disabled={Boolean(busyAction) || referenceSlots.length >= maxReferences}
          onClick={() => inputRef.current?.click()}
          className="h-9 shrink-0 rounded-[2px] border border-dashed border-line-subtle bg-surface-0 px-2 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
        >
          +上传
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void addReferenceFromFile(file);
          event.currentTarget.value = '';
        }}
      />
      <span className="ty-num shrink-0 text-[10px] text-ink-muted">{referenceSlots.length}/{maxReferences}</span>
    </div>
  );
}
