// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { EndpointProfile, ProviderProtocol } from '@core/types';
import {
  RUNNINGHUB_PROTOCOL_META,
  isChatProviderProtocol,
  isImageProviderProtocol,
  isRunningHubProtocol,
} from '@core/model-registry';
import {
  getEndpointModels,
  inferProtocolFromBaseUrl,
  inferProtocolFromModelId,
  resolveEndpointModelProtocol,
} from '@webview/core/providers/model-discovery';
import { EndpointModelPicker, normalizeModelIds } from './EndpointModelPicker';

export type EndpointGroupKind = 'image' | 'chat' | 'runninghub';

export type EndpointFormProps = Readonly<{
  group: EndpointGroupKind;
  initialEndpoint?: EndpointProfile | undefined;
  onSave: (profile: EndpointProfile) => void;
  onCancel: () => void;
}>;

interface EndpointDraft {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  enabledModels: string[];
  modelAliases: Record<string, string>;
  headers: string;
}

const INPUT_CLASS =
  'w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none';
const BTN_CLASS =
  'min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40';

function isProtocolInGroup(protocol: ProviderProtocol, group: EndpointGroupKind): boolean {
  if (group === 'image') return isImageProviderProtocol(protocol);
  if (group === 'chat') return isChatProviderProtocol(protocol);
  return isRunningHubProtocol(protocol);
}

function defaultGroupProtocol(group: EndpointGroupKind, baseUrl: string): ProviderProtocol {
  if (group === 'runninghub') return 'runninghub';
  const inferred = inferProtocolFromBaseUrl(baseUrl, group);
  if (isProtocolInGroup(inferred, group)) return inferred;
  return group === 'image' ? 'gemini-image' : 'openai-chat';
}

function resolveModelProtocol(
  group: EndpointGroupKind,
  modelId: string,
  baseUrl: string,
  fallback: ProviderProtocol,
): ProviderProtocol {
  if (group === 'runninghub') return 'runninghub';
  const inferred = inferProtocolFromModelId(modelId, group, baseUrl);
  if (inferred && isProtocolInGroup(inferred, group)) return inferred;
  return isProtocolInGroup(fallback, group) ? fallback : defaultGroupProtocol(group, baseUrl);
}

function makeDraft(
  group: EndpointGroupKind,
  endpoint: EndpointProfile | undefined,
): EndpointDraft {
  const defaults = group === 'runninghub' ? RUNNINGHUB_PROTOCOL_META : undefined;
  const modelId = endpoint?.modelId ?? defaults?.defaultModelId ?? '';
  const enabledModels = endpoint
    ? normalizeModelIds(getEndpointModels(endpoint))
    : normalizeModelIds([modelId]);
  return {
    id: endpoint?.id ?? `ep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: endpoint?.name ?? '',
    baseUrl: endpoint?.baseUrl ?? defaults?.defaultBaseUrl ?? '',
    apiKey: endpoint?.apiKey ?? '',
    modelId,
    enabledModels,
    modelAliases: endpoint?.modelAliases ? { ...endpoint.modelAliases } : {},
    headers: endpoint?.customHeaders ? JSON.stringify(endpoint.customHeaders, null, 2) : '',
  };
}

function parseHeaders(value: string): Record<string, string> | undefined {
  if (!value.trim()) return undefined;
  const parsed: unknown = JSON.parse(value);
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('请求头必须是 JSON 对象。');
  }
  const headers: Record<string, string> = {};
  for (const [key, entry] of Object.entries(parsed)) {
    if (typeof entry !== 'string') {
      throw new Error('所有请求头的值必须是字符串。');
    }
    Object.defineProperty(headers, key, {
      value: entry,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return headers;
}

export function EndpointForm({
  group,
  initialEndpoint,
  onSave,
  onCancel,
}: EndpointFormProps) {
  const [draft, setDraft] = useState<EndpointDraft>(() => makeDraft(group, initialEndpoint));
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const runningHub = group === 'runninghub';

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const name = draft.name.trim();
    const baseUrl = draft.baseUrl.trim();
    const enabledModels = normalizeModelIds(
      runningHub ? [RUNNINGHUB_PROTOCOL_META.defaultModelId] : draft.enabledModels,
    );
    const modelId = enabledModels.includes(draft.modelId.trim())
      ? draft.modelId.trim()
      : (enabledModels[0] ?? '');

    if (!name || !baseUrl || !modelId) {
      setError(runningHub ? '请填写配置名称和 Base URL。' : '请填写配置名称、Base URL，并至少启用一个模型。');
      return;
    }

    let customHeaders: Record<string, string> | undefined;
    try {
      customHeaders = parseHeaders(draft.headers);
    } catch {
      setError('自定义请求头格式无效：请输入字符串键值对组成的 JSON 对象。');
      return;
    }

    if (runningHub) {
      onSave({
        id: draft.id,
        protocol: 'runninghub',
        name,
        baseUrl,
        apiKey: draft.apiKey,
        modelId,
        ...(customHeaders ? { customHeaders } : {}),
      });
      return;
    }

    const fallbackProtocol = defaultGroupProtocol(group, baseUrl);
    const modelProtocols: Record<string, ProviderProtocol> = Object.fromEntries(
      enabledModels.map((id) => [
        id,
        resolveModelProtocol(group, id, baseUrl, fallbackProtocol),
      ] as const),
    );
    const cleanedAliases = Object.fromEntries(
      enabledModels.flatMap((id) => {
        const alias = draft.modelAliases[id]?.trim();
        return alias && alias !== id ? [[id, alias] as const] : [];
      }),
    );
    const candidateProfile: EndpointProfile = {
      id: draft.id,
      protocol: fallbackProtocol,
      name,
      baseUrl,
      apiKey: draft.apiKey,
      modelId,
      enabledModels,
      modelProtocols,
      ...(Object.keys(cleanedAliases).length > 0 ? { modelAliases: cleanedAliases } : {}),
      ...(customHeaders ? { customHeaders } : {}),
    };
    const resolvedActive = resolveEndpointModelProtocol(candidateProfile, modelId);
    const activeProtocol = isProtocolInGroup(resolvedActive, group)
      ? resolvedActive
      : fallbackProtocol;

    onSave({
      ...candidateProfile,
      protocol: activeProtocol,
    });
  };

  return (
    <form
      className="min-w-0 space-y-2 rounded-[2px] border border-line-strong bg-surface-1 p-2"
      onSubmit={handleSubmit}
    >
      <label className="block min-w-0 space-y-0.5 text-[10px] text-ink-secondary">
        <span>配置名称</span>
        <input
          className={INPUT_CLASS}
          value={draft.name}
          placeholder="例如：我的中转站 / 官方 API"
          onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
        />
      </label>

      <label className="block min-w-0 space-y-0.5 text-[10px] text-ink-secondary">
        <span>Base URL</span>
        <input
          className={INPUT_CLASS}
          value={draft.baseUrl}
          placeholder={runningHub ? undefined : 'https://api.example.com'}
          onChange={(event) => setDraft({ ...draft, baseUrl: event.currentTarget.value })}
        />
        {runningHub && (
          <span className="block break-all text-[10px] text-ink-muted">
            国内站：{RUNNINGHUB_PROTOCOL_META.regionUrls.cn} / 国际站：
            {RUNNINGHUB_PROTOCOL_META.regionUrls.global}
          </span>
        )}
      </label>

      <label className="block min-w-0 space-y-0.5 text-[10px] text-ink-secondary">
        <span>API Key</span>
        <span className="flex min-w-0 gap-1">
          <input
            className={INPUT_CLASS}
            type={showKey ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            value={draft.apiKey}
            onChange={(event) => setDraft({ ...draft, apiKey: event.currentTarget.value })}
          />
          <button
            type="button"
            className={`${BTN_CLASS} shrink-0`}
            onClick={() => setShowKey((previous) => !previous)}
          >
            {showKey ? '隐藏' : '显示'}
          </button>
        </span>
      </label>

      {!runningHub && (
        <div className="min-w-0 space-y-1 text-[10px] text-ink-secondary">
          <span>启用模型</span>
          <EndpointModelPicker
            scope={group}
            activeModelId={draft.modelId}
            selectedModels={draft.enabledModels}
            modelAliases={draft.modelAliases}
            baseUrl={draft.baseUrl}
            apiKey={draft.apiKey}
            rawHeaders={draft.headers}
            parseHeaders={parseHeaders}
            onError={setError}
            onRenameAlias={(id, alias) => {
              setDraft((previous) => {
                const nextAliases = { ...previous.modelAliases };
                if (alias.trim() && alias.trim() !== id) nextAliases[id] = alias.trim();
                else delete nextAliases[id];
                return { ...previous, modelAliases: nextAliases };
              });
            }}
            onChangeSelection={(models, nextModelId) => {
              setError('');
              setDraft((previous) => ({
                ...previous,
                enabledModels: models,
                modelId: nextModelId,
              }));
            }}
          />
        </div>
      )}

      <label className="block min-w-0 space-y-0.5 text-[10px] text-ink-secondary">
        <span>自定义请求头</span>
        <textarea
          className={INPUT_CLASS}
          rows={2}
          placeholder={'{"X-Custom": "value"}'}
          value={draft.headers}
          onChange={(event) => setDraft({ ...draft, headers: event.currentTarget.value })}
        />
      </label>

      {error && (
        <p role="alert" className="break-words text-[10px] text-[#d95c5c]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-1.5">
        <button type="button" className={BTN_CLASS} onClick={onCancel}>
          取消
        </button>
        <button
          type="submit"
          className="rounded-[2px] border border-accent bg-accent-dim px-2.5 py-1 text-[10px] font-medium text-accent"
        >
          保存配置
        </button>
      </div>
    </form>
  );
}
