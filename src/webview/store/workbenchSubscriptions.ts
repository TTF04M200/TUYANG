// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { GenerationTask, TaskStatus } from '@core/types';
import type { StoreApi } from 'zustand';
import { shallow } from 'zustand/shallow';
import { MAX_CANDIDATE_HISTORY, type ImageTaskQueue } from '@webview/core/task-queue';
import { useConfigStore, type GenerationParams } from './useConfigStore';
import type { WorkbenchState } from './useWorkbenchStore';
import type { createWorkbenchCommits } from './workbenchCommits';
import { syncAutoColorFixPreviews } from './workbenchHelpers';
import {
  flushTaskHistory, hasCachedLogs, hasTaskHistoryChanged, loadWorkbenchHistory, reuseTaskSnapshots,
  saveCachedLogs, scheduleSaveTaskHistory, trimLogs,
} from './workbenchPersistence';

export function generationParams(config: Partial<GenerationParams>): GenerationParams {
  return {
    aspectRatio: config.aspectRatio ?? 'Auto',
    resolutionTier: config.resolutionTier ?? '2K',
    candidateCount: config.candidateCount ?? 1,
  };
}

export function saveGenerationParams(patch: Partial<GenerationParams>, onError: () => void): void {
  void useConfigStore.getState().setGenerationParams(patch).catch(onError);
}

export function createWorkbenchSubscriptions(queue: ImageTaskQueue, previewed: Set<string>) {
  let historyLoaded = false;
  let historyScheduled = false;
  let restoreLegacyLogs = !hasCachedLogs();
  let historyCleared = false;
  const loggedStates = new Map<string, TaskStatus>();

  function logTaskTransition(task: GenerationTask, store: StoreApi<WorkbenchState>): void {
    const key = `${task.id}:${task.attempt ?? 1}`;
    if (loggedStates.get(key) === task.status) return;
    loggedStates.set(key, task.status);
    const label = `${task.endpointName}/${task.modelTag}`;
    const addLog = store.getState().addLog;
    if (task.status === 'running') {
      const brief = task.prompt.replace(/\s+/g, ' ').trim().slice(0, 32);
      const spec = [task.resolutionTier, task.aspectRatio ?? '自动'].filter(Boolean).join(' · ');
      addLog('info', `[AI生图] 开始 · ${label}${spec ? ` · ${spec}` : ''}${brief ? ` · ${brief}` : ''}`);
    } else if (task.status === 'succeeded') {
      const sec = ((task.result?.durationMs ?? 0) / 1000).toFixed(1);
      const extra = task.result?.extraImages?.length
        ? ` · 共 ${task.result.extraImages.length + 1} 层`
        : '';
      addLog('success', `[AI生图] 完成 · ${label} · 耗时 ${sec}s${extra}`);
    } else if (task.status === 'failed') {
      addLog('error', `[AI生图] 失败 · ${label} · ${task.error ?? '未知错误'}`);
    } else if (task.status === 'cancelled') {
      addLog('warn', `[AI生图] 已取消 · ${label}`);
    }
  }

  return {
    clearLegacyLogs() { restoreLegacyLogs = false; },
    clearPendingHistory() { if (!historyLoaded) historyCleared = true; },
    connect(store: StoreApi<WorkbenchState>, commits: ReturnType<typeof createWorkbenchCommits>) {
      const flushHistory = () => {
        if (historyLoaded) void flushTaskHistory(store.getState().tasks);
      };
      if (typeof window !== 'undefined') window.addEventListener('pagehide', flushHistory);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flushHistory();
        });
      }
      queue.subscribe((snapshot) => {
        if (snapshot.length > MAX_CANDIDATE_HISTORY && queue.trimFinished(MAX_CANDIDATE_HISTORY)) return;
        const { compareTaskId, tasks: previous } = store.getState();
        const tasks = reuseTaskSnapshots(snapshot, previous);
        store.setState({ tasks, compareTaskId: tasks.some((task) => task.id === compareTaskId) ? compareTaskId : null });
        if (historyLoaded && hasTaskHistoryChanged(tasks, previous)) scheduleSaveTaskHistory(tasks);
        for (const id of previewed) {
          if (!tasks.some((task) => id === task.id || id.startsWith(`${task.id}:`))) previewed.delete(id);
        }
        commits.onTasksChanged(tasks);
        for (const task of tasks) logTaskTransition(task, store);
        syncAutoColorFixPreviews(tasks, previewed, queue, (message) => store.getState().addLog('warn', message));
      });
      store.subscribe((state, previous) => {
        if (state.logs !== previous.logs) saveCachedLogs(state.logs);
      });
      useConfigStore.subscribe((state, previous) => {
        const params = generationParams(state.config);
        if (!shallow(params, generationParams(previous.config))) store.setState(params);
        if (state.config.maxConcurrency !== previous.config.maxConcurrency) {
          queue.setMaxConcurrency(state.config.maxConcurrency);
        }
      });

      async function hydrateHistory(): Promise<void> {
        const { logs, tasks } = await loadWorkbenchHistory();
        if (restoreLegacyLogs && logs.length) {
          store.setState((state) => ({ logs: trimLogs([...logs, ...state.logs]) }));
        }
        if (!historyCleared && tasks.length) {
          const ids = tasks.map((task) => task.id);
          commits.markAutoCommitted(ids);
          for (const task of tasks) loggedStates.set(`${task.id}:${task.attempt ?? 1}`, task.status);
          for (const id of ids) previewed.add(id);
          queue.hydrateTasks(tasks);
        }
        historyLoaded = true;
        const current = store.getState().tasks;
        if (hasTaskHistoryChanged(current, tasks)) scheduleSaveTaskHistory(current);
      }

      return () => {
        if (historyScheduled) return;
        historyScheduled = true;
        setTimeout(() => { void hydrateHistory(); }, 120);
      };
    },
  };
}
