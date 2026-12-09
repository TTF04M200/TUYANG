// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { GenerationTask, ReferenceImageSlot } from '@core/types';
import { runHostOp } from '@webview/core/host-op-queue';
import { hostRpc } from '@webview/core/rpc-client';
import type { ImageTaskQueue } from '@webview/core/task-queue';
import { useConfigStore } from './useConfigStore';

let idSequence = 0;

export function createClientId(): string {
  return `${Date.now().toString(36)}-${(++idSequence).toString(36)}`;
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取参考图文件。'));
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('参考图文件格式无效。'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法解码参考图。'));
    image.src = src;
  });
}

export async function fileToReferenceSlot(file: File): Promise<ReferenceImageSlot> {
  let dataUrl = await readDataUrl(file);
  const image = await loadImageElement(dataUrl);
  let mimeType: 'image/png' | 'image/jpeg';

  if (file.type === 'image/png' || file.type === 'image/jpeg') {
    mimeType = file.type;
  } else {
    const canvas = document.createElement('canvas');
    try {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('无法转换参考图格式。');
      context.drawImage(image, 0, 0);
      dataUrl = canvas.toDataURL('image/png');
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
    mimeType = 'image/png';
  }

  const base64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
  return {
    id: createClientId(),
    label: file.name,
    imageBase64: base64,
    previewBase64: base64,
    mimeType,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

export const decodeReferenceFile = fileToReferenceSlot;

// The existing subscription prunes the public set by bare task ID.
const previewAttempts = new WeakMap<Set<string>, Set<string>>();

export function syncAutoColorFixPreviews(
  tasks: ReadonlyArray<GenerationTask>,
  previewed: Set<string>,
  queue: ImageTaskQueue,
  onWarn: (message: string) => void,
): void {
  const attempts = previewAttempts.get(previewed) ?? new Set<string>();
  previewAttempts.set(previewed, attempts);
  const keys = new Set(tasks.map((task) => `${task.id}:${task.attempt ?? 1}`));
  for (const key of attempts) {
    if (!keys.has(key)) attempts.delete(key);
    else previewed.add(key);
  }
  if (useConfigStore.getState().config.autoCommitOnGenerate !== false) return;

  for (const task of tasks) {
    const attempt = task.attempt ?? 1;
    const key = `${task.id}:${attempt}`;
    const result = task.result;
    if (task.status !== 'succeeded' || !result || !task.enableColorFix ||
        !task.capture.selectionBounds || task.colorFixPreview ||
        previewed.has(key) || previewed.has(task.id)) continue;

    const currentTask = () => queue.getTasks().find((current) =>
      current.id === task.id && (current.attempt ?? 1) === attempt && current.status === 'succeeded');
    attempts.add(key);
    previewed.add(key);
    void runHostOp(() => {
      const current = currentTask();
      if (!current || !current.enableColorFix || current.colorFixPreview ||
          useConfigStore.getState().config.autoCommitOnGenerate !== false) {
        attempts.delete(key);
        previewed.delete(key);
        return;
      }
      return hostRpc.previewColorFix(task.capture, result.imageBase64);
    }).then((colorFixPreview) => {
      const current = currentTask();
      if (colorFixPreview && current?.enableColorFix && !current.colorFixPreview) {
        queue.updateTask(task.id, { colorFixPreview });
      }
    }).catch(() => {
      if (currentTask()) onWarn('自动校色预览失败，回贴时仍可重试校色。');
    });
  }
}

