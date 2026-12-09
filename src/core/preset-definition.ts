// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { PresetDefinition, PresetParameter, PresetParamType } from './preset-types';

type ParamValue = PresetParameter['default'];
type Values = Record<string, ParamValue>;
type RenderedParameter = { text: string; json: string | number };
const APPEND_KEY = '__preset_parameters';
const TOKEN = /\{\{p:([^{}]+)\}\}/g;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const rounded = (value: number): number => Number(value.toPrecision(15));
const rangeStep = (min: number, max: number): number => rounded((max - min) / 20);
const levelValues = (min: number, max: number): number[] => [min, rounded((min + max) / 2), max];
let parameterSequence = 0;

export function createDefaultParameter(type: PresetParamType): PresetParameter {
  const base = { id: 'p-' + Date.now().toString(36) + '-' + (++parameterSequence), name: '新参数',
    type, binding: 'append', output: 'instruction' } as const;
  if (type === 'toggle') return { ...base, default: true, onText: '启用该效果', offText: '' };
  if (type === 'select') return { ...base, default: 'a', options: [
    { id: 'a', label: '选项一', text: '使用选项一' }, { id: 'b', label: '选项二', text: '使用选项二' },
  ] };
  return {
    ...base, min: 0, max: 1, step: 0.05, unit: '', default: 0.5,
    levels: type === 'range' ? [
      { value: 0, text: '最低程度' }, { value: 0.5, text: '中等程度' }, { value: 1, text: '最高程度' },
    ] : [],
  };
}

export function getPresetDefaults(def: PresetDefinition): Values {
  return Object.fromEntries(def.parameters.map((p) => [p.id, p.default]));
}

export function normalizePresetDefinition(def: PresetDefinition): PresetDefinition;
export function normalizePresetDefinition(def: unknown): unknown;
export function normalizePresetDefinition(def: unknown): unknown {
  if (!isObject(def) || !Array.isArray(def.parameters)) return def;
  return { ...def, parameters: def.parameters.map((p: unknown) => {
    if (!isObject(p) || p.type !== 'range' || !finite(p.min) || !finite(p.max) || p.max <= p.min) return p;
    const { min, max } = p;
    const step = rangeStep(min, max);
    if (!finite(step) || step <= 0) return p;
    const points = levelValues(min, max);
    return {
      ...p, step,
      default: finite(p.default)
        ? Math.max(min, Math.min(max, rounded(min + Math.round((p.default - min) / step) * step)))
        : p.default,
      levels: Array.isArray(p.levels) && p.levels.length === 3
        ? p.levels.map((level: unknown, index) => isObject(level) ? {
          value: points[index],
          text: typeof level.text === 'string' ? [...level.text].slice(0, 12).join('') : level.text,
        } : level)
        : p.levels,
    };
  }) };
}

function parseTemplate(template: string): unknown {
  // Match complete JSON string literals first so only bare tokens gain quotes.
  return JSON.parse(template.replace(/"(?:[^"\\]|\\[\s\S])*"|\{\{p:[^{}]+\}\}/g,
    (part) => part.startsWith('"') ? part : JSON.stringify(part)));
}

function collectTokens(value: unknown, used: Set<string>, errors: string[], depth = 0): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(TOKEN)) if (match[1] !== undefined) used.add(match[1]);
    if (value.replace(TOKEN, '').includes('{{p:')) errors.push('存在未闭合的参数标签');
  } else if (value && typeof value === 'object') {
    if (depth > 40) { errors.push('预设结构嵌套过深'); return; }
    for (const [key, child] of Object.entries(value)) {
      if (UNSAFE_KEYS.has(key) || key.includes('{{p:')) errors.push('不支持的 JSON 字段名：' + key);
      collectTokens(child, used, errors, depth + 1);
    }
  }
}

function numericValue(p: Record<string, unknown> | PresetParameter, raw: unknown): number | undefined {
  const { min, max, step } = p;
  const value = typeof raw === 'string' && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())
    ? Number(raw) : raw;
  if (!finite(value) || !finite(min) || !finite(max) || !finite(step) || step <= 0) return undefined;
  const offset = (value - min) / step;
  if (value < min - 1e-9 || value > max + 1e-9 || Math.abs(offset - Math.round(offset)) > 1e-6) return undefined;
  return rounded(min + Math.round(offset) * step);
}

function isOption(value: unknown): boolean {
  return isObject(value) && nonEmpty(value.id) && !UNSAFE_KEYS.has(value.id)
    && nonEmpty(value.label) && nonEmpty(value.text);
}

function validateParameter(p: Record<string, unknown>, errors: string[]): void {
  const { id, name, type, min, max, step, levels, options } = p;
  const label = nonEmpty(name) ? name : typeof id === "string" ? id : "??";
  if (!nonEmpty(name) || name.length > 100
    || (p.binding !== 'token' && p.binding !== 'append')
    || (p.output !== undefined && p.output !== 'value' && p.output !== 'instruction')
    || (p.preserveOnRecipe !== undefined && typeof p.preserveOnRecipe !== 'boolean')
    || (p.unit !== undefined && (typeof p.unit !== 'string' || p.unit.length > 40))
    || [min, max, step].some((value) => value !== undefined && !finite(value))
    || [p.onText, p.offText].some((value) => value !== undefined && typeof value !== 'string')) {
    errors.push(label + '的控件字段无效');
  }
  if (options !== undefined && (!Array.isArray(options) || !options.every(isOption))) {
    errors.push(label + '的选项格式无效');
  }
  if (levels !== undefined && (!Array.isArray(levels) || !levels.every((level: unknown) =>
    isObject(level) && finite(level.value) && nonEmpty(level.text) && [...level.text].length <= 12))) {
    errors.push(label + '的档位说明无效');
  }
  if (type === 'range' || type === 'number') {
    if (!finite(min) || !finite(max) || max <= min || Math.max(Math.abs(min), Math.abs(max)) > 1e12
      || !finite(step) || step < 1e-9 || step > max - min
      || !finite(p.default) || numericValue(p, p.default) === undefined) {
      errors.push(label + '的数值范围、步长或默认值无效');
      return;
    }
    if (type === 'range' && (Math.abs(step / rangeStep(min, max) - 1) > 1e-7
      || !Array.isArray(levels) || levels.length !== 3
      || levelValues(min, max).some((point, i) => !isObject(levels[i]) || !finite(levels[i].value)
        || Math.abs(levels[i].value - point) > 1e-7 * Math.max(1, Math.abs(point))))) {
      errors.push(label + '需要 5% 步长和最小、中间、最大三档');
    }
    if (Array.isArray(levels) && levels.some((level: unknown) => isObject(level)
      && finite(level.value) && (level.value < min || level.value > max))) errors.push(label + '的档位超出范围');
  } else if (type === 'toggle') {
    if (typeof p.default !== 'boolean' || typeof p.onText !== 'string' || typeof p.offText !== 'string'
      || (!nonEmpty(p.onText) && !nonEmpty(p.offText))) errors.push(label + '的开关内容或默认状态无效');
  } else if (type === 'select') {
    const ids = Array.isArray(options) ? options.map((option: unknown) => isObject(option) ? option.id : undefined) : [];
    if (ids.length === 0 || ids.length > 100 || new Set(ids).size !== ids.length
      || typeof p.default !== 'string' || !ids.includes(p.default)) errors.push(label + '的选项或默认值无效');
  } else errors.push(label + '的控件类型无效');
}

function readValue(p: Record<string, unknown> | PresetParameter, value: unknown): ParamValue | undefined {
  if (p.type === 'range' || p.type === 'number') return numericValue(p, value);
  if (p.type === 'toggle') return typeof value === 'boolean' ? value : undefined;
  if (typeof value === 'string' && Array.isArray(p.options) &&
    p.options.some((option: unknown) => isObject(option) && option.id === value)) return value;
  return undefined;
}

export function validatePresetDefinition(def: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isObject(def) || def.version !== 2 || (def.format !== 'text' && def.format !== 'json')
    || typeof def.template !== 'string' || def.template.length > 1_048_576
    || !Array.isArray(def.parameters) || def.parameters.length > 64) {
    return { valid: false, errors: ['可调预设的版本、格式、模板或控件列表无效'] };
  }
  const ids = new Map<string, Record<string, unknown>>();
  const used = new Set<string>();
  let template: unknown = def.template;
  try {
    if (def.format === 'json') template = parseTemplate(def.template);
    collectTokens(template, used, errors);
  } catch { errors.push('提示词模板不是有效的 JSON'); }
  let hasAppend = false;
  for (const p of def.parameters as unknown[]) {
    if (!isObject(p) || typeof p.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(p.id)
      || UNSAFE_KEYS.has(p.id) || ids.has(p.id)) {
      errors.push('控件编号无效或重复');
      continue;
    }
    ids.set(p.id, p);
    validateParameter(p, errors);
    if (p.binding === 'append') hasAppend = true;
    if ((p.binding === 'token') !== used.has(p.id)) errors.push(p.id + '的模板位置与绑定方式不一致');
  }
  for (const id of used) if (!ids.has(id)) errors.push('模板引用了未知控件：' + id);
  if (hasAppend && def.format === 'json' && (!isObject(template) || Object.hasOwn(template, APPEND_KEY))) {
    errors.push('JSON 追加需要最外层对象，并保留字段 ' + APPEND_KEY);
  }
  if (!def.template.trim() && !hasAppend) errors.push('提示词内容不能为空');
  if (def.recipes !== undefined && (!Array.isArray(def.recipes) || !def.recipes.every((recipe: unknown) =>
    isObject(recipe) && nonEmpty(recipe.name) && isObject(recipe.values)
    && Object.entries(recipe.values).every(([id, value]) => {
      const p = ids.get(id);
      return p !== undefined && readValue(p, value) !== undefined;
    })))) errors.push('快捷方案包含无效名称或控件值');
  return { valid: errors.length === 0, errors };
}

export function isPresetDefinition(def: unknown): def is PresetDefinition {
  return validatePresetDefinition(def).valid;
}

function renderParameter(p: PresetParameter, value: ParamValue): RenderedParameter {
  let text: string;
  if (p.type === 'toggle') text = (value ? p.onText : p.offText) ?? '';
  else if (p.type === 'select') text = p.options?.find((option) => option.id === value)?.text ?? '';
  else {
    const unit = p.unit ?? '';
    const amount = String(value) + unit;
    if (p.output === 'value') return { text: amount, json: unit ? amount : Number(value) };
    const levels = p.levels?.map((level) => level.value + unit + '=' + level.text).join('，');
    text = p.name + '：' + amount + (levels ? '。档位参考：' + levels : '');
  }
  return { text, json: text };
}

function replaceTokens(text: string, entries: Map<string, RenderedParameter>): string {
  return text.replace(TOKEN, (token: string, id: string) => entries.get(id)?.text ?? token);
}

function renderJson(value: unknown, entries: Map<string, RenderedParameter>): unknown {
  if (typeof value === 'string') {
    const exact = /^\{\{p:([^{}]+)\}\}$/.exec(value)?.[1];
    return (exact && entries.get(exact)?.json) ?? replaceTokens(value, entries);
  }
  if (Array.isArray(value)) return value.map((item: unknown) => renderJson(item, entries));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, renderJson(child, entries)]));
  return value;
}

export function compilePresetDefinition(def: PresetDefinition, values: Values = {}): { text: string; errors: string[] } {
  const { valid, errors } = validatePresetDefinition(def);
  if (!valid) return { text: '', errors };
  const entries = new Map<string, RenderedParameter>();
  const appended: { name: string; content: string }[] = [];
  for (const p of def.parameters) {
    const value = readValue(p, Object.hasOwn(values, p.id) ? values[p.id] : p.default);
    if (value === undefined) { errors.push(p.name + '的控件值无效'); continue; }
    const rendered = renderParameter(p, value);
    entries.set(p.id, rendered);
    if (p.binding === 'append' && rendered.text) appended.push({ name: p.name, content: rendered.text });
  }
  if (errors.length) return { text: '', errors };
  if (def.format === 'json') {
    const result = renderJson(parseTemplate(def.template), entries);
    if (appended.length && isObject(result)) result[APPEND_KEY] = appended;
    return { text: JSON.stringify(result, null, 2), errors };
  }
  const text = replaceTokens(def.template, entries);
  const extra = appended.map((item) => item.content).join('\n');
  return { text: extra ? (text.trim() ? text + '\n\n' : '') + extra : text, errors };
}

export function applyPresetRecipe(def: PresetDefinition, currentValues: Values, recipeIndex: number): Values {
  const values = { ...getPresetDefaults(def), ...currentValues };
  const recipe = Number.isInteger(recipeIndex) && recipeIndex >= 0 ? def.recipes?.[recipeIndex] : undefined;
  if (!recipe || !validatePresetDefinition(def).valid) return values;
  for (const p of def.parameters) {
    const value = recipe.values[p.id];
    if (!p.preserveOnRecipe && Object.hasOwn(recipe.values, p.id) && value !== undefined) values[p.id] = value;
  }
  return values;
}
