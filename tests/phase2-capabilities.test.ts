import { describe, expect, it } from 'vitest';
import { getModelCapability } from '@core/model-registry';
import type { CapturePayload, EndpointProfile, HttpProxyRequest, HttpProxyResponse } from '@core/types';
import { type HttpTransport } from '@webview/core/providers/base';
import { createQwenImageProvider } from '@webview/core/providers/qwen-image';
import { createSeedreamProvider } from '@webview/core/providers/seedream';
import {
  applyBanana3PromptModifiers,
  BANANA3_DEFAULT_PROMPTS,
  resolveBanana3Options,
  type Banana3State,
} from '@webview/store/banana3Options';

const PNG_1X1_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
const PNG_2X1_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEElEQVR42mNk+M9QzwAEjAEAExAC/1z2r8oAAAAASUVORK5CYII=';

const baseCapture: CapturePayload = {
  documentId: 1,
  documentName: 'phase2.psd',
  documentWidth: 1024,
  documentHeight: 1024,
  bitsPerChannel: 8,
  colorProfileName: 'sRGB IEC61966-2.1',
  mode: 'full_canvas',
  paddedBounds: { left: 0, top: 0, right: 1024, bottom: 1024 },
  paddingRatio: 0,
  capturedWidth: 1024,
  capturedHeight: 1024,
  imageBase64: PNG_1X1_B64,
  mimeType: 'image/png',
  capturedAt: 1700000000000,
};

const baseState: Banana3State = {
  bananaTaskMode: 'edit',
  thinkingLevel: '',
  transparentBackground: false,
  useNativeMask: false,
  enableSearchGrounding: false,
  perceptionMapKind: 'depth',
  qwenPromptExtend: false,
  qwenNegativePrompt: '',
};

describe('Phase 2 模型能力与 Provider 契约', () => {
  it('Banana 3 视觉感知图支持 depth / normal / segmentation 三种模式编排并屏蔽透明背景', () => {
    const cap = getModelCapability('gemini-image', 'gemini-nano-banana-3');
    expect(cap.supportsPerceptionMaps).toBe(true);

    const depthOpt = resolveBanana3Options(
      { ...baseState, bananaTaskMode: 'perception_map', perceptionMapKind: 'depth', transparentBackground: true },
      cap,
    );
    const normalOpt = resolveBanana3Options({ ...baseState, bananaTaskMode: 'perception_map', perceptionMapKind: 'normal' }, cap);
    const segOpt = resolveBanana3Options({ ...baseState, bananaTaskMode: 'perception_map', perceptionMapKind: 'segmentation' }, cap);

    expect(depthOpt).toEqual({ bananaTaskMode: 'perception_map', perceptionMapKind: 'depth' });
    expect(normalOpt).toEqual({ bananaTaskMode: 'perception_map', perceptionMapKind: 'normal' });
    expect(segOpt).toEqual({ bananaTaskMode: 'perception_map', perceptionMapKind: 'segmentation' });

    const depthPrompt = applyBanana3PromptModifiers(BANANA3_DEFAULT_PROMPTS.perception_map, depthOpt);
    const normalPrompt = applyBanana3PromptModifiers('', normalOpt);
    const segPrompt = applyBanana3PromptModifiers('保留前景花瓶轮廓', segOpt);

    expect(depthPrompt).toContain('深度图');
    expect(depthPrompt).not.toContain('补充要求');
    expect(normalPrompt).toContain('法线');
    expect(normalPrompt).toContain('RGB');
    expect(segPrompt).toContain('分割');
    expect(segPrompt).toContain('保留前景花瓶轮廓');
  });

  it('Seedream 5.5 支持多图 data[]（b64_json + url）解析与透明背景参数', async () => {
    const cap55 = getModelCapability('seedream', 'doubao-seedream-5-5-260601');
    expect(cap55.supportsTransparentBackground).toBe(true);
    expect(cap55.maxReferenceImages).toBe(10);
    expect(resolveBanana3Options({ ...baseState, transparentBackground: true }, cap55))
      .toEqual({ transparentBackground: true });

    const endpoint: EndpointProfile = {
      id: 'ep-seedream55', name: 'Seedream 5.5', protocol: 'seedream',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKey: 'sk-seedream-test', modelId: 'doubao-seedream-5-5-260601',
    };

    let postBody: Record<string, unknown> | undefined;
    const transport: HttpTransport = {
      async request(req: HttpProxyRequest): Promise<HttpProxyResponse> {
        if (req.method === 'POST') {
          postBody = JSON.parse(req.bodyText ?? '{}') as Record<string, unknown>;
          return {
            status: 200, ok: true, contentType: 'application/json',
            bodyText: JSON.stringify({
              data: [
                { b64_json: PNG_1X1_B64 },
                { url: 'https://cdn.example.com/layer-2.png' },
                { b64_json: PNG_2X1_B64 },
              ],
            }),
          };
        }
        return { status: 200, ok: true, contentType: 'image/png', bodyBase64: PNG_2X1_B64 };
      },
    };

    const result = await createSeedreamProvider(transport).editImage({
      endpoint, baseImage: baseCapture, prompt: '抠出主体保留透明背景', transparentBackground: true,
    });

    expect(postBody?.background).toBe('transparent');
    expect(postBody?.output_format).toBe('png');
    expect(result.imageBase64).toBe(PNG_1X1_B64);
    expect(result.extraImages).toHaveLength(2);
    expect(result.extraImages?.[0]?.imageBase64).toBe(PNG_2X1_B64);
    expect(result.extraImages?.[1]?.imageBase64).toBe(PNG_2X1_B64);
  });

  it('Qwen Image 在 DashScope 原生模式透传 prompt_extend 与 negative_prompt', async () => {
    const cap = getModelCapability('qwen-image', 'qwen-image-3.0');
    expect(cap.supportsPromptExtend).toBe(true);
    expect(cap.supportsNegativePrompt).toBe(true);

    expect(resolveBanana3Options({ ...baseState, qwenPromptExtend: true, qwenNegativePrompt: '  低画质，水印  ' }, cap))
      .toEqual({ promptExtend: true, negativePrompt: '低画质，水印' });
    expect(resolveBanana3Options({ ...baseState, qwenPromptExtend: false, qwenNegativePrompt: '   ' }, cap))
      .toEqual({ promptExtend: false });

    const endpoint: EndpointProfile = {
      id: 'ep-qwen', name: 'Qwen', protocol: 'qwen-image',
      baseUrl: 'https://dashscope.aliyuncs.com/api/v1', apiKey: 'sk-qwen-test', modelId: 'qwen-image-3.0',
    };

    const capturedParams: Record<string, unknown>[] = [];
    const transport: HttpTransport = {
      async request(req: HttpProxyRequest): Promise<HttpProxyResponse> {
        const parsed = JSON.parse(req.bodyText ?? '{}') as { parameters?: Record<string, unknown> };
        if (parsed.parameters) capturedParams.push(parsed.parameters);
        return {
          status: 200, ok: true, contentType: 'application/json',
          bodyText: JSON.stringify({
            output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${PNG_1X1_B64}` }] } }] },
          }),
        };
      },
    };

    const provider = createQwenImageProvider(transport);
    await provider.editImage({
      endpoint, baseImage: baseCapture, prompt: '产品主图精修', promptExtend: true, negativePrompt: '  杂物，模糊  ',
    });
    await provider.editImage({
      endpoint, baseImage: baseCapture, prompt: '产品主图精修', promptExtend: false, negativePrompt: '   ',
    });

    expect(capturedParams[0]).toMatchObject({ prompt_extend: true, negative_prompt: '杂物，模糊' });
    expect(capturedParams[1]?.prompt_extend).toBe(false);
    expect(capturedParams[1]).not.toHaveProperty('negative_prompt');
  });
});
