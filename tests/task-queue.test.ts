import { describe, expect, it, vi } from 'vitest';
import type { CapturePayload, ImageEditResult } from '../src/core/types';
import { ImageTaskQueue, type TaskEnqueueSpec } from '../src/webview/core/task-queue';

const imageBase64 = 'iVBORw0KGgo=';
const capture: CapturePayload = {
  documentId: 1,
  documentName: '队列测试画布',
  documentWidth: 1024,
  documentHeight: 1024,
  bitsPerChannel: 8,
  colorProfileName: 'sRGB IEC61966-2.1',
  mode: 'full_canvas',
  paddedBounds: { left: 0, top: 0, right: 1024, bottom: 1024 },
  paddingRatio: 0,
  capturedWidth: 1024,
  capturedHeight: 1024,
  imageBase64,
  mimeType: 'image/png',
  capturedAt: 1,
};

function spec(prompt: string): TaskEnqueueSpec {
  return {
    endpointId: 'test-image',
    endpointName: '测试生图线路',
    protocol: 'openai-image',
    modelTag: 'gpt-image-1',
    prompt,
    capture,
    aspectRatio: '1:1',
    resolutionTier: '1K',
    enableColorFix: false,
    preserveHighFreqTexture: false,
  };
}

const image: ImageEditResult = { imageBase64, mimeType: 'image/png', durationMs: 1 };

function pendingImage() {
  let resolve!: (value: ImageEditResult) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<ImageEditResult>((resolveImage, rejectImage) => {
    resolve = resolveImage;
    reject = rejectImage;
  });
  return { promise, resolve, reject };
}

function findTask(queue: ImageTaskQueue, id: string) {
  return queue.getTasks().find((task) => task.id === id);
}

describe('图像任务队列', () => {
  it('最多同时运行两个任务，所有任务最终成功', async () => {
    const queue = new ImageTaskQueue({ maxConcurrency: 2 });
    const work = ['甲', '乙', '丙', '丁'].map((name) => ({ name, ...pendingImage() }));
    let active = 0;
    let peak = 0;
    const started: typeof work = [];

    const tasks = work.map((item) => queue.enqueue(spec(`编辑任务${item.name}`), async () => {
      active += 1;
      peak = Math.max(peak, active);
      started.push(item);
      try {
        return await item.promise;
      } finally {
        active -= 1;
      }
    }));

    try {
      await vi.waitFor(() => expect(active).toBe(2));
      expect(peak).toBe(2);
      started.slice().forEach((item) => item.resolve(image));

      await vi.waitFor(() => expect(started).toHaveLength(tasks.length));
      work.forEach((item) => item.resolve(image));

      await vi.waitFor(() => {
        for (const { id } of tasks) {
          expect(findTask(queue, id)?.status).toBe('succeeded');
        }
      });
      expect(peak).toBe(2);
    } finally {
      work.forEach((item) => item.resolve(image));
    }
  });

  it.each(['resolve', 'reject'] as const)('取消后 runner 晚到 %s，任务仍取消且兄弟任务成功', async (outcome) => {
    const queue = new ImageTaskQueue({ maxConcurrency: 2 });
    const cancelledWork = pendingImage();
    const siblingWork = pendingImage();
    const cancelledRunner = vi.fn(() => cancelledWork.promise);
    const siblingRunner = vi.fn(() => siblingWork.promise);
    const cancelled = queue.enqueue(spec('将被取消的任务'), cancelledRunner);
    const sibling = queue.enqueue(spec('需要正常完成的任务'), siblingRunner);

    try {
      await vi.waitFor(() => {
        expect(cancelledRunner).toHaveBeenCalled();
        expect(siblingRunner).toHaveBeenCalled();
      });
      queue.cancel(cancelled.id);
      expect(findTask(queue, cancelled.id)?.status).toBe('cancelled');

      if (outcome === 'resolve') {
        cancelledWork.resolve(image);
      } else {
        cancelledWork.reject(new Error('底层请求晚到的错误'));
      }
      await cancelledWork.promise.catch(() => undefined);

      siblingWork.resolve(image);
      await vi.waitFor(() => expect(findTask(queue, sibling.id)?.status).toBe('succeeded'));
      expect(findTask(queue, cancelled.id)?.status).toBe('cancelled');
    } finally {
      cancelledWork.resolve(image);
      siblingWork.resolve(image);
    }
  });

  it('重试失败任务可以成功并清除错误，兄弟任务保持成功', async () => {
    const queue = new ImageTaskQueue({ maxConcurrency: 1 });
    const runner = vi.fn<(signal: AbortSignal) => Promise<ImageEditResult>>()
      .mockRejectedValueOnce(new Error('上游暂时不可用'))
      .mockResolvedValue(image);
    const siblingRunner = vi.fn(async () => image);
    const failed = queue.enqueue(spec('首次执行失败的任务'), runner);
    const sibling = queue.enqueue(spec('正常完成的任务'), siblingRunner);

    await vi.waitFor(() => {
      expect(findTask(queue, failed.id)).toMatchObject({
        status: 'failed',
        error: expect.stringContaining('上游暂时不可用'),
      });
      expect(findTask(queue, sibling.id)?.status).toBe('succeeded');
    });

    queue.retry(failed.id);

    await vi.waitFor(() => {
      const retried = findTask(queue, failed.id);
      expect(retried?.status).toBe('succeeded');
      expect(retried?.error).toBeUndefined();
    });
    expect(findTask(queue, sibling.id)?.status).toBe('succeeded');
    expect(siblingRunner).toHaveBeenCalledTimes(1);
  });
});
