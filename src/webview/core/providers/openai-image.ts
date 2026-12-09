// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { stripBase64DataUrlPrefix } from '@core/base64';
import type { ImageEditProvider, ImageEditRequest, ImageEditResult } from '@core/types';
import {
  base64ToBytes,
  defaultHttpTransport,
  downloadImageAsBase64,
  normalizeBaseUrl,
  parseHttpError,
  sniffImageMimeTypeFromBase64,
  redactApiKey,
} from './base';
import type { HttpTransport } from './base';
import { buildMultipartBody, mergeHeaders, nextRequestId, validateEndpoint } from './gateway';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function openAiSize(req: ImageEditRequest): string {
  const aspectRatio = req.aspectRatio?.trim();
  const auto = !aspectRatio || aspectRatio.toLowerCase() === 'auto';
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspectRatio ?? '');
  const { baseImage } = req;
  const width = auto ? baseImage.capturedWidth || baseImage.documentWidth : Number(match?.[1]);
  const height = auto ? baseImage.capturedHeight || baseImage.documentHeight : Number(match?.[2]);
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return 'auto';
  const ratio = width / height;
  if (ratio > 1.1) return '1536x1024';
  if (ratio < 0.9) return '1024x1536';
  return '1024x1024';
}

function extension(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

async function edit(req: ImageEditRequest, transport: HttpTransport): Promise<ImageEditResult> {
  const started = Date.now();
  const { endpoint } = req;
  validateEndpoint(endpoint);
  const references = req.referenceImages ?? [];
  const imageField = references.length ? 'image[]' : 'image';
  const files: Array<{ name: string; filename: string; mimeType: string; bytes: Uint8Array }> = [{
    name: imageField,
    filename: `image.${extension(req.baseImage.mimeType)}`,
    mimeType: req.baseImage.mimeType,
    bytes: base64ToBytes(req.baseImage.imageBase64),
  }];
  references.forEach((reference, index) => {
    files.push({
      name: imageField,
      filename: `reference-${index + 1}.${extension(reference.mimeType)}`,
      mimeType: reference.mimeType,
      bytes: base64ToBytes(reference.base64),
    });
  });
  if (req.baseImage.maskBase64) {
    files.push({
      name: 'mask',
      filename: 'mask.png',
      mimeType: 'image/png',
      bytes: base64ToBytes(req.baseImage.maskBase64),
    });
  }
  const multipart = buildMultipartBody([
    { name: 'model', value: endpoint.modelId },
    { name: 'prompt', value: req.prompt },
    { name: 'size', value: openAiSize(req) },
    { name: 'n', value: '1' },
  ], files);
  const response = await transport.request({
    requestId: nextRequestId('openai-image'),
    url: `${normalizeBaseUrl(endpoint.baseUrl)}/v1/images/edits`,
    method: 'POST',
    headers: mergeHeaders({
      Authorization: `Bearer ${endpoint.apiKey}`,
      'Content-Type': multipart.contentType,
    }, endpoint.customHeaders),
    bodyBase64: multipart.bodyBase64,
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
  const first = isRecord(payload) && Array.isArray(payload.data) ? payload.data[0] : undefined;
  if (!isRecord(first)) throw new Error('图片服务未返回图片。');
  let image: { imageBase64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' };
  if (typeof first.b64_json === 'string' && first.b64_json) {
    const imageBase64 = stripBase64DataUrlPrefix(first.b64_json);
    image = { imageBase64, mimeType: sniffImageMimeTypeFromBase64(imageBase64) ?? 'image/png' };
  } else if (typeof first.url === 'string' && first.url) {
    image = await downloadImageAsBase64(first.url, transport, req.signal);
  } else {
    throw new Error('图片服务未返回图片数据或下载地址。');
  }
  return {
    ...image,
    ...(typeof first.revised_prompt === 'string' && first.revised_prompt
      ? { revisedPrompt: redactApiKey(first.revised_prompt, endpoint.apiKey) }
      : {}),
    durationMs: Date.now() - started,
  };
}

export function createOpenAiImageProvider(transport: HttpTransport = defaultHttpTransport): ImageEditProvider {
  return { protocol: 'openai-image', editImage: (req) => edit(req, transport) };
}
