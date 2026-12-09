// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { CapturePayload, ColorFixPreviewResult, RectBounds } from '@core/types';
import { clamp, createCanvas, decodeImage, getContext, pngBase64 } from './canvas-utils';

type Triple = [number, number, number];

interface Stats {
  mean: Triple;
  std: Triple;
  count: number;
}

function rgbToLab(r: number, g: number, b: number): Triple {
  const linear = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  const red = linear(r);
  const green = linear(g);
  const blue = linear(b);
  const x = (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047;
  const y = red * 0.2126729 + green * 0.7151522 + blue * 0.072175;
  const z = (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / 1.08883;
  const f = (value: number): number =>
    value > 0.008856451679 ? Math.cbrt(value) : value / (3 * (6 / 29) ** 2) + 4 / 29;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function mappedInner(capture: CapturePayload): RectBounds | null {
  const inner = capture.selectionBounds;
  const outer = capture.paddedBounds;
  if (!inner) return null;
  const width = outer.right - outer.left;
  const height = outer.bottom - outer.top;
  if (width <= 0 || height <= 0) return null;
  return {
    left: (inner.left - outer.left) * capture.capturedWidth / width,
    top: (inner.top - outer.top) * capture.capturedHeight / height,
    right: (inner.right - outer.left) * capture.capturedWidth / width,
    bottom: (inner.bottom - outer.top) * capture.capturedHeight / height,
  };
}

function isRing(x: number, y: number, inner: RectBounds): boolean {
  return x + 0.5 < inner.left || x + 0.5 >= inner.right ||
    y + 0.5 < inner.top || y + 0.5 >= inner.bottom;
}

function stats(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  inner: RectBounds,
  lab: boolean,
): Stats {
  const sum: Triple = [0, 0, 0];
  const squared: Triple = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isRing(x, y, inner)) continue;
      const i = (y * width + x) * 4;
      if ((pixels[i + 3] ?? 0) < 128) continue;
      const rgb: Triple = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
      const values = lab ? rgbToLab(...rgb) : rgb;
      for (let c = 0; c < 3; c += 1) {
        const value = values[c] ?? 0;
        sum[c] = (sum[c] ?? 0) + value;
        squared[c] = (squared[c] ?? 0) + value * value;
      }
      count += 1;
    }
  }
  const mean: Triple = [0, 0, 0];
  const std: Triple = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) {
    mean[c] = (sum[c] ?? 0) / Math.max(1, count);
    std[c] = Math.sqrt(Math.max(0, (squared[c] ?? 0) / Math.max(1, count) - (mean[c] ?? 0) ** 2));
  }
  return { mean, std, count };
}

function delta(first: Stats, second: Stats): number {
  return Math.hypot(
    first.mean[0] - second.mean[0],
    first.mean[1] - second.mean[1],
    first.mean[2] - second.mean[2],
  );
}

export async function previewMockColorFix(
  capture: CapturePayload,
  resultBase64: string,
): Promise<ColorFixPreviewResult> {
  const [sourceImage, resultImage] = await Promise.all([
    decodeImage(capture.imageBase64, capture.mimeType),
    decodeImage(resultBase64, 'image/png'),
  ]);
  const width = capture.capturedWidth;
  const height = capture.capturedHeight;
  if (width <= 0 || height <= 0) throw new Error('采图尺寸无效。');
  const sourceCanvas = createCanvas(width, height);
  const resultCanvas = createCanvas(width, height);
  const sourceContext = getContext(sourceCanvas);
  const resultContext = getContext(resultCanvas);
  sourceContext.drawImage(sourceImage, 0, 0, width, height);
  resultContext.drawImage(resultImage, 0, 0, width, height);
  const source = sourceContext.getImageData(0, 0, width, height);
  const generated = resultContext.getImageData(0, 0, width, height);
  const inner = mappedInner(capture);
  if (!inner) {
    return {
      correctedBase64: pngBase64(resultCanvas),
      applied: false,
      reason: '没有选区，无法计算重叠环。',
      ringSampleCount: 0,
      deltaBefore: 0,
      deltaAfter: 0,
    };
  }

  const sourceRgb = stats(source.data, width, height, inner, false);
  const generatedRgb = stats(generated.data, width, height, inner, false);
  const sourceLab = stats(source.data, width, height, inner, true);
  const before = stats(generated.data, width, height, inner, true);
  const deltaBefore = delta(sourceLab, before);
  if (sourceRgb.count < 32 || generatedRgb.count < 32) {
    return {
      correctedBase64: pngBase64(resultCanvas),
      applied: false,
      reason: '重叠环有效像素不足，未执行校色。',
      ringSampleCount: Math.min(sourceRgb.count, generatedRgb.count),
      deltaBefore,
      deltaAfter: deltaBefore,
    };
  }

  const gains: Triple = [0, 1, 2].map((channel) =>
    clamp((sourceRgb.std[channel] ?? 0) / Math.max(1, generatedRgb.std[channel] ?? 0), 0.5, 2),
  ) as Triple;
  for (let i = 0; i < generated.data.length; i += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      generated.data[i + channel] = clamp(
        ((generated.data[i + channel] ?? 0) - (generatedRgb.mean[channel] ?? 0)) *
          (gains[channel] ?? 1) + (sourceRgb.mean[channel] ?? 0),
        0,
        255,
      );
    }
  }
  const after = stats(generated.data, width, height, inner, true);
  resultContext.putImageData(generated, 0, 0);
  return {
    correctedBase64: pngBase64(resultCanvas),
    applied: true,
    reason: '已根据重叠环的 RGB 均值和标准差校正，并以 Lab 色差评估。',
    ringSampleCount: Math.min(sourceRgb.count, generatedRgb.count),
    deltaBefore,
    deltaAfter: delta(sourceLab, after),
  };
}
