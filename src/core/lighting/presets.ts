// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { OPTICAL_MODIFIERS } from './modifiers';
import type { LightRole, LightSource, LightingPreset, LightingRigState, OpticalModifierId } from './types';

const modifierIds: readonly OpticalModifierId[] = [
  'soft_octabox', 'silver_beauty_dish', 'stripbox', 'fresnel_spot', 'hard_snoot', 'direct_flash',
];
type Lamp = readonly [azimuth: number, elevation: number, kelvin: number, intensity: number, modifier: number];
type Setup = readonly [ambient: number, key: Lamp, fill: Lamp, rim: Lamp];

const setups = {
  cinematic_warm_cool: [0.12, [-42, 32, 3400, 1.2, 0], [66, 15, 8500, 0.45, 2], [145, 23, 9000, 0.5, 2]],
  low_key_rim: [0.035, [-61, 26, 4900, 0.46, 3], [46, 16, 5600, 0, 0], [128, 29, 7400, 1.4, 2]],
} satisfies Record<string, Setup>;

const names: Record<keyof typeof setups, string> = {
  cinematic_warm_cool: '电影冷暖',
  low_key_rim: '低调轮廓',
};

function lamp(role: LightRole, [azimuthDeg, elevationDeg, kelvin, intensity, modifier]: Lamp): LightSource {
  const modifierId = modifierIds[modifier] ?? 'soft_octabox';
  return {
    role, azimuthDeg, elevationDeg, kelvin, intensity, modifierId,
    enabled: intensity > 0, hardness: OPTICAL_MODIFIERS[modifierId].defaultHardness,
  };
}

export function lightingRigFromPreset(id: keyof typeof setups): LightingRigState {
  const [ambient, key, fill, rim] = setups[id];
  return {
    ambient, ambientKelvin: 5600, lights: { key: lamp('key', key), fill: lamp('fill', fill), rim: lamp('rim', rim) },
    mode: 'replace', lockSubject: true, customNote: '',
  };
}

export const LIGHTING_PRESETS = (Object.keys(names) as Array<keyof typeof names>).map((id) => {
  const { ambient, ambientKelvin, lights } = lightingRigFromPreset(id);
  return { id, label: names[id], ambient, ambientKelvin, lights } satisfies LightingPreset;
});

export function createDefaultLightingRig(): LightingRigState {
  return lightingRigFromPreset('cinematic_warm_cool');
}
