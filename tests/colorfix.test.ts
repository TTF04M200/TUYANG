import { expect, it } from 'vitest';
import { applyOverlapRingLabColorFix } from '../src/host/ps/colorfix';
import type { ColorFixResult, RawImageBuffer, RectBounds } from '../src/core/types';

const size = 64;
const fullRect: RectBounds = { left: 0, top: 0, right: size, bottom: size };
const innerRect: RectBounds = { left: 16, top: 16, right: 48, bottom: 48 };

function texture(warm = false, transparent = false): RawImageBuffer {
  const channels = transparent ? 4 : 3;
  const data = new Uint8Array(size * size * channels);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * channels;
      const shade = 86 + ((x * 13 + y * 7) % 57);

      data[offset] = Math.min(255, Math.max(0, shade + (warm ? 28 : 0)));
      data[offset + 1] = Math.min(255, Math.max(0, shade + (warm ? 8 : 0)));
      data[offset + 2] = Math.min(255, Math.max(0, shade - (warm ? 24 : 0)));
      if (channels === 4) data[offset + 3] = 0;
    }
  }

  return { width: size, height: size, channels, data };
}

function solid(level: 0 | 255): RawImageBuffer {
  return {
    width: size,
    height: size,
    channels: 3,
    data: new Uint8Array(size * size * 3).fill(level),
  };
}

function expectValidPixels(image: RawImageBuffer, input: RawImageBuffer): void {
  expect(image).toMatchObject({
    width: input.width,
    height: input.height,
    channels: input.channels,
  });
  expect(image.data).toHaveLength(input.data.length);
  expect(image.data.every((value) => Number.isFinite(value) && value >= 0 && value <= 255)).toBe(true);
}

it('校正暖偏色纹理图，并显著降低重叠环色差', () => {
  const source = texture();
  const generated = texture(true);
  const result: ColorFixResult = applyOverlapRingLabColorFix({ source, generated, innerRect });

  expect(result.applied).toBe(true);
  expect(result.deltaAfter.deltaE).toBeLessThan(3.5);
  expect(result.deltaAfter.deltaE).toBeLessThan(result.deltaBefore.deltaE * 0.4);
  expectValidPixels(result.image, generated);
});

it('在无重叠环、全透明或颜色已匹配时跳过并保留像素', () => {
  const cases = [
    { name: '无重叠环', source: texture(), generated: texture(true), rect: fullRect },
    { name: '全透明 RGBA', source: texture(false, true), generated: texture(true, true), rect: innerRect },
    { name: '颜色已匹配', source: texture(), generated: texture(), rect: innerRect },
  ];

  for (const { name, source, generated, rect } of cases) {
    const before = generated.data.slice();
    const result = applyOverlapRingLabColorFix({ source, generated, innerRect: rect });

    expect(result.applied, name).toBe(false);
    expect(result.image.data, name).toEqual(before);
    expect(generated.data, name).toEqual(before);
  }
});

it('在纯黑与纯白之间双向校色时保持像素有限且不越界', () => {
  const pairs = [[0, 255], [255, 0]] as const;
  for (const [generatedLevel, sourceLevel] of pairs) {
    const generated = solid(generatedLevel);
    const result = applyOverlapRingLabColorFix({
      source: solid(sourceLevel),
      generated,
      innerRect,
    });
    expectValidPixels(result.image, generated);
  }
});

it('暗部校色后恢复中性灰并保留半透明像素', () => {
  const source: RawImageBuffer = { width: 8, height: 8, channels: 3, data: new Uint8Array(192).fill(21) };
  const data = new Uint8Array(256);
  for (let offset = 0; offset < data.length; offset += 4) data.set([35, 19, 12, 127], offset);
  const generated: RawImageBuffer = { width: 8, height: 8, channels: 4, data };
  const result = applyOverlapRingLabColorFix({
    source, generated, innerRect: { left: 2, top: 2, right: 6, bottom: 6 },
  });

  expect(result.applied).toBe(true);
  expectValidPixels(result.image, generated);
  expect(result.image.data.every((value, i) => i % 4 === 3 ? value === 127 : Math.abs(value - 21) <= 1)).toBe(true);
});
