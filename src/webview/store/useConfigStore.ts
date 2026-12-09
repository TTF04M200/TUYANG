// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import type { AppPersistedConfig, EndpointProfile, PresetItem, ResolutionTier, VisualThemeMode } from '@core/types';
import { createDefaultConfig, DEFAULT_COLOR_FIX_RESOLUTIONS } from '@core/defaults';
import { isChatProviderProtocol, isImageProviderProtocol, isRunningHubProtocol } from '@core/model-registry';
import { isBuiltInPresetCategory, isResolutionTier, parseAndMigrateConfig } from '@webview/core/config-migration';
import { resolveEndpointModelProtocol } from '@webview/core/providers/model-discovery';
import { hostRpc } from '@webview/core/rpc-client';
import { resolveEndpointSelections } from './configEndpointSelections';
import { loadPersistedConfig, savePersistedConfig } from './configPersistence';

export type GenerationParams = Pick<AppPersistedConfig, 'aspectRatio' | 'resolutionTier' | 'candidateCount'>;

interface ConfigState {
  config: AppPersistedConfig;
  loaded: boolean;
  hydrate(): Promise<void>;
  persist(): Promise<void>;
  setTheme(theme: VisualThemeMode): Promise<void>;
  setFontScale(value: number): Promise<void>;
  setActiveEndpointId(id: string): Promise<void>;
  setActiveChatEndpointId(id: string): Promise<void>;
  setActiveRunningHubEndpointId(id: string): Promise<void>;
  setEndpointActiveModel(endpointId: string, modelId: string): Promise<void>;
  upsertEndpoint(profile: EndpointProfile): Promise<void>;
  deleteEndpoint(id: string): Promise<void>;
  setPaddingRatio(value: number): Promise<void>;
  setMaskFeatherPx(value: number): Promise<void>;
  setEnableColorFix(value: boolean): Promise<void>;
  toggleColorFixResolution(tier: ResolutionTier): Promise<void>;
  setPreserveHighFreqTexture(value: boolean): Promise<void>;
  setAutoCommitOnGenerate(value: boolean): Promise<void>;
  setGroupBatchCommits(value: boolean): Promise<void>;
  setGenerationParams(patch: Partial<GenerationParams>): Promise<void>;
  setMaxConcurrency(value: number): Promise<void>;
  addCustomPreset(preset: PresetItem): Promise<void>;
  deleteCustomPreset(id: string): Promise<void>;
  upsertPreset(preset: PresetItem): Promise<void>;
  deletePreset(id: string, isBuiltIn: boolean): Promise<void>;
  restoreHiddenPresets(): Promise<void>;
  addCustomCategory(label: string): Promise<string | null>;
  renameCategory(id: string, label: string): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  restoreHiddenCategories(): Promise<void>;
  toggleFavoritePreset(id: string): Promise<void>;
  exportConfig(): Promise<boolean>;
  importConfig(): Promise<{ ok: boolean; message: string }>;
}

const clamp = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

const applyTheme = (theme: VisualThemeMode): void => {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
};

const applyFontScale = (scale: number): void => {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--ty-font-scale', String(scale));
};
let categorySequence = 0;
type ConfigTransform = (config: AppPersistedConfig) => AppPersistedConfig;

export const useConfigStore = create<ConfigState>((set, get) => {
  let hydratingPromise: Promise<void> | null = null;
  let pendingTransforms: ConfigTransform[] = [];
  let importEpoch = 0;
  const update = (transform: ConfigTransform): Promise<void> => {
    const pending = hydratingPromise;
    if (pending) pendingTransforms.push(transform);
    set((state) => ({ config: transform(state.config) }));
    return pending ?? get().persist();
  };

  return {
    config: createDefaultConfig(),
    loaded: false,

    hydrate() {
      if (hydratingPromise) return hydratingPromise;
      const startImportEpoch = importEpoch;
      pendingTransforms = [];
      const currentPromise = (async () => {
        const loaded = await loadPersistedConfig();
        if (importEpoch !== startImportEpoch) return;
        const merged = pendingTransforms.reduce((config, transform) => transform(config), loaded);
        applyTheme(merged.theme);
        applyFontScale(merged.fontScale ?? 1);
        set({ config: merged, loaded: true });
        while (importEpoch === startImportEpoch && pendingTransforms.length > 0) {
          pendingTransforms = [];
          await savePersistedConfig(get().config);
        }
      })().finally(() => {
        if (hydratingPromise === currentPromise) hydratingPromise = null;
      });
      hydratingPromise = currentPromise;
      return currentPromise;
    },
    persist: () => hydratingPromise ?? savePersistedConfig(get().config),
    setTheme(theme) {
      applyTheme(theme);
      return update((config) => ({ ...config, theme }));
    },
    setFontScale(value) {
      const fontScale = Math.round(clamp(value, 0.85, 1.3) * 100) / 100;
      applyFontScale(fontScale);
      return update((config) => ({ ...config, fontScale }));
    },
    setActiveEndpointId(id) {
      const endpoint = get().config.endpoints.find((item) => item.id === id);
      if (!endpoint || !isImageProviderProtocol(endpoint.protocol)) {
        return Promise.resolve();
      }
      return update((config) => ({ ...config, activeEndpointId: id }));
    },

    setActiveChatEndpointId(id) {
      const endpoint = get().config.endpoints.find((item) => item.id === id);
      if (!endpoint || !isChatProviderProtocol(endpoint.protocol)) {
        return Promise.resolve();
      }
      return update((config) => ({ ...config, activeChatEndpointId: id }));
    },

    setActiveRunningHubEndpointId(id) {
      const endpoint = get().config.endpoints.find((item) => item.id === id);
      if (!endpoint || !isRunningHubProtocol(endpoint.protocol)) {
        return Promise.resolve();
      }
      return update((config) => ({ ...config, activeRunningHubEndpointId: id }));
    },

    setEndpointActiveModel(endpointId, modelId) {
      const nextModelId = modelId.trim();
      if (!nextModelId) return Promise.resolve();
      const target = get().config.endpoints.find((item) => item.id === endpointId);
      if (!target) return Promise.resolve();
      const nextProtocol = resolveEndpointModelProtocol(target, nextModelId);
      return update((config) => ({
        ...config,
        endpoints: config.endpoints.map((endpoint) => {
          if (endpoint.id !== endpointId) return endpoint;
          const nextEnabled =
            endpoint.enabledModels !== undefined && !endpoint.enabledModels.includes(nextModelId)
              ? [...endpoint.enabledModels, nextModelId]
              : endpoint.enabledModels;
          return {
            ...endpoint,
            modelId: nextModelId,
            protocol: nextProtocol,
            ...(nextEnabled !== undefined ? { enabledModels: nextEnabled } : {}),
          };
        }),
      }));
    },

    upsertEndpoint(profile) {
      return update((config) => {
        const isNew = !config.endpoints.some((endpoint) => endpoint.id === profile.id);
        const endpoints = isNew
          ? [...config.endpoints, profile]
          : config.endpoints.map((endpoint) =>
              endpoint.id === profile.id ? profile : endpoint,
            );
        return {
          ...config,
          endpoints,
          ...resolveEndpointSelections(endpoints, config, isNew ? profile.id : undefined),
        };
      });
    },

    deleteEndpoint(id) {
      const current = get().config;
      if (!current.endpoints.some((item) => item.id === id)) {
        return Promise.resolve();
      }
      return update((config) => {
        const endpoints = config.endpoints.filter((endpoint) => endpoint.id !== id);
        return {
          ...config,
          endpoints,
          ...resolveEndpointSelections(endpoints, config),
        };
      });
    },

    setPaddingRatio: (value) => update((config) => ({ ...config, paddingRatio: Math.round(clamp(value, 0, 0.3) * 100) / 100 })),
    setMaskFeatherPx: (value) => update((config) => ({ ...config, maskFeatherPx: Math.round(clamp(value, 0, 40)) })),
    setEnableColorFix: (value) => update((config) => ({ ...config, enableColorFix: value })),
    toggleColorFixResolution: (tier) => update((config) => {
      const tiers = config.colorFixResolutions ?? DEFAULT_COLOR_FIX_RESOLUTIONS;
      const colorFixResolutions = tiers.includes(tier) ? tiers.filter((value) => value !== tier) : [...tiers, tier];
      return { ...config, colorFixResolutions };
    }),
    setPreserveHighFreqTexture(value) {
      return update((config) => ({ ...config, preserveHighFreqTexture: value }));
    },

    setAutoCommitOnGenerate: (value) => update((config) => ({ ...config, autoCommitOnGenerate: value })),
    setGroupBatchCommits: (value) => update((config) => ({ ...config, groupBatchCommits: value })),

    setGenerationParams({ aspectRatio, resolutionTier, candidateCount }) {
      const ratio = aspectRatio?.trim();
      return update((config) => ({
        ...config,
        ...(ratio && { aspectRatio: ratio }),
        ...(isResolutionTier(resolutionTier) && { resolutionTier }),
        ...(candidateCount !== undefined && { candidateCount: Math.round(clamp(candidateCount, 1, 4)) }),
      }));
    },

    setMaxConcurrency(value) {
      return update((config) => ({ ...config, maxConcurrency: Math.round(clamp(value, 1, 4)) }));
    },

    addCustomPreset(preset) {
      return get().upsertPreset({ ...preset, category: 'custom' });
    },

    deleteCustomPreset(id) {
      return get().deletePreset(id, false);
    },

    upsertPreset(preset) {
      return update((config) => ({
        ...config,
        customPresets: [
          ...config.customPresets.filter((item) => item.id !== preset.id),
          { ...preset, isCustom: true },
        ],
        hiddenPresetIds: (config.hiddenPresetIds ?? []).filter((id) => id !== preset.id),
      }));
    },

    deletePreset(id, isBuiltIn) {
      return update((config) => ({
        ...config,
        customPresets: config.customPresets.filter((preset) => preset.id !== id),
        favoritePresetIds: config.favoritePresetIds?.filter((favoriteId) => favoriteId !== id),
        ...(isBuiltIn ? { hiddenPresetIds: [...new Set([...(config.hiddenPresetIds ?? []), id])] } : {}),
      }));
    },

    restoreHiddenPresets() {
      return update((config) => ({ ...config, hiddenPresetIds: [] }));
    },

    async addCustomCategory(label) {
      const name = label.trim();
      const categories = get().config.customCategories ?? [];
      if (!name || categories.some((category) => category.label === name)) return null;
      let id: string;
      do {
        id = `cat-${Date.now().toString(36)}-${(++categorySequence).toString(36)}`;
      } while (categories.some((category) => category.id === id));
      await update((config) => {
        const existing = config.customCategories ?? [];
        if (existing.some((category) => category.label === name || category.id === id)) return config;
        return { ...config, customCategories: [...existing, { id, label: name }] };
      });
      return id;
    },

    async renameCategory(id, label) {
      const name = label.trim();
      if (!name) return;
      if (isBuiltInPresetCategory(id)) {
        return update((config) => ({
          ...config, categoryLabelOverrides: { ...config.categoryLabelOverrides, [id]: name },
        }));
      }
      const categories = get().config.customCategories ?? [];
      if (!categories.some((category) => category.id === id) ||
        categories.some((category) => category.id !== id && category.label === name)) return;
      return update((config) => ({
        ...config,
        customCategories: (config.customCategories ?? []).map((category) => category.id === id ? { ...category, label: name } : category),
      }));
    },

    async deleteCategory(id) {
      const builtIn = isBuiltInPresetCategory(id);
      const categories = get().config.customCategories ?? [];
      if (!builtIn && !categories.some((category) => category.id === id)) return;
      return update((config) => {
        const next = {
          ...config,
          customPresets: config.customPresets.map((preset) => preset.category === id ? { ...preset, category: 'custom' } : preset),
        };
        if (!builtIn) return { ...next, customCategories: config.customCategories?.filter((category) => category.id !== id) ?? [] };
        const categoryLabelOverrides = { ...config.categoryLabelOverrides };
        delete categoryLabelOverrides[id];
        return { ...next, categoryLabelOverrides, hiddenCategoryIds: [...new Set([...(config.hiddenCategoryIds ?? []), id])] };
      });
    },

    restoreHiddenCategories() {
      return update((config) => ({ ...config, hiddenCategoryIds: [] }));
    },

    toggleFavoritePreset(id) {
      return update((config) => {
        const current = config.favoritePresetIds ?? [];
        return {
          ...config,
          favoritePresetIds: current.includes(id)
            ? current.filter((favoriteId) => favoriteId !== id)
            : [id, ...current],
        };
      });
    },

    async exportConfig() {
      try {
        return await hostRpc.exportConfigFile(JSON.stringify(get().config, null, 2));
      } catch {
        return false;
      }
    },

    async importConfig() {
      try {
        const json = await hostRpc.importConfigFile();
        if (!json) return { ok: false, message: '已取消导入。' };
        const parsed = parseAndMigrateConfig(json);
        if (!parsed.ok) return { ok: false, message: parsed.error || '配置文件格式无效。' };
        importEpoch += 1;
        hydratingPromise = null;
        pendingTransforms = [];
        set({ config: parsed.config, loaded: true });
        applyTheme(parsed.config.theme);
        applyFontScale(parsed.config.fontScale ?? 1);
        await savePersistedConfig(get().config);
        return { ok: true, message: '配置已导入并立即生效。' };
      } catch {
        return { ok: false, message: '导入配置失败，请检查文件内容。' };
      }
    },
  };
});
