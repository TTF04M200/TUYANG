import { expect, it } from 'vitest';
import {
  base64ToUint8Array,
  computePaddedBounds,
  createThumbnailPngBase64,
  convertRawPixelsToUint8,
  decodeImageBytesToRgb,
  encodePngFromRgb,
  injectSRGBChunkIntoPng,
} from '../src/host/ps/pixels';
import type { RectBounds } from '../src/core/types';

function expectLevels(actual: Uint8Array, expected: readonly number[], tolerance = 1): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((level, index) => {
    expect(Math.abs((actual[index] ?? Number.NaN) - level)).toBeLessThanOrEqual(tolerance);
  });
}

it('将两种 16 位量程和大小端 packed 样本转换为正确的 8 位亮度', () => {
  const photoshop = Uint16Array.of(0, 8193, 16576, 24704, 32768);
  const fullRange = Uint16Array.of(0, 16384, 32768, 49152, 65535);

  expectLevels(convertRawPixelsToUint8(photoshop, photoshop.length), [0, 64, 129, 192, 255]);
  expectLevels(convertRawPixelsToUint8(fullRange, fullRange.length), [0, 64, 128, 191, 255]);

  for (const littleEndian of [false, true]) {
    const samples = Array.from({ length: 64 }, (_, i) => Math.round((i * 32768) / 63));
    const packed = new Uint8Array(samples.length * 2);
    const view = new DataView(packed.buffer);
    samples.forEach((sample, index) => view.setUint16(index * 2, sample, littleEndian));

    expectLevels(
      convertRawPixelsToUint8(packed, samples.length),
      samples.map((sample) => Math.round((sample * 255) / 32768)),
    );
  }
});

it('将 32 位线性亮度转换为 8 位 sRGB', () => {
  const linear = Float32Array.of(0, 0.214, 1);
  expectLevels(convertRawPixelsToUint8(linear, linear.length, true), [0, 128, 255], 2);
});

it('无损编解码 RGB 和 RGBA PNG，并幂等注入 sRGB 色彩标记', () => {
  const fixtures = [
    { channels: 3, data: Uint8Array.of(13, 80, 240, 255, 2, 37, 0, 95, 129, 201, 64, 0) },
    { channels: 4, data: Uint8Array.of(13, 80, 240, 255, 255, 2, 37, 128, 0, 95, 129, 0, 201, 64, 0, 64) },
  ] as const;

  for (const { channels, data } of fixtures) {
    const png = encodePngFromRgb(2, 2, data, channels, false);
    const once = injectSRGBChunkIntoPng(png);
    const twice = injectSRGBChunkIntoPng(once);

    expect(once.byteLength).toBeGreaterThan(png.byteLength);
    expect(twice).toEqual(once);

    for (const bytes of [png, once, twice]) {
      const decoded = decodeImageBytesToRgb(bytes);
      expect(decoded).toMatchObject({ width: 2, height: 2, channels });
      expect(Array.from(decoded.data)).toEqual(Array.from(data));
    }
  }
});

it('在画布内外扩边缘选区，并保持全画布选区范围不变', () => {
  const canvas: RectBounds = { left: 0, top: 0, right: 100, bottom: 80 };
  const selection: RectBounds = { left: 0, top: 60, right: 20, bottom: 80 };
  const { selectionBounds, paddedBounds } = computePaddedBounds(selection, 100, 80, 0.5);

  expect(selectionBounds).toEqual(selection);
  expect(paddedBounds.left).toBe(canvas.left);
  expect(paddedBounds.bottom).toBe(canvas.bottom);
  expect(paddedBounds.top).toBeLessThan(selection.top);
  expect(paddedBounds.top).toBeGreaterThanOrEqual(canvas.top);
  expect(paddedBounds.right).toBeGreaterThan(selection.right);
  expect(paddedBounds.right).toBeLessThanOrEqual(canvas.right);

  const full = computePaddedBounds(canvas, 100, 80, 0.5);
  expect(full.selectionBounds).toEqual(canvas);
  expect(full.paddedBounds).toEqual(canvas);
});

it('向外对齐小数选区并裁剪到画布边缘', () => {
  const result = computePaddedBounds({ left: 2.75, top: -0.1, right: 7.01, bottom: 8.25 }, 10, 8);
  expect(result.selectionBounds).toEqual({ left: 2, top: 0, right: 8, bottom: 8 });
  expect(result.paddedBounds).toEqual({ left: 1, top: 0, right: 9, bottom: 8 });
  expect(result.insetOffsets).toEqual({ left: 1, top: 0, right: 1, bottom: 0 });
});

it('缩略图保留黑白细节的平均亮度', () => {
  const source = {
    width: 2, height: 2, channels: 3 as const,
    data: Uint8Array.of(0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0),
  };
  const thumbnail = decodeImageBytesToRgb(base64ToUint8Array(createThumbnailPngBase64(source, 1)));
  expect(thumbnail).toMatchObject({ width: 1, height: 1, channels: 3 });
  expectLevels(thumbnail.data, [128, 128, 128], 0);
});

it('拒绝单边、总像素或解压字节超限的 PNG', () => {
  for (const [width, height, bitDepth] of [[32769, 1, 8], [10001, 10000, 8], [8000, 8000, 16]] as const) {
    const png = encodePngFromRgb(1, 1, Uint8Array.of(0, 0, 0, 255), 4);
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    header.setUint32(16, width);
    header.setUint32(20, height);
    header.setUint8(24, bitDepth);
    expect(() => decodeImageBytesToRgb(png)).toThrow(/尺寸超出/);
  }
});

it('拒绝实际解压数据超过声明尺寸的 PNG', () => {
  const png = encodePngFromRgb(100, 100, new Uint8Array(100 * 100 * 3), 3);
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  header.setUint32(16, 1);
  header.setUint32(20, 1);
  expect(() => decodeImageBytesToRgb(png)).toThrow();
});
