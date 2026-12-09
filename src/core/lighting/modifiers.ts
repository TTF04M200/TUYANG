// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { OpticalModifier, OpticalModifierId } from './types';

export const OPTICAL_MODIFIERS: Record<OpticalModifierId, OpticalModifier> = {
  soft_octabox: {
    label: '八角柔光箱', defaultHardness: 0.18, wrapFactor: 0.48, specPower: 12,
    specGain: 0.07, shadowSpread: 0.42, promptCueZh: '宽阔包裹的柔和渐变光与羽化阴影',
    promptCueEn: 'broad wrap-around soft illumination with smooth, feathered shadow transitions',
  },
  silver_beauty_dish: {
    label: '银色美人碟', defaultHardness: 0.55, wrapFactor: 0.23, specPower: 29,
    specGain: 0.24, shadowSpread: 0.24, promptCueZh: '有层次的定向塑形光与适中衰减',
    promptCueEn: 'crisp directional sculpting light with medium highlights and moderate falloff',
  },
  stripbox: {
    label: '条形柔光箱', defaultHardness: 0.35, wrapFactor: 0.34, specPower: 20,
    specGain: 0.16, shadowSpread: 0.31, promptCueZh: '狭长柔和的边缘轮廓光效',
    promptCueEn: 'narrow elongated soft-edged rim illumination with clean feathering',
  },
  fresnel_spot: {
    label: '菲涅尔聚光灯', defaultHardness: 0.73, wrapFactor: 0.11, specPower: 46,
    specGain: 0.39, shadowSpread: 0.13, promptCueZh: '集中定向光束与清晰阴影边缘',
    promptCueEn: 'focused directional beam with punchy highlights and defined shadow edges',
  },
  hard_snoot: {
    label: '硬光束筒', defaultHardness: 0.96, wrapFactor: 0.02, specPower: 72,
    specGain: 0.65, shadowSpread: 0.055, promptCueZh: '窄束高反差硬光与锐利投影',
    promptCueEn: 'tight high-contrast hard beam with crisp, pronounced shadow edges',
  },
  direct_flash: {
    label: '直射闪光', defaultHardness: 0.88, wrapFactor: 0.06, specPower: 58,
    specGain: 0.54, shadowSpread: 0.075, promptCueZh: '锐利点光源直射高光与硬阴影',
    promptCueEn: 'hard point-source illumination with punchy highlights and crisp shadows',
  },
};
