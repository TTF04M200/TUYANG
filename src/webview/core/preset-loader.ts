// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { PresetCategory, PresetIndexManifest, PresetItem } from '../../core/types';
import { isBuiltInPresetCategory, isNonEmptyString, isObject, isPresetItem } from './config-migration';
import { hostRpc, isUxpHostConnected } from './rpc-client';

export { isBuiltInPresetCategory, isResolutionTier, parseAndMigrateConfig } from './config-migration';

function isManifest(value: unknown): value is PresetIndexManifest {
  if (!isObject(value) || !Array.isArray(value.categories)) return false;
  return (
    isNonEmptyString(value.version) &&
    isNonEmptyString(value.generatedAt) &&
    Number.isSafeInteger(value.totalCount) &&
    typeof value.totalCount === 'number' &&
    value.totalCount >= 0 &&
    value.categories.every((category: unknown) => {
      if (!isObject(category)) return false;
      return (
        isBuiltInPresetCategory(category.id) &&
        isNonEmptyString(category.label) &&
        isNonEmptyString(category.file) &&
        typeof category.count === 'number' &&
        Number.isSafeInteger(category.count) &&
        category.count >= 0
      );
    })
  );
}

async function fetchJson(path: string, signal?: AbortSignal): Promise<unknown> {
  if (isUxpHostConnected()) {
    try {
      const text = await hostRpc.readPluginJson(path);
      return JSON.parse(text) as unknown;
    } catch {
      // Fallback to fetch below if needed
    }
  }
  let response: Response;
  try {
    response = await fetch(path, { signal });
  } catch {
    throw new Error('加载预设失败：网络请求未完成');
  }
  if (!response.ok) throw new Error(`加载预设失败：HTTP ${response.status}`);
  try {
    const data: unknown = await response.json();
    return data;
  } catch {
    throw new Error('加载预设失败：JSON 格式无效');
  }
}

function presetPath(basePath: string, file: string): string {
  return `${basePath.replace(/\/+$/, '')}/${file}`;
}

export async function loadPresetIndex(
  basePath = './presets',
  signal?: AbortSignal,
): Promise<PresetIndexManifest> {
  const data = await fetchJson(presetPath(basePath, 'index.json'), signal);
  if (!isManifest(data)) throw new Error('加载预设索引失败：数据结构无效');
  return data;
}

export async function loadPresetCategory(
  file: string,
  basePath = './presets',
  signal?: AbortSignal,
): Promise<PresetItem[]> {
  const data = await fetchJson(presetPath(basePath, file), signal);
  if (!Array.isArray(data) || !data.every((item: unknown) => isPresetItem(item))) {
    throw new Error('加载预设分类失败：数据结构无效');
  }
  return data;
}

const presetSearchText = new WeakMap<PresetItem, string>();

function getPresetSearchText(preset: PresetItem): string {
  const cached = presetSearchText.get(preset);
  if (cached !== undefined) return cached;

  const searchText = [preset.title, ...preset.tags, preset.subCategory ?? '', preset.prompt]
    .join('\n').toLowerCase();
  presetSearchText.set(preset, searchText);
  return searchText;
}

function copyPreset(preset: PresetItem, custom = false): PresetItem {
  const copy = { ...preset, tags: [...preset.tags], ...(custom ? { isCustom: true } : {}) };
  presetSearchText.set(copy, getPresetSearchText(preset));
  return copy;
}

export function mergeAndDeduplicatePresets(
  staticPresets: ReadonlyArray<PresetItem>,
  customPresets: ReadonlyArray<PresetItem>,
): PresetItem[] {
  const merged = new Map<string, PresetItem>();
  for (const preset of staticPresets) {
    if (!merged.has(preset.id)) merged.set(preset.id, copyPreset(preset));
  }
  for (const preset of customPresets) {
    merged.set(preset.id, copyPreset(preset, true));
  }
  return [...merged.values()];
}

export function filterPresets(
  presets: ReadonlyArray<PresetItem>,
  category: PresetCategory | 'all',
  query: string,
): PresetItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return presets.filter((preset) => {
    if (category !== 'all' && preset.category !== category) return false;
    if (terms.length === 0) return true;
    const searchText = getPresetSearchText(preset);
    return terms.every((term) => searchText.includes(term));
  });
}
