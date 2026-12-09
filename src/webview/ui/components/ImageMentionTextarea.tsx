// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, TextareaHTMLAttributes } from 'react';
import { applyMentionSelection, findActiveMention, ImageMentionMenu } from './ImageMentionMenu';
import type { MentionImageOption } from './ImageMentionMenu';

interface ImageMentionTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  value: string;
  options: ReadonlyArray<MentionImageOption>;
  reserveMenuSpace?: boolean;
  onChange: (text: string) => void;
}

export function ImageMentionTextarea({
  value, options, reserveMenuSpace, onChange, onKeyDown, ...props
}: ImageMentionTextareaProps) {
  const menuId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [selection, setSelection] = useState<{ text: string; caret: number } | null>(null);
  const [dismissed, setDismissed] = useState<typeof selection>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const range = selection && selection !== dismissed && selection.text === value
    ? findActiveMention(value, selection.caret)
    : null;
  const query = range?.query.toLowerCase() ?? '';
  const matches = options.filter(({ token, label }) =>
    token.includes(query) || label.toLowerCase().includes(query),
  );
  const active = matches.length ? Math.min(activeIndex, matches.length - 1) : 0;

  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    textarea.current?.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [value]);

  function readSelection(target: HTMLTextAreaElement) {
    const next = target.selectionStart === target.selectionEnd
      ? { text: target.value, caret: target.selectionStart }
      : null;
    if (selection?.text === next?.text && selection?.caret === next?.caret) return;
    setSelection(next);
    setActiveIndex(0);
  }

  function select(item: MentionImageOption) {
    if (!range) return;
    const { nextText, nextCaret } = applyMentionSelection(value, range, item.token);
    pendingCaret.current = nextCaret;
    setSelection(null);
    onChange(nextText);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || (event.key === 'Enter' && event.shiftKey)) return;
    if (range) {
      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          setDismissed(selection);
          return;
        case 'ArrowUp':
        case 'ArrowDown':
          if (!matches.length) break;
          event.preventDefault();
          setActiveIndex((active + (event.key === 'ArrowUp' ? -1 : 1) + matches.length) % matches.length);
          return;
        case 'Enter':
        case 'Tab':
          if (event.key === 'Tab' && (event.shiftKey || !matches.length)) break;
          event.preventDefault();
          if (matches[active]) select(matches[active]);
          return;
      }
    }
    onKeyDown?.(event);
  }

  return (
    <div style={range && reserveMenuSpace ? { paddingTop: `min(9.25rem, ${options.length * 2 + 0.625}rem)` } : undefined}>
      <div className="relative min-w-0">
        {range && <ImageMentionMenu id={menuId} options={matches} activeIndex={active} onSelect={select} />}
        <textarea
          {...props}
          ref={textarea}
          value={value}
          aria-autocomplete="list"
          aria-controls={range ? menuId : undefined}
          aria-activedescendant={range && matches.length ? `${menuId}-${active}` : undefined}
          onChange={(event) => {
            onChange(event.currentTarget.value);
            readSelection(event.currentTarget);
          }}
          onSelect={(event) => readSelection(event.currentTarget)}
          onKeyDown={handleKeyDown}
          onBlur={() => setSelection(null)}
        />
      </div>
    </div>
  );
}
