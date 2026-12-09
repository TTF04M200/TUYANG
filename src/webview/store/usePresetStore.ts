// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import type { BuiltInPresetCategory, PresetCategory, PresetIndexManifest, PresetItem } from '@core/types';
import { isBuiltInPresetCategory, loadPresetCategory, loadPresetIndex } from '@webview/core/preset-loader';

type StaticCategory = BuiltInPresetCategory;
type Category = PresetCategory | 'all';

interface PresetState {
  manifest: PresetIndexManifest | null;
  loadedByCategory: Partial<Record<StaticCategory, PresetItem[]>>;
  activeCategory: Category;
  searchQuery: string;
  loading: boolean;
  error: string | null;
  initManifest(): Promise<void>;
  ensureCategoryLoaded(category: StaticCategory): Promise<void>;
  loadAllCategories(): Promise<void>;
  setCategory(category: Category): Promise<void>;
  setSearchQuery(query: string): Promise<void>;
}

let manifestRequest: Promise<void> | null = null;
const categoryRequests = new Map<StaticCategory, Promise<void>>();
let pendingCount = 0;

export const usePresetStore = create<PresetState>((set, get) => {
  const begin = (): void => {
    pendingCount += 1;
    set({ loading: true });
  };

  const end = (): void => {
    pendingCount = Math.max(0, pendingCount - 1);
    set({ loading: pendingCount > 0 });
  };

  const loadAllCategories = async (): Promise<void> => {
    await get().initManifest();
    const categories = get().manifest?.categories ?? [];
    await Promise.all(categories.map((category) => get().ensureCategoryLoaded(category.id)));
  };

  return {
    manifest: null,
    loadedByCategory: {},
    activeCategory: 'portrait',
    searchQuery: '',
    loading: false,
    error: null,

    initManifest() {
      if (get().manifest) return Promise.resolve();
      if (manifestRequest) return manifestRequest;
      begin();
      set({ error: null });
      manifestRequest = (async () => {
        try {
          const manifest = await loadPresetIndex();
          set({ manifest });
        } catch {
          set({ error: '无法加载预设索引清单。' });
          throw new Error('无法加载预设索引清单。');
        } finally {
          manifestRequest = null;
          end();
        }
      })();
      return manifestRequest;
    },

    async ensureCategoryLoaded(category) {
      if (get().loadedByCategory[category]) return;
      const existing = categoryRequests.get(category);
      if (existing) return existing;

      const request = (async () => {
        begin();
        try {
          await get().initManifest();
          const meta = get().manifest?.categories.find((item) => item.id === category);
          if (!meta) throw new Error('未找到对应的预设分类。');
          const items = await loadPresetCategory(meta.file);
          set((state) => ({
            loadedByCategory: { ...state.loadedByCategory, [category]: items },
            error: null,
          }));
        } catch {
          set({ error: '无法加载该分类的预设数据。' });
          throw new Error('无法加载该分类的预设数据。');
        } finally {
          categoryRequests.delete(category);
          end();
        }
      })();
      categoryRequests.set(category, request);
      return request;
    },

    loadAllCategories,

    async setCategory(category) {
      set({ activeCategory: category });
      try {
        if (category === 'all' || (isBuiltInPresetCategory(category) && get().searchQuery.trim())) {
          await loadAllCategories();
        } else if (isBuiltInPresetCategory(category)) {
          await get().ensureCategoryLoaded(category);
        }
      } catch {
        // Error state already captured on store.
      }
    },

    async setSearchQuery(query) {
      set({ searchQuery: query });
      if (query.trim()) {
        try {
          await loadAllCategories();
        } catch {
          // Error state already captured on store.
        }
      }
    },
  };
});
