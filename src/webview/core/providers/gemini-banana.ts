// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { stripBase64DataUrlPrefix } from '@core/base64';
import { getModelCapability, resolveEffectiveAspectRatio } from '@core/model-registry';
import type { ImageEditProvider, ImageEditRequest, ImageEditResult } from '@core/types';
import {
  defaultHttpTransport,
  normalizeBaseUrl,
  parseHttpError,
  redactApiKey,
  sniffImageMimeTypeFromBase64,
} from './base';
import type { HttpTransport } from './base';
import { mergeHeaders, nextRequestId, validateEndpoint } from './gateway';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanBase64(value: string): string {
  return stripBase64DataUrlPrefix(value);
}

function imageMime(value: unknown): 'image/png' | 'image/jpeg' | 'image/webp' | undefined {
  if (value === 'image/png' || value === 'image/jpeg' || value === 'image/webp') return value;
  return undefined;
}

async function edit(req: ImageEditRequest, transport: HttpTransport): Promise<ImageEditResult> {
  const started = Date.now();
  const { endpoint } = req;
  validateEndpoint(endpoint);
  const baseUrl = normalizeBaseUrl(endpoint.baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-goog-api-key': endpoint.apiKey,
  };
  if (new URL(baseUrl).hostname.toLowerCase() !== 'generativelanguage.googleapis.com') {
    headers.Authorization = `Bearer ${endpoint.apiKey}`;
  }
  const nativeMask = req.useNativeMask ? req.baseImage.maskBase64 : undefined;
  const parts: Array<Record<string, unknown>> = [
    { text: req.prompt },
    {
      inlineData: { mimeType: req.baseImage.mimeType, data: cleanBase64(req.baseImage.imageBase64) },
      ...(nativeMask ? { annotations: [{ type: 'image_metadata', reference_type: 'base_image' }] } : {}),
    },
  ];
  if (nativeMask) {
    parts.push({
      inlineData: { mimeType: 'image/png', data: cleanBase64(nativeMask) },
      annotations: [{ type: 'image_metadata', reference_type: 'mask' }],
    });
  }
  for (const reference of req.referenceImages ?? []) {
    parts.push({ inlineData: { mimeType: reference.mimeType, data: cleanBase64(reference.base64) } });
  }
  const imageConfig: Record<string, string> = {};
  if (req.resolutionTier) imageConfig.imageSize = req.resolutionTier;
  const capability = getModelCapability('gemini-image', endpoint.modelId, endpoint.modelAliases?.[endpoint.modelId]);
  const aspectRatio = resolveEffectiveAspectRatio(
    req.aspectRatio,
    req.baseImage.capturedWidth || req.baseImage.documentWidth,
    req.baseImage.capturedHeight || req.baseImage.documentHeight,
    capability.supportedAspectRatios,
  );
  if (aspectRatio) imageConfig.aspectRatio = aspectRatio;
  if (req.transparentBackground) {
    imageConfig.background = 'transparent';
  }
  if (req.bananaTaskMode === 'upscale') imageConfig.task = 'UPSCALE';
  const response = await transport.request({
    requestId: nextRequestId('gemini'),
    url: `${baseUrl}/v1beta/models/${encodeURIComponent(endpoint.modelId.trim().replace(/^models\//i, ''))}:generateContent`,
    method: 'POST',
    headers: mergeHeaders(headers, endpoint.customHeaders),
    bodyText: JSON.stringify({
      contents: [{ role: 'user', parts }],
      ...(req.enableSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        ...(req.thinkingLevel ? { thinkingConfig: { thinkingLevel: req.thinkingLevel.toUpperCase() } } : {}),
        ...(Object.keys(imageConfig).length ? { imageConfig } : {}),
      },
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
  if (!isRecord(payload)) throw new Error('图片服务返回了无效的响应。');
  if (isRecord(payload.promptFeedback) && payload.promptFeedback.blockReason) {
    throw new Error('请求因安全策略被阻止。');
  }
  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  let revisedPrompt: string | undefined;
  const finalImages: NonNullable<ImageEditResult['extraImages']>[number][] = [];
  let thoughtImage: (typeof finalImages)[number] | undefined;
  let safetyBlocked = false;
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    if (['SAFETY', 'IMAGE_SAFETY', 'PROHIBITED_CONTENT'].includes(String(candidate.finishReason))) {
      safetyBlocked = true;
    }
    if (!isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) continue;
    for (const part of candidate.content.parts) {
      if (!isRecord(part)) continue;
      if (part.thought !== true && typeof part.text === 'string' && part.text) {
        revisedPrompt = revisedPrompt ? `${revisedPrompt}\n${part.text}` : part.text;
      }
      const inline = isRecord(part.inlineData) ? part.inlineData : part.inline_data;
      if (isRecord(inline) && typeof inline.data === 'string') {
        const cleaned = cleanBase64(inline.data);
        const rawMime = inline.mimeType ?? inline.mime_type;
        const mime = sniffImageMimeTypeFromBase64(cleaned) ?? imageMime(rawMime);
        if (mime && cleaned) {
          const image = { imageBase64: cleaned, mimeType: mime };
          if (part.thought === true) thoughtImage = image;
          else finalImages.push(image);
        }
      }
    }
  }
  const [finalImage, ...extraImages] = finalImages;
  const image = finalImage ?? thoughtImage;
  if (!image) {
    if (safetyBlocked) throw new Error('图片生成结果因安全策略被阻止。');
    throw new Error('图片服务未返回受支持的图片。');
  }
  return {
    ...image,
    ...(extraImages.length > 0 ? { extraImages } : {}),
    ...(revisedPrompt ? { revisedPrompt: redactApiKey(revisedPrompt, endpoint.apiKey) } : {}),
    durationMs: Date.now() - started,
  };
}

export function createGeminiBananaProvider(transport: HttpTransport = defaultHttpTransport): ImageEditProvider {
  return {
    protocol: 'gemini-image',
    async editImage(req) {
      try {
        return await edit(req, transport);
      } catch (error: unknown) {
        const safe = new Error(redactApiKey(error instanceof Error ? error.message : '图片服务请求失败。', req.endpoint.apiKey));
        if (req.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) safe.name = 'AbortError';
        throw safe;
      }
    },
  };
}
