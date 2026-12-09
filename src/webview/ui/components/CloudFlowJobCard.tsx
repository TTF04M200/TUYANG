// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { RunningHubJobStage } from '@core/types';
import { useCloudFlowStore } from '@webview/store/useCloudFlowStore';
import { ElapsedTimer, formatElapsed, useThumbnailSrc } from './StreamHelpers';

const isFinished = (stage: RunningHubJobStage): boolean =>
  stage === 'succeeded' || stage === 'failed' || stage === 'cancelled';

function JobThumbnail({ imageBase64, mimeType, alt }: { imageBase64: string; mimeType: string; alt: string }) {
  const src = useThumbnailSrc(imageBase64, mimeType);
  return (
    <img className="h-14 w-14 shrink-0 rounded-[2px] border border-line-subtle bg-[#161616] object-cover"
      src={src} alt={alt} />
  );
}

function stageBadge(stage: RunningHubJobStage): string {
  if (stage === 'running' || stage === 'queued') return '轮询中';
  if (stage === 'uploading') return '上传中';
  if (stage === 'submitting') return '提交中';
  if (stage === 'downloading') return '回传中';
  return stage.toUpperCase();
}

export function CloudFlowJobCard() {
  const jobs = useCloudFlowStore((state) => state.jobs);
  const busyAction = useCloudFlowStore((state) => state.busyAction);
  const cancelJob = useCloudFlowStore((state) => state.cancelJob);
  const removeJob = useCloudFlowStore((state) => state.removeJob);
  const clearFinishedJobs = useCloudFlowStore((state) => state.clearFinishedJobs);
  const toggleColorFix = useCloudFlowStore((state) => state.toggleJobColorFix);
  const toggleHighFreq = useCloudFlowStore((state) => state.toggleJobHighFreq);
  const commitJob = useCloudFlowStore((state) => state.commitJob);

  return (
    <section className="ty-panel-card min-w-0 space-y-2 overflow-x-hidden p-2.5" aria-labelledby="cloud-jobs-title">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 id="cloud-jobs-title" className="truncate text-xs font-semibold text-ink-primary">云端任务队列</h2>
        </div>
        <div className="flex items-center gap-1.5">
          {jobs.some((job) => isFinished(job.stage)) && (
            <button type="button" onClick={clearFinishedJobs}
              className="rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary">
              清空已完成
            </button>
          )}
        </div>
      </div>

      {jobs.length === 0 && (
        <p className="py-3 text-center text-[11px] text-ink-muted">暂无云端任务</p>
      )}

      <div className="space-y-2">
        {jobs.map((job, index) => {
          const number = `#${String(jobs.length - index).padStart(2, '0')}`;
          return (
            <article key={job.id} className="min-w-0 space-y-2 rounded-[2px] border border-line-subtle bg-surface-0 p-2">
              {!isFinished(job.stage) && (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="ty-led ty-led-warn" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="ty-num break-words text-[10px] text-accent">
                      {stageBadge(job.stage)} {number} · <ElapsedTimer startAt={job.startedAt} />
                    </div>
                    <div className="truncate text-[10px] text-ink-secondary" title={job.statusText}>
                      {job.templateName} · {job.statusText}
                    </div>
                  </div>
                  <button type="button" onClick={() => cancelJob(job.id)}
                    className="rounded-[2px] border border-[#d95c5c] px-2 py-1 text-[10px] text-[#d95c5c] hover:bg-[#d95c5c]/15">
                    取消
                  </button>
                </div>
              )}

              {(job.stage === 'failed' || job.stage === 'cancelled') && (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="ty-led ty-led-err" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-ink-primary">
                      {number} · {job.stage === 'failed' ? '失败' : '已取消'}
                    </div>
                    <p className="break-words text-[10px] text-ink-secondary">{job.error ?? job.statusText}</p>
                  </div>
                  <button type="button" onClick={() => removeJob(job.id)}
                    className="rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-ink-secondary hover:border-line-strong">
                    移除
                  </button>
                </div>
              )}

              {job.stage === 'succeeded' && job.result && (
                <>
                  <div className="flex min-w-0 items-start gap-2">
                    <JobThumbnail imageBase64={job.result.imageBase64} mimeType={job.result.mimeType}
                      alt={`${job.templateName} 结果`} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                        <span className="ty-num text-[10px] text-[#4ea86d]">完成 · {number} · {formatElapsed((job.finishedAt ?? job.startedAt) - job.startedAt)}</span>
                        <span className="ty-num text-[10px] text-ink-muted">
                          {job.capture.capturedWidth}×{job.capture.capturedHeight}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-ink-secondary">
                        <label className="flex cursor-pointer items-center gap-1">
                          <input type="checkbox" checked={job.enableColorFix}
                            onChange={(event) => toggleColorFix(job.id, event.currentTarget.checked)} />
                          ColorFix
                        </label>
                        <label className="flex cursor-pointer items-center gap-1">
                          <input type="checkbox" checked={job.preserveHighFreqTexture}
                            onChange={(event) => toggleHighFreq(job.id, event.currentTarget.checked)} />
                          高频保留
                        </label>
                      </div>
                    </div>
                  </div>
                  <button type="button" disabled={busyAction === 'commit'} onClick={() => void commitJob(job.id)}
                    className="w-full rounded-[2px] bg-[#e8e8e8] px-2 py-1.5 text-[11px] font-semibold text-[#1e1e1e] hover:bg-white disabled:opacity-40">
                    {job.committedLayerId !== undefined ? '已回贴 · 再贴' : '无损回贴'}
                  </button>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
