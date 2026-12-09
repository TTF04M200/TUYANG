// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { useThumbnailSrc } from './StreamHelpers';
import { buildCandidateLayers, CHECKERBOARD_STYLE } from './CandidateLayerStrip';

export type CompareModalProps = Readonly<Record<string, never>>;

export function compareImageSource(base64: string, mimeType: string): string {
  return base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`;
}

export function CompareModal(_props: CompareModalProps) {
  const task = useWorkbenchStore((state) =>
    state.compareTaskId ? state.tasks.find((item) => item.id === state.compareTaskId) : undefined,
  );
  const compareLayerIndex = useWorkbenchStore((state) => state.compareLayerIndex);
  const setCompareTaskId = useWorkbenchStore((state) => state.setCompareTaskId);
  const toggleTaskColorFix = useWorkbenchStore((state) => state.toggleTaskColorFix);
  const toggleTaskHighFreq = useWorkbenchStore((state) => state.toggleTaskHighFreq);
  const commitTask = useWorkbenchStore((state) => state.commitTask);
  const startContinuationFromTask = useWorkbenchStore((state) => state.startContinuationFromTask);
  const busyAction = useWorkbenchStore((state) => state.busyAction);
  const [layerIndex, setLayerIndex] = useState(compareLayerIndex);

  useEffect(() => {
    setLayerIndex(compareLayerIndex);
  }, [task?.id, compareLayerIndex]);

  if (!task?.result) return null;
  const isSplit = (task.result.extraImages?.length ?? 0) > 0;
  const layers = isSplit ? buildCandidateLayers(task.result, '层1 (背景)') : [];
  const safeLayerIndex = isSplit ? Math.min(Math.max(0, layerIndex), layers.length - 1) : 0;
  const preview = !isSplit && task.enableColorFix && task.colorFixPreview?.applied ? task.colorFixPreview : null;
  const afterImage = isSplit
    ? layers[safeLayerIndex]!
    : (preview
      ? { imageBase64: preview.correctedBase64, mimeType: 'image/png' }
      : task.result);
  const transparent = Boolean(task.preserveAlpha || isSplit);
  const continueLabel = isSplit
    ? `${task.modelTag} · ${layers[safeLayerIndex]?.label ?? `层${safeLayerIndex + 1}`}`
    : task.modelTag;

  return (
    <ImageCompareDialog
      key={task.id}
      label={task.modelTag}
      capture={task.capture}
      matchColorFixPreview={preview !== null}
      transparent={transparent}
      after={afterImage}
      onClose={() => setCompareTaskId(null)}
      headerExtra={isSplit ? (
        <div className="flex min-w-0 gap-1 overflow-x-auto border-b border-line-subtle py-1.5" role="tablist" aria-label="拆层切换">
          {layers.map((layer, index) => (
            <button
              key={`${layer.label}-${index}`}
              type="button"
              role="tab"
              aria-selected={index === safeLayerIndex}
              onClick={() => setLayerIndex(index)}
              className={`shrink-0 rounded-[2px] border px-2 py-0.5 text-[10px] transition-colors ${
                index === safeLayerIndex
                  ? 'border-accent bg-surface-2 font-medium text-ink-primary'
                  : 'border-line-subtle bg-surface-1 text-ink-muted hover:border-line-strong hover:text-ink-secondary'
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>
      ) : undefined}
      controls={
        <>
          <label className="flex cursor-pointer items-center gap-1 text-[11px] text-ink-secondary">
            <input type="checkbox" checked={task.enableColorFix} disabled={transparent}
              onChange={(event) => toggleTaskColorFix(task.id, event.currentTarget.checked)} />
            ColorFix
          </label>
          <label className="flex cursor-pointer items-center gap-1 text-[11px] text-ink-secondary">
            <input type="checkbox" checked={task.preserveHighFreqTexture} disabled={transparent}
              onChange={(event) => toggleTaskHighFreq(task.id, event.currentTarget.checked)} />
            高频纹理
          </label>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                startContinuationFromTask(task.id, continueLabel, isSplit ? safeLayerIndex : undefined);
                setCompareTaskId(null);
              }}
              className="rounded-[2px] border border-line-strong bg-surface-2 px-2.5 py-1 text-[11px] text-ink-primary hover:bg-surface-3"
            >
              继续修
            </button>
            {isSplit && (
              <button
                type="button"
                disabled={busyAction === 'commit'}
                onClick={() => void commitTask(task.id, safeLayerIndex)}
                className="rounded-[2px] border border-line-strong bg-surface-2 px-2.5 py-1 text-[11px] text-ink-primary hover:bg-surface-3 disabled:opacity-40"
              >
                仅贴此层
              </button>
            )}
            <button type="button" disabled={busyAction === 'commit'} onClick={() => void commitTask(task.id)}
              className="rounded-[2px] bg-[#e8e8e8] px-2.5 py-1 text-[11px] font-semibold text-[#1e1e1e] hover:bg-white disabled:opacity-40">
              {isSplit ? `回贴全部 ${layers.length} 层` : '无损回贴'}
            </button>
          </div>
        </>
      }
    />
  );
}

type CompareImage = { imageBase64: string; mimeType: string };
interface DialogProps {
  label: string;
  capture: CompareImage & { capturedWidth?: number; capturedHeight?: number };
  after: CompareImage;
  matchColorFixPreview?: boolean;
  transparent?: boolean;
  headerExtra?: ReactNode;
  onClose(): void;
  controls?: ReactNode;
}

export function ImageCompareDialog({
  label, capture, after, matchColorFixPreview, transparent, headerExtra, controls, onClose,
}: DialogProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const [split, setSplit] = useState(50);
  const { capturedWidth, capturedHeight, imageBase64, mimeType } = capture;
  const [naturalSize, setNaturalSize] = useState<{ capture: CompareImage; ratio: number }>();
  const shouldMatch640 = matchColorFixPreview && (
    Math.max(capturedWidth ?? 0, capturedHeight ?? 0) > 640 ||
    (!capturedWidth && imageBase64.length > 160_000)
  );
  const thumbnail = useThumbnailSrc(shouldMatch640 ? imageBase64 : undefined, mimeType, 640);
  const aspectRatio = capturedWidth && capturedHeight
    ? capturedWidth / capturedHeight
    : (naturalSize?.capture === capture ? naturalSize.ratio : 1);

  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`前后对比 · ${label}`}
      className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-surface-0 p-2.5"
    >
      <header className="flex min-w-0 items-center gap-2 border-b border-line-subtle pb-2">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-primary">
          前后对比 · [{label}]
        </h2>
        <button
          type="button"
          ref={closeButton}
          aria-label="关闭对比"
          onClick={onClose}
          className="rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-xs text-ink-secondary hover:border-line-strong hover:text-ink-primary"
        >
          ×
        </button>
      </header>
      {headerExtra}

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 py-2.5">
        <div
          className="relative mx-auto max-h-[60vh] max-w-full shrink-0 select-none overflow-hidden rounded-[2px] border border-line-subtle bg-[#161616]"
          style={{ aspectRatio, width: `min(100%, ${60 * aspectRatio}vh)`, ...(transparent ? CHECKERBOARD_STYLE : {}) }}
        >
          <img
            className="absolute inset-0 h-full w-full object-contain"
            src={compareImageSource(after.imageBase64, after.mimeType)}
            alt="处理后结果"
            draggable={false}
          />
          <img
            className="absolute inset-0 h-full w-full object-contain"
            src={thumbnail ?? compareImageSource(imageBase64, mimeType)}
            alt="处理前原图"
            draggable={false}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
              if ((!capturedWidth || !capturedHeight) && naturalWidth && naturalHeight) {
                setNaturalSize({ capture, ratio: naturalWidth / naturalHeight });
              }
            }}
            style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-[#e8e8e8]/80"
            style={{ left: `${split}%` }}
          />
          <span className="pointer-events-none absolute left-1.5 top-1.5 bg-[#161616]/80 px-1.5 py-0.5 text-[10px] text-ink-primary">
            原图
          </span>
          <span className="pointer-events-none absolute right-1.5 top-1.5 bg-[#161616]/80 px-1.5 py-0.5 text-[10px] text-ink-primary">
            结果
          </span>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
          <span className="shrink-0">分割位置</span>
          <input
            className="min-w-0 flex-1"
            type="range"
            min={0}
            max={100}
            value={split}
            onChange={(event) => setSplit(Number(event.currentTarget.value))}
          />
          <span className="ty-num w-9 text-right text-ink-primary">{split}%</span>
        </label>
      </div>

      {controls && <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-2">{controls}</div>}
    </div>
  );
}
