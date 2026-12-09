import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CopilotAttachment,
  CopilotMessage,
  CopilotPlanCard,
} from '../src/core/copilot-types';
import type { EndpointProfile, HttpProxyResponse } from '../src/core/types';
import { defaultHttpTransport, type HttpTransport } from '../src/webview/core/providers/base';
import { parseCopilotResponse, sendCopilotChat } from '../src/webview/core/providers/chat-copilot';
import { useConfigStore } from '../src/webview/store/useConfigStore';
import { useCopilotStore } from '../src/webview/store/useCopilotStore';
import { resolveHandoffEndpoint } from '../src/webview/store/workbenchHelpers';

const apiKey = 'test-copilot-api-key';
const prompt = '保留原构图，把背景改成浅蓝色';
const userText = '根据参考图给画布配色';
const reply = '建议保留原构图，调整背景颜色。';
const canvas = 'iVBORw0KGgo=';
const reference = '/9j/4AAQSkZJRg==';

function endpoint(protocol: EndpointProfile['protocol'], baseUrl: string): EndpointProfile {
  return { id: protocol, name: protocol, protocol, baseUrl, modelId: 'test-model', apiKey };
}

function json(body: unknown, status = 200): HttpProxyResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    contentType: 'application/json',
    bodyText: JSON.stringify(body),
  };
}

function fenced(plan: Pick<CopilotPlanCard, 'prompt'>, extra: Record<string, unknown> = {}): string {
  return `${reply}\n\n\`\`\`json\n${JSON.stringify({ ...plan, ...extra })}\n\`\`\``;
}

const openai = endpoint('openai-chat', 'https://relay.example/v1');
const google = endpoint('gemini-chat', 'https://generativelanguage.googleapis.com/v1beta');
const relayGemini = { ...google, baseUrl: 'https://relay.example/v1beta' };
const anthropic = endpoint('anthropic-chat', 'https://api.anthropic.com');
const history: CopilotMessage[] = [];
const attachments: CopilotAttachment[] = [
  {
    id: 'canvas-1',
    kind: 'canvas',
    label: '当前画布',
    imageBase64: canvas,
    previewBase64: canvas,
    mimeType: 'image/png',
    width: 1024,
    height: 1024,
  },
  {
    id: 'reference-1',
    kind: 'reference',
    label: '配色参考',
    imageBase64: reference,
    previewBase64: reference,
    mimeType: 'image/jpeg',
    width: 512,
    height: 512,
  },
];

const openaiReply = { choices: [{ message: { content: fenced({ prompt }) } }] };
const geminiReply = { candidates: [{ content: { parts: [{ text: fenced({ prompt }) }] } }] };
const anthropicReply = { content: [{ type: 'text', text: fenced({ prompt }) }] };

describe('视觉 Copilot', () => {
  it.each(['/api/v1', '/compatible-mode/v1/'])('百炼 %s 走兼容对话接口并返回 Qwen 生图方案', async (path) => {
    const origin = 'https://dashscope.aliyuncs.com';
    const profile = { ...endpoint('openai-chat', origin + path), modelId: 'qwen-vl-plus' };
    const { signal } = new AbortController();
    const content = fenced({ prompt }, { recommendedProtocol: 'qwen-image' });
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({ choices: [{ message: { content } }] }));
    const result = await sendCopilotChat({ endpoint: profile, history, userText, attachments, signal }, { request });
    expect(request).toHaveBeenCalledWith(expect.objectContaining({
      url: `${origin}/compatible-mode/v1/chat/completions`,
      headers: expect.objectContaining({ Authorization: `Bearer ${apiKey}` }),
    }), signal);
    expect(result).toMatchObject({ text: reply, planCard: { prompt, recommendedProtocol: 'qwen-image' } });
  });

  it.each([true, false])('Gemini 副驾驶优先解析正式回复（正式回复存在：%s）', async (hasFinal) => {
    const parts = hasFinal
      ? [{ thought: true, text: '内部分析' }, { text: fenced({ prompt }) }]
      : [{ thought: true, text: fenced({ prompt }) }];
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json({
      candidates: [{ content: { parts } }],
    }));
    const result = await sendCopilotChat({ endpoint: google, history, userText, attachments }, { request });
    expect(result).toMatchObject({ text: reply, planCard: { prompt } });
  });

  it.each([
    { profile: openai, response: openaiReply, authMode: 'bearer' as const },
    { profile: google, response: geminiReply, authMode: 'google' as const },
    { profile: relayGemini, response: geminiReply, authMode: 'bearer' as const },
    { profile: anthropic, response: anthropicReply, authMode: 'anthropic' as const },
  ])('$profile.protocol 在 $profile.baseUrl 携带画布和参考图并返回方案卡', async ({
    profile, response, authMode,
  }) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(response));

    const result = await sendCopilotChat({ endpoint: profile, history, userText, attachments }, { request });

    expect(result).toMatchObject({ text: reply, planCard: { prompt } });

    const outbound = request.mock.calls.find(([req]) => req.method === 'POST')?.[0];
    if (!outbound) throw new Error('未发出视觉对话请求');

    expect(outbound.bodyText).toContain(userText);
    expect(outbound.bodyText).toContain(canvas);
    expect(outbound.bodyText).toContain(reference);

    const headers = new Map(Object.entries(outbound.headers).map(
      ([name, value]) => [name.toLowerCase(), value] as const,
    ));
    if (authMode === 'bearer') {
      expect(headers.get('authorization')).toBe(`Bearer ${apiKey}`);
    } else if (authMode === 'google') {
      expect(headers.get('authorization')).toBeUndefined();
      expect(headers.get('x-goog-api-key')).toBe(apiKey);
    } else {
      expect(outbound.url).toBe('https://api.anthropic.com/v1/messages');
      expect(headers.get('authorization')).toBeUndefined();
      expect(headers.get('x-api-key')).toBe(apiKey);
      expect(headers.get('anthropic-version')).toBe('2023-06-01');
    }
  });

  it('解析 fenced JSON，从展示文本移除代码块并清洗非法建议', () => {
    const result = parseCopilotResponse(fenced({ prompt }, {
      recommendedMode: 'invalid-mode',
      recommendedProtocol: 'invalid-protocol',
    }));

    expect(result.text).toBe(reply);
    expect(result.planCard).toMatchObject({ prompt });
    expect(result.planCard?.recommendedMode).toBeUndefined();
    expect(result.planCard?.recommendedProtocol).toBeUndefined();
  });

  it('方案 JSON 损坏时从提示词行提取方案', () => {
    const result = parseCopilotResponse(
      `${reply}\n\n\`\`\`json\n{"prompt":\n\`\`\`\n\n提示词：${prompt}`,
    );

    expect(result.planCard).toMatchObject({ prompt });
  });

  it('纯对话保留文本且不生成方案卡', () => {
    const text = '你想先处理背景还是主体？';

    expect(parseCopilotResponse(text)).toEqual({ text, planCard: null });
  });

  it.each([
    {
      label: 'Gemini SAFETY',
      profile: google,
      response: json({
        promptFeedback: { blockReason: 'SAFETY', blockReasonMessage: `Rejected ${apiKey}` },
      }),
      message: /安全|拦截/u,
    },
    {
      label: 'Anthropic HTTP 401',
      profile: anthropic,
      response: json({ error: { message: `Invalid x-api-key ${apiKey}` } }, 401),
      message: /[\u4e00-\u9fff]/u,
    },
    ...[401, 429, 500].map((status) => ({
      label: `HTTP ${status}`,
      profile: openai,
      response: json({ error: { message: `Upstream rejected Bearer ${apiKey}` } }, status),
      message: /[\u4e00-\u9fff]/u,
    })),
  ])('$label 给出中文提示并隐藏 Key', async ({ profile, response, message }) => {
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(response);
    const result = sendCopilotChat({
      endpoint: profile, history, userText, attachments: [],
    }, { request });

    await expect(result).rejects.toThrow(message);
    await expect(result).rejects.not.toThrow(apiKey);
  });

  it('视觉对话进行中取消会以 AbortError 结束', async () => {
    const controller = new AbortController();
    const request = vi.fn<HttpTransport['request']>().mockImplementation((_req, signal) =>
      new Promise<HttpProxyResponse>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    );
    const result = sendCopilotChat({
      endpoint: openai,
      history,
      userText,
      attachments,
      signal: controller.signal,
    }, { request });

    const aborted = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    controller.abort();
    await aborted;
  });

  it('仅在当前线路无 Key 且推荐线路已配 Key 时切换线路', () => {
    const selected = endpoint('openai-image', 'https://images.example/v1');
    const recommended = endpoint('gemini-image', 'https://images.example/v1beta');
    const unconfigured = { ...selected, apiKey: '' };
    const recommendationWithoutKey = { ...recommended, apiKey: '' };

    expect(resolveHandoffEndpoint([selected, recommended], selected, 'gemini-image'))
      .toMatchObject({ id: selected.id, apiKey: selected.apiKey });

    expect(resolveHandoffEndpoint([unconfigured, recommended], unconfigured, 'gemini-image'))
      .toMatchObject({ id: recommended.id, apiKey: recommended.apiKey });

    expect(resolveHandoffEndpoint(
      [unconfigured, recommendationWithoutKey], unconfigured, 'gemini-image',
    )?.id).not.toBe(recommendationWithoutKey.id);
  });
});

describe('Copilot message actions', () => {
  const originalConfig = useConfigStore.getState().config;

  beforeEach(() => {
    useConfigStore.setState({
      config: { ...originalConfig, endpoints: [openai], activeChatEndpointId: openai.id },
    });
    useCopilotStore.getState().clearConversation();
  });

  afterEach(() => {
    useCopilotStore.getState().clearConversation();
    useConfigStore.setState({ config: originalConfig });
    vi.restoreAllMocks();
  });

  it('restores sent text and images to the composer', async () => {
    vi.spyOn(defaultHttpTransport, 'request').mockResolvedValue(json(openaiReply));
    useCopilotStore.setState({ inputText: userText, draftAttachments: attachments.slice() });
    await useCopilotStore.getState().sendMessage();
    const [sent] = useCopilotStore.getState().messages;
    expect(sent?.role).toBe('user');
    if (!sent) throw new Error('User message was not sent');

    useCopilotStore.getState().setInputText('An edited draft');
    for (const attachment of attachments) {
      useCopilotStore.getState().removeAttachment(attachment.id);
    }
    useCopilotStore.getState().restoreMessageToInput(sent.id);

    expect(useCopilotStore.getState()).toMatchObject({
      inputText: userText,
      draftAttachments: attachments,
    });
  });

  it('replaces the latest error with a reply and keeps one user bubble', async () => {
    vi.spyOn(defaultHttpTransport, 'request')
      .mockResolvedValueOnce(json({ error: { message: 'Temporarily unavailable' } }, 500))
      .mockResolvedValueOnce(json(openaiReply));
    useCopilotStore.getState().setInputText(userText);
    await useCopilotStore.getState().sendMessage();

    const [sent, failed] = useCopilotStore.getState().messages;
    expect(sent?.role).toBe('user');
    expect(failed?.error).toBeTruthy();
    if (!sent) throw new Error('User message was not sent');

    const draft = 'A separate draft';
    useCopilotStore.getState().setInputText(draft);
    await useCopilotStore.getState().resendMessage(sent.id);

    const { messages, inputText } = useCopilotStore.getState();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ id: sent.id, role: 'user', text: userText });
    expect(messages[1]).toMatchObject({ role: 'assistant', text: reply });
    expect(messages[1]?.error).toBeUndefined();
    expect(inputText).toBe(draft);
  });
});
