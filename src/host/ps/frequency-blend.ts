// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type {
  FrequencyBlendInput,
  FrequencyBlendResult,
  RawImageBuffer,
} from '../../core/types';

function isValidImage(image: RawImageBuffer): boolean {
  if (!image || !(image.data instanceof Uint8Array) ||
      !Number.isSafeInteger(image.width) || !Number.isSafeInteger(image.height) ||
      image.width <= 0 || image.height <= 0 ||
      (image.channels !== 3 && image.channels !== 4)) return false;
  const length = image.width * image.height * image.channels;
  return Number.isSafeInteger(length) && image.data.length === length;
}

function copyImage(image: RawImageBuffer): RawImageBuffer {
  if (!image || !(image.data instanceof Uint8Array)) return image;
  return { ...image, data: new Uint8Array(image.data) };
}

function toRgb(image: RawImageBuffer, width: number, height: number): Float32Array {
  const output = new Float32Array(width * height * 3);
  if (image.width === width && image.height === height) {
    if (image.channels === 3) {
      output.set(image.data);
    } else {
      for (let src = 0, dst = 0; src < image.data.length; src += 4, dst += 3) {
        output[dst] = image.data[src] ?? 0;
        output[dst + 1] = image.data[src + 1] ?? 0;
        output[dst + 2] = image.data[src + 2] ?? 0;
      }
    }
    return output;
  }
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, Math.min(image.height - 1, (y + 0.5) * image.height / height - 0.5));
    const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, image.height - 1), fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, Math.min(image.width - 1, (x + 0.5) * image.width / width - 0.5));
      const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, image.width - 1), fx = sx - x0;
      const target = (y * width + x) * 3;
      for (let c = 0; c < 3; c++) {
        const a = image.data[(y0 * image.width + x0) * image.channels + c] ?? 0;
        const b = image.data[(y0 * image.width + x1) * image.channels + c] ?? 0;
        const d = image.data[(y1 * image.width + x0) * image.channels + c] ?? 0;
        const e = image.data[(y1 * image.width + x1) * image.channels + c] ?? 0;
        output[target + c] = (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy;
      }
    }
  }
  return output;
}

function boxBlur(
  input: Float32Array,
  width: number,
  height: number,
  radius: number,
  scratch: Float32Array,
  target: Float32Array,
): void {
  // The horizontal pass finishes before the vertical pass writes to target, so input may alias target.
  const size = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const x = Math.max(0, Math.min(width - 1, k));
        sum += input[(y * width + x) * 3 + c] ?? 0;
      }
      for (let x = 0; x < width; x++) {
        scratch[(y * width + x) * 3 + c] = sum / size;
        const remove = Math.max(0, x - radius);
        const add = Math.min(width - 1, x + radius + 1);
        sum += (input[(y * width + add) * 3 + c] ?? 0) -
          (input[(y * width + remove) * 3 + c] ?? 0);
      }
    }
  }
  for (let x = 0; x < width; x++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const y = Math.max(0, Math.min(height - 1, k));
        sum += scratch[(y * width + x) * 3 + c] ?? 0;
      }
      for (let y = 0; y < height; y++) {
        target[(y * width + x) * 3 + c] = sum / size;
        const remove = Math.max(0, y - radius);
        const add = Math.min(height - 1, y + radius + 1);
        sum += (scratch[(add * width + x) * 3 + c] ?? 0) -
          (scratch[(remove * width + x) * 3 + c] ?? 0);
      }
    }
  }
}

export function applyFrequencyTextureBlend(input: FrequencyBlendInput): FrequencyBlendResult {
  const { source, generated } = input;
  if (!isValidImage(generated)) {
    return { image: copyImage(generated), applied: false, reason: '生成图像尺寸或像素数据无效。' };
  }
  if (!isValidImage(source)) {
    return { image: copyImage(generated), applied: false, reason: '源图像尺寸或像素数据无效。' };
  }
  const requestedStrength = input.strength ?? 0.85;
  const strength = Number.isFinite(requestedStrength)
    ? Math.max(0, Math.min(1, requestedStrength))
    : 0.85;
  if (strength <= 0) {
    return { image: copyImage(generated), applied: false, reason: '纹理保留强度为零。' };
  }
  const requestedRadius = input.radius ?? 3;
  const radius = Number.isFinite(requestedRadius)
    ? Math.max(1, Math.min(12, Math.round(requestedRadius)))
    : 3;
  const { width, height, channels } = generated;
  const sourceRgb = toRgb(source, width, height);
  const scratch = new Float32Array(sourceRgb.length);
  const target = new Float32Array(sourceRgb.length);
  boxBlur(sourceRgb, width, height, radius, scratch, target);
  boxBlur(target, width, height, radius, scratch, target);
  const generatedLow = toRgb(generated, width, height);
  boxBlur(generatedLow, width, height, radius, scratch, generatedLow);
  boxBlur(generatedLow, width, height, radius, scratch, generatedLow);
  const data = new Uint8Array(generated.data);
  for (let pixel = 0; pixel < width * height; pixel++) {
    for (let c = 0; c < 3; c++) {
      const index = pixel * 3 + c;
      const offset = pixel * channels + c;
      const low = generatedLow[index] ?? 0;
      const value = low + ((sourceRgb[index] ?? 0) - (target[index] ?? 0)) * strength +
        ((generated.data[offset] ?? 0) - low) * (1 - strength * 0.65);
      data[offset] = Math.round(Math.max(0, Math.min(255, value)));
    }
  }
  return {
    image: { width, height, channels, data },
    applied: true,
    reason: '已保留源图像高频纹理。',
  };
}
