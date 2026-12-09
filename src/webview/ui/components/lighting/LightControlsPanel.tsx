// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef } from 'react';
import { OPTICAL_MODIFIERS } from '@core/lighting/modifiers';
import { createDefaultLightingRig } from '@core/lighting/presets';
import type { LightRole, OpticalModifierId } from '@core/lighting/types';
import { hostRpc } from '@webview/core/rpc-client';
import { useLightingStore } from '@webview/store/useLightingStore';

interface Props {
  selectedRole: LightRole | null;
  onSelect(role: LightRole | null): void;
}

const slots = [
  { role: 'key', label: '主光 K' },
  { role: 'fill', label: '辅光 F' },
  { role: 'rim', label: '轮廓 R' },
  { role: null, label: '环境' },
] as const;
const modifierIds = Object.keys(OPTICAL_MODIFIERS) as OpticalModifierId[];
const rangeClass = 'block w-full min-w-0 accent-accent';

interface SliderProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  unit?: string;
  onChange(value: number): void;
}

function Slider({ label, value, min = 0, max, step = 0.01, unit, onChange }: SliderProps) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="flex flex-wrap justify-between gap-x-1">
        {label}<span className="ty-num text-accent">{value}{unit}</span>
      </span>
      <input type="range" className={rangeClass} min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

export function LightControlsPanel({ selectedRole, onSelect }: Props) {
  const { rig, setRig, setLight } = useLightingStore();
  const previousAmbient = useRef(createDefaultLightingRig().ambient);
  const tintRaf = useRef<number | null>(null);
  const pendingTint = useRef<{ target: LightRole | 'ambient'; hex: string } | null>(null);
  const light = selectedRole ? rig.lights[selectedRole] : null;
  const updateLight = (patch: Parameters<typeof setLight>[1]) => {
    if (selectedRole) setLight(selectedRole, patch);
  };

  useEffect(() => () => {
    if (tintRaf.current !== null) cancelAnimationFrame(tintRaf.current);
  }, []);

  function scheduleTintUpdate(target: LightRole | 'ambient', hex: string) {
    pendingTint.current = { target, hex };
    if (tintRaf.current !== null) return;
    tintRaf.current = requestAnimationFrame(() => {
      tintRaf.current = null;
      const next = pendingTint.current;
      pendingTint.current = null;
      if (!next) return;
      if (next.target === 'ambient') setRig({ ambientTintHex: next.hex });
      else setLight(next.target, { tintHex: next.hex });
    });
  }

  function clearTint(target: LightRole | 'ambient') {
    if (pendingTint.current?.target === target) pendingTint.current = null;
    if (target === 'ambient') setRig({ ambientTintHex: undefined });
    else setLight(target, { tintHex: undefined });
  }

  async function syncPsForegroundColor(target: LightRole | 'ambient', fallbackHex: string) {
    const hex = await hostRpc.getForegroundColor().catch(() => null);
    const nextHex = hex ?? fallbackHex;
    if (target === 'ambient') setRig({ ambientTintHex: nextHex });
    else setLight(target, { tintHex: nextHex });
  }

  function togglePower(role: LightRole | null) {
    if (role) {
      const { enabled, intensity } = rig.lights[role];
      setLight(role, { enabled: !enabled, ...(!enabled && intensity === 0 ? { intensity: 0.5 } : {}) });
    } else if (rig.ambient > 0) {
      previousAmbient.current = rig.ambient;
      setRig({ ambient: 0 });
    } else {
      setRig({ ambient: previousAmbient.current });
    }
  }

  return (
    <section aria-label="灯光参数" className="ty-panel-card min-w-0 space-y-2 p-2 text-xs">
      <div className="grid grid-cols-4 gap-1">
        {slots.map(({ role, label }) => {
          const enabled = role ? rig.lights[role].enabled : rig.ambient > 0;
          return (
            <div key={label} className="min-w-0 rounded-[2px] border border-line-subtle bg-surface-0">
              <button type="button" aria-pressed={selectedRole === role} onClick={() => onSelect(role)}
                className={`block min-h-7 w-full rounded-[2px] px-0.5 ${selectedRole === role
                  ? 'bg-surface-3 text-accent' : 'text-ink-secondary hover:bg-surface-2'}`}>
                {label}
              </button>
              <button type="button" aria-label={`${label}电源`} aria-pressed={enabled}
                onClick={() => togglePower(role)} className="flex min-h-6 w-full items-center justify-center hover:bg-surface-2">
                <span aria-hidden="true" className={enabled ? 'ty-led ty-led-ok' : 'ty-led'} />
              </button>
            </div>
          );
        })}
      </div>
      {light ? (
        <>
          <label className="block space-y-1">
            控光附件
            <select value={light.modifierId} onChange={(event) => updateLight({ modifierId: event.currentTarget.value as OpticalModifierId })}
              className="block min-h-8 w-full min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5">
              {modifierIds.map((id) => <option key={id} value={id}>{OPTICAL_MODIFIERS[id].label}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="flex flex-wrap justify-between gap-x-1">色温<span className="ty-num text-accent">{light.kelvin} K</span></span>
            <input type="range" min={2000} max={10000} step={50} value={light.kelvin}
              className={`${rangeClass} h-2 appearance-none rounded-[2px] bg-gradient-to-r from-orange-400 via-neutral-100 to-blue-400
                [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none
                [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:border
                [&::-webkit-slider-thumb]:border-line-subtle [&::-webkit-slider-thumb]:bg-accent`}
              onChange={(event) => updateLight({ kelvin: event.currentTarget.valueAsNumber })} />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1">
              <input type="checkbox" className="accent-accent" checked={light.tintHex !== undefined}
                onChange={(event) => {
                  if (!selectedRole) return;
                  if (event.currentTarget.checked) {
                    void syncPsForegroundColor(selectedRole, light.tintHex ?? '#ffffff');
                  } else {
                    clearTint(selectedRole);
                  }
                }} />
              自定义色偏
            </label>
            {light.tintHex !== undefined && selectedRole && (
              <>
                <input type="color" aria-label="色偏颜色" className="h-6 w-8 rounded-[2px] bg-surface-0"
                  value={light.tintHex}
                  onChange={(event) => scheduleTintUpdate(selectedRole, event.currentTarget.value)} />
                <span className="ty-num text-[10px] text-ink-secondary">{light.tintHex.toUpperCase()}</span>
                <button type="button" className="rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-0.5 hover:bg-surface-2 hover:text-accent"
                  onClick={() => void syncPsForegroundColor(selectedRole, light.tintHex ?? '#ffffff')}>
                  吸取 PS 前景色
                </button>
                <button type="button" className="rounded-[2px] bg-surface-2 px-1.5 py-0.5"
                  onClick={() => clearTint(selectedRole)}>清除</button>
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Slider label="强度" value={light.intensity} max={2} onChange={(intensity) => updateLight({ intensity })} />
            <Slider label="硬度" value={light.hardness} max={1} onChange={(hardness) => updateLight({ hardness })} />
            <Slider label="方位" value={light.azimuthDeg} min={-180} max={180} step={1} unit="°"
              onChange={(azimuthDeg) => updateLight({ azimuthDeg })} />
            <Slider label="仰角" value={light.elevationDeg} min={-90} max={90} step={1} unit="°"
              onChange={(elevationDeg) => updateLight({ elevationDeg })} />
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <Slider label="全局环境光" value={rig.ambient} max={1} step={0.005} onChange={(ambient) => {
            if (ambient > 0) previousAmbient.current = ambient;
            setRig({ ambient });
          }} />
          <label className="block space-y-1">
            <span className="flex flex-wrap justify-between gap-x-1">环境色温<span className="ty-num text-accent">{rig.ambientKelvin} K</span></span>
            <input type="range" min={2000} max={10000} step={50} value={rig.ambientKelvin}
              className={`${rangeClass} h-2 appearance-none rounded-[2px] bg-gradient-to-r from-orange-400 via-neutral-100 to-blue-400
                [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none
                [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:border
                [&::-webkit-slider-thumb]:border-line-subtle [&::-webkit-slider-thumb]:bg-accent`}
              onChange={(event) => setRig({ ambientKelvin: event.currentTarget.valueAsNumber })} />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1">
              <input type="checkbox" className="accent-accent" checked={rig.ambientTintHex !== undefined}
                onChange={(event) => {
                  if (event.currentTarget.checked) {
                    void syncPsForegroundColor('ambient', rig.ambientTintHex ?? '#ffffff');
                  } else {
                    clearTint('ambient');
                  }
                }} />
              自定义环境色
            </label>
            {rig.ambientTintHex !== undefined && (
              <>
                <input type="color" aria-label="环境色颜色" className="h-6 w-8 rounded-[2px] bg-surface-0"
                  value={rig.ambientTintHex}
                  onChange={(event) => scheduleTintUpdate('ambient', event.currentTarget.value)} />
                <span className="ty-num text-[10px] text-ink-secondary">{rig.ambientTintHex.toUpperCase()}</span>
                <button type="button" className="rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-0.5 hover:bg-surface-2 hover:text-accent"
                  onClick={() => void syncPsForegroundColor('ambient', rig.ambientTintHex ?? '#ffffff')}>
                  吸取 PS 前景色
                </button>
                <button type="button" className="rounded-[2px] bg-surface-2 px-1.5 py-0.5"
                  onClick={() => clearTint('ambient')}>清除</button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
