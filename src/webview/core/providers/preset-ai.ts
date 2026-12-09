// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { compilePresetDefinition, isPresetDefinition, normalizePresetDefinition } from '@core/preset-definition';
import type { EndpointProfile, PresetDefinition } from '@core/types';
import { sendCopilotChat } from './chat-copilot';

const SYSTEM_PROMPT = [
  '将用户提供的原始提示词拆成可调预设，保留固定要求和原有意图，默认值应尽量还原原提示词。',
  '只返回 JSON 对象 {"name":"简短名称","definition":{"version":2,"format":"text","template":"...","parameters":[]}}。',
  'format 可选 text 或 json。json 的 template 是可解析的 JSON 字符串，占位符只能出现在值中。',
  '每个参数必须包含唯一 id（字母开头，只用字母、数字、下划线、连字符）、name、type、binding、default。',
  'binding 为 token 时在 template 对应位置写 {{p:id}}，为 append 时不写占位符，内容追加到末尾。',
  'JSON 使用 append 时，模板顶层必须是对象，且不可占用 __preset_parameters 字段。',
  'type 为 range 或 number 时使用数字 default，并提供 min、max、step，可选 unit。',
  'range 的 step 为 (max - min) / 20，levels 必须提供最小、中间、最大三档 {value,text}，text 不超过 12 字。',
  '数字控件 output 为 value 时输出数值，为 instruction 时输出带名称的说明。',
  'type 为 toggle 时，default 为布尔值，提供 onText、offText，至少一项有内容。',
  'type 为 select 时，提供 options 数组 {id,label,text}，default 为其中一个选项的 id。',
  '可选 recipes 数组，每项包含 name 和 values（键为参数 id，值与参数类型匹配）。',
  '设置 preserveOnRecipe 为 true 可以在切换快捷方案时保留该参数的当前值。',
].join('\n');

function parseSuggestionObject(text: string): object | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && 'definition' in value ? value : null;
  } catch {
    return null;
  }
}

function readSuggestionJson(raw: string): unknown {
  try { return JSON.parse(raw) as unknown; } catch { /* Look for an embedded object. */ }

  for (const fence of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const value = parseSuggestionObject(fence[1] ?? '');
    if (value) return value;
  }

  const tokens = /"(?:\\[\s\S]|[^"\\])*"|[{}]/g;
  let start = -1;
  let depth = 0;
  for (const token of raw.matchAll(tokens)) {
    if (token[0] === '{') {
      if (depth === 0) start = token.index;
      depth++;
    } else if (token[0] === '}' && depth > 0 && --depth === 0) {
      const value = parseSuggestionObject(raw.slice(start, token.index + 1));
      if (value) return value;
    }
  }
  throw new Error('AI 返回的可调预设不是有效的 JSON。');
}

function parseSuggestion(raw: string): { name?: string; definition: PresetDefinition } {
  const parsed = readSuggestionJson(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || !('definition' in parsed)) {
    throw new Error('AI 返回的内容缺少可调预设定义。');
  }
  const definition = normalizePresetDefinition(parsed.definition);
  if (!isPresetDefinition(definition)) throw new Error('AI 返回的可调预设定义无效。');
  const compiled = compilePresetDefinition(definition);
  if (compiled.errors.length || !compiled.text.trim()) throw new Error('AI 返回的可调预设无法生成提示词。');
  const name = 'name' in parsed && typeof parsed.name === 'string' ? parsed.name.trim() : '';
  return name ? { name, definition } : { definition };
}

export async function suggestAdjustablePreset(params: {
  endpoint: EndpointProfile;
  sourcePrompt: string;
  instructions?: string;
  signal?: AbortSignal;
}): Promise<{ name?: string; definition: PresetDefinition }> {
  if (!params.sourcePrompt.trim()) throw new Error('请输入要拆分的原始提示词。');
  const response = await sendCopilotChat({
    endpoint: params.endpoint,
    userText: JSON.stringify({ sourcePrompt: params.sourcePrompt, instructions: params.instructions }),
    systemPrompt: SYSTEM_PROMPT,
    attachments: [],
    history: [],
    signal: params.signal,
  });
  return parseSuggestion(response.rawText);
}
