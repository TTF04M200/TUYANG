// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useState } from 'react';
import { LIGHTING_PRESETS } from '@core/lighting/presets';
import { compileLightingPrompt } from '@core/lighting/promptCompiler';
import type { LightRole, RelightMode, RelightStrength } from '@core/lighting/types';
import { useLightingStore } from '@webview/store/useLightingStore';
import { LightControlsPanel } from './LightControlsPanel';
import { LightingSphereCanvas } from './LightingSphereCanvas';

const modes = [
  { id: 'replace', label: '替换主光' },
  { id: 'add', label: '叠加棚灯' },
] satisfies ReadonlyArray<{ id: RelightMode; label: string }>;

const strengths = [
  { id: 'subtle', label: '柔和' },
  { id: 'balanced', label: '标准' },
  { id: 'dramatic', label: '强烈' },
] satisfies ReadonlyArray<{ id: RelightStrength; label: string }>;

export function LightingStudioTool() {
  const [selectedRole, setSelectedRole] = useState<LightRole | null>('key');
  const [addingPreset, setAddingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const {
    rig, customPresets, setRig, applyPreset, saveCustomPreset, applyCustomPreset,
    deleteCustomPreset, error, sendToWorkbench,
  } = useLightingStore();
  const { prompt } = compileLightingPrompt(rig, '图2');
  const strength: RelightStrength = rig.strength ?? 'balanced';

  function handleSavePreset() {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    saveCustomPreset(trimmed);
    setPresetName('');
    setAddingPreset(false);
  }

  return (
    <div className="min-w-0 space-y-2 text-xs">
      <LightingSphereCanvas selectedRole={selectedRole} onSelect={setSelectedRole} />
      <LightControlsPanel selectedRole={selectedRole} onSelect={setSelectedRole} />
      <section aria-label="重打光设置" className="ty-panel-card min-w-0 space-y-2 p-2">
        <div role="group" aria-label="重打光模式"
          className="grid grid-cols-2 gap-0.5 rounded-[2px] border border-line-subtle bg-surface-0 p-0.5">
          {modes.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={rig.mode === id} onClick={() => setRig({ mode: id })}
              className={`min-h-8 min-w-0 rounded-[2px] px-1 ${rig.mode === id
                ? 'bg-surface-3 text-accent' : 'bg-surface-1 text-ink-secondary hover:bg-surface-2'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 text-ink-secondary">控制强度</span>
          <div role="group" aria-label="控制强度"
            className="grid flex-1 grid-cols-3 gap-0.5 rounded-[2px] border border-line-subtle bg-surface-0 p-0.5">
            {strengths.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={strength === id} onClick={() => setRig({ strength: id })}
                className={`min-h-7 min-w-0 rounded-[2px] px-1 ${strength === id
                  ? 'bg-surface-3 text-accent' : 'bg-surface-1 text-ink-secondary hover:bg-surface-2'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-ink-secondary">灯光预设</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setAddingPreset((prev) => !prev)}
                className="min-h-7 rounded-[2px] border border-line-subtle bg-surface-0 px-2 text-ink-secondary hover:bg-surface-2 hover:text-accent">
                + 存为预设
              </button>
              <button type="button" onClick={() => { applyPreset('cinematic_warm_cool'); setSelectedRole('key'); }}
                className="min-h-7 rounded-[2px] border border-line-subtle bg-surface-0 px-2 text-ink-secondary hover:bg-surface-2">
                重置
              </button>
            </div>
          </div>
          {addingPreset && (
            <div className="flex min-w-0 gap-1">
              <input type="text" value={presetName} placeholder="输入预设名称…" maxLength={24}
                onChange={(event) => setPresetName(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleSavePreset();
                  if (event.key === 'Escape') { setAddingPreset(false); setPresetName(''); }
                }}
                className="min-h-7 min-w-0 flex-1 rounded-[2px] border border-line-subtle bg-surface-0 px-2" />
              <button type="button" onClick={handleSavePreset} disabled={!presetName.trim()}
                className="min-h-7 shrink-0 rounded-[2px] border border-line-subtle bg-surface-3 px-2 text-accent disabled:opacity-50">
                保存
              </button>
              <button type="button" onClick={() => { setAddingPreset(false); setPresetName(''); }}
                className="min-h-7 shrink-0 rounded-[2px] border border-line-subtle bg-surface-0 px-2 text-ink-secondary">
                取消
              </button>
            </div>
          )}
          <div role="group" aria-label="灯光预设" className="flex min-w-0 flex-wrap gap-1">
            {LIGHTING_PRESETS.map(({ id, label }) => (
              <button key={id} type="button" onClick={() => applyPreset(id)}
                className="min-h-7 shrink-0 whitespace-nowrap rounded-[2px] border border-line-subtle bg-surface-0 px-2 hover:bg-surface-3 hover:text-accent">
                {label}
              </button>
            ))}
            {customPresets.map(({ id, label }) => (
              <span key={id}
                className="inline-flex min-h-7 items-center rounded-[2px] border border-line-subtle bg-surface-0">
                <button type="button" onClick={() => applyCustomPreset(id)}
                  className="min-h-7 whitespace-nowrap px-2 hover:bg-surface-3 hover:text-accent">
                  {label}
                </button>
                <button type="button" aria-label={`删除预设 ${label}`} onClick={() => deleteCustomPreset(id)}
                  className="min-h-7 border-l border-line-subtle px-1.5 text-ink-secondary hover:bg-surface-2 hover:text-[var(--ty-err)]">
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" className="shrink-0 accent-accent" checked={rig.lockSubject}
            onChange={(event) => setRig({ lockSubject: event.currentTarget.checked })} />
          锁定主体与构图（仅改光影）
        </label>
        <details className="min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 p-2">
          <summary className="cursor-pointer text-ink-secondary">Prompt 预览与补充说明</summary>
          <label className="mt-2 block space-y-1">
            补充说明
            <textarea rows={2} value={rig.customNote} onChange={(event) => setRig({ customNote: event.currentTarget.value })}
              className="block w-full min-w-0 resize-y rounded-[2px] border border-line-subtle bg-surface-1 p-1.5" />
          </label>
          <pre className="ty-num mb-0 mt-2 whitespace-pre-wrap break-words text-ink-secondary">{prompt}</pre>
        </details>
      </section>
      <button type="button" onClick={sendToWorkbench}
        className="min-h-9 w-full rounded-[2px] border border-line-subtle bg-surface-3 px-2 font-semibold text-accent hover:bg-surface-2">
        带入工作台
      </button>
      {error && <p role="alert" className="break-words text-[var(--ty-err)]">{error}</p>}
    </div>
  );
}
