// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isChatProviderProtocol } from '@core/model-registry';
import { compilePresetDefinition, normalizePresetDefinition, validatePresetDefinition } from '@core/preset-definition';
import type { CustomPresetCategory, PresetDefinition, PresetItem, PresetParameter } from '@core/types';
import { suggestAdjustablePreset } from '@webview/core/providers/preset-ai';
import { useConfigStore } from '@webview/store/useConfigStore';
import { sanitizeErrorMessage } from '@webview/store/workbenchHelpers';
import { PresetParameterEditor } from './PresetParameterEditor';

interface PresetEditorFormProps {
  preset?: PresetItem;
  categories: readonly CustomPresetCategory[];
  onCancel: () => void;
  onSave: (preset: PresetItem) => void;
}

const FIELD_CLASS = 'block w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-ink-primary focus:border-line-strong focus:outline-none';
const BUTTON_CLASS = 'shrink-0 rounded-[2px] border border-line-subtle px-2 py-1 text-ink-secondary hover:border-line-strong';
const ACTIVE_CLASS = 'border-accent bg-accent-dim text-accent';

export function PresetEditorForm({ preset, categories, onCancel, onSave }: PresetEditorFormProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const templateRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number>();
  const requestRef = useRef<AbortController>();
  const [id] = useState(() => preset?.id ?? `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
  const [title, setTitle] = useState(preset?.title ?? '');
  const [category, setCategory] = useState(preset?.category ?? 'custom');
  const [plainPrompt, setPlainPrompt] = useState(preset?.prompt ?? '');
  const [tags, setTags] = useState(preset?.tags.join(', ') ?? '');
  const [adjustable, setAdjustable] = useState(Boolean(preset?.definition));
  const [definition, setDefinition] = useState(preset?.definition);
  const [instructions, setInstructions] = useState('');
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();

  const selectedCategory = categories.some(({ id }) => id === category) ? category : 'custom';
  const prompt = adjustable ? definition?.template ?? '' : plainPrompt;
  const normalized = adjustable && definition ? normalizePresetDefinition(definition) : undefined;
  const validation = normalized ? validatePresetDefinition(normalized) : undefined;
  const compiled = normalized && validation?.valid ? compilePresetDefinition(normalized) : undefined;
  const errors = validation?.errors.length ? validation.errors : compiled?.errors ?? [];
  const output = adjustable ? compiled?.text ?? '' : plainPrompt.trim();
  const emptyOutput = adjustable && validation?.valid && !errors.length && !output.trim();
  const canSave = Boolean(title.trim() && output.trim() && !errors.length && !running);

  useEffect(() => {
    titleRef.current?.focus();
    return () => requestRef.current?.abort();
  }, []);

  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    if (caret === undefined) return;
    pendingCaret.current = undefined;
    templateRef.current?.focus();
    templateRef.current?.setSelectionRange(caret, caret);
  }, [prompt]);

  function changeMode(next: boolean) {
    if (next && !definition) setDefinition({ version: 2, format: 'text', template: plainPrompt, parameters: [] });
    setAdjustable(next);
  }

  function updateParameters(parameters: PresetParameter[]) {
    setDefinition((current) => {
      if (!current) return current;
      const ids = new Set(parameters.map(({ id }) => id));
      const recipes = current.recipes?.map((recipe) => ({
        ...recipe,
        values: Object.fromEntries(Object.entries(recipe.values).filter(([id]) => ids.has(id))),
      }));
      return { ...current, parameters, ...(recipes ? { recipes } : {}) };
    });
  }

  function insertToken(parameterId: string) {
    const textarea = templateRef.current;
    if (!textarea) return;
    const { selectionStart, selectionEnd } = textarea;
    const token = `{{p:${parameterId}}}`;
    const template = prompt.slice(0, selectionStart) + token + prompt.slice(selectionEnd);
    const caret = selectionStart + token.length;
    if (template === prompt) {
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    } else {
      pendingCaret.current = caret;
    }
    setDefinition((current): PresetDefinition | undefined => current && {
      ...current,
      template,
      parameters: current.parameters.map((parameter) =>
        parameter.id === parameterId ? { ...parameter, binding: 'token' } : parameter),
    });
  }

  function stopSuggestion() {
    requestRef.current?.abort();
    requestRef.current = undefined;
    setRunning(false);
    setFeedback(undefined);
  }

  async function suggestParameters() {
    if (requestRef.current) return;
    const { config } = useConfigStore.getState();
    const endpoints = config.endpoints.filter(({ protocol }) => isChatProviderProtocol(protocol));
    const endpoint = endpoints.find(({ id }) => id === config.activeChatEndpointId) ?? endpoints[0];
    if (!endpoint?.apiKey.trim()) {
      setFeedback({ error: true, text: '请先在设置中配置对话 API 与 Key' });
      return;
    }
    if (!prompt.trim()) {
      setFeedback({ error: true, text: '请输入要拆分的原始提示词。' });
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setRunning(true);
    setFeedback(undefined);
    try {
      const result = await suggestAdjustablePreset({
        endpoint,
        sourcePrompt: prompt,
        instructions: instructions.trim() || undefined,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setDefinition(result.definition);
      setAdjustable(true);
      const name = result.name;
      if (name) setTitle((current) => current.trim() ? current : name);
      setFeedback({ error: false, text: `已生成 ${result.definition.parameters.length} 个可调参数` });
    } catch (error) {
      if (!controller.signal.aborted) {
        setFeedback({ error: true, text: sanitizeErrorMessage(error, endpoint.apiKey) });
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = undefined;
        setRunning(false);
      }
    }
  }

  return (
    <form
      className="space-y-2 rounded-[2px] border border-line-subtle bg-surface-1 p-2 text-[11px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        onSave({
          ...preset,
          id,
          title: title.trim(),
          category: selectedCategory,
          prompt: output,
          tags: tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
          isCustom: true,
          definition: normalized,
        });
      }}
    >
      <fieldset disabled={running} className="min-w-0 space-y-2">
        <label className="block space-y-0.5 text-ink-secondary">
          <span>预设名称</span>
          <input ref={titleRef} required className={FIELD_CLASS} value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
        </label>
        <label className="block space-y-0.5 text-ink-secondary">
          <span>所属分类</span>
          <select className={FIELD_CLASS} value={selectedCategory} onChange={(event) => setCategory(event.currentTarget.value)}>
            {categories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <div role="group" aria-label="编辑模式" className="flex gap-1.5">
          <button type="button" aria-pressed={!adjustable} className={`${BUTTON_CLASS} ${!adjustable ? ACTIVE_CLASS : ''}`} onClick={() => changeMode(false)}>纯文本</button>
          <button type="button" aria-pressed={adjustable} className={`${BUTTON_CLASS} ${adjustable ? ACTIVE_CLASS : ''}`} onClick={() => changeMode(true)}>可调控件</button>
        </div>
        <label className="block space-y-0.5 text-ink-secondary">
          <span>{adjustable ? '提示词模板' : '提示词内容'}</span>
          <textarea
            ref={templateRef}
            rows={4}
            className={`${FIELD_CLASS} resize-y`}
            value={prompt}
            onChange={(event) => {
              const template = event.currentTarget.value;
              if (adjustable) setDefinition((current) => current && { ...current, template });
              else setPlainPrompt(template);
            }}
          />
        </label>
        <label className="block space-y-0.5 text-ink-secondary">
          <span>标签（可选，逗号分隔）</span>
          <input className={FIELD_CLASS} value={tags} onChange={(event) => setTags(event.currentTarget.value)} />
        </label>
      </fieldset>
      <div className="space-y-1">
        <div className="flex items-center gap-1.5">
          <input
            aria-label="想把哪些部分做成滑块/开关（可选）"
            placeholder="想把哪些部分做成滑块/开关（可选）"
            className={FIELD_CLASS}
            disabled={running}
            value={instructions}
            onChange={(event) => setInstructions(event.currentTarget.value)}
          />
          {running ? (
            <button type="button" className={BUTTON_CLASS} onClick={stopSuggestion}>停止</button>
          ) : (
            <button type="button" className={BUTTON_CLASS} onClick={() => void suggestParameters()}>AI 拆控件</button>
          )}
        </div>
        {running && <p role="status" className="text-ink-secondary">正在生成可调参数…</p>}
        {feedback && (
          <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'break-words text-red-400' : 'text-ink-secondary'}>
            {feedback.text}
          </p>
        )}
      </div>
      {adjustable && definition && (
        <fieldset disabled={running} className="min-w-0">
          <PresetParameterEditor parameters={definition.parameters} onChange={updateParameters} onInsertToken={insertToken} />
        </fieldset>
      )}
      <div aria-live="polite" className="break-words text-red-400">
        {errors.length > 0 && (
          <ul className="space-y-0.5">
            {[...new Set(errors)].map((error) => <li key={error}>{error}</li>)}
          </ul>
        )}
        {emptyOutput && <p>默认控件值生成的提示词不能为空</p>}
      </div>
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={onCancel} className={BUTTON_CLASS}>取消</button>
        <button type="submit" disabled={!canSave} className={`${BUTTON_CLASS} ${ACTIVE_CLASS} disabled:opacity-40`}>保存</button>
      </div>
    </form>
  );
}
