// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { CSSProperties } from 'react';

export interface CandidateLayerItem {
  imageBase64: string;
  mimeType: string;
  label: string;
}

export interface CandidateLayerStripProps {
  layers: ReadonlyArray<CandidateLayerItem>;
  selectedIndex: number;
  onSelect(index: number): void;
  onInspect?(index: number): void;
}

export const CHECKERBOARD_STYLE: CSSProperties = {
  backgroundImage: 'repeating-conic-gradient(#2a2a2a 0% 25%, #1d1d1d 0% 50%)',
  backgroundSize: '8px 8px',
};

export function toLayerImageSrc(base64: string, mimeType: string): string {
  return base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`;
}

export function buildCandidateLayers(
  result: {
    imageBase64: string;
    mimeType: string;
    extraImages?: ReadonlyArray<{ imageBase64: string; mimeType: string }>;
  },
  backgroundLabel = '层1 背景',
): CandidateLayerItem[] {
  return [
    { imageBase64: result.imageBase64, mimeType: result.mimeType, label: backgroundLabel },
    ...(result.extraImages ?? []).map((image, index) => ({
      imageBase64: image.imageBase64,
      mimeType: image.mimeType,
      label: `层${index + 2}`,
    })),
  ];
}

export function CandidateLayerStrip({
  layers,
  selectedIndex,
  onSelect,
  onInspect,
}: CandidateLayerStripProps) {
  if (layers.length <= 1) return null;

  return (
    <div
      className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto pb-1"
      role="group"
      aria-label="拆层结果预览"
    >
      {layers.map((layer, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={`${layer.label}-${index}`}
            type="button"
            aria-pressed={selected}
            title={onInspect ? `${layer.label}（点击切换，双击对比）` : layer.label}
            onClick={() => onSelect(index)}
            onDoubleClick={onInspect ? () => onInspect(index) : undefined}
            className={`flex w-14 shrink-0 flex-col gap-1 rounded-[2px] border p-1 text-left transition-colors ${
              selected
                ? 'border-accent bg-surface-2 text-ink-primary'
                : 'border-line-subtle bg-surface-1 text-ink-muted hover:border-line-strong hover:text-ink-secondary'
            }`}
          >
            <div
              className="h-10 w-full overflow-hidden rounded-[2px] border border-line-subtle"
              style={CHECKERBOARD_STYLE}
            >
              <img
                className="h-full w-full object-contain"
                src={toLayerImageSrc(layer.imageBase64, layer.mimeType)}
                alt={layer.label}
                loading="lazy"
                decoding="async"
              />
            </div>
            <span className={`block w-full truncate text-center text-[9px] leading-tight ${selected ? 'font-medium text-ink-primary' : ''}`}>
              {layer.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
