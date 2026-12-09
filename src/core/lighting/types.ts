// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
export type LightRole = 'key' | 'fill' | 'rim';
export type RelightMode = 'replace' | 'add';
export type RelightStrength = 'subtle' | 'balanced' | 'dramatic';
export type ToolsSubTabId = 'lighting-studio' | 'cloud-flows';
export type OpticalModifierId =
  | 'soft_octabox' | 'silver_beauty_dish' | 'stripbox'
  | 'fresnel_spot' | 'hard_snoot' | 'direct_flash';

export interface OpticalModifier {
  label: string;
  defaultHardness: number;
  wrapFactor: number;
  specPower: number;
  specGain: number;
  shadowSpread: number;
  promptCueZh: string;
  promptCueEn: string;
}

export interface LightSource {
  role: LightRole;
  enabled: boolean;
  azimuthDeg: number;
  elevationDeg: number;
  kelvin: number;
  tintHex?: string;
  intensity: number;
  hardness: number;
  modifierId: OpticalModifierId;
}

export interface LightingRigState {
  lights: Record<LightRole, LightSource>;
  ambient: number;
  ambientKelvin: number;
  ambientTintHex?: string;
  mode: RelightMode;
  strength?: RelightStrength;
  lockSubject: boolean;
  customNote: string;
}

export interface LightingPreset {
  id: string;
  label: string;
  ambient: number;
  ambientKelvin?: number;
  ambientTintHex?: string;
  lights: LightingRigState['lights'];
  mode?: RelightMode;
  strength?: RelightStrength;
  lockSubject?: boolean;
  customNote?: string;
  custom?: boolean;
}

export interface CompiledLightingPrompt {
  prompt: string;
}

export const LIGHT_ROLES: readonly LightRole[] = ['key', 'fill', 'rim'];
