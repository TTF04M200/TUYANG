// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef } from 'react';
import type { RunningHubTemplateParam } from '@core/types';
import { useCloudFlowStore } from '@webview/store/useCloudFlowStore';
import { CloudFlowJobCard } from '../components/CloudFlowJobCard';
import { CloudTemplateSelector } from '../components/CloudTemplateSelector';
import { useThumbnailSrc } from '../components/StreamHelpers';

const BTN =
  'min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40';

const imageSource = (base64: string, mimeType: string): string =>
  base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`;

function ParameterControl({
  param, value, onChange,
}: {
  param: RunningHubTemplateParam;
  value: string | number;
  onChange: (value: string | number) => void;
}) {
  const inputClass =
    'w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[11px] text-ink-primary focus:border-line-strong focus:outline-none';
  const options = param.options ?? [];

  if (
    param.type === 'select' &&
    options.length > 0 &&
    options.length <= 4 &&
    options.every((option) => option.label.length <= 5)
  ) {
    return (
      <div className="min-w-0 space-y-1 text-[10px] text-ink-secondary">
        <span className="block truncate">{param.label}</span>
        <div className="flex min-w-0 gap-0.5 rounded-[2px] border border-line-subtle bg-surface-0 p-0.5">
          {options.map((option) => {
            const active = String(option.value) === String(value);
            return (
              <button key={String(option.value)} type="button" aria-pressed={active}
                onClick={() => onChange(option.value)}
                className={`ty-num min-w-0 flex-1 truncate rounded-[2px] py-1 text-[10px] transition-colors ${
                  active ? 'bg-surface-3 font-medium text-accent' : 'text-ink-muted hover:text-ink-secondary'
                }`}>
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <label className="block min-w-0 space-y-1 text-[10px] text-ink-secondary">
      <span className="flex min-w-0 justify-between gap-1">
        <span className="min-w-0 truncate">{param.label}</span>
        {param.type === 'number' && <span className="ty-num shrink-0 text-accent">{value}</span>}
      </span>
      {param.type === 'select' ? (
        <select className={inputClass} value={String(value)} onChange={(event) => {
          const option = options.find((item) => String(item.value) === event.currentTarget.value);
          if (option) onChange(option.value);
        }}>
          {options.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
          ))}
        </select>
      ) : param.type === 'number' && param.min !== undefined && param.max !== undefined ? (
        <div className="flex h-[26px] items-center">
          <input className="w-full" type="range" min={param.min} max={param.max} step={param.step ?? 1}
            value={Number(value)} onChange={(event) => onChange(Number(event.currentTarget.value))} />
        </div>
      ) : (
        <input className={inputClass} type={param.type === 'number' ? 'number' : 'text'}
          min={param.min} max={param.max} step={param.step} placeholder={param.placeholder} value={value}
          onChange={(event) => {
            if (param.type === 'number') {
              const next = event.currentTarget.valueAsNumber;
              if (Number.isFinite(next)) onChange(next);
            } else onChange(event.currentTarget.value);
          }} />
      )}
    </label>
  );
}

export function CloudFlows() {
  const initTemplates = useCloudFlowStore((state) => state.initTemplates);
  const templates = useCloudFlowStore((state) => state.templates);
  const selectedId = useCloudFlowStore((state) => state.selectedTemplateId);
  const paramValues = useCloudFlowStore((state) => state.paramValues);
  const setParamValue = useCloudFlowStore((state) => state.setParamValue);
  const capture = useCloudFlowStore((state) => state.sourceCapture);
  const sourceBase64 = useCloudFlowStore((state) => state.sourceImageBase64);
  const sourceMime = useCloudFlowStore((state) => state.sourceMimeType);
  const sourceLabel = useCloudFlowStore((state) => state.sourceLabel);
  const relayTag = useCloudFlowStore((state) => state.relayTag);
  const reference = useCloudFlowStore((state) => state.referenceSlot);
  const busyAction = useCloudFlowStore((state) => state.busyAction);
  const captureSource = useCloudFlowStore((state) => state.captureSourceFromCanvas);
  const captureReference = useCloudFlowStore((state) => state.captureReferenceFromLayer);
  const setReference = useCloudFlowStore((state) => state.setReferenceFromFile);
  const clearReference = useCloudFlowStore((state) => state.clearReference);
  const submit = useCloudFlowStore((state) => state.submitCloudFlow);
  const submitDemo = useCloudFlowStore((state) => state.submitDemoCloudFlow);
  const sourceThumbnail = useThumbnailSrc(sourceBase64, sourceMime);

  const fileInput = useRef<HTMLInputElement>(null);
  const template = templates.find((item) => item.id === selectedId);
  const supportsReference = Boolean(template?.refImageNodeId && template.refImageFieldName);

  useEffect(() => { void initTemplates(); }, [initTemplates]);

  return (
    <div className="min-w-0 space-y-2">
      <CloudTemplateSelector />
      <section className="ty-panel-card min-w-0 space-y-2 overflow-x-hidden p-2.5" aria-labelledby="cloud-input-title">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 id="cloud-input-title" className="truncate text-xs font-semibold text-ink-primary">输入源与核心参数</h2>
          </div>
          {relayTag && (
            <span className="max-w-full truncate rounded-[2px] border border-accent bg-surface-0 px-1.5 py-0.5 text-[10px] text-accent">
              {relayTag}
            </span>
          )}
        </div>

        <div className="flex min-w-0 items-start gap-2">
          {sourceBase64 ? (
            <img src={sourceThumbnail} alt={sourceLabel || '输入源'}
              className="h-16 w-16 shrink-0 rounded-[2px] border border-line-subtle bg-[#161616] object-cover" />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[2px] border border-dashed border-line-subtle bg-surface-0 text-[10px] text-ink-muted">
              无输入图
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="ty-num truncate text-[10px] text-ink-secondary" title={sourceLabel}>
              {capture ? `${capture.capturedWidth} × ${capture.capturedHeight} px · ${capture.bitsPerChannel}-bit` : '尚未采集画布'}
            </p>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              <button type="button" className={`${BTN} flex-1`} disabled={Boolean(busyAction)}
                onClick={() => void captureSource()}>+主图</button>
              {supportsReference && (
                <>
                  <button type="button" className={`${BTN} flex-1`} disabled={Boolean(busyAction)}
                    onClick={() => void captureReference()}>+锁脸参考图</button>
                  <button type="button" className={BTN} disabled={Boolean(busyAction)}
                    onClick={() => fileInput.current?.click()}>+上传参考</button>
                  <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void setReference(file);
                    event.currentTarget.value = '';
                  }} />
                </>
              )}
            </div>
          </div>
        </div>

        {supportsReference && reference && (
          <div className="flex min-w-0 items-center gap-2 rounded-[2px] border border-line-subtle bg-surface-0 p-1">
            <img src={imageSource(reference.previewBase64, reference.mimeType)} alt="参考图"
              className="h-8 w-8 shrink-0 rounded-[2px] object-cover" />
            <span className="min-w-0 flex-1 truncate text-[10px] text-ink-secondary">{reference.label}</span>
            <button type="button" className={BTN} onClick={clearReference}>移除</button>
          </div>
        )}

        {template && template.params.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-2 min-[320px]:grid-cols-2">
            {template.params.map((param) => (
              <ParameterControl key={param.key} param={param}
                value={paramValues[param.key] ?? param.defaultValue}
                onChange={(value) => setParamValue(param.key, value)} />
            ))}
          </div>
        )}

        <div className="flex min-w-0 flex-wrap gap-1.5 pt-0.5">
          <button type="button" onClick={submit} disabled={!template || !capture || Boolean(busyAction)}
            className="min-w-0 flex-1 rounded-[2px] border border-accent bg-surface-3 px-2 py-2 text-[11px] font-medium text-ink-primary hover:bg-surface-2 disabled:opacity-40">
            提交云端精修
          </button>
          <button type="button" className={BTN} onClick={submitDemo}
            disabled={!template || !capture || Boolean(busyAction)}>离线演示</button>
        </div>
      </section>
      <CloudFlowJobCard />
    </div>
  );
}
