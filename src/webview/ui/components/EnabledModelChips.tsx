// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState } from 'react';

export type EnabledModelChipsProps = Readonly<{
  selectedModels: ReadonlyArray<string>;
  activeModelId: string;
  modelAliases: Readonly<Record<string, string>>;
  getTag: (modelId: string) => string;
  onSelectDefault: (modelId: string) => void;
  onRemove: (modelId: string) => void;
  onRenameAlias: (modelId: string, alias: string) => void;
}>;

const CHIP_IDLE = 'border-line-subtle bg-surface-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary';
const CHIP_SELECTED = 'border-accent bg-accent-dim text-accent font-medium';

export function EnabledModelChips({
  selectedModels,
  activeModelId,
  modelAliases,
  getTag,
  onSelectDefault,
  onRemove,
  onRenameAlias,
}: EnabledModelChipsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftAlias, setDraftAlias] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingId) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editingId]);

  if (selectedModels.length === 0) return null;

  const commitRename = (modelId: string): void => {
    const trimmed = draftAlias.trim();
    onRenameAlias(modelId, trimmed === modelId ? '' : trimmed);
    setEditingId(null);
  };

  return (
    <section className="space-y-1" aria-label="已启用模型">
      <div className="text-[10px] text-ink-secondary">
        已启用模型 ({selectedModels.length})（单击设默认，双击改显示名）
      </div>
      <div className="flex flex-wrap gap-1">
        {selectedModels.map((id) => {
          const active = id === activeModelId;
          const tag = getTag(id);
          const alias = modelAliases[id]?.trim();
          const label = alias || id;
          const isEditing = editingId === id;
          const title = alias ? `${alias}（API 原名：${id}）· ${tag} · 双击修改显示名` : `${id} · ${tag} · 双击修改显示名`;

          return (
            <div
              key={id}
              className={`flex max-w-full items-stretch overflow-hidden rounded-[2px] border ${
                active ? CHIP_SELECTED : CHIP_IDLE
              }`}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  type="text"
                  aria-label={`修改 ${id} 的显示名称`}
                  placeholder={id}
                  value={draftAlias}
                  onChange={(event) => setDraftAlias(event.currentTarget.value)}
                  onBlur={() => commitRename(id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      commitRename(id);
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      setEditingId(null);
                    }
                  }}
                  className="min-w-[6rem] max-w-[14rem] bg-surface-0 px-1.5 py-0.5 text-[10px] text-ink-primary focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  aria-pressed={active}
                  title={title}
                  className="flex min-w-0 items-center gap-1 px-1.5 py-0.5 text-[10px]"
                  onClick={() => onSelectDefault(id)}
                  onDoubleClick={(event) => {
                    event.preventDefault();
                    setEditingId(id);
                    setDraftAlias(alias || id);
                  }}
                >
                  <span className="truncate">{label}</span>
                  <span className="ty-num shrink-0 text-[9px] opacity-75">{tag}</span>
                </button>
              )}
              <button
                type="button"
                aria-label={`移除 ${id}`}
                title={`移除 ${id}`}
                onClick={() => {
                  if (editingId === id) setEditingId(null);
                  onRemove(id);
                }}
                className="shrink-0 border-l border-line-subtle px-1 text-[10px] hover:text-[#d95c5c] disabled:opacity-30"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
