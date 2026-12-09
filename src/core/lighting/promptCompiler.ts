// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { getAmbientLinearColor, getLightLinearColor, linearRgbToHex } from './math';
import { OPTICAL_MODIFIERS } from './modifiers';
import { LIGHT_ROLES, type CompiledLightingPrompt, type LightingRigState, type LightSource, type RelightMode, type RelightStrength } from './types';

const roles = { key: '主光 / Key', fill: '补光 / Fill', rim: '轮廓光 / Rim' };

function describeHorizontal(azimuthDeg: number): string {
  const az = ((azimuthDeg + 180) % 360 + 360) % 360 - 180;
  const abs = Math.abs(az);
  const left = az < 0;
  if (abs <= 15) {
    return '正前方平照，照亮主体正面，阴影落向正后方 / front-center lighting illuminating the front face with shadows behind';
  }
  if (abs >= 165) {
    return '正后方逆光，勾勒主体双侧边缘高光，面向镜头一侧落入暗部 / direct rear backlight outlining both edges with the front in shadow';
  }
  if (abs <= 65) {
    return left
      ? '画面左前侧光，照亮主体左侧受光面，明暗交界线顺右侧过渡，阴影向右后方延伸 / front camera-left lighting the left side, terminator across the right, shadows toward rear-right'
      : '画面右前侧光，照亮主体右侧受光面，明暗交界线顺左侧过渡，阴影向左后方延伸 / front camera-right lighting the right side, terminator across the left, shadows toward rear-left';
  }
  if (abs <= 115) {
    return left
      ? '画面左侧正侧光，强照左侧面，明暗交界线切分中轴，阴影向右横向延伸 / side camera-left sculpting the left profile, midline terminator, shadows stretching camera-right'
      : '画面右侧正侧光，强照右侧面，明暗交界线切分中轴，阴影向左横向延伸 / side camera-right sculpting the right profile, midline terminator, shadows stretching camera-left';
  }
  return left
    ? '画面左后方侧逆光，高光掠过左侧轮廓边缘，阴影向右前方延伸 / rear camera-left rim skimming the left edge, shadows cast toward front-right'
    : '画面右后方侧逆光，高光掠过右侧轮廓边缘，阴影向左前方延伸 / rear camera-right rim skimming the right edge, shadows cast toward front-left';
}

function describeVertical(elevationDeg: number): string {
  if (elevationDeg >= 55) return '高位顶打，高光落在顶部与肩线，阴影向下压实 / high overhead, highlights on top planes, compact downward shadows';
  if (elevationDeg >= 20) return '高位俯打，高光落在上方受光面，阴影向斜下方延伸 / high-angle from above, highlights on upper planes, downward shadows';
  if (elevationDeg > -15) return '水平平打，高光平扫中段，阴影沿反方向水平延伸 / eye-level angle, shadows extending horizontally opposite';
  return '低位仰打，自下而上照亮底面与下颌，阴影向上方投射 / low-angle from below, uplighting undersides, shadows cast upward';
}

function describeIntensity(intensity: number): string {
  if (intensity >= 1.25) return '强光 / strong';
  if (intensity >= 0.75) return '中强光 / medium-strong';
  if (intensity >= 0.35) return '适中光量 / moderate';
  return '微弱辅光 / subtle';
}

function describeHardness(hardness: number): string {
  if (hardness >= 0.75) return '锐利硬阴影 / crisp hard shadows';
  if (hardness >= 0.4) return '清晰半硬阴影 / defined semi-hard shadows';
  return '柔边羽化阴影 / soft feathered shadows';
}

function describeStrength(mode: RelightMode, strength: RelightStrength): string {
  if (strength === 'subtle') {
    return '控制强度（柔和 / subtle）：轻度润色原有光影，适度引入目标光位与光色，保留大部分原始明暗层次。';
  }
  if (strength === 'dramatic') {
    return mode === 'replace'
      ? '控制强度（强烈 / dramatic）：彻底清除原图旧高光与旧阴影方向，大幅拉开明暗光比，让目标光色充分染透受光面与暗部过渡。Completely erase original highlights and old shadow directions, push high contrast ratio, and saturate lit surfaces and shadow transitions with the target light colors.'
      : '控制强度（强烈 / dramatic）：强力叠加目标画外光效，大幅拉开明暗光比，让新增光色充分染透受光面与暗部边缘。Punch in strong off-camera light with high contrast ratio and saturated color spill.';
  }
  return '控制强度（标准 / balanced）：清晰建立目标光位、光色与投影关系，在真实质感与光影塑形间保持平衡。';
}

export function compileLightingPrompt(rig: LightingRigState, refImageToken = '图2'): CompiledLightingPrompt {
  const strength: RelightStrength = rig.strength ?? 'balanced';
  const lines = [
    `对图1原始照片进行摄影重打光，仅复刻${refImageToken}灰球的光位、色温和投影软硬。所有光源均位于画外（off-camera），严禁在画面中画出任何灯箱、柔光箱、聚光灯、灯架、影棚灯具或灰球本体。Relight image 1 using ${refImageToken} strictly as an off-camera lighting reference; never render any lamp, stand, fixture, or sphere.`,
    rig.mode === 'replace'
      ? '替换原有主光与相关阴影，使原照严格服从新布光。Replace existing key lighting and rebuild its shadows.'
      : '保留原有布光，在其基础上叠加指定画外光效。Retain original lighting and layer the specified off-camera illumination.',
    describeStrength(rig.mode, strength),
  ];
  if (rig.lockSubject) {
    lines.push('锁定主体与构图，保持人物身份、姿势、服装、物体位置与取景不变。Lock subject identity, pose, wardrobe, placement, and framing.');
  }
  for (const role of LIGHT_ROLES) {
    const light: LightSource = rig.lights[role];
    if (!light.enabled || light.intensity <= 0) continue;
    const modifier = OPTICAL_MODIFIERS[light.modifierId];
    const hex = linearRgbToHex(getLightLinearColor(light));
    lines.push(
      `${roles[role]}（画外光源 / off-camera）：${describeHorizontal(light.azimuthDeg)}；${describeVertical(light.elevationDeg)}；色温 ${light.kelvin} K，最终光色 ${hex}；光质：${modifier.promptCueZh} / ${modifier.promptCueEn}；${describeIntensity(light.intensity)}，${describeHardness(light.hardness)}。`,
    );
  }
  const ambientHex = linearRgbToHex(getAmbientLinearColor(rig));
  lines.push(`环境光 / Ambient：${Math.round(rig.ambient * 100)}%，色温 ${rig.ambientKelvin} K，暗部与环境色 ${ambientHex}。`);
  if (rig.customNote.trim()) lines.push(`补充说明 / Additional direction: ${rig.customNote.trim()}`);
  return { prompt: lines.join('\n') };
}
