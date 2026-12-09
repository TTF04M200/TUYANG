// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
﻿import type { CapturePayload, ColorFixPreviewResult, GenerationTask, ImageEditResult, RectBounds } from '@core/types';
import { shallow } from 'zustand/shallow';
import { isImageProviderProtocol } from '@core/model-registry';
import { isResolutionTier } from '@webview/core/preset-loader';
import { hostRpc } from '@webview/core/rpc-client';
import { isFinishedTask, MAX_CANDIDATE_HISTORY } from '@webview/core/task-queue';
import type { LogEntry } from './useWorkbenchStore';

export { MAX_CANDIDATE_HISTORY };
export const MAX_LOG_ENTRIES = 100;
const LOG_CACHE_KEY = 'tuyang-next-logs-v1';
const MAX_HISTORY_CHARS = 12 * 1024 * 1024;
const MAX_SERIALIZED_ROWS = 40;
type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isImageMime = (value: unknown): boolean => value === 'image/png' || value === 'image/jpeg';

function isBounds(value: unknown): value is RectBounds {
  return isObject(value) && [value.left, value.top, value.right, value.bottom].every(isNumber);
}

function isCapture(value: unknown): value is CapturePayload {
  return isObject(value) &&
    [value.documentId, value.documentWidth, value.documentHeight, value.paddingRatio,
      value.capturedWidth, value.capturedHeight, value.capturedAt].every(isNumber) &&
    [value.documentName, value.colorProfileName, value.imageBase64].every(isString) &&
    (value.bitsPerChannel === 8 || value.bitsPerChannel === 16 || value.bitsPerChannel === 32) &&
    (value.mode === 'selection_padded' || value.mode === 'full_canvas' || value.mode === 'active_layer') &&
    isImageMime(value.mimeType) && isBounds(value.paddedBounds) &&
    (value.selectionBounds === undefined || isBounds(value.selectionBounds)) &&
    [value.previewBase64, value.maskBase64].every((item) => item === undefined || isString(item));
}

function isResultImage(value: unknown): boolean {
  return isObject(value) && isString(value.imageBase64) &&
    (isImageMime(value.mimeType) || value.mimeType === 'image/webp');
}

function isResult(value: unknown): value is ImageEditResult {
  return isObject(value) && isResultImage(value) && isNumber(value.durationMs) &&
    (value.extraImages === undefined || (Array.isArray(value.extraImages) && value.extraImages.every(isResultImage))) &&
    (value.revisedPrompt === undefined || isString(value.revisedPrompt));
}

function isColorFixPreview(value: unknown): value is ColorFixPreviewResult {
  return isObject(value) && isString(value.correctedBase64) && isString(value.reason) &&
    typeof value.applied === 'boolean' && [value.ringSampleCount, value.deltaBefore, value.deltaAfter].every(isNumber);
}

function isHistoryTask(value: unknown): value is GenerationTask {
  return isObject(value) && isFinishedTask(value.status) && isString(value.id) && value.id !== '' &&
    [value.endpointId, value.endpointName, value.modelTag, value.prompt].every(isString) &&
    isString(value.protocol) && isImageProviderProtocol(value.protocol) && isCapture(value.capture) &&
    (value.preserveAlpha === undefined || typeof value.preserveAlpha === 'boolean') &&
    typeof value.enableColorFix === 'boolean' && typeof value.preserveHighFreqTexture === 'boolean' &&
    isNumber(value.createdAt) &&
    [value.attempt, value.startedAt, value.finishedAt, value.committedLayerId].every((item) => item === undefined || isNumber(item)) &&
    [value.batchGroupName, value.aspectRatio, value.error].every((item) => item === undefined || isString(item)) &&
    (value.resolutionTier === undefined || isResolutionTier(value.resolutionTier)) &&
    (value.result === undefined ? value.status !== 'succeeded' : isResult(value.result)) &&
    (value.colorFixPreview === undefined || isColorFixPreview(value.colorFixPreview));
}

function isLog(value: unknown): value is LogEntry {
  return isObject(value) && isString(value.id) && isString(value.message) && isNumber(value.timestamp) &&
    (value.level === 'info' || value.level === 'success' || value.level === 'warn' || value.level === 'error');
}

export function trimLogs(logs: LogEntry[]): LogEntry[] {
  return logs.slice(-MAX_LOG_ENTRIES);
}

export function loadCachedLogs(): LogEntry[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LOG_CACHE_KEY) ?? 'null');
    return Array.isArray(saved) ? trimLogs(saved.filter(isLog)) : [];
  } catch {
    return [];
  }
}
export function hasCachedLogs(): boolean {
  try { return localStorage.getItem(LOG_CACHE_KEY) !== null; } catch { return false; }
}
export function saveCachedLogs(logs: LogEntry[]): void {
  try {
    localStorage.setItem(LOG_CACHE_KEY, JSON.stringify(trimLogs(logs)));
  } catch {
    // The in-memory log still works when storage is unavailable.
  }
}

export function trimTasksForHistory(tasks: GenerationTask[]): GenerationTask[] {
  return tasks.filter((task) => isFinishedTask(task.status))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_CANDIDATE_HISTORY);
}

export function reuseTaskSnapshots(tasks: GenerationTask[], previous: GenerationTask[]): GenerationTask[] {
  const previousById = new Map(previous.map((task) => [task.id, task]));
  return tasks.map((task) => {
    const existing = previousById.get(task.id);
    return existing && shallow(task, existing) ? existing : task;
  });
}

export function hasTaskHistoryChanged(tasks: GenerationTask[], previous: GenerationTask[]): boolean {
  const current = trimTasksForHistory(tasks);
  const before = trimTasksForHistory(previous);
  return current.length !== before.length || current.some((task, index) => !shallow(task, before[index]));
}

export async function loadWorkbenchHistory(): Promise<{ logs: LogEntry[]; tasks: GenerationTask[] }> {
  try {
    const raw = await hostRpc.loadHistory();
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (isObject(saved)) {
      return {
        logs: Array.isArray(saved.logs) ? trimLogs(saved.logs.filter(isLog)) : [],
        tasks: Array.isArray(saved.tasks) ? trimTasksForHistory(saved.tasks.filter(isHistoryTask)) : [],
      };
    }
  } catch {
    // History is optional and should never block startup.
  }
  return { logs: [], tasks: [] };
}

const serializedRowCache = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let writes = Promise.resolve();
function serializeTaskHistory(tasks: GenerationTask[]): string {
  const rows: string[] = [];
  let size = '{"tasks":[]}'.length;
  for (const task of trimTasksForHistory(tasks)) {
    const signature = [
      task.id, task.attempt ?? 1, task.finishedAt, task.committedLayerId,
      Boolean(task.colorFixPreview), task.enableColorFix, task.preserveHighFreqTexture,
    ].join(':');
    let row = serializedRowCache.get(signature);
    if (row === undefined) {
      const { maskBase64, previewBase64, ...capture } = task.capture;
      row = JSON.stringify({ ...task, capture });
      serializedRowCache.set(signature, row);
      if (serializedRowCache.size > MAX_SERIALIZED_ROWS) {
        const oldest = serializedRowCache.keys().next();
        if (!oldest.done) serializedRowCache.delete(oldest.value);
      }
    }
    const extra = row.length + (rows.length ? 1 : 0);
    if (rows.length && size + extra > MAX_HISTORY_CHARS) break;
    rows.push(row);
    size += extra;
  }
  return `{"tasks":[${rows.join(',')}]}`;
}

export function scheduleSaveTaskHistory(tasks: GenerationTask[]): void {
  clearTimeout(timer);
  timer = setTimeout(() => { void flushTaskHistory(tasks); }, 800);
}

export function flushTaskHistory(tasks: GenerationTask[]): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  writes = writes.then(() => hostRpc.saveHistory(serializeTaskHistory(tasks))).catch(() => undefined);
  return writes;
}
