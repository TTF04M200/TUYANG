import type { EndpointProfile, HttpProxyRequest, HttpProxyResponse, ProviderProtocol } from '@core/types';
import { describe, expect, it, vi } from 'vitest';
import { parseAndMigrateConfig } from '../src/webview/core/preset-loader';
import type { HttpTransport } from '../src/webview/core/providers/base';
import {
  fetchAvailableModels,
  inferProtocolFromBaseUrl,
  inferProtocolFromModelId,
  resolveEndpointModelProtocol,
} from '../src/webview/core/providers/model-discovery';
import { useConfigStore } from '../src/webview/store/useConfigStore';

vi.mock('../src/webview/core/rpc-client', () => ({
  hostRpc: {
    loadConfig: vi.fn(async () => null),
    saveConfig: vi.fn(async () => undefined),
    httpRequest: vi.fn(),
    httpAbort: vi.fn(),
  },
  isUxpHostConnected: vi.fn(() => false),
}));

const apiKey = 'test-secret-model-discovery-key';
const relay = 'https://relay.example.com';
const google = 'https://generativelanguage.googleapis.com';
const anthropic = 'https://api.anthropic.com';

function jsonResponse(status: number, payload: object): HttpProxyResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    contentType: 'application/json',
    bodyText: JSON.stringify(payload),
  };
}

describe('API 拉取模型与协议匹配', () => {
  it('生图 API 拉取列表只保留图像模型（排除对话和视频），并按协议匹配', async () => {
    const expectedImages = [
      'Krea-2',
      'doubao-seedream-4-0',
      'flux-kontext-pro',
      'flux-pro',
      'gemini-2.5-flash-image-preview',
      'gpt-image-1',
      'grok-2-image',
      'jimeng-3.0',
      'nano-banana-pro',
      'qwen-image',
    ];
    const mixedFromRelay = [
      ...expectedImages,
      'gpt-4o-mini',
      'claude-3-7-sonnet',
      'gemini-2.5-pro',
      'muse-1',
      'deepseek-r1',
      'sora-2',
      'veo-3',
      'kling-v2',
      'seedance-2.0',
      'wanx-2.1-t2v',
      'text-embedding-3-large',
      'whisper-1',
    ];
    const request = vi.fn<HttpTransport['request']>(async (req: HttpProxyRequest) => {
      if (req.url === `${relay}/v1/models`) {
        const ids = [...mixedFromRelay].reverse().concat(' models/gpt-image-1 ', ' ');
        return jsonResponse(200, { data: ids.map((id) => ({ id })) });
      }
      return jsonResponse(404, {});
    });
    const cases: ReadonlyArray<readonly [ProviderProtocol, string[]]> = [
      ['gemini-image', ['gemini-2.5-flash-image-preview', 'nano-banana-pro']],
      ['openai-image', ['Krea-2', 'flux-kontext-pro', 'flux-pro', 'gpt-image-1', 'grok-2-image']],
      ['seedream', ['doubao-seedream-4-0', 'jimeng-3.0']],
      ['qwen-image', ['qwen-image']],
    ];

    for (const [protocol, matched] of cases) {
      await expect(fetchAvailableModels({ protocol, baseUrl: relay, apiKey }, { request }))
        .resolves.toEqual({ matched, all: expectedImages, sourceUrl: `${relay}/v1/models` });
    }

    const chatResult = await fetchAvailableModels(
      { protocol: 'openai-chat', baseUrl: relay, apiKey },
      { request },
    );
    expect(chatResult.all).toEqual([
      'claude-3-7-sonnet',
      'deepseek-r1',
      'gemini-2.5-pro',
      'gpt-4o-mini',
      'muse-1',
    ]);
    expect(chatResult.matched).toEqual([
      'claude-3-7-sonnet',
      'deepseek-r1',
      'gpt-4o-mini',
      'muse-1',
    ]);
  });

  it('从百炼兼容接口拉取模型，并按图像和对话用途过滤', async () => {
    const origin = 'https://dashscope.aliyuncs.com';
    const baseUrl = `${origin}/api/v1`;
    const sourceUrl = `${origin}/compatible-mode/v1/models`;
    const images = ['qwen-image-2.0-pro', 'qwen-image-3.0', 'qwen-image-edit', 'wan2.6-image', 'z-image-turbo'];
    const chat = ['qwen-plus', 'qwq-plus'];
    const { signal } = new AbortController();
    const request = vi.fn<HttpTransport['request']>(async ({ url, headers }) =>
      url === sourceUrl && headers.Authorization === `Bearer ${apiKey}`
        ? jsonResponse(200, { data: [...images, ...chat, 'wan2.6-t2v', 'qwen-embedding'].map((id) => ({ id })) })
        : jsonResponse(404, {}),
    );

    for (const scope of ['image', 'chat'] as const) {
      const protocol = inferProtocolFromBaseUrl(baseUrl, scope);
      expect(protocol).toBe(scope === 'image' ? 'qwen-image' : 'openai-chat');
      const models = scope === 'image' ? images : chat;
      await expect(fetchAvailableModels({ protocol, baseUrl, apiKey, signal }, { request }))
        .resolves.toEqual({ matched: models, all: models, sourceUrl });
    }
    expect(request).toHaveBeenNthCalledWith(1, expect.objectContaining({ url: sourceUrl }), signal);
  });

  it('Gemini 官方使用原生认证，中转站原生接口失败时自动回退 /v1/models', async () => {
    const request = vi.fn<HttpTransport['request']>(async (req: HttpProxyRequest) => {
      if (req.url === `${google}/v1beta/models`) {
        return jsonResponse(200, {
          models: [{ name: 'models/imagen-4.0-generate-001' }],
        });
      }
      if (req.url === `${relay}/v1/models`) {
        return jsonResponse(200, { data: [{ id: 'gemini-2.5-pro' }] });
      }
      return jsonResponse(404, {});
    });

    await expect(fetchAvailableModels(
      { protocol: 'gemini-image', baseUrl: google, apiKey },
      { request },
    )).resolves.toEqual({
      all: ['imagen-4.0-generate-001'],
      matched: ['imagen-4.0-generate-001'],
      sourceUrl: `${google}/v1beta/models`,
    });

    await expect(fetchAvailableModels(
      { protocol: 'gemini-chat', baseUrl: relay, apiKey },
      { request },
    )).resolves.toEqual({
      all: ['gemini-2.5-pro'],
      matched: ['gemini-2.5-pro'],
      sourceUrl: `${relay}/v1/models`,
    });

    expect(request.mock.calls.map(([req]) => ({
      url: req.url,
      headers: req.headers,
    }))).toEqual([
      { url: `${google}/v1beta/models`, headers: { 'x-goog-api-key': apiKey } },
      {
        url: `${relay}/v1beta/models`,
        headers: { 'x-goog-api-key': apiKey, Authorization: `Bearer ${apiKey}` },
      },
      { url: `${relay}/v1/models`, headers: { Authorization: `Bearer ${apiKey}` } },
    ]);
  });

  it('Anthropic 官方使用原生认证拉取模型，中转站支持回退 Bearer 并按域名智能路由对话协议', async () => {
    const request = vi.fn<HttpTransport['request']>(async (req: HttpProxyRequest) => {
      if (req.url === `${anthropic}/v1/models` && req.headers['x-api-key'] === apiKey) {
        return jsonResponse(200, { data: [{ id: 'claude-sonnet-4-5' }, { id: 'claude-opus-4' }] });
      }
      if (req.url === `${relay}/v1/models` && req.headers.Authorization === `Bearer ${apiKey}`) {
        return jsonResponse(200, { data: [{ id: 'claude-sonnet-4-5' }, { id: 'muse-pro' }] });
      }
      return jsonResponse(401, { error: { message: 'unauthorized' } });
    });

    await expect(fetchAvailableModels(
      { protocol: 'anthropic-chat', baseUrl: anthropic, apiKey },
      { request },
    )).resolves.toEqual({
      all: ['claude-opus-4', 'claude-sonnet-4-5'],
      matched: ['claude-opus-4', 'claude-sonnet-4-5'],
      sourceUrl: `${anthropic}/v1/models`,
    });

    await expect(fetchAvailableModels(
      { protocol: 'anthropic-chat', baseUrl: relay, apiKey },
      { request },
    )).resolves.toEqual({
      all: ['claude-sonnet-4-5', 'muse-pro'],
      matched: ['claude-sonnet-4-5'],
      sourceUrl: `${relay}/v1/models`,
    });

    const officialClaude: EndpointProfile = {
      id: 'claude-official', name: 'Claude 官方', protocol: 'openai-chat',
      baseUrl: anthropic, apiKey, modelId: 'claude-sonnet-4-5',
    };
    const relayChat: EndpointProfile = {
      id: 'relay-chat', name: '聚合对话', protocol: 'openai-chat',
      baseUrl: relay, apiKey, modelId: 'gpt-4o-mini',
    };
    expect(resolveEndpointModelProtocol(officialClaude, 'claude-sonnet-4-5')).toBe('anthropic-chat');
    expect(resolveEndpointModelProtocol(relayChat, 'claude-sonnet-4-5')).toBe('openai-chat');
    expect(resolveEndpointModelProtocol(relayChat, 'gemini-2.5-pro')).toBe('gemini-chat');
    expect(resolveEndpointModelProtocol(relayChat, 'muse-pro')).toBe('openai-chat');
  });

  it('按用途自动识别 Nano Banana / GPT / Seedream 与对话协议', () => {
    const cases: ReadonlyArray<readonly [string, 'image' | 'chat', ProviderProtocol | null, string?]> = [
      ['Models/Nano-Banana-Pro', 'image', 'gemini-image'],
      ['gemini-nano-banana-3', 'image', 'gemini-image'],
      ['nano-banana-3', 'image', 'gemini-image'],
      ['banana3', 'image', 'gemini-image'],
      ['banana-3', 'image', 'gemini-image'],
      ['banana-pro', 'image', 'gemini-image'],
      ['gemini-3.1-flash-image', 'image', 'gemini-image'],
      ['gemini-3-pro-image', 'image', 'gemini-image'],
      ['banana-3-video', 'image', null],
      ['banana3', 'chat', null],
      ['gemini-2.5-flash-image-preview', 'image', 'gemini-image'],
      ['gpt-image-1', 'image', 'openai-image'],
      ['flux-kontext-pro', 'image', 'openai-image'],
      ['ideogram-v3', 'image', 'openai-image'],
      ['recraft-v3', 'image', 'openai-image'],
      ['sdxl-turbo', 'image', 'openai-image'],
      ['doubao-seedream-4-0', 'image', 'seedream'],
      ['jimeng-3.0', 'image', 'seedream'],
      ['models/Gemini-2.5-Pro', 'chat', 'gemini-chat'],
      ['claude-sonnet-4-5', 'chat', 'anthropic-chat', anthropic],
      ['claude-sonnet-4-5', 'chat', 'openai-chat', relay],
      ['gpt-4o-mini', 'chat', 'openai-chat'],
      ['o3-mini', 'chat', 'openai-chat'],
      ['muse-1', 'chat', 'openai-chat'],
      ['deepseek-r1', 'chat', 'openai-chat'],
      ['gemini-2.5-flash-image-preview', 'chat', null],
      ['gpt-image-1', 'chat', null],
      ['qwen-image', 'chat', null],
      ['sora-2', 'image', null],
      ['text-embedding-3-large', 'chat', null],
      ['gpt-4o-mini', 'image', null],
    ];

    for (const [id, scope, expected, baseUrl] of cases) {
      expect(inferProtocolFromModelId(id, scope, baseUrl), `${scope}: ${id}`).toBe(expected);
    }
  });

  it('收到 HTTP 401 时返回中文错误且不泄漏 API Key', async () => {
    const request = vi.fn<HttpTransport['request']>(async () =>
      jsonResponse(401, {
        error: { message: `Invalid API key: ${apiKey}` },
      }),
    );
    const result = fetchAvailableModels(
      { protocol: 'openai-chat', baseUrl: relay, apiKey },
      { request },
    );

    await expect(result).rejects.toThrow(/[\u3400-\u9fff]/);
    await expect(result).rejects.not.toThrow(apiKey);
  });

  it('切换同一中转站下的多个已启用模型时自动路由对应协议', async () => {
    const previousConfig = useConfigStore.getState().config;
    const enabledModels = ['gpt-image-2', 'nano-banana-pro', 'doubao-seedream-4-0', 'qwen-image-3.0'];
    const relayEndpoint: EndpointProfile = {
      id: 'multi-model-relay',
      name: '多模型中转站',
      protocol: 'openai-image',
      baseUrl: relay,
      apiKey,
      modelId: 'gpt-image-2',
      enabledModels,
    };
    useConfigStore.setState({
      config: { ...previousConfig, endpoints: [relayEndpoint], activeEndpointId: relayEndpoint.id },
    });

    try {
      const routes = [
        ['gpt-image-2', 'openai-image'],
        ['nano-banana-pro', 'gemini-image'],
        ['doubao-seedream-4-0', 'seedream'],
        ['qwen-image-3.0', 'qwen-image'],
      ] as const;
      for (const [modelId, protocol] of routes) {
        await useConfigStore.getState().setEndpointActiveModel(relayEndpoint.id, modelId);
        const updated = useConfigStore.getState().config.endpoints.find((item) => item.id === relayEndpoint.id);
        expect(updated).toMatchObject({ modelId, protocol, enabledModels });
      }
    } finally {
      useConfigStore.setState({ config: previousConfig });
    }
  });

  it('导入配置时保留多模型字段，并向后兼容旧版单模型配置', () => {
    const baseConfig = useConfigStore.getState().config;
    const legacyEndpoint: EndpointProfile = {
      id: 'legacy-ep',
      name: '旧版单模型',
      protocol: 'openai-image',
      baseUrl: relay,
      apiKey,
      modelId: 'gpt-image-1',
    };
    const multiEndpoint: EndpointProfile = {
      ...legacyEndpoint,
      id: 'multi-ep',
      protocol: 'qwen-image',
      modelId: 'qwen-image-edit',
      enabledModels: ['gpt-image-2', 'nano-banana-pro', 'doubao-seedream-4-0', 'qwen-image-edit'],
      modelProtocols: {
        'gpt-image-2': 'openai-image',
        'nano-banana-pro': 'gemini-image',
        'doubao-seedream-4-0': 'seedream',
        'qwen-image-edit': 'qwen-image',
      },
    };

    const anthropicEndpoint: EndpointProfile = {
      id: 'anthropic-ep',
      name: 'Claude 官方',
      protocol: 'anthropic-chat',
      baseUrl: anthropic,
      apiKey,
      modelId: 'claude-sonnet-4-5',
    };

    const imported = parseAndMigrateConfig(
      JSON.stringify({ ...baseConfig, endpoints: [multiEndpoint, anthropicEndpoint] }),
    );
    expect(imported.ok).toBe(true);
    if (!imported.ok) throw new Error(imported.error);
    expect(imported.config.endpoints.find((e) => e.id === 'multi-ep')).toMatchObject(multiEndpoint);
    expect(imported.config.endpoints.find((e) => e.id === 'anthropic-ep')).toMatchObject(anthropicEndpoint);

    const legacy = parseAndMigrateConfig(JSON.stringify({ ...baseConfig, endpoints: [legacyEndpoint] }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) throw new Error(legacy.error);
    expect(legacy.config.endpoints.find((e) => e.id === 'legacy-ep')).toMatchObject(legacyEndpoint);
  });
});
