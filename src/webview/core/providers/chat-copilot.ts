// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { stripBase64DataUrlPrefix } from '@core/base64';
import { IMAGE_PROTOCOL_LIST, isImageProviderProtocol } from '@core/model-registry';
import type {
  CaptureMode, ChatCopilotRequest, ChatCopilotResult,
  CopilotAttachment, CopilotPlanCard, ImageProviderProtocol,
} from '@core/types';
import { defaultHttpTransport, normalizeBaseUrl, parseHttpError, redactApiKey, type HttpTransport } from './base';
import { openAiChatUrl } from './dashscope';
import { mergeHeaders, nextRequestId, validateEndpoint } from './gateway';
export const COPILOT_SYSTEM_PROMPT = [
  '你是摄影与 Cosplay 修图副驾驶。分析附带的画布/选区与参考图，结合用户需求给出可执行修图方案。',
  '先用 1–3 句简洁中文说明思路，再输出一个 ```json 代码块，包含字段：',
  '{"title":"方案标题","summary":"一句话摘要","prompt":"完整可执行修图提示词","keepItems":["需保留细节"],',
  '"recommendedMode":"selection_padded|full_canvas|active_layer",',
  `"recommendedProtocol":"${IMAGE_PROTOCOL_LIST.join('|')}",`,
  '"enableColorFix":true,"preserveHighFreqTexture":false}。',
  '枚举字段仅填其一，提示词须明确修改目标与需要保留的主体特征。',
].join('\n');
type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const makeSummary = (prompt: string): string =>
  (prompt.split(/[。！？.!?\n]/)[0]?.trim() || prompt).slice(0, 100);

function makePlan(value: JsonObject): CopilotPlanCard | null {
  const prompt = nonEmptyString(value.prompt);
  if (!prompt) return null;
  const keepItems = Array.isArray(value.keepItems)
    ? [...new Set(value.keepItems
      .map((item: unknown) => nonEmptyString(item))
      .filter((item: string | undefined): item is string => item !== undefined))].slice(0, 6)
    : [];
  const plan: CopilotPlanCard = {
    id: nextRequestId('plan'),
    title: nonEmptyString(value.title) ?? 'AI 修图方案',
    summary: nonEmptyString(value.summary) ?? makeSummary(prompt),
    prompt,
    keepItems,
  };
  const mode = value.recommendedMode;
  if (mode === 'selection_padded' || mode === 'full_canvas' || mode === 'active_layer') plan.recommendedMode = mode;
  const proto = value.recommendedProtocol;
  if (typeof proto === 'string' && isImageProviderProtocol(proto)) plan.recommendedProtocol = proto;
  if (typeof value.enableColorFix === 'boolean') plan.enableColorFix = value.enableColorFix;
  if (typeof value.preserveHighFreqTexture === 'boolean') plan.preserveHighFreqTexture = value.preserveHighFreqTexture;
  return plan;
}

function parsePlanJson(text: string): CopilotPlanCard | null {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? makePlan(value) : null;
  } catch {
    return null;
  }
}

function findJsonObject(text: string): { start: number; end: number; plan: CopilotPlanCard } | null {
  for (let start = 0; start < text.length; start += 1) {
    if (text[start] !== '{') continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < text.length; index += 1) {
      const char = text[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
      } else if (char === '"') {
        inString = true;
      } else if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          const plan = parsePlanJson(text.slice(start, index + 1));
          if (plan) return { start, end: index + 1, plan };
          break;
        }
      }
    }
  }
  return null;
}

export function parseCopilotResponse(
  rawText: string,
): { text: string; planCard: CopilotPlanCard | null } {
  const trimmed = rawText.trim();
  const fences = /```[ \t]*(?:json)?[ \t]*\r?\n?([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fences.exec(rawText)) !== null) {
    const plan = parsePlanJson(match[1] ?? '');
    if (plan) {
      const visible = `${rawText.slice(0, match.index)}${rawText.slice(match.index + match[0].length)}`.trim();
      return { text: visible || plan.summary, planCard: plan };
    }
  }

  const embedded = findJsonObject(rawText);
  if (embedded) {
    const visible = `${rawText.slice(0, embedded.start)}${rawText.slice(embedded.end)}`.trim();
    return { text: visible || embedded.plan.summary, planCard: embedded.plan };
  }

  const section = /(?:^|\n)\s*(?:修图提示词|提示词|prompt)\s*[:：]\s*([\s\S]+)/i.exec(trimmed);
  if (section) {
    const prompt = section[1]?.trim();
    const plan = prompt ? makePlan({ prompt }) : null;
    if (plan) {
      const visible = trimmed.slice(0, section.index).trim();
      return { text: visible || plan.summary, planCard: plan };
    }
  }

  const actionable = /保留|修正|替换|光影|肤色|背景|质感|局部|重绘|细节|服装|发丝/;
  const sentences = trimmed.split(/[。！？.!?\n]+/).filter((part) => part.trim().length > 0);
  if (trimmed.length >= 28 && sentences.length >= 2 && actionable.test(trimmed) && !/[?？]\s*$/.test(trimmed)) {
    const plan = makePlan({ prompt: trimmed });
    if (plan) return { text: plan.summary, planCard: plan };
  }
  return { text: trimmed, planCard: null };
}

function inferCaptureMode(attachments: ReadonlyArray<CopilotAttachment>): CaptureMode {
  const mode = attachments.find((item) => item.kind === 'canvas')?.capture?.mode;
  return mode === 'selection_padded' || mode === 'active_layer' ? mode : 'full_canvas';
}

export function buildOfflineDemoCopilotResult(
  userText: string,
  attachments: ReadonlyArray<CopilotAttachment>,
): ChatCopilotResult {
  const request = userText.trim();
  const hasCanvas = attachments.some((item) => item.kind === 'canvas');
  const hasReference = attachments.some((item) => item.kind === 'reference');
  const mode = inferCaptureMode(attachments);
  const portrait = /皮肤|肤色|人像|人物|面部|纹理|质感|发丝/i.test(request);
  const edits: string[] = [];
  if (/皮肤|肤色|人像|人物|面部/i.test(request)) edits.push('自然修正肤色与瑕疵，保留真实毛孔与面部轮廓');
  if (/光影|光线|明暗|灯光/i.test(request)) edits.push('统一主体与环境光影层次，保持光线方向自然');
  if (/背景|去杂物|杂物/i.test(request)) edits.push('清理背景杂物并保持自然景深与透视关系');
  if (/服饰|服装|cos|道具/i.test(request)) edits.push('细化服饰与道具材质细节，保持角色造型一致');
  if (edits.length === 0) edits.push('按用户意图精细修整画面，保持主体与整体风格自然一致');
  if (hasReference) edits.push('参考附图的色调、质感与造型细节，不改变主体身份');
  if (mode === 'selection_padded') edits.push('重点处理选区内容，确保边缘与周围画面无缝过渡');
  if (mode === 'active_layer') edits.push('重点处理当前图层，保持与其他图层的光色统一');
  const keepItems = ['主体身份与构图', '自然细节与透视关系'];
  if (/服饰|服装|cos|道具/i.test(request)) keepItems.push('服饰与道具关键造型');
  if (portrait) keepItems.push('皮肤纹理与发丝细节');
  const modeLabel = mode === 'selection_padded' ? '选区' : mode === 'active_layer' ? '当前图层' : '画布';
  const refNote = hasReference ? '，并融入参考图风格' : '';
  const summary = hasCanvas
    ? `离线演示：已结合${modeLabel}上下文规划修图方案${refNote}。`
    : `离线演示：已根据文字需求生成可执行修图方案${refNote}。`;
  const planBody = {
    title: 'AI 修图方案（离线演示）',
    summary,
    prompt: `${request ? `用户需求：${request}。` : ''}${edits.join('；')}。`,
    keepItems,
    recommendedMode: mode,
    recommendedProtocol: 'gemini-image' as ImageProviderProtocol,
    enableColorFix: true,
    preserveHighFreqTexture: false,
  };
  const planCard: CopilotPlanCard = { id: nextRequestId('plan'), ...planBody };
  return {
    text: summary,
    planCard,
    durationMs: 0,
    rawText: `${summary}\n\n\`\`\`json\n${JSON.stringify(planBody, null, 2)}\n\`\`\``,
  };
}

const cleanBase64 = (value: string): string => stripBase64DataUrlPrefix(value);
function abortIfNeeded(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const error = new Error('请求已取消。');
  error.name = 'AbortError';
  throw error;
}

function extractOpenAiText(value: unknown): string {
  if (!isObject(value) || !Array.isArray(value.choices)) return '';
  const choice: unknown = value.choices[0];
  if (!isObject(choice) || !isObject(choice.message)) return '';
  const content = choice.message.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part: unknown) => (isObject(part) && part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
    .join('');
}

function extractGeminiText(value: unknown): string {
  if (!isObject(value)) return '';
  if (isObject(value.promptFeedback) && value.promptFeedback.blockReason) {
    throw new Error('请求因安全策略被拦截，请调整内容后重试。');
  }
  if (!Array.isArray(value.candidates)) return '';
  const candidate: unknown = value.candidates[0];
  if (!isObject(candidate)) return '';
  if (candidate.finishReason === 'SAFETY' || candidate.finishReason === 'PROHIBITED_CONTENT') {
    throw new Error('回复因安全策略被拦截，请调整内容后重试。');
  }
  if (!isObject(candidate.content) || !Array.isArray(candidate.content.parts)) return '';
  const parts = (candidate.content.parts as unknown[]).filter(isObject);
  const finalParts = parts.filter((part) => part.thought !== true);
  return (finalParts.length ? finalParts : parts).map((part) => typeof part.text === 'string' ? part.text : '').join('');
}

function extractAnthropicText(value: unknown): string {
  if (!isObject(value) || !Array.isArray(value.content)) return '';
  return value.content
    .map((block: unknown) => (isObject(block) && block.type === 'text' && typeof block.text === 'string' ? block.text : ''))
    .join('');
}

export async function sendCopilotChat(
  req: ChatCopilotRequest,
  transport: HttpTransport = defaultHttpTransport,
): Promise<ChatCopilotResult> {
  const started = Date.now();
  abortIfNeeded(req.signal);
  const { endpoint } = req;

  try {
    validateEndpoint(endpoint);
    const promptText = req.userText.trim();
    if (!promptText && req.attachments.length === 0) {
      throw new Error('请输入修图需求或至少附带一张图片。');
    }
    let referenceNumber = 1;
    const imageTokens = req.attachments.map((attachment) =>
      attachment.kind === 'canvas' ? '图1' : `图${++referenceNumber}`,
    );
    const imageOrder = imageTokens.length && /图\d+/u.test(promptText)
      ? `\n\n本条消息的附图顺序：${imageTokens.join('、')}。`
      : '';
    const effectiveUserText = (promptText || '请分析附带的图像并给出专业的修图建议和执行方案。') + imageOrder;
    const history = req.history.filter((msg) => !msg.error && msg.text.trim().length > 0).slice(-8);
    const baseUrl = normalizeBaseUrl(endpoint.baseUrl);
    const systemPrompt = req.systemPrompt ?? COPILOT_SYSTEM_PROMPT;

    let url: string;
    let headers: Record<string, string>;
    let body: unknown;
    let extractText: (value: unknown) => string;

    if (endpoint.protocol === 'openai-chat') {
      url = openAiChatUrl(endpoint.baseUrl.trim());
      headers = mergeHeaders({ 'Content-Type': 'application/json', Authorization: `Bearer ${endpoint.apiKey}` }, endpoint.customHeaders);
      body = {
        model: endpoint.modelId,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history.map((msg) => ({ role: msg.role, content: msg.text })),
          {
            role: 'user',
            content: [
              { type: 'text', text: effectiveUserText },
              ...req.attachments.map((att) => ({
                type: 'image_url',
                image_url: { url: `data:${att.mimeType};base64,${cleanBase64(att.imageBase64)}` },
              })),
            ],
          },
        ],
      };
      extractText = extractOpenAiText;
    } else if (endpoint.protocol === 'gemini-chat' || endpoint.protocol === 'gemini-image') {
      url = `${baseUrl}/v1beta/models/${encodeURIComponent(endpoint.modelId)}:generateContent`;
      const baseHeaders: Record<string, string> = { 'Content-Type': 'application/json', 'x-goog-api-key': endpoint.apiKey };
      if (new URL(baseUrl).hostname.toLowerCase() !== 'generativelanguage.googleapis.com') {
        baseHeaders.Authorization = `Bearer ${endpoint.apiKey}`;
      }
      headers = mergeHeaders(baseHeaders, endpoint.customHeaders);
      body = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          ...history.map((msg) => ({ role: msg.role === 'assistant' ? 'model' : 'user', parts: [{ text: msg.text }] })),
          {
            role: 'user',
            parts: [
              { text: effectiveUserText },
              ...req.attachments.map((att) => ({ inlineData: { mimeType: att.mimeType, data: cleanBase64(att.imageBase64) } })),
            ],
          },
        ],
      };
      extractText = extractGeminiText;
    } else if (endpoint.protocol === 'anthropic-chat') {
      url = `${baseUrl}/v1/messages`;
      headers = mergeHeaders(
        { 'Content-Type': 'application/json', 'x-api-key': endpoint.apiKey, 'anthropic-version': '2023-06-01' },
        endpoint.customHeaders,
      );
      body = {
        model: endpoint.modelId,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [
          ...history.map((msg) => ({ role: msg.role, content: msg.text })),
          {
            role: 'user',
            content: [
              ...req.attachments.map((att) => ({
                type: 'image',
                source: { type: 'base64', media_type: att.mimeType, data: cleanBase64(att.imageBase64) },
              })),
              { type: 'text', text: effectiveUserText },
            ],
          },
        ],
      };
      extractText = extractAnthropicText;
    } else {
      throw new Error('当前端点协议不支持 AI 对话副驾驶。');
    }

    const response = await transport.request({
      requestId: nextRequestId('copilot'),
      url, method: 'POST', headers, bodyText: JSON.stringify(body), responseType: 'text', timeoutMs: 0,
    }, req.signal);
    abortIfNeeded(req.signal);
    if (!response.ok) throw parseHttpError(response.status, response.bodyText ?? '', endpoint.apiKey);

    let payload: unknown;
    try { payload = JSON.parse(response.bodyText ?? '') as unknown; }
    catch { throw new Error('对话服务返回的 JSON 格式无效。'); }
    const rawText = redactApiKey(extractText(payload), endpoint.apiKey);
    if (!rawText.trim()) throw new Error('对话服务未返回文本内容。');
    return { ...parseCopilotResponse(rawText), durationMs: Date.now() - started, rawText };
  } catch (cause: unknown) {
    if (req.signal?.aborted) abortIfNeeded(req.signal);
    if (cause instanceof Error) {
      const error = new Error(redactApiKey(cause.message, endpoint.apiKey));
      error.name = cause.name;
      throw error;
    }
    throw new Error('对话请求失败。');
  }
}
