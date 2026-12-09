// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { EndpointProfile, HttpProxyRequest, HttpProxyResponse, ProviderProtocol } from '@core/types';
import { isChatProviderProtocol, isImageProviderProtocol, isRunningHubProtocol } from '@core/model-registry';
import { defaultHttpTransport, normalizeBaseUrl, parseHttpError, redactApiKey, type HttpTransport } from './base';
import { isDashScopeHost } from './dashscope';
import { isRunningHubHost, RUNNINGHUB_STANDARD_IMAGE_MODELS, runningHubChatModelsUrl } from './runninghub-catalog';

export { isDashScopeHost } from './dashscope';

export interface ModelDiscoveryRequest {
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  customHeaders?: Record<string, string>;
  signal?: AbortSignal;
}

export interface ModelDiscoveryResult {
  all: string[];
  matched: string[];
  sourceUrl: string;
}

interface Candidate {
  url: string;
  headers: Record<string, string>;
}

let requestSequence = 0;

function normalizeModelId(modelId: string): string {
  return modelId.trim().replace(/^models\//i, '').trim();
}

function isOfficialGoogleHost(baseUrl?: string): boolean {
  return typeof baseUrl === 'string' && /^https:\/\/generativelanguage\.googleapis\.com(?:\/|$)/i.test(baseUrl.trim());
}

function isOfficialAnthropicHost(baseUrl?: string): boolean {
  return typeof baseUrl === 'string' && /^https:\/\/api\.anthropic\.com(?:\/|$)/i.test(baseUrl.trim());
}

export function inferProtocolFromBaseUrl(
  baseUrl: string,
  scope: 'image' | 'chat',
): ProviderProtocol {
  if (isRunningHubHost(baseUrl)) return scope === 'image' ? 'runninghub-image' : 'openai-chat';
  if (isDashScopeHost(baseUrl)) return scope === 'image' ? 'qwen-image' : 'openai-chat';
  if (scope === 'image') {
    if (isOfficialGoogleHost(baseUrl)) return 'gemini-image';
    if (/^https:\/\/api\.openai\.com(?:\/|$)/i.test(baseUrl.trim())) return 'openai-image';
    if (/volces\.com/i.test(baseUrl)) return 'seedream';
    return 'gemini-image';
  }
  if (isOfficialAnthropicHost(baseUrl)) return 'anthropic-chat';
  if (isOfficialGoogleHost(baseUrl)) return 'gemini-chat';
  return 'openai-chat';
}

export function inferProtocolFromModelId(
  modelId: string,
  scope: 'image' | 'chat',
  baseUrl?: string,
): ProviderProtocol | null {
  const id = normalizeModelId(modelId).toLowerCase();
  if (!id || isVideoOrNonVisualModel(id)) return null;

  if (scope === 'image') {
    if (isRunningHubHost(baseUrl) || /^rhart-image/i.test(id)) return 'runninghub-image';
    if (/nano[-_]?banana|nanobanana|imagen|(?:^|[^a-z0-9])banana[-_]?(?:3|pro)(?:$|[^0-9])/.test(id) || (id.includes('gemini') && /image|banana/.test(id))) {
      return 'gemini-image';
    }
    if (/seedream|jimeng/.test(id) || (id.includes('doubao') && /t2i|i2i|image/.test(id))) {
      return 'seedream';
    }
    if (/qwen[-_]?image|z-image|wanx?-?image|wan2\.\d-image/.test(id)) return 'qwen-image';
    return /gpt-image|dall-e|chatgpt-image|flux|kontext|krea|midjourney|(?:^|[-_/])mj(?:$|[-_/\d.])|ideogram|recraft|hunyuan-image|grok-.*image|kolors|sdxl|stable-diffusion|t2i|i2i|image-edit/.test(id)
      ? 'openai-image'
      : null;
  }

  if (isImageModelId(id)) return null;
  if (id.includes('gemini') || isOfficialGoogleHost(baseUrl)) return 'gemini-chat';
  if (id.includes('claude')) return isOfficialAnthropicHost(baseUrl) ? 'anthropic-chat' : 'openai-chat';
  if (isOfficialAnthropicHost(baseUrl)) return 'anthropic-chat';

  return /gpt-|chatgpt|(?:^|[-_/])(?:o1|o3|o4|muse|yi|step)(?:$|[-_/\d.])|qwen|qwq|deepseek|glm|doubao|kimi|moonshot|grok|llama|mistral|minimax|baichuan|ernie|hunyuan|spark/.test(id)
    ? 'openai-chat'
    : null;
}

export function isVideoOrNonVisualModel(idLower: string): boolean {
  return (
    /(?:^|[-_/])(sora|veo|kling|vidu|runway|luma|hailuo|pika|seedance|cogvideo|hunyuan-video|wanx?-?\d*.*video|t2v|i2v|video)(?:$|[-_/\d.])|video|t2v|i2v|seedance|kling|sora|veo|runway|vidu|hailuo|pika/.test(idLower) ||
    /(embedding|embed|rerank|tts|whisper|audio|speech|realtime|transcribe|moderation|omni-moderation)/.test(idLower)
  );
}

export function isImageModelId(modelId: string): boolean {
  const id = normalizeModelId(modelId).toLowerCase();
  if (!id || isVideoOrNonVisualModel(id)) return false;
  if (inferProtocolFromModelId(id, 'image') !== null) return true;
  return /draw|paint/.test(id);
}

export function isChatModelId(modelId: string): boolean {
  const id = normalizeModelId(modelId).toLowerCase();
  if (!id || isVideoOrNonVisualModel(id) || isImageModelId(id)) return false;
  return inferProtocolFromModelId(id, 'chat') !== null;
}

export function filterModelsByProtocol(
  models: ReadonlyArray<string>,
  protocol: ProviderProtocol,
  baseUrl?: string,
): { matched: string[]; all: string[] } {
  const normalized = [...new Set(models.map(normalizeModelId).filter(Boolean))].sort();
  if (isImageProviderProtocol(protocol)) {
    const all = normalized.filter(isImageModelId);
    const matched = all.filter((id) => inferProtocolFromModelId(id, 'image', baseUrl) === protocol);
    return { matched, all };
  }
  if (isChatProviderProtocol(protocol)) {
    const all = normalized.filter(isChatModelId);
    const effectiveProtocol =
      isOfficialAnthropicHost(baseUrl)
        ? 'anthropic-chat'
        : isOfficialGoogleHost(baseUrl)
          ? 'gemini-chat'
          : protocol;
    const matched = all.filter((id) =>
      effectiveProtocol === 'anthropic-chat'
        ? /claude/i.test(id)
        : inferProtocolFromModelId(id, 'chat', baseUrl) === effectiveProtocol,
    );
    return { matched, all };
  }
  return { matched: [], all: [] };
}

export function getEndpointModels(endpoint: EndpointProfile): string[] {
  return [
    ...new Set(
      [...(endpoint.enabledModels ?? []), endpoint.modelId].map((id) => id.trim()).filter(Boolean),
    ),
  ];
}

export function getModelDisplayName(
  endpoint: Pick<EndpointProfile, 'modelAliases'>,
  modelId: string,
): string {
  const alias = endpoint.modelAliases?.[modelId]?.trim();
  return alias || modelId;
}

export function resolveEndpointModelProtocol(
  endpoint: EndpointProfile,
  modelId: string,
): ProviderProtocol {
  const scope = isImageProviderProtocol(endpoint.protocol)
    ? 'image'
    : isChatProviderProtocol(endpoint.protocol)
      ? 'chat'
      : null;

  const configured = endpoint.modelProtocols?.[modelId];
  if (
    typeof configured === 'string' &&
    ((scope === 'image' && isImageProviderProtocol(configured)) ||
      (scope === 'chat' && isChatProviderProtocol(configured)))
  ) {
    return configured;
  }

  if (scope === 'chat') {
    if (isOfficialAnthropicHost(endpoint.baseUrl)) return 'anthropic-chat';
    if (isOfficialGoogleHost(endpoint.baseUrl)) return 'gemini-chat';
    if (endpoint.protocol === 'anthropic-chat' && /claude/i.test(modelId)) {
      return 'anthropic-chat';
    }
  }

  return (
    (scope === null ? null : inferProtocolFromModelId(modelId, scope, endpoint.baseUrl)) ??
    endpoint.protocol
  );
}

function mergeHeaders(
  defaults: Record<string, string>,
  custom: Record<string, string> = {},
): Record<string, string> {
  const entries = new Map<string, [string, string]>();
  for (const [name, value] of [...Object.entries(defaults), ...Object.entries(custom)]) {
    entries.set(name.toLowerCase(), [name, value]);
  }
  return Object.fromEntries(entries.values());
}

function buildCandidates(req: ModelDiscoveryRequest): Candidate[] {
  const trimmed = req.baseUrl.trim().replace(/\/+$/, '');
  const bearer = { Authorization: `Bearer ${req.apiKey}` };
  const compatible = {
    url: /\/(?:api\/v3|v1)$/i.test(trimmed)
      ? `${trimmed}/models`
      : `${normalizeBaseUrl(req.baseUrl)}/v1/models`,
    headers: mergeHeaders(bearer, req.customHeaders),
  };
  if (isRunningHubHost(req.baseUrl) && isChatProviderProtocol(req.protocol)) {
    const llmUrl = runningHubChatModelsUrl(req.baseUrl);
    if (llmUrl && llmUrl !== compatible.url) return [{ ...compatible, url: llmUrl }, compatible];
  }
  if (isDashScopeHost(req.baseUrl)) {
    const url = `${new URL(trimmed).origin}/compatible-mode/v1/models`;
    const preferred = { ...compatible, url };
    return url === compatible.url ? [preferred] : [preferred, compatible];
  }

  if (req.protocol === 'anthropic-chat' || isOfficialAnthropicHost(req.baseUrl)) {
    const official = isOfficialAnthropicHost(req.baseUrl);
    const url = /\/v1$/i.test(trimmed) ? `${trimmed}/models` : `${normalizeBaseUrl(req.baseUrl)}/v1/models`;
    const candidates: Candidate[] = [{
      url,
      headers: mergeHeaders({ 'x-api-key': req.apiKey, 'anthropic-version': '2023-06-01' }, req.customHeaders),
    }];
    if (!official) candidates.push({ url, headers: mergeHeaders(bearer, req.customHeaders) });
    return candidates;
  }

  if (req.protocol === 'gemini-image' || req.protocol === 'gemini-chat' || isOfficialGoogleHost(req.baseUrl)) {
    const official = isOfficialGoogleHost(req.baseUrl);
    const base = normalizeBaseUrl(req.baseUrl);
    const candidates: Candidate[] = [{
      url: `${base}/v1beta/models`,
      headers: mergeHeaders({ ...(official ? {} : bearer), 'x-goog-api-key': req.apiKey }, req.customHeaders),
    }];
    if (!official) candidates.push({ url: `${base}/v1/models`, headers: mergeHeaders(bearer, req.customHeaders) });
    return candidates;
  }

  return [compatible];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readIds(value: unknown, key: 'id' | 'name'): string[] {
  if (!Array.isArray(value)) return [];
  const rows: readonly unknown[] = value;
  const ids: string[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const id = row[key];
    if (typeof id === 'string') ids.push(id);
  }
  return ids;
}

function readModelIds(body: string): string[] {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return [];
  }
  return isRecord(payload)
    ? [...readIds(payload.data, 'id'), ...readIds(payload.models, 'name')]
    : [];
}

function httpFailure(status: number, body: string, apiKey: string): Error {
  const parsed = parseHttpError(status, body, apiKey);
  const message = /[\u3400-\u9fff]/.test(parsed.message)
    ? parsed.message
    : `拉取模型列表失败（HTTP ${status}）。${parsed.message}`;
  return new Error(redactApiKey(message, apiKey));
}

export async function fetchAvailableModels(
  req: ModelDiscoveryRequest,
  transport: HttpTransport = defaultHttpTransport,
): Promise<ModelDiscoveryResult> {
  if (isRunningHubProtocol(req.protocol)) {
    throw new Error('RunningHub 使用工作流模板，无需拉取模型列表。');
  }
  if (!req.baseUrl.trim() || !req.apiKey.trim()) {
    throw new Error('请先填写 Base URL 和 API Key。');
  }

  if (req.protocol === 'runninghub-image' || (isImageProviderProtocol(req.protocol) && isRunningHubHost(req.baseUrl))) {
    const models = [...RUNNINGHUB_STANDARD_IMAGE_MODELS].sort();
    return { all: models, matched: models, sourceUrl: `${req.baseUrl.trim().replace(/\/+$/, '')}/openapi/v2` };
  }
  let lastError = new Error('未获取到可用的模型列表。');

  for (const { url, headers } of buildCandidates(req)) {
    req.signal?.throwIfAborted();

    const request: HttpProxyRequest = {
      requestId: `model-discovery-${Date.now()}-${++requestSequence}`,
      method: 'GET',
      url,
      headers,
      timeoutMs: 30_000,
      responseType: 'text',
    };

    let response: HttpProxyResponse;
    try {
      response = await transport.request(request, req.signal);
    } catch (error: unknown) {
      if (isRecord(error) && error.name === 'AbortError') throw error;
      req.signal?.throwIfAborted();
      lastError = new Error('拉取模型列表失败，请检查网络连接和 Base URL。');
      continue;
    }

    req.signal?.throwIfAborted();

    const body = response.bodyText ?? '';
    if (!response.ok || response.status < 200 || response.status >= 300) {
      lastError = httpFailure(response.status, body, req.apiKey);
      continue;
    }

    const result = filterModelsByProtocol(readModelIds(body), req.protocol, req.baseUrl);
    if (result.all.length > 0) {
      return { ...result, sourceUrl: url };
    }

    lastError = new Error('服务未返回有效的模型列表。');
  }

  throw lastError;
}
