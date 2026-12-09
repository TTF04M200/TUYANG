// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState } from 'react';
import type { AppPersistedConfig, BuiltInPresetCategory, CustomPresetCategory, PresetItem } from '@core/types';
import { filterPresets, mergeAndDeduplicatePresets } from '@webview/core/preset-loader';
import { useConfigStore } from '@webview/store/useConfigStore';
import { usePresetStore } from '@webview/store/usePresetStore';
import { PresetEditorForm } from './PresetEditorForm';

const BUILT_IN_PRESET_CATEGORIES: readonly { id: BuiltInPresetCategory; label: string }[] = [
  { id: 'portrait', label: '人像' },
  { id: 'costume_props', label: '服装道具' },
];

export function getVisiblePresetCategories({
  customCategories = [], hiddenCategoryIds = [], categoryLabelOverrides,
}: Pick<AppPersistedConfig, 'customCategories' | 'hiddenCategoryIds' | 'categoryLabelOverrides'>): CustomPresetCategory[] {
  return [
    ...BUILT_IN_PRESET_CATEGORIES.filter(({ id }) => !hiddenCategoryIds.includes(id))
      .map(({ id, label }) => ({ id, label: categoryLabelOverrides?.[id] ?? label })),
    ...customCategories,
  ];
}

type ManagerProps = { open: boolean; initialDraft?: PresetItem | null; onClose: () => void };
type ManagerTab = 'presets' | 'categories';

const FIELD = 'min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-ink-primary focus:border-line-strong focus:outline-none';
const BUTTON = 'shrink-0 whitespace-nowrap rounded-[2px] border border-line-subtle px-2 py-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40';
const ROW = 'flex min-w-0 items-center gap-1.5 rounded-[2px] border border-line-subtle bg-surface-1 p-1.5';

export function PresetManagerModal({ open, initialDraft, onClose }: ManagerProps) {
  return open ? <PresetManagerDialog initialDraft={initialDraft} onClose={onClose} /> : null;
}

function PresetManagerDialog({ initialDraft, onClose }: Pick<ManagerProps, 'initialDraft' | 'onClose'>) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<ManagerTab>('presets');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [editor, setEditor] = useState<PresetItem | 'new' | null>(() => initialDraft ?? null);
  const [newCategory, setNewCategory] = useState('');
  const [rename, setRename] = useState<{ id: string; label: string } | null>(null);
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  const customPresets = useConfigStore((state) => state.config.customPresets);
  const customCategories = useConfigStore((state) => state.config.customCategories);
  const hiddenPresetIds = useConfigStore((state) => state.config.hiddenPresetIds) ?? [];
  const hiddenCategoryIds = useConfigStore((state) => state.config.hiddenCategoryIds) ?? [];
  const categoryLabelOverrides = useConfigStore((state) => state.config.categoryLabelOverrides);
  const favoritePresetIds = useConfigStore((state) => state.config.favoritePresetIds) ?? [];
  const loadedByCategory = usePresetStore((state) => state.loadedByCategory);
  const loading = usePresetStore((state) => state.loading);
  const error = usePresetStore((state) => state.error);

  useEffect(() => {
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    void usePresetStore.getState().loadAllCategories().catch(() => {
      // The preset store exposes its load error to the dialog.
    });
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const visibleCategories = getVisiblePresetCategories({ customCategories, hiddenCategoryIds, categoryLabelOverrides });
  const categories = [...visibleCategories, { id: 'custom', label: '自定义' }];
  const labels = new Map(categories.map(({ id, label }) => [id, label]));
  const selectedCategory = labels.has(category) ? category : 'all';
  const builtIns = Object.values(loadedByCategory).flat();
  const hiddenIds = new Set(hiddenPresetIds);
  const hiddenCategories = new Set<string>(hiddenCategoryIds);
  const favoriteRanks = new Map(favoritePresetIds.map((id, index) => [id, index]));
  const visiblePresets = mergeAndDeduplicatePresets(builtIns, customPresets).filter(
    ({ id, category }) => !hiddenIds.has(id) && !hiddenCategories.has(category),
  );
  const presets = filterPresets(visiblePresets, selectedCategory, query).sort(
    (first, second) => (favoriteRanks.get(first.id) ?? favoriteRanks.size) - (favoriteRanks.get(second.id) ?? favoriteRanks.size),
  );
  const counts = new Map<string, number>();
  for (const item of visiblePresets) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setSaveError('');
    try {
      await action();
    } catch {
      setSaveError('无法保存预设配置，请重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-3 py-[60px]"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="ty-panel-card flex h-full w-full min-w-0 flex-col overflow-hidden bg-surface-0"
        role="dialog"
        aria-modal="true"
        aria-label="预设管理"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const elements = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)');
          const first = elements[0];
          const last = elements[elements.length - 1];
          const target = event.shiftKey ? first : last;
          if (document.activeElement === target || document.activeElement === event.currentTarget) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }}
      >
        <header className="flex flex-none items-center justify-between gap-2 border-b border-line-subtle px-2.5 py-2">
          <h2 className="text-xs font-semibold">预设管理</h2>
          <button
            type="button"
            aria-label="关闭预设管理"
            onClick={onClose}
            className="rounded-[2px] px-1.5 text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
          >
            ×
          </button>
        </header>
        <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-line-subtle p-2 text-[11px]" aria-label="管理页面" role="group">
          <button type="button" aria-pressed={tab === 'presets'} onClick={() => setTab('presets')} className={`${BUTTON} ${tab === 'presets' ? 'bg-surface-3' : ''}`}>预设管理</button>
          <button type="button" aria-pressed={tab === 'categories'} onClick={() => setTab('categories')} className={`${BUTTON} ${tab === 'categories' ? 'bg-surface-3' : ''}`}>分类管理</button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2.5 text-[11px]">
          {error && <p role="alert" className="text-[#d95c5c]">{error}</p>}
          {saveError && <p role="alert" className="text-[#d95c5c]">{saveError}</p>}
          <fieldset disabled={busy} className="min-w-0 space-y-2">
            {tab === 'presets' ? (
              <>
                <div className="flex min-w-0 items-center gap-1.5">
                  <input type="search" aria-label="搜索预设" placeholder="搜索预设" className={`${FIELD} flex-1`} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
                  <select aria-label="筛选预设分类" className={`${FIELD} max-w-[35%]`} value={selectedCategory} onChange={(event) => setCategory(event.currentTarget.value)}>
                    <option value="all">全部</option>
                    {categories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                  <button type="button" className={BUTTON} onClick={() => setEditor('new')}>+ 新建</button>
                </div>
                {editor && (
                  <PresetEditorForm
                    key={editor === 'new' ? 'new' : `edit-${editor.id}`}
                    preset={editor === 'new' ? undefined : editor}
                    categories={categories}
                    onCancel={() => setEditor(null)}
                    onSave={(preset) => void run(async () => {
                      await useConfigStore.getState().upsertPreset(preset);
                      setEditor(null);
                    })}
                  />
                )}
                {loading && <p role="status" className="text-ink-muted">正在加载预设…</p>}
                {!loading && presets.length === 0 && <p className="text-center text-ink-muted">暂无匹配的预设</p>}
                <ul className="space-y-1">
                  {presets.map((item) => {
                    const favorite = favoriteRanks.has(item.id);
                    return (
                      <li key={item.id} className={ROW}>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-baseline gap-1.5">
                            <span className="truncate font-medium" title={item.title}>{item.title}</span>
                            <span className="max-w-[50%] shrink-0 truncate text-[10px] text-ink-muted">{labels.get(item.category) ?? '自定义'}</span>
                          </div>
                          <p className="truncate text-ink-secondary" title={item.prompt}>{item.prompt}</p>
                        </div>
                        <button type="button" aria-pressed={favorite} aria-label={`收藏预设 ${item.title}`} className={`${BUTTON} ${favorite ? 'text-accent' : ''}`} onClick={() => void run(() => useConfigStore.getState().toggleFavoritePreset(item.id))}>
                          {favorite ? '★' : '☆'}
                        </button>
                        <button type="button" aria-label={`编辑预设 ${item.title}`} className={BUTTON} onClick={() => setEditor(item)}>编辑</button>
                        <button type="button" aria-label={`删除预设 ${item.title}`} className={`${BUTTON} text-[#d95c5c] hover:border-[#d95c5c] hover:text-[#d95c5c]`} onClick={() => void run(async () => {
                          const presetStore = usePresetStore.getState();
                          await presetStore.loadAllCategories();
                          const isBuiltIn = Object.values(usePresetStore.getState().loadedByCategory)
                            .some((items) => items.some(({ id }) => id === item.id));
                          await useConfigStore.getState().deletePreset(item.id, isBuiltIn);
                          if (editor !== 'new' && editor?.id === item.id) setEditor(null);
                        })}>删除</button>
                      </li>
                    );
                  })}
                </ul>
                {hiddenPresetIds.length > 0 && (
                  <button type="button" className={BUTTON} onClick={() => void run(useConfigStore.getState().restoreHiddenPresets)}>
                    恢复已隐藏的内置预设 ({hiddenPresetIds.length})
                  </button>
                )}
              </>
            ) : (
              <>
                <form className="flex min-w-0 gap-1.5" onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    if (await useConfigStore.getState().addCustomCategory(newCategory)) setNewCategory('');
                  });
                }}>
                  <input aria-label="新分类名称" placeholder="新分类名称" className={`${FIELD} flex-1`} value={newCategory} onChange={(event) => setNewCategory(event.currentTarget.value)} />
                  <button type="submit" className={BUTTON} disabled={!newCategory.trim() || visibleCategories.some(({ label }) => label === newCategory.trim())}>+ 添加</button>
                </form>
                {visibleCategories.length === 0 && <p className="text-ink-muted">暂无分类</p>}
                <ul className="space-y-1">
                  {visibleCategories.map(({ id, label }) => (
                    <li key={id} className={ROW}>
                      {rename?.id === id ? (
                        <form className="flex min-w-0 flex-1 gap-1.5" onSubmit={(event) => {
                          event.preventDefault();
                          void run(async () => {
                            await useConfigStore.getState().renameCategory(id, rename.label);
                            setRename(null);
                          });
                        }}>
                          <input aria-label="分类新名称" className={`${FIELD} flex-1`} value={rename.label} onChange={(event) => setRename({ id, label: event.currentTarget.value })} />
                          <button type="submit" className={BUTTON} disabled={!rename.label.trim() ||
                            visibleCategories.some((other) => other.id !== id && other.label === rename.label.trim())}>保存</button>
                          <button type="button" className={BUTTON} onClick={() => setRename(null)}>取消</button>
                        </form>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                          <span className="shrink-0 text-ink-muted">{counts.get(id) ?? 0} 条预设</span>
                          <button type="button" aria-label={`重命名分类 ${label}`} className={BUTTON} onClick={() => setRename({ id, label })}>重命名</button>
                          <button type="button" aria-label={`删除分类 ${label}`} className={`${BUTTON} text-[#d95c5c] hover:border-[#d95c5c] hover:text-[#d95c5c]`} onClick={() => void run(() => useConfigStore.getState().deleteCategory(id))}>删除</button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                {hiddenCategoryIds.length > 0 && (
                  <button type="button" className="text-ink-secondary underline-offset-2 hover:text-ink-primary hover:underline" onClick={() => void run(useConfigStore.getState().restoreHiddenCategories)}>
                    恢复已删除的默认分类 ({hiddenCategoryIds.length})
                  </button>
                )}
              </>
            )}
          </fieldset>
        </div>
      </div>
    </div>
  );
}
