// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { GenerationTask, ImageEditResult } from '../../core/types';

export type TaskEnqueueSpec = Pick<
  GenerationTask,
  | 'endpointId'
  | 'endpointName'
  | 'protocol'
  | 'modelTag'
  | 'prompt'
  | 'capture'
  | 'aspectRatio'
  | 'batchGroupName'
  | 'resolutionTier'
  | 'enableColorFix'
  | 'preserveHighFreqTexture'
  | 'preserveAlpha'
>;

export const MAX_CANDIDATE_HISTORY = 20;

export function isFinishedTask(status: unknown): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled';
}

export type TaskRunner = (signal: AbortSignal) => Promise<ImageEditResult>;
export type TaskQueueListener = (tasks: GenerationTask[]) => void;

export interface ImageTaskQueueOptions {
  maxConcurrency?: number;
  maxRetainedTasks?: number;
}

export type TaskPatch = Partial<
  Pick<
    GenerationTask,
    | 'enableColorFix'
    | 'preserveHighFreqTexture'
    | 'colorFixPreview'
    | 'committedLayerId'
  >
>;

interface ActiveRun {
  controller: AbortController;
}

function clampInteger(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

let nextTaskId = 0;

export class ImageTaskQueue {
  private readonly tasks: GenerationTask[] = [];
  private readonly runners = new Map<string, TaskRunner>();
  private readonly active = new Map<string, ActiveRun>();
  private readonly listeners = new Set<TaskQueueListener>();
  private readonly maxRetainedTasks: number;
  private maxConcurrency: number;
  private scheduling = false;

  constructor(options?: ImageTaskQueueOptions | number, maxRetainedTasks?: number) {
    const concurrency = typeof options === 'number' ? options : options?.maxConcurrency;
    const retention = typeof options === 'number'
      ? maxRetainedTasks
      : options?.maxRetainedTasks ?? maxRetainedTasks;

    this.maxConcurrency = clampInteger(concurrency, 3, 1, 6);
    this.maxRetainedTasks = clampInteger(retention, MAX_CANDIDATE_HISTORY, 1, Number.MAX_SAFE_INTEGER);
  }

  setMaxConcurrency(limit: number): void {
    this.maxConcurrency = clampInteger(limit, this.maxConcurrency, 1, 6);
    this.schedule();
  }

  hydrateTasks(tasks: GenerationTask[]): void {
    const ids = new Set(this.tasks.map((task) => task.id));
    const history = tasks
      .filter((task) => isFinishedTask(task.status))
      .sort((a, b) => b.createdAt - a.createdAt);
    let restored = 0;
    for (const task of history) {
      if (restored === MAX_CANDIDATE_HISTORY) break;
      if (ids.has(task.id)) continue;
      this.tasks.push({ ...task });
      ids.add(task.id);
      restored += 1;
    }
    this.tasks.sort((a, b) => b.createdAt - a.createdAt);
    this.prune();
    this.notify();
  }

  canRetry(taskId: string): boolean {
    return this.runners.has(taskId);
  }

  enqueue(spec: TaskEnqueueSpec, runner: TaskRunner): GenerationTask {
    nextTaskId += 1;
    const task: GenerationTask = {
      ...spec,
      id: `task-${Date.now()}-${nextTaskId}`,
      status: 'queued',
      attempt: 1,
      createdAt: Date.now(),
    };
    this.tasks.unshift(task);
    this.runners.set(task.id, runner);
    this.prune();
    this.notify();
    this.schedule();
    return { ...task };
  }

  cancel(taskId: string): void {
    const task = this.find(taskId);
    if (!task || (task.status !== 'queued' && task.status !== 'running')) return;

    const run = this.active.get(taskId);
    this.active.delete(taskId);
    task.status = 'cancelled';
    task.finishedAt = Date.now();
    delete task.result;
    delete task.error;
    run?.controller.abort();
    this.prune();
    this.notify();
    this.schedule();
  }

  retry(taskId: string): boolean {
    const task = this.find(taskId);
    if (
      !task ||
      (task.status !== 'failed' && task.status !== 'cancelled') ||
      !this.runners.has(taskId)
    ) {
      return false;
    }

    task.attempt = (task.attempt ?? 1) + 1;
    task.status = 'queued';
    delete task.error;
    delete task.result;
    delete task.startedAt;
    delete task.finishedAt;
    delete task.colorFixPreview;
    delete task.committedLayerId;
    this.notify();
    this.schedule();
    return true;
  }

  updateTask(taskId: string, patch: TaskPatch): void {
    const task = this.find(taskId);
    if (!task) return;

    if ('enableColorFix' in patch && patch.enableColorFix !== undefined) {
      task.enableColorFix = patch.enableColorFix;
    }
    if ('preserveHighFreqTexture' in patch && patch.preserveHighFreqTexture !== undefined) {
      task.preserveHighFreqTexture = patch.preserveHighFreqTexture;
    }
    if ('colorFixPreview' in patch) {
      if (patch.colorFixPreview === undefined) delete task.colorFixPreview;
      else task.colorFixPreview = patch.colorFixPreview;
    }
    if ('committedLayerId' in patch) {
      if (patch.committedLayerId === undefined) delete task.committedLayerId;
      else task.committedLayerId = patch.committedLayerId;
    }
    this.notify();
  }

  remove(taskId: string): void {
    const index = this.tasks.findIndex((task) => task.id === taskId);
    if (index < 0) return;

    const run = this.active.get(taskId);
    this.active.delete(taskId);
    this.tasks.splice(index, 1);
    this.runners.delete(taskId);
    run?.controller.abort();
    this.notify();
    this.schedule();
  }

  clearCompleted(): void {
    let changed = false;
    for (let index = this.tasks.length - 1; index >= 0; index -= 1) {
      const task = this.tasks[index];
      if (task && task.status !== 'queued' && task.status !== 'running') {
        this.runners.delete(task.id);
        this.tasks.splice(index, 1);
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  trimFinished(limit: number): boolean {
    const previousCount = this.tasks.length;
    this.prune(limit);
    if (this.tasks.length === previousCount) return false;
    this.notify();
    return true;
  }

  getTasks(): GenerationTask[] {
    return this.tasks.map((task) => ({ ...task }));
  }

  subscribe(listener: TaskQueueListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private find(taskId: string): GenerationTask | undefined {
    return this.tasks.find((task) => task.id === taskId);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.getTasks());
      } catch {
        // A subscriber must not interrupt queue processing.
      }
    }
  }

  private prune(limit = this.maxRetainedTasks): void {
    for (let index = this.tasks.length - 1; index >= 0 && this.tasks.length > limit; index -= 1) {
      const task = this.tasks[index];
      if (task && task.status !== 'queued' && task.status !== 'running') {
        this.tasks.splice(index, 1);
        this.runners.delete(task.id);
      }
    }
  }

  private schedule(): void {
    if (this.scheduling) return;
    this.scheduling = true;
    try {
      while (this.active.size < this.maxConcurrency) {
        const task = [...this.tasks].reverse().find((item) => item.status === 'queued');
        if (!task) break;
        const runner = this.runners.get(task.id);
        if (!runner) {
          task.status = 'failed';
          task.error = '任务执行器不可用';
          task.finishedAt = Date.now();
          this.prune();
          this.notify();
          continue;
        }

        const run: ActiveRun = { controller: new AbortController() };
        this.active.set(task.id, run);
        task.status = 'running';
        task.startedAt = Date.now();
        this.notify();

        if (this.active.get(task.id) !== run || task.status !== 'running') continue;
        void this.execute(task, runner, run);
      }
    } finally {
      this.scheduling = false;
    }
  }

  private async execute(task: GenerationTask, runner: TaskRunner, run: ActiveRun): Promise<void> {
    try {
      const result = await runner(run.controller.signal);
      if (this.active.get(task.id) !== run) return;
      if (run.controller.signal.aborted) {
        task.status = 'cancelled';
        delete task.result;
        delete task.error;
      } else {
        task.status = 'succeeded';
        task.result = result;
        delete task.error;
      }
    } catch (error: unknown) {
      if (this.active.get(task.id) !== run) return;
      delete task.result;
      if (run.controller.signal.aborted || isAbortError(error)) {
        task.status = 'cancelled';
        delete task.error;
      } else {
        task.status = 'failed';
        task.error = error instanceof Error && error.message ? error.message : '任务执行失败';
      }
    } finally {
      if (this.active.get(task.id) === run) {
        this.active.delete(task.id);
        task.finishedAt = Date.now();
        this.prune();
        this.notify();
        this.schedule();
      }
    }
  }
}
