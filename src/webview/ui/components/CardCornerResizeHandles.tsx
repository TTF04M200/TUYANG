// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useRef, type PointerEvent } from 'react';

interface CardCornerResizeHandlesProps {
  corner?: 'bottom-right' | 'top-left';
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  onReset?: () => void;
}

export function CardCornerResizeHandles({
  corner = 'bottom-right',
  value,
  min = 0,
  max = 480,
  onChange,
  onReset,
}: CardCornerResizeHandlesProps) {
  const drag = useRef<{ pointerId: number; startY: number; startValue: number } | null>(null);
  const upward = corner === 'top-left';

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startValue: value };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const delta = upward ? state.startY - event.clientY : event.clientY - state.startY;
    const next = Math.max(min, Math.min(max, Math.round(state.startValue + delta)));
    onChange(next);
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  const posClass = upward
    ? 'left-0.5 top-0.5 items-start justify-start'
    : 'right-0.5 bottom-0.5 items-end justify-end';

  return (
    <button
      type="button"
      aria-label={upward ? '左上角向上拉高输入框' : '右下角向下拉长提示词卡片'}
      title={upward ? '向上拖动拉高输入框（双击恢复默认）' : '向下拖动拉长卡片（双击恢复默认）'}
      className={`absolute z-10 flex h-4 w-4 touch-none cursor-ns-resize p-0.5 text-ink-muted opacity-65 hover:text-accent hover:opacity-100 ${posClass}`}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onReset}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
        {upward ? <path d="M1 7 7 1M1 3.5 3.5 1" /> : <path d="M9 3 3 9M9 6.5 6.5 9" />}
      </svg>
    </button>
  );
}
