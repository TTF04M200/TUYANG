// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { RunningHubTemplate, RunningHubTemplateParam } from '@core/types';

type Obj = Record<string, unknown>;

const LONG_ID_KEY_RE = /^(taskId|workflowId|webappId|nodeId|seed|noise_seed)$/;
const LONG_INT_RE = /-?\d{16,}(?=\s*[,}\]])/y;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isScalar = (v: unknown): v is string | number =>
  typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const optStr = (v: unknown) => v === undefined || typeof v === 'string';
const optNum = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v));
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean';

function isParam(v: unknown): v is RunningHubTemplateParam {
  return isObj(v) && nonEmpty(v.key) && nonEmpty(v.label) && nonEmpty(v.nodeId) &&
    nonEmpty(v.fieldName) && (v.type === 'number' || v.type === 'string' || v.type === 'select') &&
    isScalar(v.defaultValue) && optNum(v.min) && optNum(v.max) && optNum(v.step) &&
    optStr(v.placeholder) && (v.options === undefined || (Array.isArray(v.options) &&
      v.options.every((o: unknown) => isObj(o) && nonEmpty(o.label) && isScalar(o.value))));
}

export function isValidRunningHubTemplate(value: unknown): value is RunningHubTemplate {
  return isObj(value) && nonEmpty(value.id) && nonEmpty(value.name) && nonEmpty(value.tag) &&
    typeof value.description === 'string' && typeof value.webappId === 'string' &&
    nonEmpty(value.imageNodeId) && nonEmpty(value.imageFieldName) &&
    optStr(value.refImageNodeId) && optStr(value.refImageFieldName) && optStr(value.outputNodeId) &&
    (value.instanceType === undefined || value.instanceType === 'default' || value.instanceType === 'plus') &&
    optBool(value.defaultEnableColorFix) && optBool(value.defaultPreserveHighFreq) &&
    Array.isArray(value.params) && value.params.every(isParam);
}

export function parseRunningHubJson(text: string): unknown {
  const chunks: string[] = [];
  let segmentStart = 0;
  for (let i = 0; i < text.length;) {
    if (text[i] !== '"') { i++; continue; }
    const start = i++;
    while (i < text.length) {
      if (text[i] === '\\') i += i + 1 < text.length ? 2 : 1;
      else if (text[i++] === '"') break;
    }
    const token = text.slice(start, i);
    let key: unknown;
    try { key = JSON.parse(token) as unknown; } catch { continue; }
    if (typeof key !== 'string' || !LONG_ID_KEY_RE.test(key)) continue;
    let cur = i;
    while (cur < text.length && /\s/.test(text[cur] ?? '')) cur++;
    if (text[cur] !== ':') continue;
    cur++;
    while (cur < text.length && /\s/.test(text[cur] ?? '')) cur++;
    LONG_INT_RE.lastIndex = cur;
    const match = LONG_INT_RE.exec(text);
    if (match) {
      chunks.push(text.slice(segmentStart, cur), `"${match[0]}"`);
      i = cur + match[0].length;
      segmentStart = i;
    }
  }
  chunks.push(text.slice(segmentStart));
  return JSON.parse(chunks.join('')) as unknown;
}

export function parseRunningHubTemplates(data: unknown): RunningHubTemplate[] {
  if (!isObj(data) || !nonEmpty(data.version) || !Array.isArray(data.templates) ||
    !data.templates.every(isValidRunningHubTemplate)) {
    throw new Error('加载 RunningHub 模板失败：数据结构无效。');
  }
  return data.templates;
}

export function buildRunningHubNodeInfoList(
  template: RunningHubTemplate,
  mainFileName: string,
  paramValues: Readonly<Record<string, string | number>>,
  refFileName?: string,
): Array<{ nodeId: string; fieldName: string; fieldValue: string }> {
  const nodes = [
    { nodeId: template.imageNodeId, fieldName: template.imageFieldName, fieldValue: mainFileName },
  ];
  if (template.refImageNodeId && refFileName) {
    nodes.push({ nodeId: template.refImageNodeId, fieldName: template.refImageFieldName ?? 'image', fieldValue: refFileName });
  }
  for (const param of template.params) {
    nodes.push({ nodeId: param.nodeId, fieldName: param.fieldName, fieldValue: String(paramValues[param.key] ?? param.defaultValue) });
  }
  return nodes;
}
