// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { base64ToBytes, bytesToBase64, stripBase64DataUrlPrefix } from '@core/base64';
import type { HttpProxyRequest, HttpProxyResponse, ResolutionTier } from '@core/types';
import { hostRpc, isUxpHostConnected } from '../rpc-client';

export { base64ToBytes, bytesToBase64 };

export interface HttpTransport {
  request(req: HttpProxyRequest, signal?: AbortSignal): Promise<HttpProxyResponse>;
}

function abortError(): Error {
  const error = new Error('请求已取消。');
  error.name = 'AbortError';
  return error;
}

export const defaultHttpTransport: HttpTransport = {
  async request(req, signal) {
    if (signal?.aborted) throw abortError();

    if (isUxpHostConnected()) {
      let rejectAbort: ((reason: Error) => void) | undefined;
      const aborted = new Promise<never>((_resolve, reject) => {
        rejectAbort = reject;
      });
      const onAbort = () => {
        void hostRpc.httpAbort(req.requestId).catch(() => undefined);
        rejectAbort?.(abortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        if (signal?.aborted) {
          onAbort();
          throw abortError();
        }
        return await Promise.race([hostRpc.httpRequest(req), aborted]);
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    }

    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const timeoutMs = req.timeoutMs ?? 180_000;
    const timer = timeoutMs > 0
      ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
      : undefined;
    try {
      if (signal?.aborted) throw abortError();
      const body = req.bodyBase64 !== undefined
        ? base64ToBytes(req.bodyBase64).buffer as ArrayBuffer
        : req.bodyText;
      const response = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        ...(body !== undefined ? { body } : {}),
        signal: controller.signal,
      });
      const common = {
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get('content-type') ?? '',
      };
      if (req.responseType === 'base64') {
        return { ...common, bodyBase64: bytesToBase64(new Uint8Array(await response.arrayBuffer())) };
      }
      return { ...common, bodyText: await response.text() };
    } catch (error) {
      if (signal?.aborted) throw abortError();
      if (timedOut) throw new Error('HTTP 请求超时。');
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  },
};

export function redactApiKey(text: string, apiKey?: string): string {
  let result = apiKey ? text.split(apiKey).join('[已隐藏]') : text;
  result = result.replace(/Bearer\s+[^\s"'<>]+/gi, 'Bearer [已隐藏]');
  result = result.replace(/\bsk-[A-Za-z0-9_-]+/g, '[已隐藏]');
  result = result.replace(/\bAIza[A-Za-z0-9_-]+/g, '[已隐藏]');
  return result.replace(/((?:api[_-]?key|access_?token|token|key)\s*[=:]\s*)[^\s&,;"']+/gi, '$1[已隐藏]');
}

export function normalizeBaseUrl(baseUrl: string): string {
  let result = baseUrl.trim().replace(/\/+$/, '');
  while (/\/v1(?:beta|alpha)?$/i.test(result)) {
    result = result.replace(/\/v1(?:beta|alpha)?$/i, '').replace(/\/+$/, '');
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseHttpError(status: number, bodyText: string, apiKey?: string): Error {
  let detail = bodyText;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isRecord(parsed)) {
      if (isRecord(parsed.error) && typeof parsed.error.message === 'string') {
        detail = parsed.error.message;
      } else if (typeof parsed.message === 'string') {
        detail = parsed.message;
      }
    }
  } catch {
    // Use the response text when it is not JSON.
  }
  detail = redactApiKey(detail, apiKey).trim().slice(0, 500);
  let message: string;
  if (status === 401 || status === 403) message = '身份验证失败或无权访问。';
  else if (status === 429) message = '请求过于频繁或额度不足，请稍后重试。';
  else if (status === 400) message = '请求参数无效。';
  else if ([500, 502, 503, 504].includes(status)) message = '服务暂时不可用，请稍后重试。';
  else message = `HTTP 请求失败（${status}）。`;
  return new Error(detail ? `${message} ${detail}` : message);
}

export function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

type ImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export function sniffImageMimeTypeFromBase64(base64: string): ImageMimeType | null {
  let bytes: Uint8Array;
  try {
    const prefix = stripBase64DataUrlPrefix(base64).slice(0, 22);
    bytes = base64ToBytes(prefix);
  } catch {
    return null;
  }
  const matches = (signature: readonly number[], offset = 0) =>
    signature.every((byte, i) => bytes[offset + i] === byte);
  if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (matches([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (matches([0x52, 0x49, 0x46, 0x46]) && matches([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

export async function downloadImageAsBase64(
  url: string,
  transport: HttpTransport,
  signal?: AbortSignal,
): Promise<{ imageBase64: string; mimeType: ImageMimeType }> {
  const response = await transport.request({
    requestId: `download-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    url,
    method: 'GET',
    headers: {},
    responseType: 'base64',
    timeoutMs: 0,
  }, signal);
  if (!response.ok) {
    const detail = response.bodyText ?? (response.bodyBase64
      ? new TextDecoder().decode(base64ToBytes(response.bodyBase64))
      : '');
    throw parseHttpError(response.status, detail);
  }
  if (!response.bodyBase64) throw new Error('下载的图片为空。');
  const contentType = response.contentType.split(';')[0]?.trim().toLowerCase();
  const mime = sniffImageMimeTypeFromBase64(response.bodyBase64) ??
    (contentType && contentType !== 'application/octet-stream' && contentType !== 'binary/octet-stream'
      ? contentType : null);
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
    throw new Error('下载的内容不是受支持的图片格式。');
  }
  return { imageBase64: response.bodyBase64, mimeType: mime };
}

export function mapResolutionToSize(
  tier?: ResolutionTier,
  aspectRatio?: string,
  width?: number,
  height?: number,
): string {
  let ratio = 1;
  if (aspectRatio && aspectRatio !== 'Auto') {
    const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspectRatio.trim());
    const w = Number(match?.[1]);
    const h = Number(match?.[2]);
    if (w > 0 && h > 0) ratio = w / h;
  } else if (width && height && width > 0 && height > 0) {
    ratio = width / height;
  }
  ratio = Math.max(0.25, Math.min(4, ratio));
  const edge = tier === '8K' ? 8192 : tier === '4K' ? 4096 : tier === '2K' ? 2048 : 1024;
  const round = (value: number) => Math.max(64, Math.round(value / 64) * 64);
  return ratio >= 1
    ? `${edge}x${round(edge / ratio)}`
    : `${round(edge * ratio)}x${edge}`;
}
