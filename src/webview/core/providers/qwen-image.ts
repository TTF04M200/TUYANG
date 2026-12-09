// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { stripBase64DataUrlPrefix } from '@core/base64';
import type { ImageEditProvider, ImageEditRequest, ImageEditResult } from '@core/types';
import {
  defaultHttpTransport,
  downloadImageAsBase64,
  parseHttpError,
  redactApiKey,
  sniffImageMimeTypeFromBase64,
  type HttpTransport,
} from './base';
import { isDashScopeHost } from './dashscope';
import { mergeHeaders, nextRequestId, validateEndpoint } from './gateway';
import { createOpenAiImageProvider } from './openai-image';

const generationPath = '/services/aigc/multimodal-generation/generation';

function generationUrl(url: URL): string {
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.toLowerCase().endsWith(generationPath)) {
    const prefix = path.replace(/\/services\/aigc\/.*$/i, '').replace(/\/(?:compatible-mode\/v1|api\/v1|v1)$/i, '');
    url.pathname = `${prefix}/api/v1${generationPath}`;
  } else {
    url.pathname = path;
  }
  return url.href;
}

function qwenSize(req: ImageEditRequest): string {
  const { capturedWidth, capturedHeight } = req.baseImage;
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(req.aspectRatio?.trim() ?? '');
  const width = match ? Number(match[1]) : capturedWidth;
  const height = match ? Number(match[2]) : capturedHeight;
  const ratio = width > 0 && height > 0 ? width / height : 1;
  const edge = req.resolutionTier === '2K' ? 2048 : 1024;
  const align = (value: number) => Math.max(512, Math.min(2048, Math.round(value / 16) * 16));
  return ratio >= 1 ? `${edge}*${align(edge / ratio)}` : `${align(edge * ratio)}*${edge}`;
}

function imagePart(mimeType: string, base64: string) {
  return { image: `data:${mimeType};base64,${stripBase64DataUrlPrefix(base64)}` };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function rows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function readResult(payload: unknown) {
  const response = record(payload);
  const output = record(response?.output);
  const parts = rows(output?.choices).flatMap((choice) => rows(record(record(choice)?.message)?.content));
  const text = parts.map((part) => record(part)?.text)
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join('\n');
  const result = record(rows(output?.results)[0]);
  const data = record(rows(response?.data)[0]);
  const images = [...parts.map((part) => record(part)?.image), result?.url, data?.b64_json, data?.url, data?.image];
  return { images, text: text || (typeof data?.revised_prompt === 'string' ? data.revised_prompt : '') };
}

async function editNative(req: ImageEditRequest, url: URL, transport: HttpTransport): Promise<ImageEditResult> {
  const started = Date.now();
  const { endpoint, baseImage, signal } = req;
  const content = [
    imagePart(baseImage.mimeType, baseImage.imageBase64),
    ...(req.referenceImages ?? []).map((ref) => imagePart(ref.mimeType, ref.base64)),
    { text: req.prompt },
  ];
  const negativePrompt = req.negativePrompt?.trim();
  const response = await transport.request({
    requestId: nextRequestId('qwen-image'),
    url: generationUrl(url),
    method: 'POST',
    headers: mergeHeaders({
      Authorization: `Bearer ${endpoint.apiKey}`,
      'Content-Type': 'application/json',
    }, endpoint.customHeaders),
    bodyText: JSON.stringify({
      model: endpoint.modelId,
      input: { messages: [{ role: 'user', content }] },
      parameters: {
        n: 1,
        watermark: false,
        size: qwenSize(req),
        prompt_extend: Boolean(req.promptExtend),
        ...(negativePrompt ? { negative_prompt: negativePrompt } : {}),
      },
    }),
    responseType: 'text',
    timeoutMs: 0,
  }, signal);
  const body = response.bodyText ?? '';
  if (!response.ok) throw parseHttpError(response.status, body, endpoint.apiKey);

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('图片服务返回了无效的 JSON。');
  }
  const { images, text } = readResult(payload);
  const revisedPrompt = text ? redactApiKey(text, endpoint.apiKey) : undefined;
  for (const value of images) {
    if (typeof value !== 'string') continue;
    const source = value.trim();
    if (/^https?:\/\//i.test(source)) {
      const image = await downloadImageAsBase64(source, transport, signal);
      return { ...image, revisedPrompt, durationMs: Date.now() - started };
    }
    const imageBase64 = stripBase64DataUrlPrefix(source);
    const mimeType = sniffImageMimeTypeFromBase64(imageBase64);
    if (mimeType) return { imageBase64, mimeType, revisedPrompt, durationMs: Date.now() - started };
  }
  throw new Error('图片服务未返回受支持的图片。');
}

export function createQwenImageProvider(transport: HttpTransport = defaultHttpTransport): ImageEditProvider {
  const relay = createOpenAiImageProvider(transport);
  return {
    protocol: 'qwen-image',
    async editImage(req) {
      validateEndpoint(req.endpoint);
      const url = new URL(req.endpoint.baseUrl.trim());
      try {
        return await (isDashScopeHost(url.href) || /\/(?:services\/aigc|api\/v1)(?:\/|$)/i.test(url.pathname)
          ? editNative(req, url, transport)
          : relay.editImage(req));
      } catch (error) {
        if (!(error instanceof Error)) throw new Error('图片服务请求失败。');
        const message = redactApiKey(error.message, req.endpoint.apiKey);
        if (message === error.message) throw error;
        const sanitized = new Error(message);
        sanitized.name = error.name;
        throw sanitized;
      }
    },
  };
}
