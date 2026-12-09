// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProviderProtocol } from '@core/types';
import {
  RUNNINGHUB_PROTOCOL_META,
  getChatProtocolMeta,
  getModelCapability,
  isChatProviderProtocol,
  isImageProviderProtocol,
  isRunningHubProtocol,
} from '@core/model-registry';
import {
  fetchAvailableModels,
  inferProtocolFromBaseUrl,
  inferProtocolFromModelId,
} from '@webview/core/providers/model-discovery';
import { EnabledModelChips } from './EnabledModelChips';

export type EndpointModelPickerProps = Readonly<{
  scope: 'image' | 'chat';
  activeModelId: string;
  selectedModels: ReadonlyArray<string>;
  modelAliases: Readonly<Record<string, string>>;
  baseUrl: string;
  apiKey: string;
  rawHeaders: string;
  parseHeaders: (raw: string) => Record<string, string> | undefined;
  onChangeSelection: (models: string[], nextActiveModelId: string) => void;
  onRenameAlias: (modelId: string, alias: string) => void;
  onError: (message: string) => void;
}>;

const INPUT_CLASS =
  'min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none';
const BTN_BASE = 'min-w-0 rounded-[2px] px-2 py-1 text-[10px] disabled:opacity-40';
const BTN_IDLE =
  'border-line-subtle bg-surface-1 text-ink-secondary hover:border-line-strong hover:text-ink-primary';
const BTN_SELECTED = 'border-accent bg-accent-dim text-accent font-medium';
const BTN_CLASS = `${BTN_BASE} border ${BTN_IDLE}`;

export function normalizeModelIds(models: ReadonlyArray<string>): string[] {
  return [...new Set(models.map((id) => id.trim()).filter(Boolean))];
}

export function getProtocolShortTag(protocol: ProviderProtocol): string {
  if (isImageProviderProtocol(protocol)) return getModelCapability(protocol).shortTag;
  if (isChatProviderProtocol(protocol)) return getChatProtocolMeta(protocol).shortTag;
  if (isRunningHubProtocol(protocol)) return RUNNINGHUB_PROTOCOL_META.shortTag;
  return String(protocol);
}

function isScopedProtocol(protocol: ProviderProtocol, scope: 'image' | 'chat'): boolean {
  return scope === 'image' ? isImageProviderProtocol(protocol) : isChatProviderProtocol(protocol);
}

function resolveScopedProtocol(
  modelId: string,
  scope: 'image' | 'chat',
  baseUrl: string,
): ProviderProtocol {
  const inferred = inferProtocolFromModelId(modelId, scope, baseUrl);
  if (inferred && isScopedProtocol(inferred, scope)) return inferred;
  const fallback = inferProtocolFromBaseUrl(baseUrl, scope);
  return isScopedProtocol(fallback, scope)
    ? fallback
    : (scope === 'image' ? 'gemini-image' : 'openai-chat');
}

export function EndpointModelPicker({
  scope,
  activeModelId,
  selectedModels,
  modelAliases,
  baseUrl,
  apiKey,
  rawHeaders,
  parseHeaders,
  onChangeSelection,
  onRenameAlias,
  onError,
}: EndpointModelPickerProps) {
  const [manualId, setManualId] = useState('');
  const [fetchedAll, setFetchedAll] = useState<string[]>([]);
  const [protocolFilter, setProtocolFilter] = useState<'all' | ProviderProtocol>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setFetchedAll([]);
    setProtocolFilter('all');
    setQuery('');
    setHint('');
    setLoading(false);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [baseUrl, apiKey, rawHeaders, scope]);

  const protocolGroups = useMemo(() => {
    const counts = new Map<ProviderProtocol, number>();
    for (const id of fetchedAll) {
      const proto = resolveScopedProtocol(id, scope, baseUrl);
      counts.set(proto, (counts.get(proto) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [fetchedAll, scope, baseUrl]);

  const activeFilter: 'all' | ProviderProtocol =
    protocolFilter !== 'all' && protocolGroups.some(([proto]) => proto === protocolFilter)
      ? protocolFilter
      : 'all';

  const candidates = useMemo(
    () =>
      activeFilter === 'all'
        ? fetchedAll
        : fetchedAll.filter((id) => resolveScopedProtocol(id, scope, baseUrl) === activeFilter),
    [fetchedAll, activeFilter, scope, baseUrl],
  );

  const needle = candidates.length > 6 ? query.trim().toLowerCase() : '';
  const visible = needle
    ? candidates.filter((id) => id.toLowerCase().includes(needle))
    : candidates;
  const selected = new Set(selectedModels);
  const scopeAllLabel =
    scope === 'image' ? `全部图像 (${fetchedAll.length})` : `全部对话 (${fetchedAll.length})`;

  function commit(models: ReadonlyArray<string>, preferred = activeModelId) {
    const next = normalizeModelIds(models);
    onChangeSelection(next, next.includes(preferred) ? preferred : (next[0] ?? ''));
  }

  function addManual() {
    const id = manualId.trim();
    if (!id) return;
    commit([...selectedModels, id], id);
    setManualId('');
  }

  function removeModels(ids: ReadonlyArray<string>) {
    const remove = new Set(ids);
    const remaining = selectedModels.filter((id) => !remove.has(id));
    commit(remaining);
  }

  async function pullModels() {
    if (!baseUrl.trim() || !apiKey.trim()) {
      onError('请先填写 Base URL 和 API Key 再拉取模型。');
      return;
    }
    let customHeaders: Record<string, string> | undefined;
    try {
      customHeaders = parseHeaders(rawHeaders);
    } catch {
      onError('自定义请求头格式无效：请输入字符串键值对组成的 JSON 对象。');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setHint('');
    onError('');

    try {
      const result = await fetchAvailableModels({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        protocol: inferProtocolFromBaseUrl(baseUrl.trim(), scope),
        signal: controller.signal,
        ...(customHeaders ? { customHeaders } : {}),
      });
      if (controller.signal.aborted) return;

      const models = normalizeModelIds(result.all);
      setFetchedAll(models);
      setProtocolFilter('all');
      setQuery('');
      setHint(
        `已筛选出 ${models.length} 个${scope === 'image' ? '图像' : '对话'}模型（点击可多选，已自动匹配协议）。`,
      );
      if (!models.length) onError('接口未返回可用的模型 ID。');
    } catch (error: unknown) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return;
      onError(error instanceof Error ? error.message : '拉取模型失败。');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1">
        <input
          aria-label="自定义模型 ID"
          placeholder="输入模型 ID 并点 + 添加"
          className={INPUT_CLASS}
          value={manualId}
          onChange={(event) => setManualId(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            addManual();
          }}
        />
        <button type="button" className={BTN_CLASS} onClick={addManual} disabled={!manualId.trim()}>
          + 添加
        </button>
        <button type="button" className={BTN_CLASS} onClick={() => void pullModels()} disabled={loading}>
          {loading ? '拉取中…' : '拉取模型'}
        </button>
      </div>

      {hint && <p role="status" className="break-words text-[10px] text-ink-muted">{hint}</p>}

      <EnabledModelChips
        selectedModels={selectedModels}
        activeModelId={activeModelId}
        modelAliases={modelAliases}
        getTag={(id) => getProtocolShortTag(resolveScopedProtocol(id, scope, baseUrl))}
        onSelectDefault={(id) => commit(selectedModels, id)}
        onRemove={(id) => removeModels([id])}
        onRenameAlias={onRenameAlias}
      />

      {fetchedAll.length > 0 && (
        <section aria-label="候选模型" className="space-y-1 rounded-[2px] border border-line-subtle bg-surface-0 p-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex flex-wrap gap-1" role="group" aria-label="候选模型范围">
              {protocolGroups.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-pressed={activeFilter === 'all'}
                    onClick={() => { setProtocolFilter('all'); setQuery(''); }}
                    className={`${BTN_BASE} border ${activeFilter === 'all' ? BTN_SELECTED : BTN_IDLE}`}
                  >
                    {scopeAllLabel}
                  </button>
                  {protocolGroups.map(([proto, count]) => (
                    <button
                      key={proto}
                      type="button"
                      aria-pressed={activeFilter === proto}
                      onClick={() => { setProtocolFilter(proto); setQuery(''); }}
                      className={`${BTN_BASE} border ${activeFilter === proto ? BTN_SELECTED : BTN_IDLE}`}
                    >
                      {getProtocolShortTag(proto)} ({count})
                    </button>
                  ))}
                </>
              ) : (
                <span className={`${BTN_BASE} border ${BTN_SELECTED}`}>
                  {scopeAllLabel}
                </span>
              )}
            </div>
            <div className="ml-auto flex gap-1">
              <button
                type="button"
                className="px-1 py-0.5 text-[10px] text-ink-secondary hover:text-ink-primary disabled:opacity-40"
                disabled={!visible.some((id) => !selected.has(id))}
                onClick={() => commit([...selectedModels, ...visible])}
              >
                全选当前
              </button>
              <button
                type="button"
                className="px-1 py-0.5 text-[10px] text-ink-secondary hover:text-ink-primary disabled:opacity-40"
                disabled={!visible.some((id) => selected.has(id))}
                onClick={() => removeModels(visible)}
              >
                取消当前
              </button>
            </div>
          </div>

          {candidates.length > 6 && (
            <input
              aria-label="筛选候选模型"
              placeholder="筛选模型 ID..."
              className={`${INPUT_CLASS} w-full`}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          )}

          <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto pt-0.5">
            {visible.map((id) => {
              const enabled = selected.has(id);
              const tag = getProtocolShortTag(resolveScopedProtocol(id, scope, baseUrl));
              return (
                <button
                  key={id}
                  type="button"
                  title={`${id} · ${tag}`}
                  aria-pressed={enabled}
                  onClick={() => (enabled ? removeModels([id]) : commit([...selectedModels, id]))}
                  className={`${BTN_BASE} inline-flex max-w-full items-center gap-1 border text-left ${enabled ? BTN_SELECTED : BTN_IDLE}`}
                >
                  <span className="min-w-0 break-all">{enabled ? '✓ ' : ''}{id}</span>
                  <span className="ty-num shrink-0 text-[9px] opacity-75">{tag}</span>
                </button>
              );
            })}
            {visible.length === 0 && (
              <span className="text-[10px] text-ink-muted">当前范围没有符合条件的模型。</span>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
