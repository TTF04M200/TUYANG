// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// TuYang Next — Authoritative Shared Type Contracts (Phase 1 + Phase 2)
// Pure TypeScript only: zero React, DOM, Zustand, or UXP runtime imports.
import type { BuiltInPresetCategory, CustomPresetCategory, PresetItem } from './preset-types';
import type { CapturePayload, ColorFixPreviewResult } from './imaging-types';

export type VisualThemeMode = 'industrial' | 'pure-dark';
export type WorkbenchTabId = 'workbench' | 'copilot' | 'cloudflows';

export type {
  CaptureMode,
  BitsPerChannel,
  RectBounds,
  RectSize,
  PaddedSelectionResult,
  DocumentSummary,
  CaptureOptions,
  CapturePayload,
  RawImageBuffer,
  LabStats,
  ColorFixDelta,
  ColorFixInput,
  ColorFixResult,
  FrequencyBlendInput,
  FrequencyBlendResult,
  CommitOptions,
  CommitResult,
  ReferenceLayerCapture,
  ReferenceImageSlot,
  ColorFixPreviewResult,
} from './imaging-types';

export interface Phase1MockConfig {
  yellowShift: number;
  brightnessShift: number;
  contrastScale: number;
  innerTintStrength: number;
  pixelOffsetX: number;
  pixelOffsetY: number;
}

export interface HostPingResult {
  ok: true;
  host: 'photoshop' | 'browser-mock';
  psVersion: string;
  uxpVersion: string;
}

// Phase 2 & 3 — Cloud Model Protocols, Capabilities & Task Queue
export type ImageProviderProtocol = 'gemini-image' | 'openai-image' | 'seedream' | 'qwen-image' | 'runninghub-image';
export type ProviderProtocol =
  | ImageProviderProtocol
  | 'openai-chat' | 'gemini-chat' | 'anthropic-chat'
  | 'runninghub';
export type ResolutionTier = '1K' | '2K' | '4K' | '8K';
export type GeminiThinkingLevel = 'minimal' | 'medium' | 'high';
export type BananaTaskMode = 'edit' | 'upscale' | 'perception_map';
export type PerceptionMapKind = 'depth' | 'normal' | 'segmentation';

export interface EndpointProfile {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  enabledModels?: string[];
  modelProtocols?: Record<string, ProviderProtocol>;
  modelAliases?: Record<string, string>;
  customHeaders?: Record<string, string>;
}

export interface ModelCapability {
  protocol: ImageProviderProtocol;
  displayName: string;
  shortTag: string;
  defaultModelId: string;
  defaultBaseUrl: string;
  maxReferenceImages: number;
  supportsNativeMask: boolean;
  supportsThinkingLevel?: boolean;
  supportsTransparentBackground?: boolean;
  supportsUpscaleTask?: boolean;
  supportsSearchGrounding?: boolean;
  supportsPerceptionMaps?: boolean;
  supportsPromptExtend?: boolean;
  supportsNegativePrompt?: boolean;
  supportedAspectRatios: ReadonlyArray<string>;
  supportedResolutionTiers: ReadonlyArray<ResolutionTier>;
  supportsCandidateCount: boolean;
}

export interface ImageEditRequest {
  endpoint: EndpointProfile;
  baseImage: CapturePayload;
  referenceImages?: ReadonlyArray<{ base64: string; mimeType: string }>;
  prompt: string;
  aspectRatio?: string;
  resolutionTier?: ResolutionTier;
  thinkingLevel?: GeminiThinkingLevel;
  transparentBackground?: boolean;
  bananaTaskMode?: BananaTaskMode;
  perceptionMapKind?: PerceptionMapKind;
  useNativeMask?: boolean;
  enableSearchGrounding?: boolean;
  promptExtend?: boolean;
  negativePrompt?: string;
  signal?: AbortSignal;
}

export interface ImageEditResult {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  extraImages?: ReadonlyArray<Pick<ImageEditResult, 'imageBase64' | 'mimeType'>>;
  revisedPrompt?: string;
  durationMs: number;
}

export interface ImageEditProvider {
  readonly protocol: ImageProviderProtocol;
  editImage(req: ImageEditRequest): Promise<ImageEditResult>;
}

export type TaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface GenerationTask {
  attempt?: number;
  batchGroupName?: string;
  id: string;
  endpointId: string;
  endpointName: string;
  protocol: ImageProviderProtocol;
  modelTag: string;
  prompt: string;
  capture: CapturePayload;
  aspectRatio?: string;
  resolutionTier?: ResolutionTier;
  status: TaskStatus;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  result?: ImageEditResult;
  preserveAlpha?: boolean;
  error?: string;
  enableColorFix: boolean;
  preserveHighFreqTexture: boolean;
  colorFixPreview?: ColorFixPreviewResult;
  committedLayerId?: number;
}

export interface AppPersistedConfig {
  aspectRatio?: string;
  resolutionTier?: ResolutionTier;
  candidateCount?: number;
  autoCommitOnGenerate?: boolean;
  groupBatchCommits?: boolean;
  version: 2;
  theme: VisualThemeMode;
  fontScale?: number;
  paddingRatio: number;
  maskFeatherPx: number;
  enableColorFix: boolean;
  preserveHighFreqTexture: boolean;
  colorFixResolutions?: ResolutionTier[];
  maxConcurrency: number;
  activeEndpointId: string;
  activeChatEndpointId?: string;
  activeRunningHubEndpointId?: string;
  endpoints: EndpointProfile[];
  customPresets: PresetItem[];
  favoritePresetIds?: string[];
  customCategories?: CustomPresetCategory[];
  hiddenPresetIds?: string[];
  hiddenCategoryIds?: BuiltInPresetCategory[];
  categoryLabelOverrides?: Partial<Record<BuiltInPresetCategory, string>>;
}

// Re-export Phase 3 AI Copilot contracts
export type {
  ChatCopilotRequest,
  ChatCopilotResult,
  ChatProviderProtocol,
  CopilotAttachment,
  CopilotMessage,
  CopilotPlanCard,
} from './copilot-types';

// Re-export Phase 4 RunningHub curated cloud flow contracts
export type {
  CloudFlowJob,
  RunningHubJobStage,
  RunningHubParamOption,
  RunningHubParamType,
  RunningHubProgress,
  RunningHubRunRequest,
  RunningHubRunResult,
  RunningHubTemplate,
  RunningHubTemplateParam,
  RunningHubTemplatesManifest,
} from './runninghub-types';

// Re-export Host <-> WebView RPC & HTTP proxy contracts
export type {
  HostFocusResult,
  HostRpcApi,
  HttpProxyRequest,
  HttpProxyResponse,
  RpcErrorEnvelope,
  RpcMethodName,
  RpcMethodParams,
  RpcMethodResult,
  RpcRequestEnvelope,
  RpcResponseEnvelope,
  RpcSuccessEnvelope,
} from './rpc-types';

export type {
  BuiltInPresetCategory,
  CustomPresetCategory,
  PresetCategory,
  PresetCategoryMeta,
  PresetIndexManifest,
  PresetItem, PresetDefinition, PresetParameter, PresetRecipe,
  PresetParamType, PresetParamBinding, PresetParamOutput, PresetRangeLevel, PresetSelectOption,
} from './preset-types';
export type {
  CompiledLightingPrompt, LightingPreset, LightingRigState, LightRole, LightSource,
  OpticalModifier, OpticalModifierId, RelightMode, ToolsSubTabId,
} from './lighting/types';
