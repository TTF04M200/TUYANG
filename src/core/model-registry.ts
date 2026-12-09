// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Declarative capability registry for Phase 2 image models & Phase 3 chat models.
// Pure TypeScript: drives UI parameter controls without model if/else branches.

import type {
  ChatProviderProtocol,
  ImageProviderProtocol,
  ModelCapability,
} from './types';

export interface ChatProtocolMeta {
  protocol: ChatProviderProtocol;
  displayName: string;
  shortTag: string;
  defaultModelId: string;
  defaultBaseUrl: string;
}

export interface RunningHubProtocolMeta {
  protocol: 'runninghub';
  displayName: string;
  shortTag: string;
  defaultModelId: string;
  defaultBaseUrl: string;
  regionUrls: Readonly<Record<'cn' | 'global', string>>;
}

export const MODEL_CAPABILITIES: Readonly<Record<ImageProviderProtocol, ModelCapability>> = {
  'gemini-image': {
    protocol: 'gemini-image',
    displayName: 'Nano Banana (Gemini Image)',
    shortTag: 'Banana',
    defaultModelId: 'gemini-nano-banana-3',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    maxReferenceImages: 4,
    supportsNativeMask: false,
    supportedAspectRatios: ['Auto', '1:1', '3:4', '4:3', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9'],
    supportedResolutionTiers: ['1K', '2K', '4K'],
    supportsCandidateCount: true,
  },
  'openai-image': {
    protocol: 'openai-image',
    displayName: 'GPT Image (OpenAI)',
    shortTag: 'GPT-Img',
    defaultModelId: 'gpt-image-1',
    defaultBaseUrl: 'https://api.openai.com',
    maxReferenceImages: 4,
    supportsNativeMask: true,
    supportedAspectRatios: ['Auto', '1:1', '3:2', '2:3'],
    supportedResolutionTiers: ['1K', '2K'],
    supportsCandidateCount: true,
  },
  seedream: {
    protocol: 'seedream',
    displayName: 'Seedream (Volcengine)',
    shortTag: 'Seedream',
    defaultModelId: 'doubao-seedream-3-0-t2i-250415',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    maxReferenceImages: 2,
    supportsNativeMask: false,
    supportedAspectRatios: ['Auto', '1:1', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9'],
    supportedResolutionTiers: ['1K', '2K', '4K'],
    supportsCandidateCount: true,
  },
  'qwen-image': {
    protocol: 'qwen-image',
    displayName: 'Qwen Image (阿里云百炼)',
    shortTag: 'Qwen',
    defaultModelId: 'qwen-image-3.0',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    maxReferenceImages: 3,
    supportsNativeMask: false,
    supportsPromptExtend: true,
    supportsNegativePrompt: true,
    supportedAspectRatios: ['Auto', '1:1', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9'],
    supportedResolutionTiers: ['1K', '2K'],
    supportsCandidateCount: true,
  },
  'runninghub-image': {
    protocol: 'runninghub-image',
    displayName: 'RunningHub 标准模型 API',
    shortTag: 'RH-Img',
    defaultModelId: 'rhart-image-n-g31-flash-official/image-to-image',
    defaultBaseUrl: 'https://www.runninghub.ai',
    maxReferenceImages: 8,
    supportsNativeMask: false,
    supportedAspectRatios: ['Auto', '1:1', '3:4', '4:3', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9'],
    supportedResolutionTiers: ['1K', '2K', '4K'],
    supportsCandidateCount: true,
  },
};

export const CHAT_PROTOCOL_META: Readonly<Record<ChatProviderProtocol, ChatProtocolMeta>> = {
  'openai-chat': {
    protocol: 'openai-chat',
    displayName: 'OpenAI 多模态对话 (兼容)',
    shortTag: 'Chat-OAI',
    defaultModelId: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com',
  },
  'gemini-chat': {
    protocol: 'gemini-chat',
    displayName: 'Gemini 多模态对话',
    shortTag: 'Chat-Gem',
    defaultModelId: 'gemini-2.5-flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
  },
  'anthropic-chat': {
    protocol: 'anthropic-chat',
    displayName: 'Claude (Anthropic)',
    shortTag: 'Claude',
    defaultModelId: 'claude-sonnet-4-5',
    defaultBaseUrl: 'https://api.anthropic.com',
  },
};

export const IMAGE_PROTOCOL_LIST: ReadonlyArray<ImageProviderProtocol> = [
  'gemini-image',
  'openai-image',
  'seedream',
  'qwen-image',
  'runninghub-image',
];

export const CHAT_PROTOCOL_LIST: ReadonlyArray<ChatProviderProtocol> = [
  'openai-chat',
  'gemini-chat',
  'anthropic-chat',
];

export const RUNNINGHUB_PROTOCOL_META: RunningHubProtocolMeta = {
  protocol: 'runninghub',
  displayName: 'RunningHub 云端工作流',
  shortTag: 'RH-Flow',
  defaultModelId: 'ai-app',
  defaultBaseUrl: 'https://www.runninghub.ai',
  regionUrls: {
    cn: 'https://www.runninghub.cn',
    global: 'https://www.runninghub.ai',
  },
};

export function isImageProviderProtocol(value: string): value is ImageProviderProtocol {
  return value === 'gemini-image' || value === 'openai-image' || value === 'seedream' || value === 'qwen-image' || value === 'runninghub-image';
}

export function isChatProviderProtocol(value: string): value is ChatProviderProtocol {
  return value === 'openai-chat' || value === 'gemini-chat' || value === 'anthropic-chat';
}

export function isRunningHubProtocol(value: string): value is 'runninghub' {
  return value === 'runninghub';
}

const BANANA_3_CAPABILITY: ModelCapability = {
  ...MODEL_CAPABILITIES['gemini-image'],
  maxReferenceImages: 14,
  supportsNativeMask: true,
  supportedAspectRatios: [...MODEL_CAPABILITIES['gemini-image'].supportedAspectRatios, '1:4', '4:1', '1:8', '8:1'],
  supportedResolutionTiers: ['1K', '2K', '4K', '8K'],
  supportsThinkingLevel: true,
  supportsTransparentBackground: true,
  supportsUpscaleTask: true,
  supportsSearchGrounding: true,
  supportsPerceptionMaps: true,
};

const SEEDREAM_5_CAPABILITY: ModelCapability = {
  ...MODEL_CAPABILITIES.seedream,
  supportsTransparentBackground: true,
};

const SEEDREAM_55_CAPABILITY: ModelCapability = {
  ...SEEDREAM_5_CAPABILITY,
  maxReferenceImages: 10,
};

function normalizeModelId(modelId?: string): string {
  return modelId?.trim().toLowerCase().replace(/^models\//, '') ?? '';
}

export function isNanoBanana3Model(modelId?: string, displayName?: string): boolean {
  const check = (raw?: string): boolean => {
    const id = normalizeModelId(raw);
    if (!id || /(?:video|t2v|i2v)/.test(id)) return false;
    return id.includes('banana') && id.includes('3');
  };
  return check(modelId) || check(displayName);
}

export function isSeedreamTransparentModel(modelId?: string): boolean {
  const id = normalizeModelId(modelId);
  if (!id || /(?:video|t2v|i2v)/.test(id)) return false;
  return /(?:^|[^a-z0-9])(?:(?:doubao[-_]?)?seedream[-_]?v?5|jimeng[-_]?v?5)(?:$|[^0-9])/.test(id);
}

export function isSeedream55Model(modelId?: string): boolean {
  const id = normalizeModelId(modelId);
  if (!id || /(?:video|t2v|i2v)/.test(id)) return false;
  return /(?:^|[^a-z0-9])(?:(?:doubao[-_]?)?seedream[-_]?v?5|jimeng[-_]?v?5)[._-]5(?:$|[^0-9])/.test(id);
}

const ASPECT_RATIO_PATTERN = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

export function matchClosestAspectRatio(
  width: number | undefined,
  height: number | undefined,
  supportedAspectRatios: ReadonlyArray<string>,
): string | undefined {
  if (width === undefined || height === undefined || width <= 0 || height <= 0
    || !Number.isFinite(width) || !Number.isFinite(height)) return undefined;

  const target = Math.log(width) - Math.log(height);
  let closest: string | undefined;
  let closestDistance = Infinity;
  for (const aspectRatio of supportedAspectRatios) {
    const match = ASPECT_RATIO_PATTERN.exec(aspectRatio);
    const w = Number(match?.[1]);
    const h = Number(match?.[2]);
    if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) continue;
    const distance = Math.abs(target - (Math.log(w) - Math.log(h)));
    if (distance < closestDistance) {
      closest = aspectRatio;
      closestDistance = distance;
    }
  }
  return closest;
}

export function resolveEffectiveAspectRatio(
  requested: string | undefined,
  width: number | undefined,
  height: number | undefined,
  supportedAspectRatios: ReadonlyArray<string>,
): string | undefined {
  const explicit = requested?.trim();
  if (explicit && ASPECT_RATIO_PATTERN.test(explicit)) return explicit;
  return matchClosestAspectRatio(width, height, supportedAspectRatios);
}

export function getModelCapability(protocol: ImageProviderProtocol, modelId?: string, displayName?: string): ModelCapability {
  if (protocol === 'gemini-image' && isNanoBanana3Model(modelId, displayName)) return BANANA_3_CAPABILITY;
  if (protocol === 'seedream') {
    if (isSeedream55Model(modelId)) return SEEDREAM_55_CAPABILITY;
    if (isSeedreamTransparentModel(modelId)) return SEEDREAM_5_CAPABILITY;
  }
  if (protocol === 'runninghub-image') {
    if (isNanoBanana3Model(modelId, displayName)) {
      return {
        ...BANANA_3_CAPABILITY,
        protocol: 'runninghub-image',
        displayName: MODEL_CAPABILITIES['runninghub-image'].displayName,
        shortTag: MODEL_CAPABILITIES['runninghub-image'].shortTag,
        defaultModelId: 'nano-banana-3/edit',
        defaultBaseUrl: MODEL_CAPABILITIES['runninghub-image'].defaultBaseUrl,
        supportsNativeMask: false,
      };
    }
    if (isSeedream55Model(modelId)) {
      return {
        ...MODEL_CAPABILITIES['runninghub-image'],
        maxReferenceImages: 10,
        supportsTransparentBackground: true,
      };
    }
    if (isSeedreamTransparentModel(modelId)) {
      return { ...MODEL_CAPABILITIES['runninghub-image'], supportsTransparentBackground: true };
    }
    if (modelId && /qwen[-_]?image/i.test(modelId)) {
      return {
        ...MODEL_CAPABILITIES['runninghub-image'],
        maxReferenceImages: 3,
        supportedResolutionTiers: ['1K', '2K'],
        supportsPromptExtend: true,
        supportsNegativePrompt: true,
      };
    }
  }
  return MODEL_CAPABILITIES[protocol];
}

export function getChatProtocolMeta(protocol: ChatProviderProtocol): ChatProtocolMeta {
  return CHAT_PROTOCOL_META[protocol];
}
