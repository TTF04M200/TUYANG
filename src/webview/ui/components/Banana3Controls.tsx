// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { BananaTaskMode, ModelCapability, PerceptionMapKind } from '@core/types';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { resolveBanana3Mode } from '@webview/store/banana3Options';

const modes: ReadonlyArray<{ value: BananaTaskMode; label: string }> = [
  { value: 'edit', label: '修图' },
  { value: 'upscale', label: '高清放大' },
  { value: 'perception_map', label: '视觉通道' },
];

const thinkingLevels = [
  { value: '', label: '思考: 默认' },
  { value: 'minimal', label: '思考: 快速' },
  { value: 'medium', label: '思考: 均衡' },
  { value: 'high', label: '思考: 深度' },
] as const;

const perceptionMapKinds: ReadonlyArray<{ value: PerceptionMapKind; label: string }> = [
  { value: 'depth', label: '深度图' },
  { value: 'normal', label: '3D 法线图' },
  { value: 'segmentation', label: '实例分割' },
];

const selectClass =
  'w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[11px] text-ink-primary focus-visible:border-accent focus-visible:outline-none';

function Toggle({ label, pressed, disabled, title, onToggle }: {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  title?: string;
  onToggle: (pressed: boolean) => void;
}) {
  return (
    <span className="min-w-0" title={title}>
      <button
        type="button"
        aria-pressed={pressed}
        aria-label={title ? label + '（' + title + '）' : label}
        aria-disabled={disabled}
        onClick={() => { if (!disabled) onToggle(!pressed); }}
        className={'w-full truncate rounded-full border px-1 py-1 text-[11px] focus-visible:outline-accent ' +
          (pressed ? 'border-accent bg-accent-dim text-accent' : 'border-line-subtle bg-surface-0 text-ink-secondary') +
          (disabled && !pressed ? ' opacity-50' : '')}
      >
        {label}
      </button>
    </span>
  );
}

export function Banana3Controls({ capability }: { capability: ModelCapability }) {
  const mode = useWorkbenchStore((state) => state.bananaTaskMode);
  const setMode = useWorkbenchStore((state) => state.setBananaTaskMode);
  const thinkingLevel = useWorkbenchStore((state) => state.thinkingLevel);
  const setThinkingLevel = useWorkbenchStore((state) => state.setThinkingLevel);
  const transparent = useWorkbenchStore((state) => state.transparentBackground);
  const setTransparent = useWorkbenchStore((state) => state.setTransparentBackground);
  const useMask = useWorkbenchStore((state) => state.useNativeMask);
  const setUseMask = useWorkbenchStore((state) => state.setUseNativeMask);
  const canUseMask = useWorkbenchStore((state) => state.captureMode === 'selection_padded');
  const search = useWorkbenchStore((state) => state.enableSearchGrounding);
  const setSearch = useWorkbenchStore((state) => state.setEnableSearchGrounding);
  const perceptionMapKind = useWorkbenchStore((state) => state.perceptionMapKind);
  const setPerceptionMapKind = useWorkbenchStore((state) => state.setPerceptionMapKind);
  const qwenPromptExtend = useWorkbenchStore((state) => state.qwenPromptExtend);
  const setQwenPromptExtend = useWorkbenchStore((state) => state.setQwenPromptExtend);
  const qwenNegativePrompt = useWorkbenchStore((state) => state.qwenNegativePrompt);
  const setQwenNegativePrompt = useWorkbenchStore((state) => state.setQwenNegativePrompt);

  const activeMode = resolveBanana3Mode(mode, capability);
  const availableModes = modes.filter(({ value }) => resolveBanana3Mode(value, capability) === value);
  const showModeSelect = availableModes.length > 1;
  const showThinkingSelect = Boolean(capability.supportsThinkingLevel);
  const showPerceptionKinds = activeMode === 'perception_map';
  const showTransparent = Boolean(capability.supportsTransparentBackground)
    && activeMode !== 'perception_map';
  const showNativeMask = Boolean(capability.supportsNativeMask);
  const showSearch = Boolean(capability.supportsSearchGrounding);
  const showPromptExtend = Boolean(capability.supportsPromptExtend);
  const showToggleRow = showTransparent || showNativeMask || showSearch || showPromptExtend;
  const showNegativePrompt = Boolean(capability.supportsNegativePrompt);

  if (!showModeSelect && !showThinkingSelect && !showToggleRow && !showNegativePrompt) return null;

  return (
    <div className="min-w-0 space-y-1.5">
      {(showModeSelect || showThinkingSelect) && (
        <div className={`grid min-w-0 gap-1.5 ${showModeSelect && showThinkingSelect ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {showModeSelect && (
            <select aria-label="任务模式" className={selectClass} value={activeMode} onChange={(event) => {
              const selected = availableModes.find(({ value }) => value === event.currentTarget.value);
              if (selected) setMode(resolveBanana3Mode(selected.value, capability));
            }}>
              {availableModes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
          {showThinkingSelect && (
            <select aria-label="思考深度" className={selectClass} value={thinkingLevel} onChange={(event) => {
              const selected = thinkingLevels.find(({ value }) => value === event.currentTarget.value);
              if (selected) setThinkingLevel(selected.value);
            }}>
              {thinkingLevels.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
        </div>
      )}
      {showPerceptionKinds && (
        <div className="grid min-w-0 grid-cols-3 gap-1" role="group" aria-label="视觉通道类型">
          {perceptionMapKinds.map(({ value, label }) => {
            const active = perceptionMapKind === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setPerceptionMapKind(value)}
                className={
                  'min-w-0 truncate rounded-[2px] border px-1 py-1 text-[11px] focus-visible:outline-accent ' +
                  (active
                    ? 'border-accent bg-accent-dim text-accent'
                    : 'border-line-subtle bg-surface-0 text-ink-secondary hover:text-ink-primary')
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {showToggleRow && (
        <div className="grid min-w-0 grid-cols-3 gap-1.5">
          {showTransparent && (
            <Toggle label="透明背景" pressed={transparent} onToggle={setTransparent} />
          )}
          {showNativeMask && (
            <Toggle label="硬蒙版" pressed={canUseMask && useMask} disabled={!canUseMask}
              title={canUseMask ? undefined : '仅选区模式可用'} onToggle={setUseMask} />
          )}
          {showSearch && (
            <Toggle label="联网搜索" pressed={search} onToggle={setSearch} />
          )}
          {showPromptExtend && (
            <Toggle label="智能扩写" pressed={qwenPromptExtend} onToggle={setQwenPromptExtend} />
          )}
        </div>
      )}
      {showNegativePrompt && (
        <div className="flex min-w-0 items-center gap-1">
          <input
            type="text"
            aria-label="负向提示词"
            value={qwenNegativePrompt}
            onChange={(event) => setQwenNegativePrompt(event.currentTarget.value)}
            placeholder="负向提示词（可选），如：模糊、畸变、多余手指"
            className="min-w-0 flex-1 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-1 text-[11px] text-ink-primary placeholder:text-ink-muted focus-visible:border-accent focus-visible:outline-none"
          />
          {qwenNegativePrompt.length > 0 && (
            <button
              type="button"
              aria-label="清空负向提示词"
              title="清空负向提示词"
              onClick={() => setQwenNegativePrompt('')}
              className="shrink-0 rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-1 text-[11px] text-ink-secondary hover:text-ink-primary focus-visible:outline-accent"
            >
              清空
            </button>
          )}
        </div>
      )}
    </div>
  );
}
