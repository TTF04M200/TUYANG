// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { stripBase64DataUrlPrefix } from '@core/base64';
import type { ImageEditProvider, ImageEditRequest, ImageEditResult } from '@core/types';
import {
  defaultHttpTransport,
  downloadImageAsBase64,
  mapResolutionToSize,
  normalizeBaseUrl,
  parseHttpError,
  sniffImageMimeTypeFromBase64,
} from './base';
import type { HttpTransport } from './base';
import { mergeHeaders, nextRequestId, validateEndpoint } from './gateway';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dataUrl(mimeType: string, value: string): string {
  return `data:${mimeType};base64,${stripBase64DataUrlPrefix(value)}`;
}

function normalizeSeedreamPrompt(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 5) return `请自然修图：${trimmed}`;
  return trimmed.length > 5000 ? trimmed.slice(0, 5000) : trimmed;
}

function endpointUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/\/api\/v3(?:\/|$)/i.test(trimmed)) {
    return /\/images\/generations$/i.test(trimmed) ? trimmed : `${trimmed}/images/generations`;
  }
  return `${normalizeBaseUrl(trimmed)}/v1/images/generations`;
}

async function edit(req: ImageEditRequest, transport: HttpTransport): Promise<ImageEditResult> {
  const started = Date.now();
  const { endpoint } = req;
  validateEndpoint(endpoint);
  const images = [
    dataUrl(req.baseImage.mimeType, req.baseImage.imageBase64),
    ...(req.referenceImages ?? []).map((reference) => dataUrl(reference.mimeType, reference.base64)),
  ];
  const response = await transport.request({
    requestId: nextRequestId('seedream'),
    url: endpointUrl(endpoint.baseUrl),
    method: 'POST',
    headers: mergeHeaders({
      Authorization: `Bearer ${endpoint.apiKey}`,
      'Content-Type': 'application/json',
    }, endpoint.customHeaders),
    bodyText: JSON.stringify({
      model: endpoint.modelId,
      prompt: normalizeSeedreamPrompt(req.prompt),
      image: images.length === 1 ? images[0] : images,
      size: mapResolutionToSize(
        req.resolutionTier,
        req.aspectRatio,
        req.baseImage.capturedWidth,
        req.baseImage.capturedHeight,
      ),
      response_format: 'b64_json',
      ...(req.transparentBackground
        ? { background: 'transparent', output_format: 'png' }
        : {}),
      watermark: false,
    }),
    responseType: 'text',
    timeoutMs: 0,
  }, req.signal);
  if (!response.ok) throw parseHttpError(response.status, response.bodyText ?? '', endpoint.apiKey);

  let payload: unknown;
  try {
    payload = JSON.parse(response.bodyText ?? '');
  } catch {
    throw new Error('图片服务返回了无效的 JSON。');
  }
  const entries = isRecord(payload) && Array.isArray(payload.data) ? payload.data : [];
  const resolved: Array<{ imageBase64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }> = [];
  for (const entry of entries) {
    if (!isRecord(entry)) continue;
    if (typeof entry.b64_json === 'string' && entry.b64_json) {
      const imageBase64 = stripBase64DataUrlPrefix(entry.b64_json);
      if (imageBase64) {
        resolved.push({ imageBase64, mimeType: sniffImageMimeTypeFromBase64(imageBase64) ?? 'image/png' });
      }
    } else if (typeof entry.url === 'string' && entry.url) {
      resolved.push(await downloadImageAsBase64(entry.url, transport, req.signal));
    }
  }
  const [first, ...extraImages] = resolved;
  if (!first) {
    throw new Error(entries.length > 0 ? '图片服务未返回图片数据或下载地址。' : '图片服务未返回图片。');
  }
  return {
    ...first,
    ...(extraImages.length > 0 ? { extraImages } : {}),
    durationMs: Date.now() - started,
  };
}

export function createSeedreamProvider(transport: HttpTransport = defaultHttpTransport): ImageEditProvider {
  return { protocol: 'seedream', editImage: (req) => edit(req, transport) };
}
