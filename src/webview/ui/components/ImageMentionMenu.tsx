// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef } from 'react';

export interface MentionImageOption {
  id: string;
  token: string;
  label: string;
  previewSrc?: string;
}

export function findActiveMention(text: string, caret: number): {
  start: number; end: number; query: string;
} | null {
  if (!Number.isInteger(caret) || caret < 0 || caret > text.length) return null;
  const match = /@([^@\s]{0,24})$/u.exec(text.slice(0, caret));
  return match && match.index + match[0].length === caret
    ? { start: match.index, end: caret, query: match[1] ?? '' }
    : null;
}

export function applyMentionSelection(
  text: string, range: { start: number; end: number }, token: string,
): { nextText: string; nextCaret: number } {
  return {
    nextText: text.slice(0, range.start) + token + text.slice(range.end),
    nextCaret: range.start + token.length,
  };
}

interface ImageMentionMenuProps {
  id: string;
  options: ReadonlyArray<MentionImageOption>;
  activeIndex: number;
  onSelect: (item: MentionImageOption) => void;
}

export function ImageMentionMenu({ id, options, activeIndex, onSelect }: ImageMentionMenuProps) {
  const active = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const option = active.current;
    const list = option?.parentElement;
    if (!option || !list) return;
    const optionBounds = option.getBoundingClientRect();
    const listBounds = list.getBoundingClientRect();
    if (optionBounds.top < listBounds.top) list.scrollTop += optionBounds.top - listBounds.top;
    if (optionBounds.bottom > listBounds.bottom) list.scrollTop += optionBounds.bottom - listBounds.bottom;
  }, [activeIndex, options[activeIndex]?.id]);

  return (
    <div
      id={id}
      role="listbox"
      aria-label="引用图片"
      className="absolute bottom-full left-0 right-0 z-20 mb-1 max-h-36 overflow-x-hidden overflow-y-auto rounded-[2px] border border-line-strong bg-surface-1 p-0.5 shadow-md"
    >
      {options.length === 0 && <div className="px-2 py-1 text-[11px] text-ink-muted">没有匹配的图片</div>}
      {options.map((item, index) => (
        <div
          key={item.id}
          id={`${id}-${index}`}
          ref={index === activeIndex ? active : undefined}
          role="option"
          aria-selected={index === activeIndex}
          onMouseDown={(event) => {
            event.preventDefault();
            onSelect(item);
          }}
          className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-[2px] px-1.5 py-1 text-[11px] hover:bg-surface-3 ${
            index === activeIndex ? 'bg-surface-3' : ''
          }`}
        >
          {item.previewSrc ? (
            <img src={item.previewSrc} alt="" className="h-6 w-6 shrink-0 rounded-[2px] object-cover" />
          ) : (
            <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center bg-surface-0 text-[9px] text-ink-muted">
              {item.token}
            </span>
          )}
          <span className="shrink-0 font-medium text-accent">{item.token}</span>
          <span className="truncate text-ink-primary" title={item.label}>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
