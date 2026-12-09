// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useMemo, useRef, useState } from 'react';
import { applyPresetRecipe, compilePresetDefinition, getPresetDefaults } from '@core/preset-definition';
import type { PresetDefinition, PresetItem, PresetParameter } from '@core/types';

type Values = ReturnType<typeof getPresetDefaults>;
type ModalProps = {
  preset: PresetItem | null;
  onClose: () => void;
  onApply: (compiledPrompt: string, presetTitle: string) => void;
};

const STORAGE_KEY = 'tuyang-next-preset-params-v1';
const BUTTON = 'rounded-[2px] border border-line-subtle px-2 py-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary';
const FIELD = 'min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-ink-primary focus:border-line-strong';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readSavedPresets(): Record<string, unknown> {
  const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  return isRecord(stored) ? stored : {};
}

function loadValues(id: string, definition: PresetDefinition): Values {
  const defaults = getPresetDefaults(definition);
  try {
    const saved = readSavedPresets()[id];
    if (!isRecord(saved)) return defaults;
    const values = { ...defaults };
    for (const parameter of definition.parameters) {
      const value = saved[parameter.id];
      switch (parameter.type) {
        case 'toggle':
          if (typeof value === 'boolean') values[parameter.id] = value;
          break;
        case 'select':
          if (typeof value === 'string' && parameter.options?.some((option) => option.id === value)) {
            values[parameter.id] = value;
          }
          break;
        case 'range':
        case 'number': {
          if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) break;
          const numeric = Number(value);
          const { min, max, step } = parameter;
          if (min === undefined || max === undefined || !step || !Number.isFinite(numeric)) break;
          const offset = (numeric - min) / step;
          if (numeric >= min - 1e-9 && numeric <= max + 1e-9 && Math.abs(offset - Math.round(offset)) <= 1e-6) {
            values[parameter.id] = numeric;
          }
          break;
        }
      }
    }
    return values;
  } catch {
    return defaults;
  }
}

function saveValues(id: string, values: Values): void {
  let saved: Record<string, unknown> = {};
  try {
    saved = readSavedPresets();
  } catch {
    // Replace malformed storage when the user next applies a preset.
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, [id]: values }));
  } catch {
    // Storage can be unavailable in the WebView. Applying still works.
  }
}

function ParameterControl({ parameter, value, onChange }: {
  parameter: PresetParameter;
  value: Values[string];
  onChange: (value: Values[string]) => void;
}) {
  const { name, min, max, step, unit, levels } = parameter;
  switch (parameter.type) {
    case 'range':
      return (
        <div className="space-y-1.5">
          <label className="block space-y-1">
            <span className="flex justify-between gap-2">
              <span>{name}</span>
              <span aria-hidden="true" className="text-ink-secondary">{value}{unit}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={Number(value)}
              aria-valuetext={`${value}${unit ?? ''}`} className="block w-full accent-accent"
              onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
          </label>
          {!!levels?.length && (
            <div className="grid grid-cols-3 gap-2 break-words text-[10px] text-ink-secondary">
              {levels.map((level) => <span key={level.value}>{level.value}{unit} · {level.text}</span>)}
            </div>
          )}
        </div>
      );
    case 'number':
      return (
        <label className="flex flex-wrap items-center gap-2">
          <span className="flex-1">{name}</span>
          <input type="number" min={min} max={max} step={step} value={String(value)}
            className={`${FIELD} w-24`} onChange={(event) => onChange(event.currentTarget.value)} />
          {unit && <span className="text-ink-secondary">{unit}</span>}
        </label>
      );
    case 'toggle':
      return (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value === true} className="accent-accent"
            onChange={(event) => onChange(event.currentTarget.checked)} />
          <span className="flex-1">{name}</span>
          <span aria-hidden="true" className="text-ink-secondary">{value === true ? '开启' : '关闭'}</span>
        </label>
      );
    case 'select':
      return (
        <label className="flex flex-wrap items-center gap-2">
          <span className="flex-1">{name}</span>
          <select value={String(value)} className={`${FIELD} max-w-full`}
            onChange={(event) => onChange(event.currentTarget.value)}>
            {parameter.options?.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      );
  }
}

export function PresetParamsModal({ preset, ...callbacks }: ModalProps) {
  if (!preset?.definition) return null;
  return <PresetParamsDialog key={preset.id} preset={preset} definition={preset.definition} {...callbacks} />;
}

function PresetParamsDialog({ preset, definition, onClose, onApply }: Omit<ModalProps, 'preset'> & {
  preset: PresetItem;
  definition: PresetDefinition;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState(() => loadValues(preset.id, definition));
  const compiled = useMemo(() => compilePresetDefinition(definition, values), [definition, values]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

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
        aria-label={`调节预设参数 · ${preset.title}`}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary',
          );
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (document.activeElement === (event.shiftKey ? first : last) ||
            document.activeElement === event.currentTarget) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }}
      >
        <header className="flex flex-none items-center justify-between gap-2 border-b border-line-subtle px-2.5 py-2">
          <h2 className="min-w-0 truncate text-xs font-semibold">{preset.title}</h2>
          <button type="button" aria-label="关闭参数调节" onClick={onClose}
            className="rounded-[2px] px-1.5 text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink-primary">
            ×
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5 text-[11px]">
          {!!definition.recipes?.length && (
            <div className="space-y-1" role="group" aria-label="快捷方案">
              <h3 className="font-semibold">快捷方案</h3>
              <div className="flex flex-wrap gap-1">
                {definition.recipes.map((recipe, index) => (
                  <button key={index} type="button" className={`${BUTTON} bg-surface-1`}
                    onClick={() => setValues((current) => applyPresetRecipe(definition, current, index))}>
                    {recipe.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {definition.parameters.map((parameter) => (
            <div key={parameter.id} className="rounded-[2px] border border-line-subtle bg-surface-1 p-2">
              <ParameterControl parameter={parameter} value={values[parameter.id] ?? parameter.default}
                onChange={(value) => setValues((current) => ({ ...current, [parameter.id]: value }))} />
            </div>
          ))}
          <details className="rounded-[2px] border border-line-subtle p-2">
            <summary className="cursor-pointer text-ink-secondary">预览生成的提示词</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words font-sans">{compiled.text}</pre>
          </details>
          {compiled.errors.length > 0 && <p role="status" className="break-words text-[#d95c5c]">{compiled.errors.join('；')}</p>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line-subtle p-2.5 text-[11px]">
          <button type="button" className={BUTTON} onClick={() => setValues(getPresetDefaults(definition))}>恢复默认</button>
          <div className="ml-auto flex gap-1.5">
            <button type="button" className={BUTTON} onClick={onClose}>取消</button>
            <button type="button" disabled={compiled.errors.length > 0}
              className="rounded-[2px] bg-[#e8e8e8] px-2 py-1 font-semibold text-[#1e1e1e] disabled:opacity-40"
              onClick={() => { saveValues(preset.id, values); onApply(compiled.text, preset.title); onClose(); }}>
              应用到输入框
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
