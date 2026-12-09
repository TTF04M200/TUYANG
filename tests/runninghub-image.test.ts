import { describe, expect, it, vi } from 'vitest';
import type { CapturePayload, EndpointProfile, HttpProxyResponse, ImageEditRequest } from '@core/types';
import { getModelCapability } from '@core/model-registry';
import { executeImageEdit } from '@webview/core/providers';
import type { HttpTransport } from '@webview/core/providers/base';
import {
  fetchAvailableModels,
  inferProtocolFromBaseUrl,
  inferProtocolFromModelId,
} from '@webview/core/providers/model-discovery';

const png = 'iVBORw0KGgo=';
const apiKey = 'rh-secret-test-key';
const baseImage: CapturePayload = {
  documentId: 1, documentName: 'test.psd', documentWidth: 1024, documentHeight: 1024,
  bitsPerChannel: 8, colorProfileName: 'sRGB', mode: 'full_canvas',
  paddedBounds: { left: 0, top: 0, right: 1024, bottom: 1024 }, paddingRatio: 0,
  capturedWidth: 1024, capturedHeight: 1024, capturedAt: 1,
  imageBase64: png, mimeType: 'image/png',
};

const json = (body: unknown, status = 200): HttpProxyResponse => ({
  ok: status >= 200 && status < 300, status, contentType: 'application/json', bodyText: JSON.stringify(body),
});

describe('RunningHub 标准图像模型 API', () => {
  it('在 RunningHub 域名下自动识别协议并拉取 Gemini/Seedream/Qwen/GPT 四大家族模型', async () => {
    expect(inferProtocolFromBaseUrl('https://www.runninghub.ai', 'image')).toBe('runninghub-image');
    expect(inferProtocolFromBaseUrl('https://www.runninghub.cn', 'image')).toBe('runninghub-image');
    expect(inferProtocolFromModelId('rhart-image-n-g31-flash-official/image-to-image', 'image')).toBe('runninghub-image');
    expect(inferProtocolFromModelId('seedream-v5.5/image-to-image', 'image', 'https://www.runninghub.cn')).toBe('runninghub-image');

    const result = await fetchAvailableModels({
      protocol: 'runninghub-image',
      baseUrl: 'https://www.runninghub.ai',
      apiKey,
    });
    expect(result.all).toEqual(expect.arrayContaining([
      'rhart-image-n-g31-flash-official/image-to-image',
      'nano-banana-2/image-to-image/economy',
      'seedream-v5.5/image-to-image',
      'alibaba/qwen-image-2.0-pro/image-edit',
      'rhart-image-g-2-official/image-to-image',
    ]));
    const bananaCap = getModelCapability('runninghub-image', 'nano-banana-3/edit');
    expect(bananaCap).toMatchObject({
      maxReferenceImages: 14,
      supportsThinkingLevel: true,
      supportsTransparentBackground: true,
      supportsUpscaleTask: true,
      supportsPerceptionMaps: true,
      supportsSearchGrounding: true,
    });
    expect(bananaCap.supportedResolutionTiers).toContain('8K');
    expect(getModelCapability('runninghub-image', 'seedream-v5.5/image-to-image')).toMatchObject({
      supportsTransparentBackground: true,
    });
    expect(getModelCapability('runninghub-image', 'alibaba/qwen-image-2.0-pro/image-edit')).toMatchObject({
      supportedResolutionTiers: ['1K', '2K'],
      supportsPromptExtend: true,
      supportsNegativePrompt: true,
    });
  });

  it.each([
    [1920, 1080, 'Auto', '16:9'],
    [3440, 1440, 'Auto', '21:9'],
    [1920, 1080, '4:5', '4:5'],
  ])('上传 %sx%s 图片，按 %s 设置提交 %s，轮询并下载多图', async (capturedWidth, capturedHeight, aspectRatio, expected) => {
    vi.useFakeTimers();
    try {
      const endpoint: EndpointProfile = {
        id: 'rh-img', name: 'RunningHub', protocol: 'runninghub-image',
        baseUrl: 'https://www.runninghub.ai', apiKey, modelId: 'nano-banana-3/edit',
      };
      const req: ImageEditRequest = {
        endpoint, baseImage: { ...baseImage, capturedWidth, capturedHeight },
        prompt: '增强光影对比', aspectRatio, resolutionTier: '2K',
      };
      const uploadUrl = 'https://www.runninghub.ai/view?filename=in.png';
      const out1 = 'https://rh-images.xiaoyaoyou.com/out1.png';
      const out2 = 'https://rh-images.xiaoyaoyou.com/out2.png';
      let pollCount = 0;
      const request = vi.fn<HttpTransport['request']>(async (r) => {
        if (r.url.endsWith('/openapi/v2/media/upload/binary')) {
          return json({ code: 0, data: { download_url: uploadUrl } });
        }
        if (r.url.endsWith('/openapi/v2/nano-banana-3/edit')) {
          expect(JSON.parse(r.bodyText ?? '{}')).toMatchObject({
            prompt: '增强光影对比', imageUrls: [uploadUrl], aspectRatio: expected, resolution: '2k',
          });
          return json({ code: 0, data: { taskId: 'task-999', status: 'RUNNING' } });
        }
        if (r.url.endsWith('/openapi/v2/query')) {
          pollCount += 1;
          return pollCount === 1
            ? json({ code: 0, data: { taskId: 'task-999', status: 'RUNNING', results: null } })
            : json({ code: 0, data: { taskId: 'task-999', status: 'SUCCESS', results: [{ url: out1 }, { fileUrl: out2 }] } });
        }
        if (r.url === out1 || r.url === out2) {
          return { ok: true, status: 200, contentType: 'image/png', bodyBase64: png };
        }
        return json({ code: 404, msg: 'not found' }, 404);
      });

      const promise = executeImageEdit(req, { request });
      await vi.advanceTimersByTimeAsync(4_500);
      await expect(promise).resolves.toMatchObject({
        imageBase64: png,
        mimeType: 'image/png',
        extraImages: [{ imageBase64: png, mimeType: 'image/png' }],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('透出 RunningHub 顶层 errorCode/errorMessage 并隐藏 API Key', async () => {
    const endpoint: EndpointProfile = {
      id: 'rh-img', name: 'RunningHub', protocol: 'runninghub-image',
      baseUrl: 'https://www.runninghub.ai', apiKey, modelId: 'nano-banana-3/edit',
    };
    const request = vi.fn<HttpTransport['request']>(async (r) => {
      if (r.url.endsWith('/openapi/v2/media/upload/binary')) return json({ code: 0, data: { download_url: 'https://www.runninghub.ai/a.png' } });
      return json({ taskId: '', status: '', errorCode: '421', errorMessage: `并发超限 ${apiKey}` });
    });
    const pending = executeImageEdit({ endpoint, baseImage, prompt: '修图' }, { request });
    await expect(pending).rejects.toThrow(/421.*并发超限/);
    await expect(pending).rejects.not.toThrow(apiKey);
  });
});
