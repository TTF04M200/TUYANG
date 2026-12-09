// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { GenerationTask } from '@core/types';
import { runHostOp } from '@webview/core/host-op-queue';
import type { ImageTaskQueue } from '@webview/core/task-queue';
import { hostRpc } from '@webview/core/rpc-client';
import { useConfigStore } from './useConfigStore';
import { formatCommitLayerName } from './workbenchHelpers';
import type { LogLevel } from './useWorkbenchStore';

export function createWorkbenchCommits(
  queue: ImageTaskQueue,
  log: (level: LogLevel, message: string) => void,
) {
  const seen = new Set<string>();
  const restoredIds = new Set<string>();
  const splitGroupNames = new WeakMap<NonNullable<GenerationTask['result']>, string>();

  function commit(
    id: string,
    automatic = false,
    expectedAttempt?: number,
    singleLayerIndex?: number,
  ): Promise<void> {
    return runHostOp(async () => {
      const { config } = useConfigStore.getState();
      const task = queue.getTasks().find((item) => item.id === id);
      if (automatic && (config.autoCommitOnGenerate === false || task?.committedLayerId !== undefined)) return;
      if (task?.status !== 'succeeded' || !task.result?.imageBase64) {
        if (!automatic) log('warn', '该任务暂无可回贴的生成结果。');
        return;
      }
      const attempt = task.attempt ?? 1;
      if (expectedAttempt !== undefined && attempt !== expectedAttempt) return;
      const extraImages = task.result.extraImages ?? [];
      const isSingleLayer = singleLayerIndex !== undefined;
      if (isSingleLayer && (!Number.isInteger(singleLayerIndex) || singleLayerIndex < 0 || singleLayerIndex > extraImages.length)) {
        log('warn', '指定的图层不存在，无法回贴。');
        return;
      }
      const split = !isSingleLayer && extraImages.length > 0;
      const preserveAlpha = isSingleLayer || split || task.preserveAlpha === true;
      let groupName = !isSingleLayer && config.groupBatchCommits !== false ? task.batchGroupName : undefined;
      if (split) {
        groupName = task.batchGroupName ?? splitGroupNames.get(task.result) ??
          formatCommitLayerName(task.modelTag, '拆层');
        splitGroupNames.set(task.result, groupName);
      }
      const singleLayerBase64 = isSingleLayer
        ? (singleLayerIndex === 0 ? task.result.imageBase64 : extraImages[singleLayerIndex - 1]!.imageBase64)
        : task.result.imageBase64;
      const singleLayerLabel = isSingleLayer
        ? (singleLayerIndex === 0 ? '层1 (背景)' : `层${singleLayerIndex + 1}`)
        : '';
      const layerName = isSingleLayer
        ? formatCommitLayerName(task.modelTag, singleLayerLabel)
        : (split ? '层1 (背景)' : formatCommitLayerName(task.modelTag, task.prompt));
      const committed = await hostRpc.commitResultLayer({
        capture: task.capture,
        resultBase64: singleLayerBase64,
        layerName,
        ...(split ? { extraLayers: extraImages.map((image, index) => ({
          resultBase64: image.imageBase64, layerName: '层' + (index + 2),
        })) } : {}),
        ...(preserveAlpha ? { preserveAlpha } : {}),
        enableColorFix: !preserveAlpha && task.enableColorFix,
        includeColorFixPreview: !preserveAlpha && task.enableColorFix && Boolean(task.capture.selectionBounds) && !task.colorFixPreview,
        preserveHighFreqTexture: !preserveAlpha && task.preserveHighFreqTexture,
        maskFeatherPx: config.maskFeatherPx,
        ...(groupName ? { groupName } : {}),
      });
      const current = queue.getTasks().find((item) => item.id === id);
      if (current?.status === 'succeeded' && (current.attempt ?? 1) === attempt) {
        queue.updateTask(id, {
          committedLayerId: committed.layerId,
          ...(committed.colorFixPreviewBase64 !== undefined ? {
            colorFixPreview: {
              correctedBase64: committed.colorFixPreviewBase64,
              applied: committed.colorFixApplied,
              reason: committed.colorFixReason,
              ringSampleCount: 0,
              deltaBefore: committed.colorFixDeltaBefore ?? 0,
              deltaAfter: committed.colorFixDeltaAfter ?? 0,
            },
          } : {}),
        });
      }
      if (isSingleLayer) {
        log('success', `已回贴第 ${singleLayerIndex + 1} 层「${committed.layerName}」，支持 Ctrl/Cmd + Z 单步撤回。`);
        return;
      }
      if (split) {
        log('success', '已回贴 ' + (extraImages.length + 1) + ' 个独立图层，支持 Ctrl/Cmd + Z 单步撤回。');
        return;
      }
      log('success', `已回贴图层「${committed.layerName}」，支持 Ctrl/Cmd + Z 单步撤回。`);
    });
  }

  function onTasksChanged(tasks: ReadonlyArray<GenerationTask>): void {
    const keys = new Set(tasks.map((task) => `${task.id}:${task.attempt ?? 1}`));
    for (const key of seen) {
      if (!keys.has(key)) seen.delete(key);
    }
    const enabled = useConfigStore.getState().config.autoCommitOnGenerate !== false;
    for (const task of tasks) {
      const restored = restoredIds.delete(task.id);
      const attempt = task.attempt ?? 1;
      const key = `${task.id}:${attempt}`;
      if (task.status !== 'succeeded' || seen.has(key)) continue;
      seen.add(key);
      if (restored || !enabled || task.committedLayerId !== undefined) continue;
      void commit(task.id, true, attempt).catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : '未知错误';
        log('error', `自动回贴失败：${reason}`);
      });
    }
  }

  function markAutoCommitted(ids: readonly string[]): void {
    for (const id of ids) restoredIds.add(id);
  }

  return { commit, onTasksChanged, markAutoCommitted };
}
