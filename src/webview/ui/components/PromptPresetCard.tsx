// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PresetItem } from '@core/types';
import { filterPresets, mergeAndDeduplicatePresets } from '@webview/core/preset-loader';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useCopilotStore } from '@webview/store/useCopilotStore';
import { usePresetStore } from '@webview/store/usePresetStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { CardCornerResizeHandles } from './CardCornerResizeHandles';
import { ImageMentionTextarea } from './ImageMentionTextarea';
import { getVisiblePresetCategories, PresetManagerModal } from './PresetManagerModal';
import { PresetGrid } from './PresetGrid';
import { PresetParamsModal } from './PresetParamsModal';
import { useReferenceWheelScroll } from './ReferenceThumbnail';
import { WorkbenchReferenceBar } from './WorkbenchReferenceBar';

export type PromptPresetCardProps = Readonly<Record<string, never>>;

export function PromptPresetCard(_props: PromptPresetCardProps) {
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState('');
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerDraft, setManagerDraft] = useState<PresetItem | null>(null);
  const [paramPreset, setParamPreset] = useState<PresetItem | null>(null);
  const [extraHeight, setExtraHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('tuyang.promptCard.extraHeight.v1'));
      return Number.isFinite(saved) && saved > 0 ? Math.min(480, Math.round(saved)) : 0;
    } catch { return 0; }
  });
  const updateExtraHeight = useCallback((next: number) => {
    setExtraHeight(next);
    try { localStorage.setItem('tuyang.promptCard.extraHeight.v1', String(next)); } catch { /* ignore */ }
  }, []);
  const categoryScrollRef = useReferenceWheelScroll();

  const customPresets = useConfigStore((state) => state.config.customPresets);
  const customCategories = useConfigStore((state) => state.config.customCategories);
  const hiddenCategoryIds = useConfigStore((state) => state.config.hiddenCategoryIds);
  const categoryLabelOverrides = useConfigStore((state) => state.config.categoryLabelOverrides);
  const hiddenPresetIds = useConfigStore((state) => state.config.hiddenPresetIds);
  const addCustomPreset = useConfigStore((state) => state.addCustomPreset);
  const deletePreset = useConfigStore((state) => state.deletePreset);
  const favoritePresetIds = useConfigStore((state) => state.config.favoritePresetIds);
  const toggleFavoritePreset = useConfigStore((state) => state.toggleFavoritePreset);

  const loadedByCategory = usePresetStore((state) => state.loadedByCategory);
  const activeCategory = usePresetStore((state) => state.activeCategory);
  const searchQuery = usePresetStore((state) => state.searchQuery);
  const loading = usePresetStore((state) => state.loading);
  const error = usePresetStore((state) => state.error);
  const setCategory = usePresetStore((state) => state.setCategory);
  const setSearchQuery = usePresetStore((state) => state.setSearchQuery);

  const prompt = useWorkbenchStore((state) => state.prompt);
  const capture = useWorkbenchStore((state) => state.capture);
  const continuationSource = useWorkbenchStore((state) => state.continuationSource);
  const clearContinuationSource = useWorkbenchStore((state) => state.clearContinuationSource);
  const references = useWorkbenchStore((state) => state.referenceSlots);
  const setPrompt = useWorkbenchStore((state) => state.setPrompt);
  const applyPreset = useWorkbenchStore((state) => state.applyPreset);
  const addLog = useWorkbenchStore((state) => state.addLog);

  const categoryTabs = useMemo(() => [
    { id: 'all', label: '全部' },
    ...getVisiblePresetCategories({ customCategories, hiddenCategoryIds, categoryLabelOverrides }),
    { id: 'custom', label: '自定义' },
  ], [customCategories, hiddenCategoryIds, categoryLabelOverrides]);
  const visibleCategory = categoryTabs.some(({ id }) => id === activeCategory) ? activeCategory : 'all';
  useEffect(() => {
    if (activeCategory !== visibleCategory) void setCategory(visibleCategory);
  }, [activeCategory, visibleCategory, setCategory]);

  const loaded = useMemo(() => Object.values(loadedByCategory).flat(), [loadedByCategory]);
  const favoriteRanks = useMemo(
    () => new Map(favoritePresetIds?.map((id, index) => [id, index])),
    [favoritePresetIds],
  );
  const presets = useMemo(() => {
    const hiddenIds = new Set(hiddenPresetIds);
    const hiddenCategories = new Set<string>(hiddenCategoryIds);
    return filterPresets(
      mergeAndDeduplicatePresets(loaded, customPresets).filter(
        (item) => !hiddenIds.has(item.id) && !hiddenCategories.has(item.category),
      ),
      visibleCategory,
      searchQuery,
    ).sort((first, second) =>
      (favoriteRanks.get(first.id) ?? favoriteRanks.size) -
      (favoriteRanks.get(second.id) ?? favoriteRanks.size),
    );
  }, [loaded, customPresets, hiddenPresetIds, hiddenCategoryIds, visibleCategory, searchQuery, favoriteRanks]);

  const mentionOptions = useMemo(() => [
    {
      id: 'canvas',
      token: '图1',
      label: '当前选区/主画布',
      previewSrc: capture
        ? `data:${capture.mimeType};base64,${capture.previewBase64 ?? capture.imageBase64}`
        : undefined,
    },
    ...references.map((slot, index) => ({
      id: slot.id,
      token: `图${index + 2}`,
      label: slot.label,
      previewSrc: `data:${slot.mimeType};base64,${slot.previewBase64}`,
    })),
  ], [capture, references]);

  const customPresetIds = useMemo(() => new Set(customPresets.map(({ id }) => id)), [customPresets]);
  const selectPreset = useCallback((item: PresetItem) => {
    if (item.definition) setParamPreset(item);
    else applyPreset(item);
  }, [applyPreset]);
  const toggleFavorite = useCallback((id: string) => {
    void toggleFavoritePreset(id);
  }, [toggleFavoritePreset]);
  const removePreset = useCallback(async (presetId: string): Promise<void> => {
    try {
      await usePresetStore.getState().loadAllCategories();
      const isBuiltIn = Object.values(usePresetStore.getState().loadedByCategory)
        .some((items) => items.some(({ id }) => id === presetId));
      await deletePreset(presetId, isBuiltIn);
    } catch {
      addLog('error', '无法删除预设，请重试。');
    }
  }, [deletePreset, addLog]);

  const savePreset = (): void => {
    const trimmedTitle = title.trim();
    const trimmedPrompt = prompt.trim();
    if (!trimmedTitle || !trimmedPrompt) return;
    void addCustomPreset({
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmedTitle,
      prompt: trimmedPrompt,
      tags: tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
      category: 'custom',
      isCustom: true,
    });
    addLog('success', `已保存自定义预设「${trimmedTitle}」。`);
    setTitle('');
    setTags('');
    setSaving(false);
  };

  return (
    <section
      className="ty-panel-card min-w-0 space-y-2 p-2.5"
      aria-labelledby="preset-card-title"
    >
      <h2 id="preset-card-title" className="truncate text-xs font-semibold text-ink-primary">
        提示词与预设
      </h2>

      <WorkbenchReferenceBar />

      {continuationSource && (
        <div className="flex min-w-0 items-center justify-between gap-1.5 rounded-[2px] border border-accent/50 bg-surface-0 px-2 py-1 text-[10px]">
          <span className="min-w-0 truncate text-ink-primary">
            续修底图：{continuationSource.label}（不重新采图）
          </span>
          <button
            type="button"
            onClick={clearContinuationSource}
            className="shrink-0 rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary"
          >
            恢复采图 ×
          </button>
        </div>
      )}

      <ImageMentionTextarea
        rows={6}
        reserveMenuSpace
        value={prompt}
        onChange={setPrompt}
        options={mentionOptions}
        placeholder="输入提示词，@ 引用参考图..."
        aria-label="修图提示词"
        className="w-full min-w-0 resize-y rounded-[2px] border border-line-subtle bg-surface-0 p-2 text-[11px] leading-snug text-ink-primary placeholder:text-ink-muted focus:border-line-strong focus:outline-none"
      />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[10px]">
        <button
          type="button"
          onClick={() => useCopilotStore.getState().handoffPromptFromWorkbench(prompt)}
          disabled={!prompt.trim()}
          title="将当前提示词带入对话页，让 AI 协助修改和优化"
          className="text-ink-muted hover:text-ink-primary disabled:opacity-40"
        >
          送去对话改词
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPrompt('')}
            disabled={!prompt}
            className="text-ink-muted hover:text-ink-primary disabled:opacity-40"
          >
            清空
          </button>
          <button
            type="button"
            onClick={() => setSaving((open) => !open)}
            className="text-accent hover:underline"
          >
            + 存为自定义预设
          </button>
        </div>
      </div>

      {saving && (
        <div className="min-w-0 space-y-1.5 rounded-[2px] border border-line-subtle bg-surface-0 p-2">
          <input
            value={title}
            onChange={(event) => setTitle(event.currentTarget.value)}
            placeholder="预设名称（必填）"
            aria-label="预设名称"
            className="w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-1 px-2 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none"
          />
          <input
            value={tags}
            onChange={(event) => setTags(event.currentTarget.value)}
            placeholder="标签（可选，逗号分隔）"
            aria-label="预设标签"
            className="w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-1 px-2 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none"
          />
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              disabled={!prompt.trim()}
              onClick={() => {
                setManagerDraft({
                  id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
                  title: title.trim(),
                  prompt: prompt.trim(),
                  tags: tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
                  category: 'custom',
                  isCustom: true,
                });
                setSaving(false);
                setManagerOpen(true);
              }}
              className="rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40"
            >
              AI 拆控件
            </button>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSaving(false)}
                className="rounded-[2px] border border-line-subtle px-2 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong"
              >
                取消
              </button>
              <button
                type="button"
                onClick={savePreset}
                disabled={!title.trim() || !prompt.trim()}
                className="rounded-[2px] border border-accent bg-accent-dim px-2 py-0.5 text-[10px] text-accent disabled:opacity-40"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      <input
        type="search"
        value={searchQuery}
        onChange={(event) => void setSearchQuery(event.currentTarget.value)}
        placeholder="搜索预设..."
        aria-label="搜索预设"
        className="w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-[11px] text-ink-primary placeholder:text-ink-muted focus:border-line-strong focus:outline-none"
      />

      <div className="flex min-w-0 items-center gap-1.5">
        <div ref={categoryScrollRef} className="ty-scroll-x flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden pb-0.5" role="tablist" aria-label="预设分类">
          {categoryTabs.map((tab) => {
            const selected = visibleCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => void setCategory(tab.id)}
                className={`shrink-0 whitespace-nowrap rounded-[2px] border px-2 py-0.5 text-[10px] transition-colors ${
                  selected
                    ? 'border-line-strong bg-surface-3 text-ink-primary'
                    : 'border-line-subtle bg-surface-0 text-ink-muted hover:text-ink-secondary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label="预设管理"
          title="预设管理"
          onClick={() => { setManagerDraft(null); setManagerOpen(true); }}
          className="flex shrink-0 items-center justify-center rounded-[2px] border border-line-subtle p-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
          </svg>
        </button>
      </div>

      {error && <p className="text-[10px] text-[#d95c5c]">{error}</p>}
      {loading && <p className="text-[10px] text-ink-muted">正在加载预设…</p>}
      {!loading && presets.length === 0 && (
        <p className="py-2 text-center text-[10px] text-ink-muted">暂无匹配的预设</p>
      )}

      <PresetGrid
        presets={presets}
        customPresetIds={customPresetIds}
        favoriteRanks={favoriteRanks}
        maxHeightPx={144 + extraHeight}
        onSelect={selectPreset}
        onToggleFavorite={toggleFavorite}
        onDeleteCustom={removePreset}
      />
      <CardCornerResizeHandles
        value={extraHeight}
        onChange={updateExtraHeight}
        onReset={() => updateExtraHeight(0)}
      />
      <PresetManagerModal open={managerOpen} initialDraft={managerDraft} onClose={() => { setManagerOpen(false); setManagerDraft(null); }} />
      <PresetParamsModal
        preset={paramPreset}
        onClose={() => setParamPreset(null)}
        onApply={(text, presetTitle) => {
          setPrompt(text);
          addLog('info', `已应用可调预设「${presetTitle}」。`);
          setParamPreset(null);
        }}
      />
    </section>
  );
}
