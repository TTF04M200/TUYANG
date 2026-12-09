// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { applyBanana3PromptModifiers, type Banana3RequestOptions } from './banana3Options';
import { createClientId } from './workbenchColorFix';
import { stripBase64DataUrlPrefix } from '@core/base64';
import type {
  CaptureMode,
  CapturePayload,
  CopilotAttachment,
  EndpointProfile,
  GenerationTask,
  ImageEditResult,
  ImageProviderProtocol,
  ReferenceImageSlot,
  ResolutionTier,
} from '@core/types';
import { DEFAULT_MOCK_CONFIG } from '@core/defaults';
import {
  getModelCapability,
  isImageProviderProtocol,
} from '@core/model-registry';
import { generateMockResultBase64 } from '@webview/core/mock-generator';
import { executeImageEdit } from '@webview/core/providers';
import { ensureHostCompatibleImage } from '@webview/core/image-transcode';
import type { ImageTaskQueue } from '@webview/core/task-queue';

export function buildContinuationCapture(task: GenerationTask, layerIndex?: number): CapturePayload | null {
  if (task.status !== 'succeeded' || !task.result) return null;
  const extraImages = task.result.extraImages ?? [];
  const chosen =
    typeof layerIndex === 'number' && layerIndex > 0 && layerIndex <= extraImages.length
      ? extraImages[layerIndex - 1]
      : task.result;
  if (!chosen || !chosen.imageBase64) return null;

  const { capture } = task;
  const mimeType: CapturePayload['mimeType'] = chosen.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  return {
    documentId: capture.documentId,
    documentName: capture.documentName,
    documentWidth: capture.documentWidth,
    documentHeight: capture.documentHeight,
    bitsPerChannel: capture.bitsPerChannel,
    colorProfileName: capture.colorProfileName,
    mode: capture.mode,
    ...(capture.selectionBounds ? { selectionBounds: capture.selectionBounds } : {}),
    paddedBounds: capture.paddedBounds,
    paddingRatio: capture.paddingRatio,
    capturedWidth: capture.capturedWidth,
    capturedHeight: capture.capturedHeight,
    ...(capture.maskBase64 ? { maskBase64: capture.maskBase64 } : {}),
    imageBase64: stripBase64DataUrlPrefix(chosen.imageBase64),
    mimeType,
    capturedAt: Date.now(),
  };
}

export function buildTaskRunner(params: {
  offline: boolean;
  endpoint: EndpointProfile | undefined;
  capture: CapturePayload;
  references: ReadonlyArray<{ base64: string; mimeType: string }>;
  prompt: string;
  aspectRatio: string | undefined;
  resolutionTier: ResolutionTier;
  bananaOptions?: Banana3RequestOptions;
}): (signal: AbortSignal) => Promise<ImageEditResult> {
  return async (signal: AbortSignal): Promise<ImageEditResult> => {
    if (params.offline) {
      const started = Date.now();
      const imageBase64 = await generateMockResultBase64(
        params.capture,
        DEFAULT_MOCK_CONFIG,
      );
      if (signal.aborted) throw new DOMException('已取消任务', 'AbortError');
      return {
        imageBase64,
        mimeType: 'image/png',
        durationMs: Date.now() - started,
      };
    }

    if (!params.endpoint) throw new Error('未找到可用线路。');
    const result = await executeImageEdit({
      endpoint: params.endpoint,
      baseImage: params.capture,
      referenceImages: params.references,
      prompt: applyBanana3PromptModifiers(params.prompt, params.bananaOptions),
      aspectRatio: params.aspectRatio,
      resolutionTier: params.resolutionTier,
      ...params.bananaOptions,
      ...(params.bananaOptions?.perceptionMapKind ? { perceptionMapKind: params.bananaOptions.perceptionMapKind } : {}),
      ...(params.bananaOptions?.promptExtend !== undefined ? { promptExtend: params.bananaOptions.promptExtend } : {}),
      ...(params.bananaOptions?.negativePrompt ? { negativePrompt: params.bananaOptions.negativePrompt } : {}),
      signal,
    });
    const image = result.mimeType === 'image/webp'
      ? await ensureHostCompatibleImage(result.imageBase64, result.mimeType) : result;
    const extraImages = [];
    for (const extra of result.extraImages ?? []) {
      if (signal.aborted) throw new DOMException('已取消任务', 'AbortError');
      extraImages.push(extra.mimeType === 'image/webp'
        ? await ensureHostCompatibleImage(extra.imageBase64, extra.mimeType) : extra);
    }
    return { ...result, ...image, ...(result.extraImages ? { extraImages } : {}) };
  };
}

export function base64ToReferenceSlot(
  imageBase64: string, label: string, width: number, height: number, fixedId?: string,
): ReferenceImageSlot {
  const base64 = stripBase64DataUrlPrefix(imageBase64);
  return {
    id: fixedId ?? createClientId(), label, width, height,
    imageBase64: base64, previewBase64: base64, mimeType: 'image/png',
  };
}

export interface LightingHandoffPayload {
  prompt: string;
  referenceSlot: ReferenceImageSlot;
  mode?: 'append' | 'replace';
}

export function buildLightingHandoff(
  state: { prompt: string; referenceSlots: ReferenceImageSlot[] },
  { prompt, referenceSlot, mode = 'replace' }: LightingHandoffPayload,
  limit: number,
) {
  const index = state.referenceSlots.findIndex(({ id }) => id === referenceSlot.id);
  const referenceSlots = index >= 0
    ? state.referenceSlots.map((slot, position) => position === index ? referenceSlot : slot)
    : [referenceSlot, ...state.referenceSlots].slice(0, limit);
  const statusMessage = index < 0 && state.referenceSlots.length >= limit
    ? '参考图已满，已移除末尾参考图以加入光球。' : '';
  const block = `[光影设定]\n${prompt.trim()}\n[/光影设定]`;
  const pattern = /\[光影设定\][\s\S]*?\[\/光影设定\]/;
  const nextPrompt = mode === 'replace' && pattern.test(state.prompt)
    ? state.prompt.replace(pattern, () => block)
    : [state.prompt, block].filter(Boolean).join('\n\n');
  return { prompt: nextPrompt, referenceSlots, statusMessage };
}

export function getReferenceLimit(endpoint: EndpointProfile | undefined): number {
  return endpoint && isImageProviderProtocol(endpoint.protocol)
    ? getModelCapability(endpoint.protocol, endpoint.modelId, endpoint.modelAliases?.[endpoint.modelId]).maxReferenceImages
    : 4;
}

export function formatCommitLayerName(modelTag: string, prompt: string): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const shortPrompt = prompt.replace(/\s+/g, ' ').trim().slice(0, 18) || '精修';
  return `[${modelTag}] ${shortPrompt} ${hh}:${mm}`;
}

export function isValidCaptureMode(mode: unknown): mode is CaptureMode {
  return (
    mode === 'selection_padded' ||
    mode === 'full_canvas' ||
    mode === 'active_layer'
  );
}

export function mergeCopilotReferences(
  existing: ReadonlyArray<ReferenceImageSlot>,
  attachments: ReadonlyArray<CopilotAttachment>,
  limit: number,
): ReferenceImageSlot[] {
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  const result: ReferenceImageSlot[] = [];
  const seen = new Set<string>();

  for (const slot of existing) {
    if (result.length >= max) break;
    if (seen.has(slot.imageBase64)) continue;
    seen.add(slot.imageBase64);
    result.push(slot);
  }

  for (const attachment of attachments) {
    if (result.length >= max) break;
    if (attachment.kind !== 'reference' || seen.has(attachment.imageBase64)) {
      continue;
    }
    seen.add(attachment.imageBase64);
    result.push({
      id: attachment.id,
      label: attachment.label,
      imageBase64: attachment.imageBase64,
      previewBase64: attachment.previewBase64,
      mimeType: attachment.mimeType,
      width: attachment.width,
      height: attachment.height,
    });
  }

  return result;
}

export function findEndpointByProtocol(
  endpoints: ReadonlyArray<EndpointProfile>,
  protocol: ImageProviderProtocol,
): EndpointProfile | undefined {
  return endpoints.find((endpoint) => endpoint.protocol === protocol);
}

export function resolveHandoffEndpoint(
  endpoints: ReadonlyArray<EndpointProfile>,
  current: EndpointProfile | undefined,
  recommendedProtocol?: ImageProviderProtocol,
): EndpointProfile | undefined {
  const currentIsImage = Boolean(current && isImageProviderProtocol(current.protocol));
  const currentHasKey = Boolean(currentIsImage && current?.apiKey.trim());
  if (currentHasKey) return current;

  if (recommendedProtocol) {
    const configuredMatch = endpoints.find(
      (endpoint) => endpoint.protocol === recommendedProtocol && Boolean(endpoint.apiKey.trim()),
    );
    if (configuredMatch) return configuredMatch;
  }

  if (currentIsImage) return current;

  const anyConfiguredImage = endpoints.find(
    (endpoint) => isImageProviderProtocol(endpoint.protocol) && Boolean(endpoint.apiKey.trim()),
  );
  if (anyConfiguredImage) return anyConfiguredImage;

  return recommendedProtocol
    ? endpoints.find((endpoint) => endpoint.protocol === recommendedProtocol)
    : endpoints.find((endpoint) => isImageProviderProtocol(endpoint.protocol));
}

export function sanitizeErrorMessage(error: unknown, secret?: string): string {
  const message = error instanceof Error ? error.message : '未知错误';
  const trimmed = secret?.trim();
  if (!trimmed) return message;
  return message.split(trimmed).join('[已隐藏]');
}

export { createClientId, decodeReferenceFile, fileToReferenceSlot, syncAutoColorFixPreviews } from './workbenchColorFix';

let batchSequence = 0;

function formatBatchGroupName(): string {
  const time = new Date().toTimeString().slice(0, 8);
  return `[TuYang 组] ${time} #${++batchSequence}`;
}

export function enqueueGenerationBatch(params: {
  queue: ImageTaskQueue;
  offline: boolean;
  endpoint: EndpointProfile | undefined;
  capture: CapturePayload;
  referenceSlots: ReadonlyArray<ReferenceImageSlot>;
  promptText: string;
  aspectRatio: string | undefined;
  resolutionTier: ResolutionTier;
  candidateCount: number;
  groupBatchCommits: boolean;
  enableColorFix: boolean;
  preserveHighFreqTexture: boolean;
  preserveAlpha?: boolean;
  bananaOptions?: Banana3RequestOptions;
}): number {
  const protocol =
    params.endpoint && isImageProviderProtocol(params.endpoint.protocol)
      ? params.endpoint.protocol
      : 'gemini-image';
  const capability = getModelCapability(protocol, params.endpoint?.modelId, params.endpoint?.modelAliases?.[params.endpoint.modelId]);
  const resolutionTier = capability.supportedResolutionTiers.includes(params.resolutionTier)
    ? params.resolutionTier : (capability.supportedResolutionTiers[0] ?? params.resolutionTier);
  const aspectRatio = params.aspectRatio && capability.supportedAspectRatios.includes(params.aspectRatio)
    ? params.aspectRatio : undefined;
  const count = params.offline ? 1 : params.candidateCount;
  const batchGroupName = count > 1 && params.groupBatchCommits ? formatBatchGroupName() : undefined;
  const references = params.referenceSlots
    .slice(0, capability.maxReferenceImages)
    .map((slot) => ({ base64: slot.imageBase64, mimeType: slot.mimeType }));

  for (let index = 0; index < count; index += 1) {
    params.queue.enqueue(
      {
        endpointId: params.offline ? 'offline-mock' : (params.endpoint?.id ?? 'default'),
        endpointName: params.offline ? '离线 Mock' : (params.endpoint?.name ?? capability.displayName),
        protocol,
        modelTag: params.offline ? 'Mock' : capability.shortTag,
        prompt: params.promptText,
        capture: params.capture,
        aspectRatio,
        resolutionTier,
        ...(params.preserveAlpha ? { preserveAlpha: true } : {}),
        ...(batchGroupName ? { batchGroupName } : {}),
        enableColorFix: params.enableColorFix,
        preserveHighFreqTexture: params.preserveHighFreqTexture,
      },
      buildTaskRunner({
        offline: params.offline,
        endpoint: params.endpoint,
        capture: params.capture,
        references,
        prompt: params.promptText,
        aspectRatio,
        resolutionTier,
        bananaOptions: params.bananaOptions,
      }),
    );
  }
  return count;
}
