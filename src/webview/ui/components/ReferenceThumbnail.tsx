// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

export function useReferenceWheelScroll() {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const onWheel = (event: WheelEvent) => {
      if (scroller.scrollWidth > scroller.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        scroller.scrollLeft += event.deltaY;
      }
    };

    // React's delegated wheel listener is passive.
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, []);

  return scrollRef;
}

export function useReferenceDrag(onReorder: (from: number, to: number) => void) {
  const gesture = useRef<{ pointerId: number; from: number; x: number; y: number; dragging: boolean } | null>(null);
  const [target, setTarget] = useState<number | null>(null);

  function hitReference(event: PointerEvent<HTMLButtonElement>) {
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-ref-index]');
    const card = event.currentTarget.parentElement;
    return hit && hit.parentElement === card?.parentElement ? Number(hit.dataset.refIndex) : null;
  }

  function clear(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    setTarget(null);
  }

  return {
    target,
    handlers: (index: number | undefined, onInsert: () => void) => ({
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0 || gesture.current || index === undefined) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { pointerId: event.pointerId, from: index, x: event.clientX, y: event.clientY, dragging: false };
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current;
        if (current?.pointerId !== event.pointerId) return;
        current.dragging ||= Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 5;
        if (current.dragging) setTarget(hitReference(event));
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current;
        if (current?.pointerId !== event.pointerId) return;
        clear(event);
        const hit = hitReference(event);
        const distance = Math.hypot(event.clientX - current.x, event.clientY - current.y);
        if (current.dragging || distance >= 5) {
          if (hit !== null) onReorder(current.from, hit);
        } else {
          onInsert();
        }
      },
      onPointerCancel: clear,
      onLostPointerCapture: clear,
    }),
  };
}

interface ReferenceThumbnailProps {
  id: string;
  token: string;
  label: string;
  previewSrc: string;
  width: number;
  height: number;
  index?: number;
  showDimensions?: boolean;
  sortable: boolean;
  disabled?: boolean;
  drag: ReturnType<typeof useReferenceDrag>;
  onInsert: (token: string) => void;
  onRemove: (id: string) => void;
}

export function ReferenceThumbnail({
  id, token, label, previewSrc, width, height, index, showDimensions, sortable, disabled, drag, onInsert, onRemove,
}: ReferenceThumbnailProps) {
  const insert = () => onInsert(token);
  const title = `${label} (${width}×${height})${sortable ? ' · 拖动排序，单击插入序号' : ' · 单击插入序号'}`;
  const highlighted = index !== undefined && drag.target === index;

  return (
    <div
      data-ref-index={index}
      className={`relative min-w-0 shrink-0 rounded-[2px] border bg-surface-0 ${
        highlighted ? 'border-accent' : 'border-line-subtle'
      }`}
    >
      <button
        type="button"
        aria-label={`插入${token} ${label}`}
        title={title}
        disabled={disabled}
        {...drag.handlers(index, insert)}
        onClick={(event) => {
          if (index === undefined || event.detail === 0) insert();
        }}
        className={`flex max-w-full select-none items-center gap-1.5 rounded-[2px] focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent ${
          sortable ? 'touch-none cursor-grab active:cursor-grabbing' : index === undefined ? '' : 'touch-none'
        } ${showDimensions ? 'p-1 pr-5' : ''}`}
      >
        <img src={previewSrc} alt="" draggable={false} className="h-9 w-9 shrink-0 rounded-[2px] object-cover" />
        <span className="absolute left-0 top-0 rounded-br-[2px] bg-[#161616]/90 px-0.5 text-[9px] font-medium text-accent">
          {token}
        </span>
        {showDimensions && (
          <span className="ty-num truncate text-[10px] text-ink-muted">{width}×{height}</span>
        )}
      </button>
      <button
        type="button"
        onClick={() => onRemove(id)}
        disabled={disabled}
        aria-label={`移除${label}`}
        className="absolute right-0 top-0 flex h-4 w-4 items-center justify-center bg-[#161616]/90 text-xs text-ink-primary hover:text-[#d95c5c] disabled:opacity-50"
      >
        ×
      </button>
    </div>
  );
}
