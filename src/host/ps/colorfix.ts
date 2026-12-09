// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type {
  ColorFixDelta,
  ColorFixInput,
  ColorFixResult,
  LabStats,
  RawImageBuffer,
  RectBounds,
} from '../../core/types';

type Lab = [number, number, number];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const SRGB_TO_LINEAR_LUT = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_TO_LINEAR_LUT[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function srgbToLinear(value: number): number {
  return SRGB_TO_LINEAR_LUT[value & 255] ?? 0;
}

const LINEAR_TO_SRGB_LUT = new Uint8Array(4096);
const DARK_LIMIT = 1 / 32;
const DARK_STEPS = 1024;
const LIGHT_STEPS = LINEAR_TO_SRGB_LUT.length - 1 - DARK_STEPS;
for (let i = 0; i < LINEAR_TO_SRGB_LUT.length; i++) {
  const v = i <= DARK_STEPS
    ? i * DARK_LIMIT / DARK_STEPS
    : DARK_LIMIT + (i - DARK_STEPS) * (1 - DARK_LIMIT) / LIGHT_STEPS;
  LINEAR_TO_SRGB_LUT[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
}

function linearToSrgb(value: number): number {
  const v = clamp(value, 0, 1);
  const index = v <= DARK_LIMIT
    ? v * (DARK_STEPS / DARK_LIMIT)
    : DARK_STEPS + (v - DARK_LIMIT) * (LIGHT_STEPS / (1 - DARK_LIMIT));
  return LINEAR_TO_SRGB_LUT[Math.round(index)] ?? 0;
}

const LAB_THRESHOLD = 216 / 24389;
const CBRT_STEPS = 4096;
const CBRT_LUT = new Float64Array(CBRT_STEPS + 1);
for (let i = 1; i <= CBRT_STEPS; i++) CBRT_LUT[i] = Math.cbrt(i / CBRT_STEPS);

function labCurve(value: number): number {
  if (value <= LAB_THRESHOLD) return (24389 / 27 * value + 16) / 116;
  // Lab only needs cube roots above its linear toe and near or below D65 white.
  const estimate = CBRT_LUT[Math.min(CBRT_STEPS, Math.round(value * CBRT_STEPS))]!;
  return (2 * estimate + value / (estimate * estimate)) / 3;
}

function rgbToLab(r: number, g: number, b: number, lab: Lab): void {
  const red = srgbToLinear(r);
  const green = srgbToLinear(g);
  const blue = srgbToLinear(b);
  const x = (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047;
  const y = red * 0.2126729 + green * 0.7151522 + blue * 0.072175;
  const z = (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / 1.08883;
  const fx = labCurve(x);
  const fy = labCurve(y);
  const fz = labCurve(z);
  lab[0] = 116 * fy - 16;
  lab[1] = 500 * (fx - fy);
  lab[2] = 200 * (fy - fz);
}

function inverseLabCurve(value: number): number {
  const cube = value * value * value;
  return cube > LAB_THRESHOLD ? cube : (116 * value - 16) / (24389 / 27);
}

function writeLabAsRgb(l: number, a: number, b: number, data: Uint8Array, offset: number): void {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const x = 0.95047 * inverseLabCurve(fx);
  const y = inverseLabCurve(fy);
  const z = 1.08883 * inverseLabCurve(fz);
  data[offset] = linearToSrgb(x * 3.2404542 - y * 1.5371385 - z * 0.4985314);
  data[offset + 1] = linearToSrgb(-x * 0.969266 + y * 1.8760108 + z * 0.041556);
  data[offset + 2] = linearToSrgb(x * 0.0556434 - y * 0.2040259 + z * 1.0572252);
}

function validImage(image: RawImageBuffer): boolean {
  return Number.isSafeInteger(image.width) && Number.isSafeInteger(image.height) &&
    image.width > 0 && image.height > 0 &&
    (image.channels === 3 || image.channels === 4) &&
    image.data.length === image.width * image.height * image.channels;
}

export function computeOverlapRingLabStats(
  image: RawImageBuffer,
  innerRect: RectBounds,
): LabStats | null {
  if (!validImage(image) ||
      ![innerRect.left, innerRect.top, innerRect.right, innerRect.bottom].every(Number.isFinite)) {
    return null;
  }
  const left = clamp(Math.ceil(innerRect.left), 0, image.width);
  const right = clamp(Math.ceil(innerRect.right), 0, image.width);
  const top = clamp(Math.ceil(innerRect.top), 0, image.height);
  const bottom = clamp(Math.ceil(innerRect.bottom), 0, image.height);
  const innerWidth = Math.max(0, right - left);
  const innerHeight = Math.max(0, bottom - top);
  const ringCount = image.width * image.height - innerWidth * innerHeight;
  if (ringCount <= 0) return null;

  const stride = Math.max(1, Math.ceil(ringCount / 60000));
  let seen = 0;
  let count = 0;
  const lab: Lab = [0, 0, 0];
  const means = [0, 0, 0];
  const sums = [0, 0, 0];
  for (let y = 0; y < image.height; y++) {
    const spans: Array<[number, number]> = y >= top && y < bottom
      ? [[0, left], [right, image.width]]
      : [[0, image.width]];
    for (const [start, end] of spans) {
      if (end <= start) continue;
      let x = start + ((stride - seen % stride) % stride);
      seen += end - start;
      for (; x < end; x += stride) {
        const offset = (y * image.width + x) * image.channels;
        if (image.channels === 4 && image.data[offset + 3] === 0) continue;
        rgbToLab(
          image.data[offset] ?? 0,
          image.data[offset + 1] ?? 0,
          image.data[offset + 2] ?? 0,
          lab,
        );
        count++;
        for (let channel = 0; channel < 3; channel++) {
          const value = lab[channel] ?? 0;
          const previous = means[channel] ?? 0;
          const delta = value - previous;
          const mean = previous + delta / count;
          means[channel] = mean;
          sums[channel] = (sums[channel] ?? 0) + delta * (value - mean);
        }
      }
    }
  }
  if (count === 0) return null;
  return {
    meanL: means[0] ?? 0,
    meanA: means[1] ?? 0,
    meanB: means[2] ?? 0,
    stdL: Math.sqrt(Math.max(0, (sums[0] ?? 0) / count)),
    stdA: Math.sqrt(Math.max(0, (sums[1] ?? 0) / count)),
    stdB: Math.sqrt(Math.max(0, (sums[2] ?? 0) / count)),
    sampleCount: count,
  };
}

function finiteStats(stats: LabStats): boolean {
  return [
    stats.meanL, stats.meanA, stats.meanB,
    stats.stdL, stats.stdA, stats.stdB, stats.sampleCount,
  ].every(Number.isFinite);
}

function delta(generated: LabStats | null, source: LabStats | null): ColorFixDelta {
  if (!generated || !source || !finiteStats(generated) || !finiteStats(source)) {
    return { dL: 0, dA: 0, dB: 0, deltaE: 0 };
  }
  const dL = generated.meanL - source.meanL;
  const dA = generated.meanA - source.meanA;
  const dB = generated.meanB - source.meanB;
  const deltaE = Math.hypot(dL, dA, dB);
  return [dL, dA, dB, deltaE].every(Number.isFinite)
    ? { dL, dA, dB, deltaE }
    : { dL: 0, dA: 0, dB: 0, deltaE: 0 };
}

export function applyOverlapRingLabColorFix(input: ColorFixInput): ColorFixResult {
  const { source, generated, innerRect } = input;
  const sourceRect: RectBounds = generated.width > 0 && generated.height > 0
    ? {
        left: innerRect.left * source.width / generated.width,
        top: innerRect.top * source.height / generated.height,
        right: innerRect.right * source.width / generated.width,
        bottom: innerRect.bottom * source.height / generated.height,
      }
    : innerRect;
  const sourceStats = computeOverlapRingLabStats(source, sourceRect);
  const generatedStats = computeOverlapRingLabStats(generated, innerRect);
  const deltaBefore = delta(generatedStats, sourceStats);
  const image: RawImageBuffer = { ...generated, data: new Uint8Array(generated.data) };
  const ringSampleCount = Math.min(sourceStats?.sampleCount ?? 0, generatedStats?.sampleCount ?? 0);
  const fallback = (reason: string): ColorFixResult => ({
    image,
    applied: false,
    reason,
    ringSampleCount,
    deltaBefore,
    deltaAfter: deltaBefore,
    sourceStats,
    generatedStats,
  });

  if (!sourceStats || !generatedStats) return fallback('重叠区域没有可用像素，未进行校色。');
  if (!finiteStats(sourceStats) || !finiteStats(generatedStats)) {
    return fallback('重叠区域统计结果无效，未进行校色。');
  }
  const minSamples = Number.isFinite(input.minSampleCount)
    ? Math.max(0, Math.floor(input.minSampleCount ?? 32))
    : 32;
  if (sourceStats.sampleCount < minSamples || generatedStats.sampleCount < minSamples) {
    return fallback('重叠区域有效样本不足，未进行校色。');
  }
  if (Math.max(sourceStats.stdL, sourceStats.stdA, sourceStats.stdB) < 0.25 &&
      (sourceStats.meanL < 2 || sourceStats.meanL > 98)) {
    return fallback('参考区域接近纯黑或纯白，缺少可靠的色调信息。');
  }
  if (deltaBefore.deltaE < 0.8) return fallback('重叠区域色差很小，无需校色。');

  const suppliedMin = input.minGain ?? 0.72;
  const suppliedMax = input.maxGain ?? 1.35;
  const minGain = Number.isFinite(suppliedMin) && suppliedMin > 0 ? suppliedMin : 0.72;
  const maxGain = Number.isFinite(suppliedMax) && suppliedMax >= minGain
    ? suppliedMax
    : Math.max(minGain, 1.35);
  const gain = (src: number, gen: number): number =>
    src > 1.5 && gen > 1.5 ? clamp(src / gen, minGain, maxGain) : 1;
  const gains: Lab = [
    gain(sourceStats.stdL, generatedStats.stdL),
    gain(sourceStats.stdA, generatedStats.stdA),
    gain(sourceStats.stdB, generatedStats.stdB),
  ];
  const offsets: Lab = [
    sourceStats.meanL - generatedStats.meanL * gains[0],
    sourceStats.meanA - generatedStats.meanA * gains[1],
    sourceStats.meanB - generatedStats.meanB * gains[2],
  ];

  const lab: Lab = [0, 0, 0];
  for (let offset = 0; offset < image.data.length; offset += image.channels) {
    rgbToLab(
      image.data[offset] ?? 0,
      image.data[offset + 1] ?? 0,
      image.data[offset + 2] ?? 0,
      lab,
    );
    writeLabAsRgb(
      clamp(lab[0] * gains[0] + offsets[0], 0, 100),
      clamp(lab[1] * gains[1] + offsets[1], -128, 127),
      clamp(lab[2] * gains[2] + offsets[2], -128, 127),
      image.data,
      offset,
    );
  }

  const correctedStats = computeOverlapRingLabStats(image, innerRect);
  return {
    image,
    applied: true,
    reason: '已根据重叠区域的亮度与颜色统计进行 Lab 校色。',
    ringSampleCount,
    deltaBefore,
    deltaAfter: correctedStats ? delta(correctedStats, sourceStats) : deltaBefore,
    sourceStats,
    generatedStats,
  };
}
