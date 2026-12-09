// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { isRunningHubProtocol } from '@core/model-registry';
import { useCloudFlowStore } from '@webview/store/useCloudFlowStore';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';

export function CloudTemplateSelector() {
  const templates = useCloudFlowStore((state) => state.templates);
  const loading = useCloudFlowStore((state) => state.templatesLoading);
  const error = useCloudFlowStore((state) => state.templatesError);
  const selectedId = useCloudFlowStore((state) => state.selectedTemplateId);
  const selectTemplate = useCloudFlowStore((state) => state.selectTemplate);
  const initTemplates = useCloudFlowStore((state) => state.initTemplates);
  const endpoints = useConfigStore((state) => state.config.endpoints);
  const activeRunningHubEndpointId = useConfigStore((state) => state.config.activeRunningHubEndpointId);
  const openSettings = useWorkbenchStore((state) => state.setSettingsOpen);

  const endpoint =
    endpoints.find(
      (item) => item.id === activeRunningHubEndpointId && isRunningHubProtocol(item.protocol),
    ) ?? endpoints.find((item) => isRunningHubProtocol(item.protocol));
  const ready = Boolean(endpoint?.apiKey.trim());
  const selected = templates.find((item) => item.id === selectedId);

  return (
    <section
      className="ty-panel-card min-w-0 space-y-2 overflow-x-hidden p-2.5"
      aria-labelledby="cloud-templates-title"
    >
      <h2 id="cloud-templates-title" className="truncate text-xs font-semibold text-ink-primary">
        精选云端模板
      </h2>

      {loading && (
        <p role="status" className="text-[10px] text-ink-muted">
          正在加载模板…
        </p>
      )}
      {error && (
        <div role="alert" className="flex min-w-0 flex-wrap items-center gap-2 text-[10px] text-[#d95c5c]">
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            className="rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-0.5 text-ink-secondary hover:border-line-strong"
            onClick={() => void initTemplates()}
          >
            重试
          </button>
        </div>
      )}
      {!loading && !error && templates.length === 0 && (
        <p className="text-[10px] text-ink-muted">暂无云端模板。</p>
      )}

      <div className="space-y-1.5">
        {templates.map((template) => {
          const active = template.id === selectedId;
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectTemplate(template.id)}
              className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-[2px] border px-2 py-2 text-left transition-colors ${
                active
                  ? 'border-accent bg-surface-2'
                  : 'border-line-subtle bg-surface-2 hover:border-line-strong'
              }`}
            >
              <span className="min-w-0 truncate text-[11px] text-ink-primary">{template.name}</span>
              <span
                className={`ty-num max-w-[44%] shrink-0 truncate text-[10px] ${
                  active ? 'text-accent' : 'text-ink-muted'
                }`}
              >
                {template.tag}
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <p className="truncate text-[11px] text-ink-secondary" title={selected.description}>
          {selected.description}
        </p>
      )}
      {!ready && (
        <button
          type="button"
          onClick={() => openSettings(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-[10px] hover:border-line-strong"
          title={endpoint?.name ?? '打开设置配置 RunningHub'}
        >
          <span className="ty-led ty-led-warn" aria-hidden="true" />
          <span className="ty-num text-ink-muted">未配置 Key</span>
        </button>
      )}
    </section>
  );
}
