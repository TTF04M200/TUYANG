import { describe, expect, it, vi } from 'vitest';
import type {
  CapturePayload,
  EndpointProfile,
  HttpProxyRequest,
  HttpProxyResponse,
  ImageEditRequest,
} from '../src/core/types';
import { executeImageEdit } from '../src/webview/core/providers';
import { suggestAdjustablePreset } from '../src/webview/core/providers/preset-ai';
import type { HttpTransport } from '../src/webview/core/providers/base';

const imageBase64 = 'iVBORw0KGgo=';
const apiKey = 'test-image-api-key';

const baseImage: CapturePayload = {
  documentId: 1,
  documentName: '测试画布',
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

function endpoint(
  protocol: EndpointProfile['protocol'],
  baseUrl: string,
  modelId: string,
): EndpointProfile {
  return {
    id: protocol,
    name: protocol,
    protocol,
    baseUrl,
    modelId,
    apiKey,
    customHeaders: { 'X-Workspace': 'illustration' },
  };
}

function edit(profile: EndpointProfile, signal?: AbortSignal): ImageEditRequest {
  return {
    endpoint: profile,
    baseImage,
    prompt: '把背景改成浅蓝色',
    aspectRatio: '1:1',
    resolutionTier: '1K',
    ...(signal ? { signal } : {}),
  };
}

function json(body: unknown, status = 200): HttpProxyResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    contentType: 'application/json',
    bodyText: JSON.stringify(body),
  };
}

function headerValues(req: HttpProxyRequest, name: string): string[] {
  return Object.entries(req.headers)
    .filter(([key]) => key.toLowerCase() === name.toLowerCase())
    .map(([, value]) => value);
}

const google = endpoint(
  'gemini-image',
  'https://generativelanguage.googleapis.com/v1beta/',
  'gemini-2.5-flash-image',
);
const openai = endpoint('openai-image', 'https://relay.example/v1/', 'gpt-image-1');
const seedream = endpoint('seedream', 'https://relay.example/api/v3/', 'seedream-test');

const geminiImage = {
  candidates: [{
    content: { parts: [{ inlineData: { mimeType: 'image/png', data: imageBase64 } }] },
  }],
};
const base64Image = { data: [{ b64_json: imageBase64 }] };

describe('图像编辑线路', () => {
  it.each([true, false])('Nano Banana 3 返回最终图或最后一张思考草图（最终图存在：%s）', async (hasFinal) => {
    const sketch = '/9j/4AAQSkZJRg==';
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({
      candidates: [{ content: { parts: [
        { thought: true, text: '内部分析', inlineData: { data: '/9j/4AAQ' } },
        { thought: true, inline_data: { data: sketch } },
        ...(hasFinal ? [{ text: '已处理背景', inline_data: { data: imageBase64 } }] : []),
      ] } }],
    }));
    const result = await executeImageEdit(edit({ ...google, modelId: 'gemini-nano-banana-3' }), { request });
    expect(result.imageBase64).toBe(hasFinal ? imageBase64 : sketch);
    expect(result.revisedPrompt).toBe(hasFinal ? '已处理背景' : undefined);
  });

  it.each([
    ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'https://dashscope.aliyuncs.com/api/v1'],
    ['https://dashscope-intl.aliyuncs.com/workspace/api/v1', 'https://dashscope-intl.aliyuncs.com/workspace/api/v1'],
    ['https://proxy.example/workspace/api/v1', 'https://proxy.example/workspace/api/v1'],
  ])('Qwen 从 %s 发送多参考图并下载结果', async (baseUrl, nativeBase) => {
    const imageUrl = 'https://cdn.example/result.png';
    const request = vi.fn<HttpTransport['request']>()
      .mockResolvedValueOnce(json({ output: { choices: [{ message: { content: [
        { text: `已完成 ${apiKey}` }, { image: imageUrl },
      ] } }] } }))
      .mockResolvedValueOnce({ status: 200, ok: true, contentType: 'image/png', bodyBase64: imageBase64 });
    const { signal } = new AbortController();
    const req = edit(endpoint('qwen-image', baseUrl, 'qwen-image-3.0'), signal);
    const reference = { base64: '/9j/4AAQSkZJRg==', mimeType: 'image/jpeg' as const };
    const result = await executeImageEdit({
      ...req, aspectRatio: 'Auto', resolutionTier: '2K',
      baseImage: { ...baseImage, capturedWidth: 1600, capturedHeight: 900 },
      referenceImages: [reference, { base64: imageBase64, mimeType: 'image/png' }],
    }, { request });

    const [post, postSignal] = request.mock.calls[0] ?? [];
    expect(post?.url).toBe(`${nativeBase}/services/aigc/multimodal-generation/generation`);
    expect(post?.headers).toMatchObject({ Authorization: `Bearer ${apiKey}`, 'X-Workspace': 'illustration' });
    expect(JSON.parse(post?.bodyText ?? '{}')).toMatchObject({
      model: 'qwen-image-3.0',
      input: { messages: [{ role: 'user', content: [
        { image: `data:image/png;base64,${imageBase64}` },
        { image: `data:image/jpeg;base64,${reference.base64}` },
        { image: `data:image/png;base64,${imageBase64}` },
        { text: req.prompt },
      ] }] },
      parameters: { size: '2048*1152', watermark: false, n: 1 },
    });
    expect(postSignal).toBe(signal);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: imageUrl, method: 'GET', headers: {} }), signal);
    expect(result).toMatchObject({ imageBase64, mimeType: 'image/png' });
    expect(result.revisedPrompt).toContain('已完成');
    expect(result.revisedPrompt).not.toContain(apiKey);
  });

  it('Qwen 百炼 HTTP 失败时脱敏服务错误', async () => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({ message: apiKey }, 401));
    const result = executeImageEdit(edit(endpoint('qwen-image', 'https://dashscope.aliyuncs.com/api/v1', 'qwen-image-3.0')), { request });
    await expect(result).rejects.toThrow();
    await expect(result).rejects.not.toThrow(apiKey);
  });

  it.each([
    { output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${imageBase64}` }] } }] } },
    { data: [{ b64_json: imageBase64 }] },
  ])('Qwen 原生路线可直接读取内联图片 %#', async (payload) => {
    const url = 'https://relay.example/workspace/api/v1/services/aigc/multimodal-generation/generation';
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(payload));
    const req = edit(endpoint('qwen-image', url, 'qwen-image-edit'));
    await expect(executeImageEdit({ ...req, aspectRatio: '9:16' }, { request }))
      .resolves.toMatchObject({ imageBase64, mimeType: 'image/png' });
    expect(request).toHaveBeenCalledTimes(1);
    const [post] = request.mock.calls[0] ?? [];
    expect(post?.url).toBe(url);
    expect(JSON.parse(post?.bodyText ?? '{}')).toMatchObject({ parameters: { size: '576*1024' } });
  });

  it.each([
    {
      profile: google,
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
      response: geminiImage,
      officialGoogle: true,
    },
    {
      profile: { ...google, baseUrl: 'https://relay.example/v1beta/' },
      url: 'https://relay.example/v1beta/models/gemini-2.5-flash-image:generateContent',
      response: geminiImage,
      officialGoogle: false,
    },
    {
      profile: openai,
      url: 'https://relay.example/v1/images/edits',
      response: base64Image,
      officialGoogle: false,
    },
    {
      profile: endpoint('qwen-image', 'https://relay.example/v1', 'qwen-image-edit'),
      url: 'https://relay.example/v1/images/edits',
      response: base64Image,
      officialGoogle: false,
    },
    {
      profile: seedream,
      url: 'https://relay.example/api/v3/images/generations',
      response: base64Image,
      officialGoogle: false,
    },
  ])('$profile.protocol 从 $profile.baseUrl 返回结果图', async ({
    profile, url, response, officialGoogle,
  }) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(response));

    await expect(executeImageEdit(edit(profile), { request })).resolves.toMatchObject({
      imageBase64,
      mimeType: 'image/png',
    });

    const outbound = request.mock.calls.find(([req]) => req.url === url && req.method === 'POST')?.[0];
    if (!outbound) throw new Error(`未请求预期线路 ${url}`);

    expect(headerValues(outbound, 'X-Workspace')).toEqual(['illustration']);
    expect(headerValues(outbound, 'Authorization')).toEqual(officialGoogle ? [] : [`Bearer ${apiKey}`]);
    if (profile.protocol === 'gemini-image') {
      expect(headerValues(outbound, 'x-goog-api-key')).toEqual([apiKey]);
    }
  });

  it.each(['image/png', '', 'application/octet-stream', 'binary/octet-stream'])(
    '通过同一 transport 和 signal 下载 OpenAI 图片，Content-Type 为 %j', async (contentType) => {
      const url = 'https://cdn.example/result.png';
      const { signal } = new AbortController();
      const request = vi.fn<HttpTransport['request']>().mockImplementation(async (req) => {
        if (req.url === url && req.method === 'GET') {
          return { ok: true, status: 200, contentType, bodyBase64: imageBase64 };
        }
        return json({ data: [{ url }] });
      });

      await expect(executeImageEdit(edit(openai, signal), { request })).resolves.toMatchObject({
        imageBase64,
        mimeType: 'image/png',
      });
      expect(request).toHaveBeenCalledWith(expect.objectContaining({ url, method: 'GET' }), signal);
    },
  );

  it('拒绝无图片魔数的通用二进制下载', async () => {
    const request = vi.fn<HttpTransport['request']>()
      .mockResolvedValueOnce(json({ data: [{ url: 'https://cdn.example/result.png' }] }))
      .mockResolvedValueOnce({
        ok: true, status: 200, contentType: 'application/octet-stream', bodyBase64: 'bm90IGFuIGltYWdl',
      });

    await expect(executeImageEdit(edit(openai), { request })).rejects.toThrow();
  });

  it.each([
    { profile: openai, base64: '/9j/4A==', mimeType: 'image/jpeg' },
    { profile: seedream, base64: 'UklGRgAAAABXRUJQ', mimeType: 'image/webp' },
  ])('$profile.protocol 根据 b64_json 的内容返回 $mimeType', async ({ profile, base64, mimeType }) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({ data: [{ b64_json: base64 }] }));

    await expect(executeImageEdit(edit(profile), { request })).resolves.toMatchObject({ mimeType });
  });

  it('Seedream 开启透明背景时附带 background=transparent 与 output_format=png', async () => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(base64Image));
    const seedream5 = endpoint('seedream', 'https://relay.example/api/v3/', 'doubao-seedream-5-5-260601');
    await executeImageEdit({ ...edit(seedream5), transparentBackground: true }, { request });
    const body = JSON.parse(request.mock.calls[0]?.[0].bodyText ?? '{}');
    expect(body).toMatchObject({ background: 'transparent', output_format: 'png' });

    request.mockClear();
    await executeImageEdit(edit(seedream5), { request });
    const opaqueBody = JSON.parse(request.mock.calls[0]?.[0].bodyText ?? '{}');
    expect(opaqueBody.background).toBeUndefined();
    expect(opaqueBody.output_format).toBeUndefined();
  });

  it.each([
    { candidates: [{ finishReason: 'SAFETY' }] },
    { promptFeedback: { blockReason: 'SAFETY' } },
  ])('Gemini 安全策略拦截时给出中文提示 %#', async (response) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(response));

    await expect(executeImageEdit(edit(google), { request })).rejects.toThrow(/安全|拦截/u);
  });

  it.each([401, 429, 500])('HTTP %i 给出中文错误并隐藏 Key', async (status) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({
      error: { message: `Upstream rejected Bearer ${apiKey}` },
    }, status));

    const result = executeImageEdit(edit(openai), { request });
    await expect(result).rejects.toThrow(/[\u4e00-\u9fff]/u);
    await expect(result).rejects.not.toThrow(apiKey);
  });

  it('正在请求时取消会以 AbortError 结束', async () => {
    const controller = new AbortController();
    const request = vi.fn<HttpTransport['request']>().mockImplementation((_req, signal) =>
      new Promise<HttpProxyResponse>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    );

    const result = executeImageEdit(edit(openai, controller.signal), { request });
    const aborted = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    controller.abort();
    await aborted;
  });

  it('生图请求不设前端硬超时，超过 180 秒后仍可正常等到上游返回', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockImplementation(
        () => new Promise<Response>((resolve) => {
          setTimeout(() => resolve(new Response(JSON.stringify(geminiImage))), 300_000);
        }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const pending = executeImageEdit(edit(google));
      await vi.advanceTimersByTimeAsync(300_000);
      await expect(pending).resolves.toMatchObject({ imageBase64, mimeType: 'image/png' });
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('AI 可调预设拆分', () => {
  it.each([false, true])('提取带前后解释文字的预设 JSON（代码块：%s）', async (fenced) => {
    const template = '保留主体，背景使用 "浅蓝色}"。';
    const definition = { version: 2, format: 'text', template, parameters: [] };
    const payload = JSON.stringify({ name: '背景调整', definition });
    const body = fenced ? ['```json', payload, '```'].join('\n') : payload;
    const content = ['下面是建议 {示例}：', body, '可按需调整。'].join('\n');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content } }],
    })));
    vi.stubGlobal('fetch', fetch);
    try {
      const profile = endpoint('openai-chat', 'https://relay.example', 'chat-test');
      await expect(suggestAdjustablePreset({ endpoint: profile, sourcePrompt: template }))
        .resolves.toMatchObject({ name: '背景调整', definition });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
