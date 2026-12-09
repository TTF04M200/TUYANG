import { describe, expect, it, vi } from 'vitest';
import {
  getModelCapability,
  isNanoBanana3Model,
  isSeedream55Model,
  isSeedreamTransparentModel,
} from '@core/model-registry';
import type { CapturePayload, EndpointProfile, HttpProxyResponse, ImageEditRequest } from '@core/types';
import { parseAndMigrateConfig } from '@webview/core/config-migration';
import { executeImageEdit } from '@webview/core/providers';
import type { HttpTransport } from '@webview/core/providers/base';
import {
  resolveBanana3Options,
  type Banana3State,
} from '@webview/store/banana3Options';

const endpoint: EndpointProfile = {
  id: 'banana3',
  name: 'Nano Banana 3',
  protocol: 'gemini-image',
  modelId: 'gemini-nano-banana-3',
  apiKey: 'private-test-credential',
  baseUrl: 'https://generativelanguage.googleapis.com',
};

const png = 'iVBORw0KGgo=';
const mask = 'iVBORw0KGgoAAA==';
const baseImage: CapturePayload = {
  documentId: 1, documentName: 'test.psd', documentWidth: 16, documentHeight: 16,
  bitsPerChannel: 8, colorProfileName: 'sRGB', mode: 'selection_padded',
  paddedBounds: { left: 0, top: 0, right: 16, bottom: 16 },
  selectionBounds: { left: 2, top: 2, right: 14, bottom: 14 },
  capturedWidth: 16, capturedHeight: 16, paddingRatio: 0.2,
  capturedAt: 1, imageBase64: png, mimeType: 'image/png',
  maskBase64: 'data:image/png;base64,' + mask,
};

function response(parts: unknown[]): HttpProxyResponse {
  return { status: 200, ok: true, contentType: 'application/json',
    bodyText: JSON.stringify({ candidates: [{ content: { parts } }] }) };
}

const imagePart = (data: string, thought = false) => ({ thought, inlineData: { data, mimeType: 'image/png' } });
const request = (options: Partial<ImageEditRequest> = {}): ImageEditRequest =>
  ({ endpoint, baseImage, prompt: '保留原图细节', ...options });

describe('Nano Banana 3', () => {
  it.each([
    [1920, 1080, 'Auto', '16:9'],
    [2560, 1080, 'Auto', '21:9'],
    [1080, 1920, undefined, '9:16'],
    [1024, 1024, 'auto', '1:1'],
    [1920, 1080, ' 4:5 ', '4:5'],
  ])('按 %sx%s 输入和 %s 画幅设置向 Gemini 发送 %s', async (capturedWidth, capturedHeight, aspectRatio, expected) => {
    const transport = { request: vi.fn<HttpTransport['request']>().mockResolvedValue(response([imagePart(png)])) };
    await executeImageEdit(request({
      baseImage: { ...baseImage, capturedWidth, capturedHeight }, aspectRatio,
    }), transport);

    expect(JSON.parse(transport.request.mock.calls[0]?.[0].bodyText ?? '')).toMatchObject({
      generationConfig: { imageConfig: { aspectRatio: expected } },
    });
  });

  it('解锁 8K、十四张参考图与十四种固定画幅，保留旧版模型限制', () => {
    const capability = getModelCapability('gemini-image', endpoint.modelId);
    expect(capability).toMatchObject({
      maxReferenceImages: 14,
      supportedResolutionTiers: ['1K', '2K', '4K', '8K'],
      supportedAspectRatios: ['Auto', '1:1', '3:4', '4:3', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9', '1:4', '4:1', '1:8', '8:1'],
      supportsNativeMask: true,
      supportsThinkingLevel: true,
      supportsTransparentBackground: true,
      supportsUpscaleTask: true,
      supportsSearchGrounding: true,
    });
    const legacy = getModelCapability('gemini-image', 'gemini-2.5-flash-image');
    expect(legacy).toMatchObject({
      maxReferenceImages: 4, supportedResolutionTiers: ['1K', '2K', '4K'], supportsNativeMask: false,
    });
    expect(legacy.supportedAspectRatios).toHaveLength(11);
    expect(legacy.supportsThinkingLevel).toBeFalsy();
    expect(legacy.supportsTransparentBackground).toBeFalsy();
    expect(legacy.supportsUpscaleTask).toBeFalsy();
    expect(legacy.supportsSearchGrounding).toBeFalsy();
    for (const model of [
      'MoDeLs/Gemini-Nano-Banana-3',
      'nano-banana-3',
      'nano-banana3',
      '[Mo]nano-banana3',
      '[Mo]banana3',
      'gemini-nano-banana-3-preview',
      'banana3',
      'banana-3',
    ]) {
      expect(isNanoBanana3Model(model)).toBe(true);
    }
    for (const model of ['nano-banana-3-video', 'banana3-t2v', 'banana-3-i2v', 'nano-banana-2.1', 'nano-banana-pro']) {
      expect(isNanoBanana3Model(model)).toBe(false);
    }
  });

  it('发送放大、硬蒙版和搜索参数，并透传取消信号', async () => {
    const transport = { request: vi.fn<HttpTransport['request']>().mockResolvedValue(response([imagePart(png)])) };
    const { signal } = new AbortController();
    await executeImageEdit(request({
      signal, bananaTaskMode: 'upscale', thinkingLevel: 'high', resolutionTier: '8K',
      aspectRatio: '1:8', transparentBackground: true, useNativeMask: true, enableSearchGrounding: true,
    }), transport);
    const [sent, passedSignal] = transport.request.mock.calls[0]!;
    expect(passedSignal).toBe(signal);
    expect(sent.url).not.toContain(endpoint.apiKey);
    expect(sent.bodyText).not.toContain(endpoint.apiKey);
    expect(JSON.parse(sent.bodyText ?? '')).toMatchObject({
      contents: [{ role: 'user', parts: [
        { text: '保留原图细节' },
        { inlineData: { data: png }, annotations: [{ type: 'image_metadata', reference_type: 'base_image' }] },
        { inlineData: { mimeType: 'image/png', data: mask }, annotations: [{ type: 'image_metadata', reference_type: 'mask' }] },
      ] }],
      generationConfig: {
        imageConfig: { imageSize: '8K', aspectRatio: '1:8', background: 'transparent', task: 'UPSCALE' },
        thinkingConfig: { thinkingLevel: 'HIGH' },
      },
      tools: [{ googleSearch: {} }],
    });
  });

  it('透明背景请求设置 transparent 并保留所有最终图，跳过思考草图', async () => {
    const layer2 = 'iVBORw0KGgoBAA==';
    const layer3 = 'iVBORw0KGgoCAA==';
    const transport = { request: vi.fn<HttpTransport['request']>().mockResolvedValue(
      response([imagePart(mask, true), imagePart(png), imagePart(layer2), imagePart(mask, true), imagePart(layer3)]),
    ) };
    const result = await executeImageEdit(request({ transparentBackground: true }), transport);
    expect(JSON.parse(transport.request.mock.calls[0]?.[0].bodyText ?? '')).toMatchObject({
      generationConfig: { imageConfig: { background: 'transparent' } },
    });
    expect(result.imageBase64).toBe(png);
    expect(result.extraImages).toEqual([
      { imageBase64: layer2, mimeType: 'image/png' }, { imageBase64: layer3, mimeType: 'image/png' },
    ]);
  });

  it('保留仅返回思考图时的兜底，并遮蔽传输异常中的凭证', async () => {
    const transport = { request: vi.fn<HttpTransport['request']>() };
    transport.request.mockResolvedValueOnce(response([imagePart(png, true)]));
    expect(await executeImageEdit(request(), transport)).toMatchObject({ imageBase64: png, mimeType: 'image/png' });
    transport.request.mockRejectedValueOnce(new Error('上游故障 ' + endpoint.apiKey));
    await expect(executeImageEdit(request(), transport)).rejects.toThrow('上游故障 [已隐藏]');
  });

  it('从旧版配置迁移 8K，保存后重新读取仍保留 8K', () => {
    const migrated = parseAndMigrateConfig(JSON.stringify({
      version: 1, resolutionTier: '8K', colorFixResolutions: ['1K', '8K'],
    }));
    expect(migrated).toMatchObject({
      ok: true, config: { version: 2, resolutionTier: '8K', colorFixResolutions: ['1K', '8K'] },
    });
    if (!migrated.ok) throw new Error(migrated.error);
    expect(parseAndMigrateConfig(JSON.stringify(migrated.config))).toMatchObject({
      ok: true, config: { resolutionTier: '8K', colorFixResolutions: ['1K', '8K'] },
    });
  });

  it('Seedream 5.0/5.5 识别透明背景与 10 图参考上限，并仅联动透明背景选项', () => {
    for (const model of ['seedream-5.0', 'seedream5-0', 'doubao-seedream-5-0-260128', 'jimeng-5.0', 'models/Doubao-Seedream-5.5']) {
      expect(isSeedreamTransparentModel(model)).toBe(true);
    }
    for (const model of ['seedream-5.0-video', 'jimeng-5-i2v', 'seedream5-t2v', 'doubao-seedream-4-5-251128']) {
      expect(isSeedreamTransparentModel(model)).toBe(false);
    }
    expect(isSeedream55Model('doubao-seedream-5-5-260601')).toBe(true);
    expect(isSeedream55Model('seedream-5.5')).toBe(true);
    expect(isSeedream55Model('jimeng-5.5')).toBe(true);
    expect(isSeedream55Model('doubao-seedream-5-0-260128')).toBe(false);
    expect(isSeedream55Model('seedream-5.5-video')).toBe(false);

    const cap50 = getModelCapability('seedream', 'doubao-seedream-5-0-260128');
    expect(cap50.supportsTransparentBackground).toBe(true);
    expect(cap50.maxReferenceImages).toBe(2);

    const cap55 = getModelCapability('seedream', 'doubao-seedream-5-5-260601');
    expect(cap55.supportsTransparentBackground).toBe(true);
    expect(cap55.maxReferenceImages).toBe(10);

    const capLegacy = getModelCapability('seedream', 'doubao-seedream-3-0-t2i-250415');
    expect(capLegacy.supportsTransparentBackground).toBeFalsy();

    const state: Banana3State = {
      bananaTaskMode: 'upscale',
      thinkingLevel: 'high',
      transparentBackground: true,
      useNativeMask: true,
      enableSearchGrounding: true,
      perceptionMapKind: 'depth',
      qwenPromptExtend: false,
      qwenNegativePrompt: '',
    };
    expect(resolveBanana3Options(state, cap50)).toEqual({ transparentBackground: true });
    expect(resolveBanana3Options({ ...state, transparentBackground: false }, cap50)).toEqual({});
    expect(resolveBanana3Options(state, cap55)).toEqual({ transparentBackground: true });
    expect(resolveBanana3Options({ ...state, transparentBackground: false }, cap55)).toEqual({});
    expect(resolveBanana3Options(state, capLegacy)).toEqual({});
  });
});

describe('GPT Image 输出尺寸', () => {
  it.each([
    [1920, 1080, 'Auto', '1536x1024'],
    [3440, 1440, 'Auto', '1536x1024'],
    [1080, 1920, 'auto', '1024x1536'],
    [1024, 1024, undefined, '1024x1024'],
    [1920, 1080, '4:5', '1024x1536'],
  ])('在 1K 档按 %sx%s 输入和 %s 画幅设置发送 %s', async (capturedWidth, capturedHeight, aspectRatio, expected) => {
    const transport = { request: vi.fn<HttpTransport['request']>().mockResolvedValue({
      status: 200, ok: true, contentType: 'application/json',
      bodyText: JSON.stringify({ data: [{ b64_json: png }] }),
    }) };
    await executeImageEdit(request({
      endpoint: { ...endpoint, protocol: 'openai-image', modelId: 'gpt-image-1', baseUrl: 'https://api.openai.com' },
      baseImage: { ...baseImage, capturedWidth, capturedHeight }, aspectRatio, resolutionTier: '1K',
    }), transport);

    const multipart = atob(transport.request.mock.calls[0]?.[0].bodyBase64 ?? '');
    expect(multipart).toContain(`name="size"\r\n\r\n${expected}\r\n`);
  });
});
