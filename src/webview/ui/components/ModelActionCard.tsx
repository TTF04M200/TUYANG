// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect } from 'react';
import { getModelCapability, isImageProviderProtocol } from '@core/model-registry';
import {
  getEndpointModels,
  getModelDisplayName,
  resolveEndpointModelProtocol,
} from '@webview/core/providers/model-discovery';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { resolveBanana3Mode } from '@webview/store/banana3Options';
import { Banana3Controls } from './Banana3Controls';
import { getProtocolShortTag } from './EndpointModelPicker';

export type ModelActionCardProps = Readonly<Record<string, never>>;

export function ModelActionCard(_props: ModelActionCardProps) {
  const endpoints = useConfigStore((state) => state.config.endpoints);
  const activeEndpointId = useConfigStore((state) => state.config.activeEndpointId);
  const paddingRatio = useConfigStore((state) => state.config.paddingRatio);
  const configLoaded = useConfigStore((state) => state.loaded);
  const setPaddingRatio = useConfigStore((state) => state.setPaddingRatio);
  const setActiveEndpointId = useConfigStore((state) => state.setActiveEndpointId);
  const setEndpointActiveModel = useConfigStore((state) => state.setEndpointActiveModel);
  const aspectRatio = useWorkbenchStore((state) => state.aspectRatio);
  const resolutionTier = useWorkbenchStore((state) => state.resolutionTier);
  const candidateCount = useWorkbenchStore((state) => state.candidateCount);
  const bananaTaskMode = useWorkbenchStore((state) => state.bananaTaskMode);
  const busyAction = useWorkbenchStore((state) => state.busyAction);
  const setAspectRatio = useWorkbenchStore((state) => state.setAspectRatio);
  const setResolutionTier = useWorkbenchStore((state) => state.setResolutionTier);
  const setCandidateCount = useWorkbenchStore((state) => state.setCandidateCount);
  const setSettingsOpen = useWorkbenchStore((state) => state.setSettingsOpen);
  const submitGeneration = useWorkbenchStore((state) => state.submitGeneration);
  const paddingPercent = Math.round(paddingRatio * 100);

  const imageEndpoints = endpoints.filter((endpoint) =>
    isImageProviderProtocol(endpoint.protocol),
  );
  const activeEndpoint = imageEndpoints.find((item) => item.id === activeEndpointId);
  const capability =
    activeEndpoint && isImageProviderProtocol(activeEndpoint.protocol)
      ? getModelCapability(activeEndpoint.protocol, activeEndpoint.modelId, activeEndpoint.modelAliases?.[activeEndpoint.modelId])
      : undefined;

  const mode = resolveBanana3Mode(bananaTaskMode, capability);
  const actionLabel = {
    edit: '生成',
    upscale: '高清放大',
    perception_map: '生成通道图',
  }[mode];

  useEffect(() => {
    if (!configLoaded || !capability) return;
    const firstRatio = capability.supportedAspectRatios[0];
    const firstTier = capability.supportedResolutionTiers[0];
    if (firstRatio !== undefined && !capability.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(firstRatio);
    }
    if (firstTier !== undefined && !capability.supportedResolutionTiers.includes(resolutionTier)) {
      setResolutionTier(firstTier);
    }
  }, [configLoaded, capability, aspectRatio, resolutionTier, setAspectRatio, setResolutionTier]);

  const selectClass =
    'w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none';

  const paddingButtonClass =
    'self-stretch bg-surface-0 px-2 text-sm text-ink-secondary hover:bg-surface-1 hover:text-ink-primary disabled:opacity-40';

  return (
    <section
      className="ty-panel-card min-w-0 space-y-2 overflow-x-hidden p-2.5"
      aria-labelledby="model-card-title"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 id="model-card-title" className="truncate text-xs font-semibold text-ink-primary">
          模型与参数
        </h2>
        {!activeEndpoint?.apiKey.trim() && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="shrink-0 rounded-[2px] border border-accent bg-accent-dim px-1.5 py-0.5 text-[10px] text-accent"
          >
            未配置 Key
          </button>
        )}
      </div>

      <div className="min-w-0 space-y-2">
        <div className="grid min-w-0 grid-cols-10 items-center gap-1.5">
          <select
            aria-label="选择生图 API"
            className={`${activeEndpoint ? 'col-span-3' : 'col-span-10'} min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-1.5 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none`}
            value={activeEndpoint?.id ?? ''}
            onChange={(event) => void setActiveEndpointId(event.currentTarget.value)}
          >
            {!activeEndpoint && <option value="">请选择生图 API</option>}
            {imageEndpoints.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          {activeEndpoint && (() => {
            const models = getEndpointModels(activeEndpoint);
            const currentModel = models.includes(activeEndpoint.modelId)
              ? activeEndpoint.modelId
              : (models[0] ?? '');
            return (
              <select
                aria-label="选择生图模型"
                className="ty-num col-span-7 min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1.5 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none disabled:opacity-70"
                value={currentModel}
                disabled={Boolean(busyAction) || models.length <= 1}
                onChange={(event) => void setEndpointActiveModel(activeEndpoint.id, event.currentTarget.value)}
              >
                {models.map((modelId) => {
                  const tag = getProtocolShortTag(resolveEndpointModelProtocol(activeEndpoint, modelId));
                  return (
                    <option key={modelId} value={modelId}>
                      {getModelDisplayName(activeEndpoint, modelId)} · {tag}
                    </option>
                  );
                })}
              </select>
            );
          })()}
        </div>

        {capability && (
          <div
            className={`grid min-w-0 gap-1.5 ${
              capability.supportsCandidateCount ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <select
              aria-label="画幅"
              className={selectClass}
              value={aspectRatio}
              onChange={(event) => {
                const selected = capability.supportedAspectRatios.find(
                  (value) => value === event.currentTarget.value,
                );
                if (selected !== undefined) setAspectRatio(selected);
              }}
            >
              {capability.supportedAspectRatios.map((value) => (
                <option key={value} value={value}>
                  {value === 'Auto' || value === 'auto' ? 'AUTO' : value}
                </option>
              ))}
            </select>

            <select
              aria-label="分辨率"
              className={selectClass}
              value={resolutionTier}
              onChange={(event) => {
                const selected = capability.supportedResolutionTiers.find(
                  (value) => value === event.currentTarget.value,
                );
                if (selected !== undefined) setResolutionTier(selected);
              }}
            >
              {capability.supportedResolutionTiers.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>

            {capability.supportsCandidateCount && (
              <select
                aria-label="候选数"
                className={selectClass}
                value={candidateCount}
                onChange={(event) => setCandidateCount(Number(event.currentTarget.value))}
              >
                <option value={1}>1张</option>
                <option value={2}>2张</option>
                <option value={3}>3张</option>
                <option value={4}>4张</option>
              </select>
            )}
          </div>
        )}

        {capability && (
          capability.supportsThinkingLevel
          || capability.supportsTransparentBackground
          || capability.supportsPromptExtend
          || capability.supportsNegativePrompt
        ) && (
          <Banana3Controls capability={capability} />
        )}

        <div className="flex min-w-0 items-stretch gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void submitGeneration()}
            className="min-w-0 flex-1 rounded-[2px] bg-[#e8e8e8] px-2.5 py-2 text-[11px] font-semibold text-[#1e1e1e] hover:bg-white disabled:opacity-50"
          >
            {busyAction === 'capture' ? '采集中…' : actionLabel}
          </button>
          <div
            className="flex shrink-0 items-center overflow-hidden rounded-[2px] border border-line-subtle bg-surface-2 text-ink-secondary"
            role="group"
            aria-label="选区外扩比例"
            title="选区外扩比例（0%-30%，每次步进 5%）"
          >
            <button
              type="button"
              aria-label="减少外扩比例"
              className={`${paddingButtonClass} border-r border-line-subtle`}
              disabled={paddingPercent <= 0}
              onClick={() => void setPaddingRatio(Math.max(0, paddingPercent - 5) / 100)}
            >
              −
            </button>
            <span className="ty-num inline-flex w-[4rem] items-center justify-center whitespace-nowrap px-1.5 text-[11px] text-ink-primary">
              外扩
              <span className="inline-block w-[3ch] text-right">{paddingPercent}%</span>
            </span>
            <button
              type="button"
              aria-label="增加外扩比例"
              className={`${paddingButtonClass} border-l border-line-subtle`}
              disabled={paddingPercent >= 30}
              onClick={() => void setPaddingRatio(Math.min(30, paddingPercent + 5) / 100)}
            >
              +
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
