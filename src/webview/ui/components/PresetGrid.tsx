// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { memo } from 'react';
import type { PresetItem } from '@core/types';

type PresetGridProps = {
  presets: readonly PresetItem[];
  customPresetIds: ReadonlySet<string>;
  favoriteRanks: ReadonlyMap<string, number>;
  maxHeightPx?: number;
  onSelect: (item: PresetItem) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteCustom: (id: string) => void;
};

export const PresetGrid = memo(function PresetGrid({
  presets, customPresetIds, favoriteRanks, maxHeightPx, onSelect, onToggleFavorite, onDeleteCustom,
}: PresetGridProps) {
  return (
    <div
      style={maxHeightPx !== undefined ? { maxHeight: `${maxHeightPx}px`, minHeight: maxHeightPx > 144 ? `${maxHeightPx}px` : undefined } : undefined}
      className="ty-scroll-hidden grid max-h-36 min-w-0 content-start grid-cols-2 gap-1.5 overflow-x-hidden overflow-y-auto"
    >
      {presets.map((item) => {
        const isCustom = item.isCustom === true || customPresetIds.has(item.id);
        const isFavorite = favoriteRanks.has(item.id);
        return (
          <div
            key={item.id}
            className="flex min-w-0 items-center rounded-[2px] border border-line-subtle bg-surface-2 hover:border-line-strong"
          >
            <button
              type="button"
              onClick={() => onSelect(item)}
              aria-haspopup={item.definition ? 'dialog' : undefined}
              className="flex min-w-0 flex-1 items-center gap-1 px-2 py-1 text-left text-[10px] text-ink-primary"
              title={item.prompt}
            >
              <span className="truncate">{item.title}</span>
              {item.definition && (
                <span title="含可调参数控件" className="shrink-0 text-ink-muted">
                  <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor"
                    strokeLinecap="round" aria-hidden="true">
                    <path d="M1 2.5h9M1 5.5h9M1 8.5h9M3 1v3M7 4v3M4 7v3" />
                  </svg>
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void onToggleFavorite(item.id)}
              aria-pressed={isFavorite}
              aria-label={`收藏预设 ${item.title}`}
              title={isFavorite ? '取消收藏' : '收藏并置顶'}
              className={`shrink-0 px-1.5 text-[11px] ${
                isFavorite ? 'text-accent' : 'text-ink-muted hover:text-accent'
              }`}
            >
              {isFavorite ? '★' : '☆'}
            </button>
            {isCustom && (
              <button
                type="button"
                onClick={() => void onDeleteCustom(item.id)}
                aria-label={`删除预设 ${item.title}`}
                className="shrink-0 px-1.5 text-[11px] text-ink-muted hover:text-[#d95c5c]"
              >
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
});
