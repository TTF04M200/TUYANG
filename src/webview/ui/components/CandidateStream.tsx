// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { memo, useState } from 'react';
import { useCloudFlowStore } from '@webview/store/useCloudFlowStore';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { ElapsedTimer, formatElapsed, useThumbnailSrc } from './StreamHelpers';
import {
  buildCandidateLayers,
  CandidateLayerStrip,
  CHECKERBOARD_STYLE,
  toLayerImageSrc,
} from './CandidateLayerStrip';

export type CandidateStreamProps = Readonly<Record<string, never>>;

const CandidateThumbnail = memo(function CandidateThumbnail({
  previewBase64, previewMime, alt, transparent = false,
}: { previewBase64: string; previewMime: string; alt: string; transparent?: boolean }) {
  const thumbSrc = useThumbnailSrc(transparent ? undefined : previewBase64, previewMime);
  const src = transparent ? toLayerImageSrc(previewBase64, previewMime) : thumbSrc;
  return (
    <img
      className={`h-16 w-16 shrink-0 rounded-[2px] border border-line-subtle bg-[#161616] ${transparent ? 'object-contain' : 'object-cover'}`}
      style={transparent ? CHECKERBOARD_STYLE : undefined}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  );
});

export function CandidateStream(_props: CandidateStreamProps) {
  const tasks = useWorkbenchStore((state) => state.tasks);
  const busyAction = useWorkbenchStore((state) => state.busyAction);
  const cancelTask = useWorkbenchStore((state) => state.cancelTask);
  const canRetryTask = useWorkbenchStore((state) => state.canRetryTask);
  const retryTask = useWorkbenchStore((state) => state.retryTask);
  const removeTask = useWorkbenchStore((state) => state.removeTask);
  const clearCompletedTasks = useWorkbenchStore((state) => state.clearCompletedTasks);
  const toggleTaskColorFix = useWorkbenchStore((state) => state.toggleTaskColorFix);
  const toggleTaskHighFreq = useWorkbenchStore((state) => state.toggleTaskHighFreq);
  const commitTask = useWorkbenchStore((state) => state.commitTask);
  const startContinuationFromTask = useWorkbenchStore((state) => state.startContinuationFromTask);
  const setCompareTaskId = useWorkbenchStore((state) => state.setCompareTaskId);
  const setPrompt = useWorkbenchStore((state) => state.setPrompt);
  const addLog = useWorkbenchStore((state) => state.addLog);
  const maskFeatherPx = useConfigStore((state) => state.config.maskFeatherPx);
  const setMaskFeatherPx = useConfigStore((state) => state.setMaskFeatherPx);

  const [expanded, setExpanded] = useState(false);
  const [selectedLayers, setSelectedLayers] = useState<Record<string, number>>({});
  const visibleTasks = expanded ? tasks : tasks.slice(0, 5);
  const hasFinished = tasks.some(
    (task) => task.status === 'succeeded' || task.status === 'failed' || task.status === 'cancelled',
  );

  const btnClass =
    'rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary';

  function restorePrompt(prompt: string) {
    setPrompt(prompt);
    addLog('info', '已将候选提示词贴回输入框。');
  }

  return (
    <section
      className="ty-panel-card min-w-0 space-y-2 overflow-x-hidden p-2.5"
      aria-labelledby="stream-card-title"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
        <h2 id="stream-card-title" className="truncate text-xs font-semibold text-ink-primary">
          候选结果
        </h2>
        <div className="ml-auto flex items-center gap-1.5">
          {hasFinished && (
            <button type="button" className={btnClass} onClick={clearCompletedTasks}>
              清空已完成
            </button>
          )}
          <button
            type="button"
            className="flex shrink-0 items-center justify-center rounded-[2px] border border-line-subtle p-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary"
            aria-expanded={expanded}
            aria-label={expanded ? '收起候选列表' : '展开全部候选'}
            title={expanded ? '收起到最近 5 条' : `展开全部候选 (${tasks.length})`}
            onClick={() => setExpanded((current) => !current)}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className={expanded ? 'rotate-180' : undefined}>
              <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {tasks.length === 0 && (
        <p className="py-3 text-center text-[11px] text-ink-muted">暂无候选结果</p>
      )}

      <div className="space-y-2">
        {visibleTasks.map((task, index) => {
          const number = `#${String(index + 1).padStart(2, '0')}`;
          const startAt = task.startedAt ?? task.createdAt;
          const extraCount = task.result?.extraImages?.length ?? 0;
          const isSplit = extraCount > 0;
          const totalLayers = extraCount + 1;
          const layers = task.result && isSplit ? buildCandidateLayers(task.result, '层1 背景') : [];
          const selectedLayerIndex = isSplit ? Math.min(selectedLayers[task.id] ?? 0, totalLayers - 1) : 0;
          const activeLayer = isSplit ? layers[selectedLayerIndex] : undefined;
          const previewFix =
            !isSplit && task.enableColorFix && task.colorFixPreview?.applied ? task.colorFixPreview : null;
          const previewBase64 = activeLayer
            ? activeLayer.imageBase64
            : (previewFix ? previewFix.correctedBase64 : task.result?.imageBase64);
          const previewMime = activeLayer
            ? activeLayer.mimeType
            : (previewFix ? 'image/png' : (task.result?.mimeType ?? 'image/png'));
          const isTransparent = Boolean(isSplit || task.preserveAlpha);
          const continueLabel = activeLayer ? `候选 ${number} · ${activeLayer.label}` : `候选 ${number}`;

          return (
            <article
              key={task.id}
              className="min-w-0 space-y-2 rounded-[2px] border border-line-subtle bg-surface-0 p-2"
            >
              {(task.status === 'queued' || task.status === 'running') && (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="ty-led ty-led-warn" aria-hidden="true" />
                  <span className="text-[11px] font-medium text-ink-primary">
                    候选 {number} {task.status === 'running' ? '生成中' : '排队中'}
                  </span>
                  <span className="ty-num truncate text-[10px] text-ink-muted">
                    {task.modelTag}
                  </span>
                  <span className="ty-num text-[11px] text-accent"><ElapsedTimer startAt={startAt} /></span>
                  <button
                    type="button"
                    onClick={() => cancelTask(task.id)}
                    className="ml-auto rounded-[2px] border border-[#d95c5c] px-2 py-0.5 text-[10px] text-[#d95c5c] hover:bg-[#d95c5c]/15"
                  >
                    取消
                  </button>
                </div>
              )}

              {(task.status === 'failed' || task.status === 'cancelled') && (
                <>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="ty-led ty-led-err" aria-hidden="true" />
                    <span className="shrink-0 text-[11px] font-medium text-ink-primary">
                      候选 {number} {task.status === 'failed' ? '失败' : '已取消'}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[10px] text-[#d95c5c]" title={task.error}>
                      {task.error ?? '任务未完成'}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    {canRetryTask(task.id) && (
                      <button type="button" className={btnClass} onClick={() => retryTask(task.id)}>
                        重试
                      </button>
                    )}
                    <button type="button" className={btnClass} onClick={() => removeTask(task.id)}>
                      移除
                    </button>
                    <button type="button" className={btnClass} onClick={() => restorePrompt(task.prompt)}>
                      贴回提示词
                    </button>
                  </div>
                </>
              )}

              {task.status === 'succeeded' && task.result && previewBase64 && (
                <>
                  <div className="flex min-w-0 items-start gap-2">
                    <CandidateThumbnail
                      previewBase64={previewBase64}
                      previewMime={previewMime}
                      alt={activeLayer ? `候选 ${number} ${activeLayer.label}` : `候选 ${number} 生成结果`}
                      transparent={isTransparent}
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex min-w-0 items-center gap-1">
                          <span className="ty-led ty-led-ok" aria-hidden="true" />
                          <span className="truncate text-[11px] font-medium text-ink-primary">
                            候选 {number} · 完成
                          </span>
                          {isSplit && (
                            <span className="shrink-0 rounded-[2px] border border-line-strong bg-surface-2 px-1 py-0.5 text-[9px] text-ink-secondary">
                              拆层 · 共 {totalLayers} 层
                            </span>
                          )}
                          <span className="ty-num shrink-0 text-[10px] text-ink-muted">{formatElapsed(task.result.durationMs)}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            className={btnClass}
                            onClick={() => setCompareTaskId(task.id, selectedLayerIndex)}
                          >
                            前后对比
                          </button>
                          <button
                            type="button"
                            aria-label={`删除候选 ${number}`}
                            title="删除记录"
                            onClick={() => removeTask(task.id)}
                            className="rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-[#d95c5c] hover:border-[#d95c5c]"
                          >
                            ×
                          </button>
                        </div>
                      </div>

                      <label className="flex min-w-0 cursor-pointer items-center justify-between gap-1.5 text-[10px]">
                        {task.colorFixPreview?.applied ? (
                          <span className="ty-num min-w-0 truncate text-[#4ea86d]">
                            ColorFix ΔE {task.colorFixPreview.deltaBefore.toFixed(1)}→
                            {task.colorFixPreview.deltaAfter.toFixed(1)}
                          </span>
                        ) : (
                          <span className="min-w-0 truncate text-ink-muted">
                            {!task.capture.selectionBounds ? '整图模式（无外扩环）' : '自动校色 ColorFix'}
                          </span>
                        )}
                        <input
                          type="checkbox"
                          checked={task.enableColorFix} disabled={task.preserveAlpha || Boolean(task.result?.extraImages?.length)}
                          onChange={(event) => toggleTaskColorFix(task.id, event.currentTarget.checked)}
                        />
                      </label>
                    </div>
                  </div>

                  {isSplit && (
                    <CandidateLayerStrip
                      layers={layers}
                      selectedIndex={selectedLayerIndex}
                      onSelect={(layerIdx) => setSelectedLayers((prev) => ({ ...prev, [task.id]: layerIdx }))}
                      onInspect={(layerIdx) => {
                        setSelectedLayers((prev) => ({ ...prev, [task.id]: layerIdx }));
                        setCompareTaskId(task.id, layerIdx);
                      }}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-ink-secondary">
                      <input
                        type="checkbox"
                        checked={task.preserveHighFreqTexture} disabled={task.preserveAlpha || Boolean(task.result?.extraImages?.length)}
                        onChange={(event) => toggleTaskHighFreq(task.id, event.currentTarget.checked)}
                      />
                      <span>保留高频纹理</span>
                    </label>

                    <label className="flex items-center gap-1 text-[10px] text-ink-muted">
                      <span>羽化</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        className="ty-num w-9 bg-transparent text-right text-ink-primary focus:outline-none"
                        value={maskFeatherPx}
                        onChange={(event) => {
                          const value = event.currentTarget.valueAsNumber;
                          if (Number.isFinite(value)) void setMaskFeatherPx(value);
                        }}
                      />
                      <span>px</span>
                    </label>

                    <div className="flex min-w-0 flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction === 'commit'}
                        onClick={() => void commitTask(task.id)}
                        className="rounded-[2px] border border-line-strong border-t-accent bg-surface-3 px-2.5 py-1 text-[11px] font-medium text-ink-primary hover:bg-surface-2 disabled:opacity-40"
                      >
                        {isSplit ? `回贴全部 ${totalLayers} 层` : (task.committedLayerId ? '已回贴 · 再贴' : '无损回贴')}
                      </button>
                      {isSplit && (
                        <button
                          type="button"
                          disabled={busyAction === 'commit'}
                          onClick={() => void commitTask(task.id, selectedLayerIndex)}
                          className={`${btnClass} px-2 py-1 disabled:opacity-40`}
                        >
                          仅贴此层
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${btnClass} px-2 py-1`}
                        onClick={() => startContinuationFromTask(task.id, continueLabel, isSplit ? selectedLayerIndex : undefined)}
                      >
                        继续修
                      </button>
                      <button type="button" className={`${btnClass} px-2 py-1`} onClick={() => useCloudFlowStore.getState().relayFromWorkbenchCandidate(task, number)}>
                        送入云端超分
                      </button>
                      <button type="button" className={`${btnClass} px-2 py-1`} onClick={() => restorePrompt(task.prompt)}>
                        贴回提示词
                      </button>
                    </div>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
