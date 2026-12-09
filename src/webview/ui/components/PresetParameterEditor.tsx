// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useState } from 'react';
import { createDefaultParameter } from '@core/preset-definition';
import type { PresetParameter, PresetParamType, PresetSelectOption } from '@core/types';

interface PresetParameterEditorProps {
  parameters: readonly PresetParameter[];
  onChange: (next: PresetParameter[]) => void;
  onInsertToken: (parameterId: string) => void;
}

const FIELD = 'block w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-ink-primary focus:border-line-strong focus:outline-none';
const BUTTON = 'shrink-0 rounded-[2px] border border-line-subtle px-2 py-1 text-ink-secondary hover:border-line-strong disabled:opacity-40';
const TYPES: Record<PresetParamType, string> = {
  range: '滑块',
  number: '数值',
  toggle: '开关',
  select: '下拉选项',
};
const LEVELS = ['最低文案', '中等文案', '最高文案'];
let optionSequence = 0;

function TextField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0 space-y-0.5">
      <span>{label}</span>
      <input className={FIELD} value={value} onChange={(event) => onChange(event.currentTarget.value)} />
    </label>
  );
}

function NumberField({ label, value, onChange }: {
  label: string;
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block min-w-0 space-y-0.5">
      <span>{label}</span>
      <input
        type="number"
        step="any"
        className={FIELD}
        value={value !== undefined && Number.isFinite(value) ? value : ''}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function NumericFields({ parameter, update }: {
  parameter: PresetParameter;
  update: (patch: Partial<PresetParameter>) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <NumberField label="最小值" value={parameter.min} onChange={(min) => update({ min })} />
      <NumberField label="最大值" value={parameter.max} onChange={(max) => update({ max })} />
      <NumberField
        label="默认值"
        value={typeof parameter.default === 'number' ? parameter.default : undefined}
        onChange={(value) => update({ default: value })}
      />
      <TextField label="单位" value={parameter.unit ?? ''} onChange={(unit) => update({ unit })} />
      {parameter.type === 'number' && (
        <NumberField label="步长" value={parameter.step} onChange={(step) => update({ step })} />
      )}
      {parameter.type === 'range' && LEVELS.map((label, index) => (
        <TextField
          key={label}
          label={label}
          value={parameter.levels?.[index]?.text ?? ''}
          onChange={(text) => update({
            levels: LEVELS.map((_, levelIndex) => ({
              value: parameter.levels?.[levelIndex]?.value ?? 0,
              text: levelIndex === index ? [...text].slice(0, 12).join('') : parameter.levels?.[levelIndex]?.text ?? '',
            })),
          })}
        />
      ))}
    </div>
  );
}

function SelectFields({ parameter, update }: {
  parameter: PresetParameter;
  update: (patch: Partial<PresetParameter>) => void;
}) {
  const options = parameter.options ?? [];
  const updateOption = (id: string, patch: Partial<PresetSelectOption>) => {
    update({ options: options.map((option) => option.id === id ? { ...option, ...patch } : option) });
  };

  return (
    <div className="space-y-1.5">
      <label className="block space-y-0.5">
        <span>默认选项</span>
        <select className={FIELD} value={String(parameter.default)} onChange={(event) => update({ default: event.currentTarget.value })}>
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      {options.map((option, index) => (
        <div key={option.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-1">
          <TextField label="选项名称" value={option.label} onChange={(label) => updateOption(option.id, { label })} />
          <TextField label="提示词文案" value={option.text} onChange={(text) => updateOption(option.id, { text })} />
          <button
            type="button"
            aria-label={`删除选项 ${index + 1}`}
            className={BUTTON}
            disabled={options.length === 1}
            onClick={() => {
              const remaining = options.filter(({ id }) => id !== option.id);
              update({
                options: remaining,
                default: parameter.default === option.id ? remaining[0]?.id ?? '' : parameter.default,
              });
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className={BUTTON}
        disabled={options.length >= 100}
        onClick={() => {
          let id: string;
          do {
            id = `option-${++optionSequence}`;
          } while (options.some((option) => option.id === id));
          const label = `选项 ${options.length + 1}`;
          update({ options: [...options, { id, label, text: label }], default: options.length ? parameter.default : id });
        }}
      >
        + 添加选项
      </button>
    </div>
  );
}

export function PresetParameterEditor({ parameters, onChange, onInsertToken }: PresetParameterEditorProps) {
  const [type, setType] = useState<PresetParamType>('range');

  return (
    <section aria-label="可调参数" className="space-y-1.5 text-ink-secondary">
      <div className="flex items-center gap-1.5">
        <select aria-label="参数类型" className={FIELD} value={type} onChange={(event) => setType(event.currentTarget.value as PresetParamType)}>
          {Object.entries(TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button
          type="button"
          className={BUTTON}
          disabled={parameters.length >= 64}
          onClick={() => onChange([...parameters, createDefaultParameter(type)])}
        >
          + 添加参数
        </button>
      </div>
      {parameters.map((parameter) => {
        const update = (patch: Partial<PresetParameter>) =>
          onChange(parameters.map((item) => item.id === parameter.id ? { ...item, ...patch } : item));

        return (
          <fieldset key={parameter.id} className="min-w-0 space-y-1.5 rounded-[2px] border border-line-subtle p-2">
            <legend className="px-1">{TYPES[parameter.type]}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              <TextField label="名称" value={parameter.name} onChange={(name) => update({ name })} />
              <label className="block min-w-0 space-y-0.5">
                <span>绑定方式</span>
                <select
                  className={FIELD}
                  value={parameter.binding}
                  onChange={(event) => update({ binding: event.currentTarget.value === 'token' ? 'token' : 'append' })}
                >
                  <option value="token">插入位置</option>
                  <option value="append">末尾追加</option>
                </select>
              </label>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className={BUTTON} onClick={() => onInsertToken(parameter.id)}>插入标签</button>
              <button type="button" className={BUTTON} onClick={() => onChange(parameters.filter(({ id }) => id !== parameter.id))}>删除</button>
            </div>
            {(parameter.type === 'range' || parameter.type === 'number') && <NumericFields parameter={parameter} update={update} />}
            {parameter.type === 'toggle' && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={parameter.default === true} onChange={(event) => update({ default: event.currentTarget.checked })} />
                  默认开启
                </label>
                <TextField label="开启文案" value={parameter.onText ?? ''} onChange={(onText) => update({ onText })} />
                <TextField label="关闭文案" value={parameter.offText ?? ''} onChange={(offText) => update({ offText })} />
              </div>
            )}
            {parameter.type === 'select' && <SelectFields parameter={parameter} update={update} />}
          </fieldset>
        );
      })}
    </section>
  );
}
