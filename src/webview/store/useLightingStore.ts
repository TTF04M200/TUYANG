// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import { OPTICAL_MODIFIERS } from '@core/lighting/modifiers';
import { createDefaultLightingRig, lightingRigFromPreset } from '@core/lighting/presets';
import { compileLightingPrompt } from '@core/lighting/promptCompiler';
import { isNanoBanana3Model } from '@core/model-registry';
import type { LightingPreset, LightRole, LightSource, LightingRigState, ToolsSubTabId } from '@core/types';
import { exportLightingReferencePng } from '@webview/core/lightingRenderer';
import { useConfigStore } from './useConfigStore';
import { useWorkbenchStore } from './useWorkbenchStore';
import { base64ToReferenceSlot, sanitizeErrorMessage } from './workbenchHelpers';

const CUSTOM_PRESETS_KEY = 'tuyang.lighting.customPresets.v1';

function cloneLights(lights: LightingRigState['lights']): LightingRigState['lights'] {
  return {
    key: { ...lights.key },
    fill: { ...lights.fill },
    rim: { ...lights.rim },
  };
}

function loadCustomPresets(): LightingPreset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LightingPreset =>
      Boolean(item && typeof item === 'object' && typeof (item as LightingPreset).id === 'string'
        && typeof (item as LightingPreset).label === 'string' && (item as LightingPreset).lights));
  } catch {
    return [];
  }
}

function persistCustomPresets(presets: LightingPreset[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
    }
  } catch { /* ignore storage quota errors */ }
}

interface LightingState {
  activeTool: ToolsSubTabId;
  rig: LightingRigState;
  customPresets: LightingPreset[];
  error: string | null;
  setActiveTool(tool: ToolsSubTabId): void;
  setRig(patch: Partial<Omit<LightingRigState, 'lights'>>): void;
  setLight(role: LightRole, patch: Partial<Omit<LightSource, 'role'>>): void;
  applyPreset(id: Parameters<typeof lightingRigFromPreset>[0]): void;
  saveCustomPreset(label: string): void;
  applyCustomPreset(id: string): void;
  deleteCustomPreset(id: string): void;
  sendToWorkbench(): void;
}

export const useLightingStore = create<LightingState>((set, get) => ({
  activeTool: 'lighting-studio',
  rig: createDefaultLightingRig(),
  customPresets: loadCustomPresets(),
  error: null,
  setActiveTool: (activeTool) => set({ activeTool }),
  setRig: (patch) => set(({ rig }) => ({ rig: { ...rig, ...patch } })),
  setLight: (role, patch) => set(({ rig }) => {
    const light = rig.lights[role];
    const hardness = patch.modifierId && patch.modifierId !== light.modifierId
      ? OPTICAL_MODIFIERS[patch.modifierId].defaultHardness : light.hardness;
    return { rig: { ...rig, lights: { ...rig.lights, [role]: { ...light, hardness, ...patch } } } };
  }),
  applyPreset: (id) => set(({ rig }) => {
    const { lights, ambient, ambientKelvin, ambientTintHex, strength } = lightingRigFromPreset(id);
    return { rig: { ...rig, lights, ambient, ambientKelvin, ambientTintHex, strength } };
  }),
  saveCustomPreset: (rawLabel) => {
    const label = rawLabel.trim();
    if (!label) return;
    const { rig, customPresets } = get();
    const preset: LightingPreset = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      ambient: rig.ambient,
      ambientKelvin: rig.ambientKelvin,
      ambientTintHex: rig.ambientTintHex,
      lights: cloneLights(rig.lights),
      mode: rig.mode,
      strength: rig.strength,
      lockSubject: rig.lockSubject,
      customNote: rig.customNote,
      custom: true,
    };
    const next = [...customPresets, preset];
    persistCustomPresets(next);
    set({ customPresets: next, error: null });
  },
  applyCustomPreset: (id) => {
    const preset = get().customPresets.find((item) => item.id === id);
    if (!preset) return;
    set(({ rig }) => ({
      rig: {
        ...rig,
        ambient: preset.ambient,
        ambientKelvin: preset.ambientKelvin ?? 5600,
        ambientTintHex: preset.ambientTintHex,
        lights: cloneLights(preset.lights),
        mode: preset.mode ?? rig.mode,
        strength: preset.strength,
        lockSubject: preset.lockSubject ?? rig.lockSubject,
        customNote: preset.customNote ?? rig.customNote,
      },
    }));
  },
  deleteCustomPreset: (id) => {
    const next = get().customPresets.filter((item) => item.id !== id);
    persistCustomPresets(next);
    set({ customPresets: next });
  },
  sendToWorkbench() {
    const { rig } = get();
    try {
      const { imageBase64, width, height } = exportLightingReferencePng(rig);
      const referenceSlot = base64ToReferenceSlot(imageBase64, '重打光参考', width, height, 'lighting-sphere');
      const workbench = useWorkbenchStore.getState();
      const index = workbench.referenceSlots.findIndex(({ id }) => id === referenceSlot.id);
      const { prompt } = compileLightingPrompt(rig, `图${Math.max(0, index) + 2}`);
      workbench.applyFromLightingTool({ prompt, referenceSlot });
      const { config } = useConfigStore.getState();
      const activeEndpoint = config.endpoints.find((item) => item.id === config.activeEndpointId);
      if (isNanoBanana3Model(activeEndpoint?.modelId)) {
        workbench.setBananaTaskMode('edit');
        if (workbench.thinkingLevel === '') {
          workbench.setThinkingLevel('high');
          workbench.addLog('info', '已自动开启 Banana 3 深度思考以增强重打光控制。');
        }
      }
      set({ error: null });
    } catch (error) {
      set({ error: sanitizeErrorMessage(error) });
    }
  },
}));
