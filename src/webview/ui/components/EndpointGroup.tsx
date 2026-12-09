// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { isRunningHubProtocol } from '@core/model-registry';
import type { EndpointProfile } from '@core/types';
import { getEndpointModels } from '@webview/core/providers/model-discovery';

export type EndpointGroupProps = Readonly<{
  title: string;
  activeLabel: string;
  addLabel: string;
  endpoints: readonly EndpointProfile[];
  activeId: string | null | undefined;
  onAdd: () => void;
  onEdit: (endpoint: EndpointProfile) => void;
  onActivate: (id: string) => void;
  onDelete: (id: string) => void;
}>;

const BTN_CLASS =
  'min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40';

export function EndpointGroup({
  title,
  activeLabel,
  addLabel,
  endpoints,
  activeId,
  onAdd,
  onEdit,
  onActivate,
  onDelete,
}: EndpointGroupProps) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h4 className="text-[11px] font-semibold text-ink-primary">{title}</h4>
        <button type="button" className={BTN_CLASS} onClick={onAdd}>
          {addLabel}
        </button>
      </div>
      {endpoints.length === 0 && (
        <p className="text-[10px] text-ink-muted">暂无配置</p>
      )}
      {endpoints.map((endpoint) => (
        <div
          key={endpoint.id}
          className="flex min-w-0 items-center justify-between gap-1.5 rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <span
              className="w-[4.5rem] shrink-0 overflow-hidden whitespace-nowrap text-[11px] font-medium text-ink-primary"
              title={endpoint.name}
            >
              {endpoint.name}
            </span>
            {!isRunningHubProtocol(endpoint.protocol) && (
              <span className="ty-num inline-flex shrink-0 items-center text-[10px] text-ink-muted">
                启用模型
                <span className="inline-block w-[2.5ch] text-right">
                  {getEndpointModels(endpoint).length}
                </span>
              </span>
            )}
            {endpoint.id === activeId && (
              <span className="shrink-0 whitespace-nowrap text-[10px] text-accent">{activeLabel}</span>
            )}
            {!endpoint.apiKey.trim() && (
              <span className="shrink-0 whitespace-nowrap text-[10px] text-ink-muted">未配置 Key</span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {endpoint.id !== activeId && (
              <button type="button" className={BTN_CLASS} onClick={() => onActivate(endpoint.id)}>
                使用
              </button>
            )}
            <button type="button" className={BTN_CLASS} onClick={() => onEdit(endpoint)}>
              编辑
            </button>
            <button
              type="button"
              className="min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-[#d95c5c] hover:border-[#d95c5c] disabled:opacity-40"
              onClick={() => onDelete(endpoint.id)}
            >
              删除
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
