import { describe, expect, it } from 'vitest';
import { getAmbientLinearColor, getLightLinearColor, linearRgbToHex, renderLightingSpherePixels } from '../src/core/lighting/math';
import { OPTICAL_MODIFIERS } from '../src/core/lighting/modifiers';
import { createDefaultLightingRig } from '../src/core/lighting/presets';
import { compileLightingPrompt } from '../src/core/lighting/promptCompiler';
import type { LightSource, OpticalModifierId } from '../src/core/lighting/types';

const size = 120;
function render(key: Partial<LightSource> = {}, ambient = 0.08) {
  const rig = createDefaultLightingRig();
  rig.ambient = ambient;
  rig.lights.key = { ...rig.lights.key, ...key };
  rig.lights.fill.enabled = false;
  rig.lights.rim.enabled = false;
  return rig;
}

function channel(pixels: Uint8ClampedArray, x: number, y: number, offset = 0): number {
  return pixels[(y * size + x) * 4 + offset] ?? 0;
}

function image(rig: ReturnType<typeof render>) {
  return renderLightingSpherePixels(rig, size, size);
}

describe('光球布光预览', () => {
  it('重用预览缓冲区并完整覆盖上一帧', () => {
    const buffer = image(render({ azimuthDeg: -64 }));
    const previous = buffer.slice();
    const rig = render({ azimuthDeg: 64 });
    const next = renderLightingSpherePixels(rig, size, size, buffer);
    expect(next).toBe(buffer);
    expect(next).toEqual(image(rig));
    expect(channel(next, 79, 50)).toBeGreaterThan(channel(previous, 79, 50) + 15);
  });

  it('极强的偏色硬光能饱和亮部，同时保留另一通道和背景的层次', () => {
    const rig = render({
      azimuthDeg: 0, elevationDeg: 0, modifierId: 'hard_snoot',
      intensity: 1e6, hardness: 100, kelvin: 100000, tintHex: '#ff0000',
    }, 0);
    const pixels = image(rig);
    expect(channel(pixels, 60, 52)).toBe(255);
    expect(channel(pixels, 60, 52, 1)).toBeGreaterThan(0);
    expect(channel(pixels, 60, 52, 1)).toBeLessThan(64);
    expect(channel(pixels, 0, 0)).toBeGreaterThan(0);
    expect(channel(pixels, 0, 0)).toBeLessThan(255);
    for (let i = 0; i < pixels.length; i += 4) {
      expect(pixels[i + 1]).toBeGreaterThan(0);
      expect(pixels[i + 3]).toBe(255);
    }
  });

  it('主光左右翻转时，球面与反方向的地影同步翻转', () => {
    const left = image(render({ azimuthDeg: -64, elevationDeg: 22 }));
    const right = image(render({ azimuthDeg: 64, elevationDeg: 22 }));
    expect(channel(left, 40, 50)).toBeGreaterThan(channel(left, 79, 50) + 15);
    expect(channel(right, 79, 50)).toBeGreaterThan(channel(right, 40, 50) + 15);
    expect(channel(left, 85, 92)).toBeLessThan(channel(left, 34, 92) - 10);
    expect(channel(right, 34, 92)).toBeLessThan(channel(right, 85, 92) - 10);
  });

  it('低色温偏红，高色温偏蓝，环境光抬升暗面', () => {
    const warm = image(render({ kelvin: 2500 }));
    const cool = image(render({ kelvin: 9000 }));
    expect(channel(warm, 60, 52) - channel(warm, 60, 52, 2)).toBeGreaterThan(25);
    expect(channel(cool, 60, 52, 2) - channel(cool, 60, 52)).toBeGreaterThan(5);
    expect(channel(image(render({}, 0.5)), 85, 61)).toBeGreaterThan(channel(image(render({}, 0.05)), 85, 61) + 20);
    const warmAmb = image({ ...render({ enabled: false }, 0.6), ambientKelvin: 2500 });
    const coolAmb = image({ ...render({ enabled: false }, 0.6), ambientKelvin: 9500 });
    expect(channel(warmAmb, 60, 52) - channel(warmAmb, 60, 52, 2)).toBeGreaterThan(15);
    expect(channel(coolAmb, 60, 52, 2) - channel(coolAmb, 60, 52)).toBeGreaterThan(5);
  });

  it('自定义环境色会按色温与色偏混合并改变球面与背景色调', () => {
    const baseRig = { ...render({ enabled: false }, 0.6), ambientKelvin: 5600 };
    const cyanRig = { ...baseRig, ambientTintHex: '#00e5ff' };
    const magentaRig = { ...baseRig, ambientTintHex: '#ff00b8' };
    const cyanPixels = image(cyanRig);
    const magentaPixels = image(magentaRig);
    expect(channel(cyanPixels, 60, 52, 2) - channel(cyanPixels, 60, 52, 0)).toBeGreaterThan(20);
    expect(channel(magentaPixels, 60, 52, 0) - channel(magentaPixels, 60, 52, 1)).toBeGreaterThan(20);
    expect(channel(cyanPixels, 10, 10, 2)).toBeGreaterThan(channel(cyanPixels, 10, 10, 0));
    expect(linearRgbToHex(getAmbientLinearColor(cyanRig))).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('硬光附件形成更强的高光反差，补光能照亮主光照不到的一侧', () => {
    function contrast(modifierId: OpticalModifierId) {
      const pixels = image(render({
        azimuthDeg: 0, elevationDeg: 0, modifierId, hardness: OPTICAL_MODIFIERS[modifierId].defaultHardness,
      }));
      return channel(pixels, 60, 52) - channel(pixels, 93, 52);
    }
    expect(contrast('hard_snoot')).toBeGreaterThan(contrast('soft_octabox') + 25);
    const rig = render({ azimuthDeg: -65 });
    const single = image(rig);
    rig.lights.fill = { ...rig.lights.fill, enabled: true, azimuthDeg: 65, intensity: 0.9 };
    expect(channel(image(rig), 85, 51)).toBeGreaterThan(channel(single, 85, 51) + 20);
  });
});

describe('摄影重打光提示词', () => {
  it('以参考图的布光为锚点，禁止复制道具并按主、补、轮廓光描述', () => {
    const rig = render({ azimuthDeg: -60, kelvin: 3200 });
    rig.lights.fill.enabled = true;
    rig.lights.rim = { ...rig.lights.rim, enabled: true, intensity: 0.6 };
    const { prompt } = compileLightingPrompt(rig, '图3');
    expect(prompt).toMatch(/仅复刻图3灰球的光位、色温和投影软硬/);
    expect(prompt).toMatch(/画外（off-camera）/);
    expect(prompt).toMatch(/严禁在画面中画出任何灯箱、柔光箱/);
    expect(prompt).toMatch(/锁定主体与构图/);
    expect(prompt).toMatch(/替换原有主光/);
    expect(prompt).toMatch(/主光 \/ Key[^\n]*camera-left[^\n]*3200 K[\s\S]+补光 \/ Fill[\s\S]+轮廓光 \/ Rim[^\n]*rear/);
    const lightLines = prompt.split('\n').filter((line) => line.startsWith('主光') || line.startsWith('补光') || line.startsWith('轮廓光'));
    expect(lightLines.join('\n')).not.toMatch(/柔光箱|八角|美人碟|聚光灯|束筒|softbox|octabox|beauty dish|spotlight|snoot/i);
    const added = compileLightingPrompt({ ...rig, mode: 'add', lockSubject: false, customNote: '保持眼神光' }).prompt;
    expect(added).toContain('保留原有布光');
    expect(added).not.toContain('锁定主体与构图');
    expect(added).toContain('保持眼神光');
  });

  it('输出精确 HEX 光色、具象受光与阴影方向以及 3 档控制强度指令', () => {
    const rig = render({ azimuthDeg: -50, elevationDeg: 35, kelvin: 3400, tintHex: '#ff6622' }, 0.35);
    rig.ambientKelvin = 6500;
    rig.ambientTintHex = '#2288ff';
    const keyHex = linearRgbToHex(getLightLinearColor(rig.lights.key));
    const ambientHex = linearRgbToHex(getAmbientLinearColor(rig));

    const balanced = compileLightingPrompt({ ...rig, strength: 'balanced' }).prompt;
    expect(balanced).toContain(keyHex);
    expect(balanced).toContain(ambientHex);
    expect(balanced).toMatch(/明暗交界线/);
    expect(balanced).not.toMatch(/azimuth\s*-?\d+°/i);

    const subtle = compileLightingPrompt({ ...rig, strength: 'subtle' }).prompt;
    expect(subtle).toMatch(/柔和|subtle/);

    const dramatic = compileLightingPrompt({ ...rig, mode: 'replace', strength: 'dramatic' }).prompt;
    expect(dramatic).toMatch(/彻底清除原图旧高光与旧阴影方向/);
    expect(dramatic).toMatch(/大幅拉开明暗光比/);
  });
});
