// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import photoshop from 'photoshop';
import type {
  BatchPlayDescriptor,
  BatchPlayOptions,
  ExecutionContext,
} from 'photoshop';

function errorDetails(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (value instanceof Error) return value.message || value.name;

  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of ['message', 'description', 'errorString', 'number', 'result']) {
      const item = record[key];
      if (typeof item === 'string' && item.trim()) parts.push(item.trim());
      else if (typeof item === 'number' && Number.isFinite(item)) parts.push(String(item));
    }
    return [...new Set(parts)].join('；');
  }
  return '';
}

export class PsHostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PsHostError';
  }
}

export function toFriendlyPsError(err: unknown, context?: string): Error {
  if (err instanceof PsHostError) {
    return err;
  }
  const details = errorDetails(err);
  const text = details.toLowerCase();
  let message: string;

  if (/no active document|no document|no documents|没有.*文档|无.*文档/.test(text)) {
    message = '请先在 Photoshop 中打开一个文档。';
  } else if (/modal|text edit|text tool|editing text|command.*not available|模态|文字编辑/.test(text)) {
    message = 'Photoshop 正在执行其他操作或编辑文字，请结束当前操作后重试。';
  } else if (/empty layer|layer is empty|no pixels|图层.*为空/.test(text)) {
    message = '当前图层没有可用像素，请选择包含图像的图层。';
  } else if (/invalid selection|no selection|selection.*empty|选区.*无效/.test(text)) {
    message = '选区无效或为空，请重新创建选区后重试。';
  } else if (/invalid.*token|token.*invalid|expired.*token|file token|令牌/.test(text)) {
    message = '文件访问令牌无效或已过期，请重新选择文件。';
  } else if (/permission|access denied|disk|read.only|read-only|no space|权限|磁盘/.test(text)) {
    message = '无法访问文件或写入磁盘，请检查权限和剩余空间。';
  } else {
    message = details ? `Photoshop 操作失败：${details}` : 'Photoshop 操作失败，请重试。';
  }

  return new PsHostError(context ? `${context}：${message}` : message);
}

export async function checkedBatchPlay(
  commands: BatchPlayDescriptor[],
  options?: BatchPlayOptions,
): Promise<BatchPlayDescriptor[]> {
  let results: BatchPlayDescriptor[];
  const bpOptions: BatchPlayOptions = options ?? {};
  try {
    const action = photoshop.action;
    results = action?.batchPlay
      ? await action.batchPlay(commands, bpOptions)
      : await photoshop.app.batchPlay(commands, bpOptions);
  } catch (error: unknown) {
    throw toFriendlyPsError(error, '执行 Photoshop 命令');
  }

  for (const result of results) {
    if (
      result._obj === 'error' ||
      (typeof result.result === 'number' && result.result < 0)
    ) {
      throw toFriendlyPsError(result, 'Photoshop 命令执行失败');
    }
  }
  return results;
}

export async function runModal<T>(
  commandName: string,
  task: (ctx: ExecutionContext) => Promise<T>,
): Promise<T> {
  try {
    return await photoshop.core.executeAsModal(task, { commandName });
  } catch (error: unknown) {
    throw toFriendlyPsError(error, commandName);
  }
}

export async function runHistoryTransaction<T>(
  documentId: number,
  historyName: string,
  task: (ctx: ExecutionContext) => Promise<T>,
): Promise<T> {
  return runModal(historyName, async (ctx) => {
    const hostControl = ctx?.hostControl;
    if (typeof hostControl?.suspendHistory === 'function') {
      const suspensionId = await hostControl.suspendHistory({
        documentID: documentId,
        name: historyName,
      });
      let committed = false;
      try {
        const result = await task(ctx);
        committed = true;
        return result;
      } finally {
        await hostControl.resumeHistory(suspensionId, committed);
      }
    }

    const active = photoshop.app.activeDocument;
    const doc = photoshop.app.documents.find((item) => item.id === documentId) ??
      (active?.id === documentId ? active : null);
    if (!doc || typeof doc.suspendHistory !== 'function') {
      throw new Error('找不到目标文档，或当前 Photoshop 版本不支持历史记录事务。');
    }
    return doc.suspendHistory(
      { documentID: documentId, name: historyName },
      () => task(ctx),
    );
  });
}

function channelHex(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

export async function getForegroundColor(): Promise<string | null> {
  try {
    const app = photoshop.app as unknown as {
      foregroundColor?: { rgb?: { hexValue?: unknown; red?: unknown; green?: unknown; blue?: unknown } };
    };
    const rgb = app.foregroundColor?.rgb;
    if (!rgb) return null;
    if (typeof rgb.hexValue === 'string') {
      const cleaned = rgb.hexValue.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toLowerCase()}`;
    }
    const r = channelHex(rgb.red);
    const g = channelHex(rgb.green);
    const b = channelHex(rgb.blue);
    return r && g && b ? `#${r}${g}${b}` : null;
  } catch {
    return null;
  }
}
