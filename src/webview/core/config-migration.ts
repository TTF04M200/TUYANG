// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { createDefaultConfig } from '../../core/defaults';
import { validatePresetDefinition } from '../../core/preset-definition';
import {
  isChatProviderProtocol,
  isImageProviderProtocol,
  isRunningHubProtocol,
} from '../../core/model-registry';
import type {
  AppPersistedConfig,
  ResolutionTier,
  BuiltInPresetCategory,
  CustomPresetCategory,
  EndpointProfile,
  PresetItem,
} from '../../core/types';
import { readConfigNumber } from './configValues';

type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isBuiltInPresetCategory(value: unknown): value is BuiltInPresetCategory {
  return value === 'portrait' || value === 'costume_props' || value === 'lighting';
}

function readCustomCategories(value: unknown): CustomPresetCategory[] {
  const categories: CustomPresetCategory[] = [];
  const ids = new Set(['all', 'custom']);
  const labels = new Set<string>();
  if (!Array.isArray(value)) return categories;

  for (const item of value) {
    if (!isObject(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.label)) continue;
    const { id } = item;
    const label = item.label.trim();
    if (isBuiltInPresetCategory(id.trim()) || ids.has(id.trim()) || labels.has(label)) continue;
    ids.add(id.trim());
    labels.add(label);
    categories.push({ id, label });
  }
  return categories;
}

function isImageProtocol(value: unknown): boolean {
  return typeof value === 'string' && isImageProviderProtocol(value);
}

function isChatProtocol(value: unknown): boolean {
  return typeof value === 'string' && isChatProviderProtocol(value);
}

export function isPresetItem(value: unknown): value is PresetItem {
  if (!isObject(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.category) &&
    isNonEmptyString(value.title) &&
    typeof value.prompt === 'string' &&
    Array.isArray(value.tags) &&
    value.tags.every((tag: unknown) => typeof tag === 'string') &&
    (value.subCategory === undefined || typeof value.subCategory === 'string') &&
    (value.recommendedModel === undefined || isImageProtocol(value.recommendedModel)) &&
    (value.isCustom === undefined || typeof value.isCustom === 'boolean') &&
    (value.definition === undefined || validatePresetDefinition(value.definition).valid)
  );
}

function isValidProtocolValue(value: unknown): boolean {
  return (
    isImageProtocol(value) ||
    isChatProtocol(value) ||
    (typeof value === 'string' && isRunningHubProtocol(value))
  );
}

function isEndpoint(value: unknown): value is EndpointProfile {
  if (!isObject(value)) return false;
  const { protocol, customHeaders: headers, enabledModels, modelProtocols, modelAliases } = value;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.baseUrl) &&
    isNonEmptyString(value.modelId) &&
    typeof value.apiKey === 'string' &&
    isValidProtocolValue(protocol) &&
    (headers === undefined ||
      (isObject(headers) && Object.values(headers).every((header) => typeof header === 'string'))) &&
    (enabledModels === undefined ||
      (Array.isArray(enabledModels) && enabledModels.every((item: unknown) => isNonEmptyString(item)))) &&
    (modelProtocols === undefined ||
      (isObject(modelProtocols) && Object.values(modelProtocols).every(isValidProtocolValue))) &&
    (modelAliases === undefined ||
      (isObject(modelAliases) && Object.values(modelAliases).every((alias) => typeof alias === 'string')))
  );
}

const LEGACY_BUILTIN_PLACEHOLDER_IDS = new Set([
  'preset-gemini-official',
  'preset-openai-official',
  'preset-seedream-official',
  'preset-openai-chat-official',
  'preset-gemini-chat-official',
  'preset-runninghub-cn',
]);

export function isResolutionTier(value: unknown): value is ResolutionTier {
  return value === '1K' || value === '2K' || value === '4K' || value === '8K';
}

export function parseAndMigrateConfig(
  json: string,
): { ok: true; config: AppPersistedConfig } | { ok: false; error: string } {
  if (!json.trim()) return { ok: false, error: '配置内容为空' };

  let data: unknown;
  try {
    data = JSON.parse(json) as unknown;
  } catch {
    return { ok: false, error: '配置不是有效的 JSON' };
  }
  if (!isObject(data)) return { ok: false, error: '配置根节点必须是对象' };
  if (data.version !== undefined && data.version !== 1 && data.version !== 2) {
    return { ok: false, error: '配置版本无效或不受支持' };
  }

  const defaults = createDefaultConfig();
  const paddingRatio = readConfigNumber(data.paddingRatio, defaults.paddingRatio, 0, 0.5) ?? defaults.paddingRatio;
  const maskFeatherPx = readConfigNumber(data.maskFeatherPx, defaults.maskFeatherPx, 0, 40) ?? defaults.maskFeatherPx;
  const maxConcurrency = readConfigNumber(data.maxConcurrency, defaults.maxConcurrency, 1, 6, true) ?? defaults.maxConcurrency;

  let endpoints: EndpointProfile[] = [];
  if (data.endpoints !== undefined) {
    if (!Array.isArray(data.endpoints)) {
      return { ok: false, error: '配置中的服务端点无效' };
    }
    const validEndpoints = data.endpoints.filter(isEndpoint);
    if (data.endpoints.length > 0 && validEndpoints.length === 0) {
      return { ok: false, error: '配置中的服务端点无效' };
    }
    endpoints = validEndpoints
      .map((endpoint: EndpointProfile) => ({
        ...endpoint,
        ...(endpoint.enabledModels === undefined ? {} : { enabledModels: [...endpoint.enabledModels] }),
        ...(endpoint.modelProtocols === undefined ? {} : { modelProtocols: { ...endpoint.modelProtocols } }),
        ...(endpoint.modelAliases === undefined ? {} : { modelAliases: { ...endpoint.modelAliases } }),
        ...(endpoint.customHeaders === undefined
          ? {}
          : { customHeaders: { ...endpoint.customHeaders } }),
      }))
      .filter((ep) => !LEGACY_BUILTIN_PLACEHOLDER_IDS.has(ep.id) || ep.apiKey.trim() !== '');
  }

  let customPresets = defaults.customPresets;
  if (data.customPresets !== undefined) {
    if (!Array.isArray(data.customPresets)) {
      return { ok: false, error: '配置中的自定义预设无效' };
    }
    customPresets = data.customPresets.filter(isPresetItem).map((preset) => ({
      ...preset,
      tags: [...preset.tags],
    }));
  }

  const favoritePresetIds = Array.isArray(data.favoritePresetIds)
    ? [...new Set(data.favoritePresetIds.filter(isNonEmptyString))]
    : [];

  const imageEndpoints = endpoints.filter((endpoint) => isImageProtocol(endpoint.protocol));
  const activeEndpointId =
    imageEndpoints.find((endpoint) => endpoint.id === data.activeEndpointId)?.id ??
    imageEndpoints[0]?.id ??
    '';

  const chatEndpoints = endpoints.filter((endpoint) => isChatProtocol(endpoint.protocol));
  const activeChatEndpointId =
    chatEndpoints.find((endpoint) => endpoint.id === data.activeChatEndpointId)?.id ??
    chatEndpoints[0]?.id;

  const runningHubEndpoints = endpoints.filter((endpoint) => isRunningHubProtocol(endpoint.protocol));
  const activeRunningHubEndpointId =
    runningHubEndpoints.find((endpoint) => endpoint.id === data.activeRunningHubEndpointId)?.id ??
    runningHubEndpoints[0]?.id;

  return {
    ok: true,
    config: {
      version: 2,
      theme: data.theme === 'industrial' || data.theme === 'pure-dark' ? data.theme : defaults.theme,
      fontScale: readConfigNumber(data.fontScale, defaults.fontScale ?? 1, 0.85, 1.3) ?? 1,
      paddingRatio,
      maskFeatherPx,
      enableColorFix: typeof data.enableColorFix === 'boolean' ? data.enableColorFix : defaults.enableColorFix,
      colorFixResolutions: Array.isArray(data.colorFixResolutions)
        ? [...new Set(data.colorFixResolutions.filter(isResolutionTier))] : defaults.colorFixResolutions,
      preserveHighFreqTexture: typeof data.preserveHighFreqTexture === 'boolean'
        ? data.preserveHighFreqTexture : defaults.preserveHighFreqTexture,
      autoCommitOnGenerate: data.autoCommitOnGenerate !== false,
      groupBatchCommits: data.groupBatchCommits !== false,
      maxConcurrency,
      ...(isNonEmptyString(data.aspectRatio) && { aspectRatio: data.aspectRatio.trim() }),
      ...(isResolutionTier(data.resolutionTier) && { resolutionTier: data.resolutionTier }),
      ...(typeof data.candidateCount === 'number' && Number.isInteger(data.candidateCount) &&
        data.candidateCount >= 1 && data.candidateCount <= 4 && { candidateCount: data.candidateCount }),
      activeEndpointId,
      ...(activeChatEndpointId ? { activeChatEndpointId } : {}),
      ...(activeRunningHubEndpointId ? { activeRunningHubEndpointId } : {}),
      endpoints,
      customPresets,
      favoritePresetIds,
      customCategories: readCustomCategories(data.customCategories),
      hiddenPresetIds: Array.isArray(data.hiddenPresetIds)
        ? [...new Set(data.hiddenPresetIds.filter(isNonEmptyString))] : [],
      hiddenCategoryIds: Array.isArray(data.hiddenCategoryIds)
        ? [...new Set(data.hiddenCategoryIds.filter(isBuiltInPresetCategory))] : [],
      ...(isObject(data.categoryLabelOverrides) && {
        categoryLabelOverrides: Object.fromEntries(Object.entries(data.categoryLabelOverrides).flatMap(
          ([id, label]) => isBuiltInPresetCategory(id) && isNonEmptyString(label) ? [[id, label.trim()] as const] : [],
        )),
      }),
    },
  };
}
