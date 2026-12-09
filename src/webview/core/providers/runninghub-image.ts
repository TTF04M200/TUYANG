// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { base64ToBytes, stripBase64DataUrlPrefix } from '@core/base64';
import { getModelCapability, resolveEffectiveAspectRatio } from '@core/model-registry';
import type { ImageEditProvider, ImageEditRequest, ImageEditResult } from '@core/types';
import {
  defaultHttpTransport,
  downloadImageAsBase64,
  parseHttpError,
  redactApiKey,
  type HttpTransport,
} from './base';
import { buildMultipartBody, mergeHeaders, nextRequestId, validateEndpoint } from './gateway';
import { validateSafeOutputUrl } from './runninghub';

type Obj = Record<string, unknown>;
type DownloadedImage = { imageBase64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' };

const POLL_INTERVAL_MS = 2_000;

function isObj(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

const abortError = (): Error => Object.assign(new Error('请求已取消。'), { name: 'AbortError' });

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

function normalizeOrigin(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/openapi\/v2(?:\/.*)?$/i, '');
}

export function resolveRunningHubModelPath(modelId: string): string {
  const trimmed = modelId.trim();
  const fromUrl = /^https?:\/\/[^/]+\/openapi\/v2\/(.+)$/i.exec(trimmed)?.[1];
  const cleaned = (fromUrl ?? trimmed).replace(/^\/+|\/+$/g, '').replace(/^openapi\/v2\//i, '');
  if (cleaned.includes('/')) return cleaned;
  const lower = cleaned.toLowerCase();
  if (/qwen[-_]?image/.test(lower)) return `alibaba/${cleaned}/image-edit`;
  if (/nano[-_]?banana/.test(lower)) return `${cleaned}/edit`;
  return `${cleaned}/image-to-image`;
}

function buildRequestBody(path: string, req: ImageEditRequest, imageUrls: string[]): Obj {
  const lower = path.toLowerCase();
  const { endpoint, baseImage } = req;
  const capability = getModelCapability('runninghub-image', endpoint.modelId, endpoint.modelAliases?.[endpoint.modelId]);
  const aspectRatio = resolveEffectiveAspectRatio(
    req.aspectRatio,
    baseImage.capturedWidth || baseImage.documentWidth,
    baseImage.capturedHeight || baseImage.documentHeight,
    capability.supportedAspectRatios,
  );
  if (lower.includes('seedream')) {
    return {
      prompt: req.prompt,
      imageUrls,
      ...(aspectRatio ? { aspectRatio } : {}),
      ...(req.resolutionTier ? { resolution: req.resolutionTier.toUpperCase() } : {}),
      outputFormat: 'png',
      watermark: 'false',
      ...(req.transparentBackground ? { background: 'transparent' } : {}),
    };
  }
  if (lower.includes('qwen-image')) {
    return {
      prompt: req.prompt,
      imageUrls,
      ...(aspectRatio ? { aspectRatio } : {}),
      outputFormat: 'PNG',
    };
  }
  return {
    prompt: req.prompt,
    imageUrls,
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(req.resolutionTier ? { resolution: req.resolutionTier.toLowerCase() } : {}),
    ...(req.transparentBackground ? { background: 'transparent' } : {}),
  };
}

function extension(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

function toDataUrl(mimeType: string, base64: string): string {
  return `data:${mimeType};base64,${stripBase64DataUrlPrefix(base64)}`;
}

async function uploadImageOrFallback(
  origin: string,
  req: ImageEditRequest,
  image: { base64: string; mimeType: string },
  index: number,
  transport: HttpTransport,
): Promise<string> {
  const multipart = buildMultipartBody([], [{
    name: 'file',
    filename: `input-${index}.${extension(image.mimeType)}`,
    mimeType: image.mimeType,
    bytes: base64ToBytes(image.base64),
  }]);
  try {
    const response = await transport.request({
      requestId: nextRequestId('rh-img-upload'),
      url: `${origin}/openapi/v2/media/upload/binary`,
      method: 'POST',
      headers: mergeHeaders(
        { Authorization: `Bearer ${req.endpoint.apiKey}`, 'Content-Type': multipart.contentType },
        req.endpoint.customHeaders,
      ),
      bodyBase64: multipart.bodyBase64,
      responseType: 'text',
      timeoutMs: 0,
    }, req.signal);
    if (response.ok) {
      const parsed: unknown = JSON.parse(response.bodyText ?? '');
      const data = isObj(parsed) && isObj(parsed.data) ? parsed.data : parsed;
      if (isObj(data) && nonEmpty(data.download_url)) return data.download_url.trim();
      if (isObj(data) && nonEmpty(data.url)) return data.url.trim();
    }
  } catch (error) {
    if (req.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw abortError();
  }
  return toDataUrl(image.mimeType, image.base64);
}

function readErrorDetail(obj: Obj): string | undefined {
  const code = nonEmpty(obj.errorCode) ? obj.errorCode.trim() : '';
  if (nonEmpty(obj.errorMessage)) {
    const base = code ? `[${code}] ${obj.errorMessage.trim()}` : obj.errorMessage.trim();
    return code === '1001'
      ? `${base}（请从 RunningHub 该模型 API 文档复制 /openapi/v2/ 后的准确路径添加）`
      : base;
  }
  if (code) return `错误码 ${code}`;
  if (isObj(obj.error) && nonEmpty(obj.error.message)) return obj.error.message.trim();
  return undefined;
}

function unwrapPayload(raw: unknown): Obj {
  if (!isObj(raw)) throw new Error('RunningHub 响应格式无效。');
  const topErr = readErrorDetail(raw);
  if (topErr) throw new Error(`RunningHub 请求失败：${topErr}`);
  if ((typeof raw.code === 'number' && raw.code !== 0) || (typeof raw.code === 'string' && raw.code !== '0' && raw.code !== '')) {
    const detail = nonEmpty(raw.msg) ? raw.msg : nonEmpty(raw.message) ? raw.message : `错误码 ${raw.code}`;
    throw new Error(`RunningHub 请求失败：${detail}`);
  }
  const inner = isObj(raw.data) ? raw.data : raw;
  const innerErr = readErrorDetail(inner);
  if (innerErr) throw new Error(`RunningHub 请求失败：${innerErr}`);
  return inner;
}

function readTaskId(data: Obj): string | undefined {
  for (const key of ['taskId', 'task_id', 'id'] as const) {
    const value = data[key];
    if (nonEmpty(value)) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function extractResultUrls(data: Obj): string[] {
  const urls: string[] = [];
  const results = Array.isArray(data.results) ? data.results : [];
  for (const entry of results) {
    if (!isObj(entry)) continue;
    const raw = nonEmpty(entry.url) ? entry.url : nonEmpty(entry.fileUrl) ? entry.fileUrl : undefined;
    if (raw) urls.push(validateSafeOutputUrl(raw));
  }
  if (urls.length === 0 && Array.isArray(data.imageUrls)) {
    for (const item of data.imageUrls) {
      if (nonEmpty(item)) urls.push(validateSafeOutputUrl(item));
    }
  }
  return urls;
}

async function edit(req: ImageEditRequest, transport: HttpTransport): Promise<ImageEditResult> {
  const started = Date.now();
  const { endpoint, signal } = req;
  validateEndpoint(endpoint);
  const origin = normalizeOrigin(endpoint.baseUrl);
  const inputs = [
    { base64: req.baseImage.imageBase64, mimeType: req.baseImage.mimeType },
    ...(req.referenceImages ?? []),
  ];
  const imageUrls: string[] = [];
  for (let index = 0; index < inputs.length; index += 1) {
    const item = inputs[index];
    if (item) imageUrls.push(await uploadImageOrFallback(origin, req, item, index, transport));
  }
  const path = resolveRunningHubModelPath(endpoint.modelId);
  const body = buildRequestBody(path, req, imageUrls);
  const headers = mergeHeaders(
    { Authorization: `Bearer ${endpoint.apiKey}`, 'Content-Type': 'application/json' },
    endpoint.customHeaders,
  );
  const submitRes = await transport.request({
    requestId: nextRequestId('rh-img'),
    url: `${origin}/openapi/v2/${path}`,
    method: 'POST',
    headers,
    bodyText: JSON.stringify(body),
    responseType: 'text',
    timeoutMs: 0,
  }, signal);
  if (!submitRes.ok) throw parseHttpError(submitRes.status, submitRes.bodyText ?? '', endpoint.apiKey);

  let parsedSubmit: unknown;
  try { parsedSubmit = JSON.parse(submitRes.bodyText ?? ''); }
  catch { throw new Error('RunningHub 返回了无效的 JSON。'); }
  let current = unwrapPayload(parsedSubmit);
  let urls = extractResultUrls(current);
  const taskId = readTaskId(current);

  while (urls.length === 0) {
    const status = typeof current.status === 'string' ? current.status.toUpperCase() : '';
    if (status === 'FAILED' || status === 'ERROR') {
      const detail = readErrorDetail(current) ?? '云端生图任务失败。';
      throw new Error(`RunningHub 任务失败：${redactApiKey(detail, endpoint.apiKey)}`);
    }
    if (!taskId) {
      const snippet = redactApiKey(JSON.stringify(current), endpoint.apiKey).slice(0, 200);
      throw new Error(`RunningHub 未返回 taskId 或结果图片（响应：${snippet}）。`);
    }
    await sleep(POLL_INTERVAL_MS, signal);
    const queryRes = await transport.request({
      requestId: nextRequestId('rh-img-query'),
      url: `${origin}/openapi/v2/query`,
      method: 'POST',
      headers,
      bodyText: JSON.stringify({ taskId }),
      responseType: 'text',
      timeoutMs: 0,
    }, signal);
    if (!queryRes.ok) throw parseHttpError(queryRes.status, queryRes.bodyText ?? '', endpoint.apiKey);
    let parsedQuery: unknown;
    try { parsedQuery = JSON.parse(queryRes.bodyText ?? ''); }
    catch { throw new Error('RunningHub 查询接口返回了无效的 JSON。'); }
    current = unwrapPayload(parsedQuery);
    urls = extractResultUrls(current);
  }

  const downloaded: DownloadedImage[] = [];
  for (const url of urls) {
    downloaded.push(await downloadImageAsBase64(url, transport, signal));
  }
  const [primary, ...extraImages] = downloaded;
  if (!primary) throw new Error('RunningHub 未返回受支持的图片。');
  return {
    ...primary,
    ...(extraImages.length > 0 ? { extraImages } : {}),
    durationMs: Date.now() - started,
  };
}

export function createRunningHubImageProvider(transport: HttpTransport = defaultHttpTransport): ImageEditProvider {
  return {
    protocol: 'runninghub-image',
    async editImage(req) {
      try {
        return await edit(req, transport);
      } catch (error: unknown) {
        const safe = new Error(redactApiKey(error instanceof Error ? error.message : 'RunningHub 请求失败。', req.endpoint.apiKey));
        if (req.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) safe.name = 'AbortError';
        throw safe;
      }
    },
  };
}
