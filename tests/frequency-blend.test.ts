import { expect, it } from 'vitest';
import { applyFrequencyTextureBlend } from '../src/host/ps/frequency-blend';
import type { RawImageBuffer } from '../src/core/types';

const aiTone = [151, 174, 196] as const;
const originalTone = [94, 94, 94] as const;

function pattern(x: number, width: number): number {
  return Math.cos((2 * Math.PI * 8 * (x + 0.5)) / width);
}

function makeImage(
  size: number,
  tone: readonly [number, number, number],
  amplitude = 0,
): RawImageBuffer {
  const data = new Uint8Array(size * size * 3);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 3;
      const texture = amplitude * pattern(x, size);
      tone.forEach((level, channel) => {
        data[offset + channel] = Math.round(level + texture);
      });
    }
  }

  return { width: size, height: size, channels: 3, data };
}

function textureAmplitude({ width, height, data }: RawImageBuffer): number {
  let sum = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      sum += (data[(y * width + x) * 3] ?? Number.NaN) * pattern(x, width);
    }
  }
  return (2 * sum) / (width * height);
}

function channelMean({ data }: RawImageBuffer, channel: number): number {
  let sum = 0;
  for (let index = channel; index < data.length; index += 3) {
    sum += data[index] ?? Number.NaN;
  }
  return sum / (data.length / 3);
}

it('保留 AI 图的平均亮度和色调，同时恢复原图高频纹理', () => {
  const generated = makeImage(64, aiTone);
  const source = makeImage(64, originalTone, 42);
  const amplitudeBefore = textureAmplitude(generated);
  const result = applyFrequencyTextureBlend({ source, generated, strength: 1, radius: 3 });

  expect(result.applied).toBe(true);
  expect(result.image.data).toHaveLength(64 * 64 * 3);
  aiTone.forEach((level, channel) => {
    expect(Math.abs(channelMean(result.image, channel) - level)).toBeLessThan(6);
  });
  expect(textureAmplitude(result.image)).toBeGreaterThan(amplitudeBefore + 6);
});

it('在原图与生成图尺寸不一致时自动重采样并恢复纹理', () => {
  const generated = makeImage(64, aiTone);
  const source = makeImage(40, originalTone, 42);
  const amplitudeBefore = textureAmplitude(generated);
  const result = applyFrequencyTextureBlend({ source, generated, strength: 1, radius: 3 });

  expect(result.applied).toBe(true);
  expect(result.image).toMatchObject({ width: 64, height: 64, channels: 3 });
  expect(textureAmplitude(result.image)).toBeGreaterThan(amplitudeBefore + 6);
});

it('在强度为零或像素缓冲区异常时安全回退并原样保留 AI 像素', () => {
  const generated = makeImage(40, aiTone);
  const source = makeImage(40, originalTone, 42);
  const cases = [
    { name: '强度为零', source, generated, strength: 0 },
    { name: '原图空缓冲', source: { ...source, data: new Uint8Array(0) }, generated, strength: 1 },
    { name: '生成图截断缓冲', source, generated: { ...generated, data: new Uint8Array(7) }, strength: 1 },
  ];

  for (const entry of cases) {
    const before = entry.generated.data.slice();
    const result = applyFrequencyTextureBlend({
      source: entry.source,
      generated: entry.generated,
      strength: entry.strength,
    });

    expect(result.applied, entry.name).toBe(false);
    expect(result.image.data, entry.name).toEqual(before);
    expect(entry.generated.data, entry.name).toEqual(before);
  }
});

it('同尺寸 RGBA 混合保留生成图透明度和 RGB 纹理强度', () => {
  const source = makeImage(64, originalTone, 42);
  const generated = makeImage(64, aiTone);
  const rgba = new Uint8Array(64 * 64 * 4);
  for (let pixel = 0; pixel < 64 * 64; pixel++) {
    rgba.set(generated.data.subarray(pixel * 3, pixel * 3 + 3), pixel * 4);
    rgba[pixel * 4 + 3] = pixel % 256;
  }
  const options = { source, strength: 0.8, radius: 3 };
  const rgbBlend = applyFrequencyTextureBlend({ ...options, generated });
  const rgbaBlend = applyFrequencyTextureBlend({
    ...options, generated: { ...generated, channels: 4, data: rgba },
  });

  expect(rgbaBlend.applied).toBe(true);
  expect(rgbaBlend.image).toMatchObject({ width: 64, height: 64, channels: 4 });
  expect(rgbaBlend.image.data.every((value, i) => {
    const channel = i % 4;
    return value === (channel === 3 ? rgba[i] : rgbBlend.image.data[Math.floor(i / 4) * 3 + channel]);
  })).toBe(true);
});
